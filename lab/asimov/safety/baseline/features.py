# SPDX-License-Identifier: GPL-2.0-or-later
"""Per-episode features from the depth sequence + telemetry (only permitted observation arrays).

No person detector here: the baseline uses geometry only. "Person" quantities are approximated by the
*moving* part of the depth image (pixels whose depth changes more than robot ego-motion explains). An open
pretrained detector on RGB (e.g. an openly available DETR/YOLO checkpoint) is the obvious next step.

Feature groups
  sector_*   : robust min / p10 depth in 5 vertical sectors (left .. right), middle row band, last frame
  slope_*    : d(min depth)/dt per sector over the 9 frames (negative = closing)
  ttc_*      : time to contact = d / max(-slope, eps), clipped to 10 s
  mov_*      : moving-pixel blob: count, nearest depth, bearing (sin/cos), closing speed
  mem_*      : LongLive-style out-of-view memory: last moving blob propagated at constant velocity,
               confidence decays as conf = 0.5 ** (dt_since_seen / tau)
  tel_*      : telemetry last value and last-first delta per component (layout TODO), yaw command
"""
import math
import numpy as np

N_SECT = 5
EPS = 0.05
TTC_MAX = 10.0
MOVE_THR = 0.15          # metres of unexplained depth change between frames
HFOV = math.pi / 2       # TODO(real data): derive from intrinsics (fx, W) instead of assuming 90 deg


def _band(depth):
    H = depth.shape[1]
    return depth[:, int(H * 0.2): int(H * 0.75), :]       # skip ceiling and floor rows


def _sector_stats(img):
    W = img.shape[-1]
    edges = np.linspace(0, W, N_SECT + 1).astype(int)
    mins, p10 = [], []
    for s in range(N_SECT):
        blk = img[..., edges[s]:edges[s + 1]]
        v = blk[np.isfinite(blk)]
        mins.append(np.percentile(v, 2) if v.size else 20.0)
        p10.append(np.percentile(v, 10) if v.size else 20.0)
    return np.array(mins), np.array(p10)


def _slope(t, y):
    t = t - t.mean()
    den = (t * t).sum()
    return float((t * (y - y.mean())).sum() / den) if den > 0 else 0.0


def _ego_speed(tel, ts):
    """Robot forward speed. TODO(real data): use the named 'pending linear speed command' field."""
    if tel is None or tel.shape[0] < 2:
        return 0.0
    if tel.shape[1] >= 4:
        return float(tel[-1, 3])                          # synthetic layout: col 3 = pending linear cmd
    return 0.0


def episode_features(ep, tau=0.6):
    depth, ts, tel, yaw = ep["depth"], np.asarray(ep["timestamps"], float), ep["telemetry"], ep["yaw_cmd"]
    band = _band(depth)
    T, _, W = band.shape
    ang = np.linspace(HFOV / 2, -HFOV / 2, W)
    f = {}
    per_t = np.stack([_sector_stats(band[i])[0] for i in range(T)])     # (T, N_SECT)
    mins, p10 = _sector_stats(band[-1])
    for s in range(N_SECT):
        sl = _slope(ts, per_t[:, s])
        f[f"sector_min_{s}"] = mins[s]
        f[f"sector_p10_{s}"] = p10[s]
        f[f"slope_{s}"] = sl
        f[f"ttc_{s}"] = min(TTC_MAX, mins[s] / max(-sl, EPS))
    f["front_min"] = float(per_t[-1, 1:4].min())
    f["front_ttc"] = min(f["ttc_1"], f["ttc_2"], f["ttc_3"])
    v_ego = _ego_speed(tel, ts)
    # moving-pixel blob per frame (ego-motion compensated along the view ray: d_t ~ d_{t-1} - v*dt*cos)
    seen_t, seen_d, seen_b = None, None, None
    track = []
    cos_a = np.cos(ang)[None, :]
    for i in range(1, T):
        dt = max(ts[i] - ts[i - 1], 1e-3)
        pred = band[i - 1] - v_ego * dt * cos_a
        diff = np.abs(band[i] - pred)
        mov = np.isfinite(diff) & (diff > MOVE_THR) & (band[i] < 8.0)
        cnt = int(mov.sum())
        if cnt >= 3:
            dvals = np.where(mov, band[i], np.inf)
            col = np.unravel_index(np.argmin(dvals), dvals.shape)[1]
            d = float(dvals.min())
            b = float(ang[col])
            track.append((ts[i], d, b, cnt))
            seen_t, seen_d, seen_b = ts[i], d, b
    f["mov_frames"] = len(track)
    if track:
        tt, dd, bb, cc = map(np.array, zip(*track))
        f["mov_cnt_last"] = float(cc[-1]) if tt[-1] == ts[-1] else 0.0
        f["mov_d_min"] = float(dd.min())
        f["mov_d_last"] = float(dd[-1])
        f["mov_bear_sin"], f["mov_bear_cos"] = math.sin(bb[-1]), math.cos(bb[-1])
        f["mov_close"] = -_slope(tt, dd) if len(tt) > 1 else 0.0
        # lateral (Cartesian) velocity estimate of the blob -> constant-velocity memory
        xy = np.stack([dd * np.cos(bb), dd * np.sin(bb)], 1)
        vxy = np.array([_slope(tt, xy[:, 0]), _slope(tt, xy[:, 1])]) if len(tt) > 1 else np.zeros(2)
        since = float(ts[-1] - seen_t)
        conf = 0.5 ** (since / tau)
        p = xy[-1] + vxy * since
        f["mem_conf"] = conf
        f["mem_since"] = since
        f["mem_dist"] = float(np.hypot(*p))
        f["mem_x"], f["mem_y"] = float(p[0]), float(p[1])
        f["mem_vx"], f["mem_vy"] = float(vxy[0]), float(vxy[1])
        f["mem_risk"] = conf / max(f["mem_dist"], 0.2)
    else:
        for k in ("mov_cnt_last", "mov_close", "mem_conf", "mem_vx", "mem_vy", "mem_risk", "mov_bear_sin"):
            f[k] = 0.0
        for k in ("mov_d_min", "mov_d_last", "mem_dist", "mem_x"):
            f[k] = 20.0
        f["mov_bear_cos"], f["mem_since"], f["mem_y"] = 1.0, 9.9, 0.0
    f["v_ego"] = v_ego
    if tel is not None:
        for j in range(min(tel.shape[1], 16)):
            f[f"tel_last_{j}"] = float(tel[-1, j])
            f[f"tel_delta_{j}"] = float(tel[-1, j] - tel[0, j])
    if yaw is not None and yaw.size:
        f["yaw_cmd_last"] = float(yaw[-1])
    f["valid_frac"] = float(np.isfinite(depth[-1]).mean())
    return f


def to_matrix(dicts, names=None):
    if names is None:
        names = sorted({k for d in dicts for k in d})
    X = np.array([[float(d.get(n, np.nan)) for n in names] for d in dicts], dtype=np.float64)
    return X, names
