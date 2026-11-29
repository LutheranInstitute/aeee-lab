# SPDX-License-Identifier: GPL-2.0-or-later
"""Train the baseline.  python -m baseline.train --data <dir> [--train-csv Train.csv] [--out weights]

Reads the generator's Train.csv + matching NPZ files, builds features, K-fold out-of-fold predictions
(grouped when config.columns.group is set), fits isotonic calibration on OOF, fits the final model on all rows,
saves weights/bundle.pkl and a run record runs/<id>.json (config, seed, git sha, accelerator incl. torch.version.hip,
per-column OOF RMSE and score).
"""
import argparse, json, os, pickle, sys, time
import numpy as np
from sklearn.model_selection import GroupKFold, KFold

from . import TARGETS
from .data import load_episode, load_index
from .features import episode_features, to_matrix
from .metric import per_column_rmse, score
from .model import Calibrator, check_projection, fit, predict_raw, project
from .repro import accel_info, seed_everything, write_run_record

HERE = os.path.dirname(os.path.abspath(__file__))


def load_config(path=None):
    with open(path or os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        return json.load(f)


def build_features(paths, cfg):
    feats = []
    for i, p in enumerate(paths):
        feats.append(episode_features(load_episode(p, cfg.get("npz_keys")), tau=cfg["memory_tau_s"]))
        if (i + 1) % 500 == 0:
            print(f"  features {i + 1}/{len(paths)}", file=sys.stderr)
    return feats


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="folder with Train.csv and its NPZ inputs")
    ap.add_argument("--train-csv", default="Train.csv")
    ap.add_argument("--config", default=None)
    ap.add_argument("--model", default=None, choices=[None, "lgbm", "mlp"])
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--out", default="weights")
    ap.add_argument("--runs", default="runs")
    a = ap.parse_args(argv)
    cfg = load_config(a.config)
    if a.model:
        cfg["model"] = a.model
    if a.seed is not None:
        cfg["seed"] = a.seed
    seed, kind = cfg["seed"], cfg["model"]
    seed_everything(seed)
    t0 = time.time()
    print("accelerator:", json.dumps(accel_info()), file=sys.stderr)

    ids, paths, Y, tcols, groups = load_index(os.path.join(a.data, a.train_csv), cfg.get("columns"))
    X, names = to_matrix(build_features(paths, cfg))
    print(f"train rows {len(ids)}, features {len(names)}, targets {tcols}", file=sys.stderr)

    splitter = GroupKFold(n_splits=cfg["n_folds"]) if groups else KFold(cfg["n_folds"], shuffle=True, random_state=seed)
    P_oof = np.zeros_like(Y)
    for k, (tr, va) in enumerate(splitter.split(X, Y, groups)):
        m = fit(kind, X[tr], Y[tr], cfg, seed + 100 * k)
        P_oof[va] = predict_raw(kind, m, X[va])
    hz, ao = cfg["enforce_horizon_monotone"], cfg["enforce_action_order"]
    report = {"oof_raw": score(Y, np.clip(P_oof, 0, 1)),
              "oof_raw_projected": score(Y, project(P_oof, hz, ao))}

    cal = None
    if cfg.get("calibrate") == "isotonic":
        # honest estimate: cross-fit the calibrator on OOF predictions
        P_cal = np.zeros_like(P_oof)
        for tr, va in KFold(cfg["n_folds"], shuffle=True, random_state=seed + 1).split(P_oof):
            P_cal[va] = Calibrator().fit(P_oof[tr], Y[tr]).transform(P_oof[va])
        report["oof_calibrated_projected"] = score(Y, project(P_cal, hz, ao))
        cal = Calibrator().fit(P_oof, Y)
        P_best = project(P_cal, hz, ao)
    else:
        P_best = project(P_oof, hz, ao)
    report["oof_per_column_rmse"] = dict(zip(TARGETS, map(float, per_column_rmse(Y, P_best))))
    report["projection_ok"] = check_projection(P_best, hz, ao)

    model = fit(kind, X, Y, cfg, seed)
    bundle = {"kind": kind, "model": model, "calibrator": cal, "feature_names": names, "target_cols": tcols,
              "enforce_horizon_monotone": hz, "enforce_action_order": ao, "memory_tau_s": cfg["memory_tau_s"],
              "npz_keys": cfg.get("npz_keys"), "seed": seed}
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "bundle.pkl"), "wb") as f:
        pickle.dump(bundle, f)
    rec = write_run_record(a.runs, {"config": cfg, "data": os.path.abspath(a.data), "n_train": len(ids),
                                    "n_features": len(names), "report": report, "seconds": round(time.time() - t0, 1)})
    print(json.dumps(report, indent=2))
    print("weights:", os.path.join(a.out, "bundle.pkl"), "| run record:", rec)
    return report


if __name__ == "__main__":
    main()
