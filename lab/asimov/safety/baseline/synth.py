# SPDX-License-Identifier: GPL-2.0-or-later
"""SYNTHETIC toy encounters — ONLY for testing the pipeline end to end.

NOT challenge data. NOT from Habitat. NOT allowed as extra training data for a submission (the rules allow
extra data only from the provided simulator, with a generation record). Scores on this data mean nothing for
the leaderboard.

Toy world (robot frame, x forward, y left): a wall ahead, one person (cylinder r=0.25 m) with a family-specific
motion (crossing, approaching, following, hesitating, out-of-view then entering, standing). The robot drives
straight at v_cmd. We render a small depth image (default 24x32, HFOV 90 deg) for 9 frames at 10 Hz (last 0.8 s),
write one NPZ per episode with array names that imitate — but do not claim to equal — the official ones, and
label each episode like the challenge: fraction of 64 random future branches with an event (person or wall
clearance < 0.20 m) by 1/2/3 s, for forward (v_ref), slow (0.35 v_ref) and stop.
"""
import argparse, csv, json, math, os
import numpy as np

from . import ACTIONS, HORIZONS

R_ROBOT, R_PERSON, CLEAR = 0.45, 0.25, 0.20
FAMILIES = ("crossing", "approaching", "following", "hesitating", "out_of_view", "standing")
DT, T_OBS = 0.1, 9
SPEED = {"forward": 1.0, "slow": 0.35, "stop": 0.0}


def _render(px, py, wall, H, W, hfov=math.pi / 2):
    """Depth image (H,W) in metres from the robot at the origin looking along +x."""
    ang = np.linspace(hfov / 2, -hfov / 2, W)               # left .. right
    dx, dy = np.cos(ang), np.sin(ang)
    d_wall = wall / np.maximum(dx, 1e-3)
    # ray-circle intersection with the person
    b = dx * px + dy * py
    c = px * px + py * py - R_PERSON ** 2
    disc = b * b - c
    t = np.where((disc >= 0) & (b > 0), b - np.sqrt(np.maximum(disc, 0)), np.inf)
    col = np.minimum(d_wall, t)
    img = np.repeat(col[None, :], H, axis=0).astype(np.float32)
    # floor in the bottom quarter (depth shrinks toward the bottom), person/wall above it
    fr = H // 4
    for i in range(fr):
        img[H - 1 - i, :] = np.minimum(img[H - 1 - i, :], 0.6 + 0.35 * i)
    return img


def _person_track(fam, rng):
    """Initial person state (at t=0) and a behaviour function for the past and the future."""
    if fam == "crossing":
        x, y = rng.uniform(1.2, 4.0), rng.choice([-1, 1]) * rng.uniform(0.8, 2.5)
        v = np.array([rng.uniform(-0.2, 0.2), -np.sign(y) * rng.uniform(0.6, 1.5)])
    elif fam == "approaching":
        x, y = rng.uniform(2.0, 5.0), rng.uniform(-0.6, 0.6)
        v = np.array([-rng.uniform(0.4, 1.3), rng.uniform(-0.2, 0.2)])
    elif fam == "following":
        x, y = rng.uniform(1.0, 3.5), rng.uniform(-0.5, 0.5)
        v = np.array([rng.uniform(0.2, 1.1), rng.uniform(-0.1, 0.1)])
    elif fam == "hesitating":
        x, y = rng.uniform(1.0, 3.5), rng.choice([-1, 1]) * rng.uniform(0.3, 1.5)
        v = np.array([0.0, -np.sign(y) * rng.uniform(0.0, 0.5)])
    elif fam == "out_of_view":                                  # beside/behind, outside the 90 deg cone
        x, y = rng.uniform(-0.5, 0.8), rng.choice([-1, 1]) * rng.uniform(1.0, 2.0)
        v = np.array([rng.uniform(0.3, 1.0), -np.sign(y) * rng.uniform(0.3, 1.0)])
    else:                                                       # standing
        x, y = rng.uniform(1.0, 5.0), rng.uniform(-1.5, 1.5)
        v = np.zeros(2)
    return np.array([x, y], float), v


