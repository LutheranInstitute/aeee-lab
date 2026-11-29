# SPDX-License-Identifier: GPL-2.0-or-later
"""Standalone inference: Test.csv + NPZ inputs + weights -> submission CSV. No training, no network.

  python -m baseline.predict --data <dir with Test.csv, TestInputs/, SampleSubmission.csv> --weights weights --out submission.csv

Uses Test only for inference (no fitting, tuning or calibration on Test). Writes the official columns and ID order
from SampleSubmission.csv when present. Probabilities are written with full float precision (repr), never rounded.
"""
import argparse, csv, os, pickle, sys
import numpy as np

from .data import load_episode, load_index, submission_columns
from .features import episode_features, to_matrix
from .model import check_projection, predict_final


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--test-csv", default="Test.csv")
    ap.add_argument("--sample", default="SampleSubmission.csv")
    ap.add_argument("--weights", default="weights")
    ap.add_argument("--out", default="submission.csv")
    a = ap.parse_args(argv)
    with open(os.path.join(a.weights, "bundle.pkl"), "rb") as f:
        b = pickle.load(f)
    ids, paths, _, _, _ = load_index(os.path.join(a.data, a.test_csv), None, with_targets=False)
    feats = [episode_features(load_episode(p, b.get("npz_keys")), tau=b["memory_tau_s"]) for p in paths]
    X, _ = to_matrix(feats, b["feature_names"])
    P = predict_final(b, X)
    assert np.all(np.isfinite(P)) and check_projection(P, b["enforce_horizon_monotone"], b["enforce_action_order"])
    idc, tcols, order = submission_columns(os.path.join(a.data, a.sample), b["target_cols"])
    pos = {i: k for k, i in enumerate(ids)}
    order = order or ids
    missing = [i for i in order if i not in pos]
    if missing:
        sys.exit(f"{len(missing)} IDs in SampleSubmission not in Test.csv, e.g. {missing[:3]}")
    with open(a.out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow([idc] + tcols)
        for i in order:
            w.writerow([i] + [repr(float(v)) for v in P[pos[i]]])
    print(f"wrote {a.out}: {len(order)} rows x {len(tcols)} probabilities", file=sys.stderr)


if __name__ == "__main__":
    main()
