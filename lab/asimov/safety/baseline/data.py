# SPDX-License-Identifier: GPL-2.0-or-later
"""Loader adapter for the Phase 1 data.

What is PUBLIC (Data tab, read 2026-11-29, https://zindi.world/competitions/amd-global-physical-ai-safety-challenge/data):
  * Train.csv: episode IDs, sequence paths and nine labels (864 reference episodes; the generator writes its own Train.csv).
  * Test.csv: 2,160 unlabelled episodes; sequence_path entries resolve inside TestInputs/ (extract beside Test.csv).
  * SampleSubmission.csv: exact ID order and the nine prediction columns.
  * Each episode input is an NPZ with nine aligned RGB + depth frames at 10 Hz (last 0.8 s), RGB 192x256,
    depth in metres, camera intrinsics and poses, relative timestamps, robot telemetry (episode-frame position
    and heading, pending linear speed command, reference speed, relative goal displacement) and the pending
    yaw-rate command. simulator/README.md speaks of "seven observation arrays".
  * Targets: fraction of 64 simulated future branches with an event by 1/2/3 s for forward / slow / stop.

What is ASSUMED (not public without login — marked TODO):
  * exact CSV column names (ID, sequence_path, label names) -> detected by regex, overridable in config.json;
  * NPZ key names and telemetry vector layout -> detected by substring, overridable in config.json["npz_keys"];
  * depth shape (T, H, W) or (T, H, W, 1); invalid depth as 0, NaN or inf.
Only the 7 observation arrays are ever read as model inputs (simulator/README.md, Section 5 as quoted on the forum).
"""
import csv, os, re
import numpy as np

from . import ACTIONS, HORIZONS, TARGETS

_ACTION_PAT = {
    "forward": re.compile(r"(forward|continue|cont|fwd|go|ref)", re.I),
    "slow": re.compile(r"(slow|35)", re.I),
    "stop": re.compile(r"(stop|halt|brake)", re.I),
}


def read_csv(path):
    with open(path, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        raise ValueError(f"empty csv {path}")
    return rows


def detect_id_col(cols, override=None):
    if override:
        return override
    for c in cols:
        if c.lower() in ("id", "episode_id", "episodeid", "sample_id"):
            return c
    for c in cols:
        if "id" in c.lower():
            return c
    return cols[0]                                    # TODO(real data): confirm


def detect_path_col(cols, override=None):
    if override:
        return override
    for c in cols:
        if "path" in c.lower() or "npz" in c.lower() or "file" in c.lower():
            return c
    raise KeyError(f"no sequence path column in {cols}; set config.columns.sequence_path")


def _action_of(col):
    c = col.lower()
    if _ACTION_PAT["stop"].search(c):
        return "stop"
    if _ACTION_PAT["slow"].search(c):
        return "slow"
    if _ACTION_PAT["forward"].search(c):
        return "forward"
    return None


def _horizon_of(col):
    c = re.sub(r"35", "", col.lower())                  # '35%' in slow names is not a horizon
    m = re.findall(r"(?<!\d)([123])(?:\.0)?\s*(?:s|sec)?(?!\d)", c)
    return int(m[-1]) if m else None


def detect_target_cols(cols, override=None):
    """Map canonical TARGETS (forward/slow/stop x 1/2/3 s) -> real column names."""
    if override:
        if len(override) != 9:
            raise ValueError("config.columns.targets must list 9 names in canonical order")
        return list(override)
    found = {}
    for c in cols:
        a, h = _action_of(c), _horizon_of(c)
        if a and h:
            if (a, h) in found:
                raise KeyError(f"ambiguous target {a}@{h}s: {found[(a, h)]} / {c}; set config.columns.targets")
            found[(a, h)] = c
    missing = [(a, h) for a in ACTIONS for h in HORIZONS if (a, h) not in found]
    if missing:
        raise KeyError(f"cannot map targets {missing} in {cols}; set config.columns.targets")
    return [found[(a, h)] for a in ACTIONS for h in HORIZONS]


def _find_key(keys, override, *subs, required=True):
    if override:
        return override
    for s in subs:
        for k in keys:
            if s in k.lower():
                return k
    if required:
        raise KeyError(f"no npz key matching {subs} in {keys}; set config.npz_keys")
    return None


def load_episode(path, npz_keys=None):
    """Return dict with depth (T,H,W float32 metres, invalid->nan), timestamps (T,), telemetry (T,K) or None,
    yaw_cmd (T,) or None. RGB/intrinsics/poses are loaded lazily by key name only if needed (not used by the
    baseline features)."""
    nk = npz_keys or {}
    with np.load(path, allow_pickle=False) as z:
        keys = list(z.keys())
        kd = _find_key(keys, nk.get("depth"), "depth")
        depth = np.asarray(z[kd], dtype=np.float32)
        if depth.ndim == 4:
            depth = depth[..., 0]
        if depth.ndim != 3:
            raise ValueError(f"{path}: depth shape {depth.shape}, expected (T,H,W)")
        depth = np.where(np.isfinite(depth) & (depth > 0), depth, np.nan)
        T = depth.shape[0]
        kt = _find_key(keys, nk.get("timestamps"), "timestamp", "time", "stamp", required=False)
        ts = np.asarray(z[kt], dtype=np.float64).reshape(-1)[:T] if kt else np.arange(T) * 0.1 - (T - 1) * 0.1
        ky = _find_key(keys, nk.get("yaw_cmd"), "yaw", required=False)
        yaw = np.asarray(z[ky], dtype=np.float64).reshape(-1) if ky else None
        kte = _find_key(keys, nk.get("telemetry"), "telem", "robot", "state", required=False)
        tel = None
        if kte and kte != ky:
            tel = np.asarray(z[kte], dtype=np.float64)
            tel = tel.reshape(T, -1) if tel.size % T == 0 and tel.ndim > 1 else tel.reshape(1, -1)
    return {"depth": depth, "timestamps": ts, "telemetry": tel, "yaw_cmd": yaw}


def load_index(csv_path, cfg_columns=None, with_targets=True):
    """Read Train.csv / Test.csv. Returns (ids, abs_paths, Y or None, target_cols or None, groups or None)."""
    cc = cfg_columns or {}
    rows = read_csv(csv_path)
    cols = list(rows[0].keys())
    idc = detect_id_col(cols, cc.get("id"))
    pc = detect_path_col(cols, cc.get("sequence_path"))
    base = os.path.dirname(os.path.abspath(csv_path))
    ids = [r[idc] for r in rows]
    paths = [p if os.path.isabs(p) else os.path.join(base, p) for p in (r[pc] for r in rows)]
    Y = tcols = None
    if with_targets:
        tcols = detect_target_cols(cols, cc.get("targets"))
        Y = np.array([[float(r[c]) for c in tcols] for r in rows], dtype=np.float64)
    gc = cc.get("group")
    groups = [r[gc] for r in rows] if gc and gc in cols else None
    return ids, paths, Y, tcols, groups


def submission_columns(sample_csv=None, train_target_cols=None):
    """Column names + ID order for the submission. Prefer SampleSubmission.csv (official)."""
    if sample_csv and os.path.exists(sample_csv):
        rows = read_csv(sample_csv)
        cols = list(rows[0].keys())
        idc = detect_id_col(cols)
        tcols = detect_target_cols([c for c in cols if c != idc])
        return idc, tcols, [r[idc] for r in rows]
    # TODO(real data): fallback names if SampleSubmission.csv is absent
    return "ID", list(train_target_cols or TARGETS), None