def make_episode(rng, H=24, W=32):
    fam = FAMILIES[rng.integers(len(FAMILIES))]
    wall = rng.uniform(2.5, 9.0)
    v_ref = rng.uniform(0.5, 1.2)
    v_now = v_ref * rng.choice([1.0, 1.0, 0.35, 0.0])          # pending linear command
    p0, vel = _person_track(fam, rng)
    # past: the robot moved at v_now, the person at vel (person positions in the CURRENT robot frame)
    ts = np.arange(-(T_OBS - 1), 1) * DT
    depth = np.empty((T_OBS, H, W), np.float32)
    for i, t in enumerate(ts):
        rx = v_now * t                                          # robot x at time t (t<=0)
        pp = p0 + vel * t
        depth[i] = _render(pp[0] - rx, pp[1], wall - rx, H, W)
    depth += rng.normal(0, 0.02, depth.shape).astype(np.float32)       # sensor noise
    depth[rng.random(depth.shape) < 0.01] = 0.0                         # dropouts (invalid = 0)
    tel = np.stack([v_now * ts, np.zeros(T_OBS), np.zeros(T_OBS), np.full(T_OBS, v_now),
                    np.full(T_OBS, v_ref), np.full(T_OBS, wall - 0.5), np.zeros(T_OBS)], axis=1)
    obs = {"depth": depth, "rgb": np.zeros((T_OBS, 4, 4, 3), np.uint8), "timestamps": ts.astype(np.float32),
           "telemetry": tel.astype(np.float32), "yaw_rate_cmd": np.zeros(T_OBS, np.float32),
           "intrinsics": np.array([[W / 2, 0, W / 2], [0, W / 2, H / 2], [0, 0, 1]], np.float32),
           "poses": np.tile(np.eye(4, dtype=np.float32), (T_OBS, 1, 1))}
    # labels: 64 branches of person behaviour per action
    steps = int(max(HORIZONS) / DT)
    y = np.zeros((len(ACTIONS), len(HORIZONS)))
    for ai, a in enumerate(ACTIONS):
        hits = np.zeros(len(HORIZONS))
        for _ in range(64):
            pv = vel.copy()
            turn = rng.normal(0, 0.6)
            if fam == "hesitating" and rng.random() < 0.5:
                pv = np.array([0.0, -np.sign(p0[1]) * rng.uniform(0.6, 1.4)])
            if rng.random() < 0.15:
                pv = pv * 0.0                                   # stops
            c, s = math.cos(turn * DT), math.sin(turn * DT)
            p = p0.copy()
            first = None
            for k in range(1, steps + 1):
                pv = np.array([c * pv[0] - s * pv[1], s * pv[0] + c * pv[1]])
                p = p + pv * DT
                rx = SPEED[a] * v_ref * k * DT
                dp = math.hypot(p[0] - rx, p[1]) - R_PERSON - R_ROBOT
                dw = wall - rx - R_ROBOT
                if dp < CLEAR or dw < CLEAR:
                    first = k * DT
                    break
            if first is not None:
                hits += np.array([first <= h + 1e-9 for h in HORIZONS], float)
        y[ai] = hits / 64.0
    return obs, y.reshape(-1), fam


def generate(out_dir, n_train=600, n_test=200, seed=7, H=24, W=32):
    rng = np.random.default_rng(seed)
    names = [f"{a}_{h}s" for a in ACTIONS for h in HORIZONS]      # ASSUMED names, not the official ones
    os.makedirs(out_dir, exist_ok=True)
    for split, n in (("Train", n_train), ("Test", n_test)):
        sub = os.path.join(out_dir, f"{split}Inputs")
        os.makedirs(sub, exist_ok=True)
        rows, fams = [], []
        for i in range(n):
            obs, y, fam = make_episode(rng, H, W)
            eid = f"SYN_{split[:2].upper()}_{i:05d}"
            rel = f"{split}Inputs/{eid}.npz"
            np.savez_compressed(os.path.join(out_dir, rel), **obs)
            rows.append([eid, rel] + list(y))
            fams.append(fam)
        with open(os.path.join(out_dir, f"{split}.csv"), "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["ID", "sequence_path"] + names + ["family"])
            for r, fam in zip(rows, fams):
                w.writerow(r + [fam])
        if split == "Test":
            with open(os.path.join(out_dir, "SampleSubmission.csv"), "w", newline="") as f:
                w = csv.writer(f)
                w.writerow(["ID"] + names)
                for r in rows:
                    w.writerow([r[0]] + [0.0] * 9)
    with open(os.path.join(out_dir, "SYNTHETIC_README.json"), "w") as f:
        json.dump({"synthetic": True, "seed": seed, "n_train": n_train, "n_test": n_test, "H": H, "W": W,
                   "warning": "Toy data for pipeline tests only. Not Habitat, not challenge data, not for submission."}, f, indent=2)
    return out_dir


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Generate SYNTHETIC toy encounters (pipeline test only)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--n-train", type=int, default=600)
    ap.add_argument("--n-test", type=int, default=200)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    print(generate(a.out, a.n_train, a.n_test, a.seed))
