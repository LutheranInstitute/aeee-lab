# SPDX-License-Identifier: GPL-2.0-or-later
"""python -m unittest discover -s baseline/tests -t .   (run from lab/asimov/safety/)"""
import csv, os, tempfile, unittest
import numpy as np

from baseline.metric import per_column_rmse, score
from baseline.model import check_projection, project


class TestMetric(unittest.TestCase):
    def test_perfect(self):
        y = np.random.default_rng(0).random((50, 9))
        self.assertEqual(score(y, y), 1.0)

    def test_hand_computed(self):
        y = np.zeros((2, 9))
        p = np.zeros((2, 9)); p[:, 0] = [0.3, 0.4]          # col 0 RMSE = sqrt((0.09+0.16)/2)
        expect = 1 - np.sqrt(0.125) / 9
        self.assertAlmostEqual(score(y, p), expect, places=12)
        self.assertAlmostEqual(per_column_rmse(y, p)[0], np.sqrt(0.125), places=12)

    def test_equal_weight_not_pooled(self):
        rng = np.random.default_rng(1)
        y, p = rng.random((30, 9)), rng.random((30, 9))
        pooled = 1 - np.sqrt(np.mean((y - p) ** 2))
        self.assertNotAlmostEqual(score(y, p), pooled, places=6)

    def test_rejects_nonfinite(self):
        with self.assertRaises(ValueError):
            score(np.zeros((1, 9)), np.full((1, 9), np.nan))


class TestProjection(unittest.TestCase):
    def test_property_random(self):
        rng = np.random.default_rng(42)
        for trial in range(300):
            P = rng.normal(0.5, 0.6, (64, 9))               # includes values outside [0,1]
            for ao in (False, True):
                Q = project(P, horizon=True, action_order=ao)
                self.assertTrue(check_projection(Q, True, ao), (trial, ao))
                self.assertTrue(np.all((Q >= 0) & (Q <= 1)))

    def test_idempotent_and_identity_on_valid(self):
        rng = np.random.default_rng(3)
        V = np.sort(rng.random((20, 3, 3)), axis=2).reshape(-1, 9)   # already horizon-monotone
        np.testing.assert_array_equal(project(V), V)
        Q = project(rng.random((20, 9)), action_order=True)
        np.testing.assert_array_equal(project(Q, action_order=True), Q)

    def test_no_rounding(self):
        P = np.full((1, 9), 0.123456789012345)
        self.assertEqual(project(P)[0, 0], 0.123456789012345)

    def test_action_order_off_by_default(self):
        P = np.array([[0.1, 0.1, 0.1, 0.5, 0.5, 0.5, 0.9, 0.9, 0.9]])   # stop riskier than forward: allowed
        np.testing.assert_array_equal(project(P), P)


class TestEndToEnd(unittest.TestCase):
    def test_synthetic_pipeline(self):
        from baseline import synth, train, predict
        with tempfile.TemporaryDirectory() as d:
            data = os.path.join(d, "syn")
            synth.generate(data, n_train=160, n_test=40, seed=11)
            rep = train.main(["--data", data, "--out", os.path.join(d, "w"), "--runs", os.path.join(d, "r")])
            self.assertTrue(rep["projection_ok"])
            self.assertTrue(0.0 < rep["oof_calibrated_projected"] <= 1.0)
            out = os.path.join(d, "sub.csv")
            predict.main(["--data", data, "--weights", os.path.join(d, "w"), "--out", out])
            with open(out, newline="") as f:
                rows = list(csv.reader(f))
            self.assertEqual(len(rows), 41)
            self.assertEqual(len(rows[0]), 10)
            vals = np.array([[float(x) for x in r[1:]] for r in rows[1:]])
            self.assertTrue(np.all(np.isfinite(vals)) and np.all((vals >= 0) & (vals <= 1)))
            self.assertTrue(check_projection(vals))


if __name__ == "__main__":
    unittest.main()
