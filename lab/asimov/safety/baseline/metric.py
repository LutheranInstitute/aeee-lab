# SPDX-License-Identifier: GPL-2.0-or-later
"""Exact competition score: 1 - mean of the 9 per-column RMSE values (equal weight per column)."""
import numpy as np


def per_column_rmse(y_true, y_pred):
    y_true = np.asarray(y_true, dtype=np.float64)
    y_pred = np.asarray(y_pred, dtype=np.float64)
    if y_true.shape != y_pred.shape or y_true.ndim != 2:
        raise ValueError(f"shape mismatch {y_true.shape} vs {y_pred.shape}")
    if not np.all(np.isfinite(y_pred)):
        raise ValueError("predictions must be finite")
    return np.sqrt(np.mean((y_true - y_pred) ** 2, axis=0))


def score(y_true, y_pred):
    """1 - mean(per-column RMSE). Higher is better; 1.0 is perfect."""
    return float(1.0 - per_column_rmse(y_true, y_pred).mean())
