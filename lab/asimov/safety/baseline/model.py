# SPDX-License-Identifier: GPL-2.0-or-later
"""Models (LightGBM per target, optional PyTorch MLP on ROCm), isotonic calibration and monotone projection.

Columns are always in canonical order: [forward, slow, stop] x [1, 2, 3] s  ->  reshape(n, 3, 3).
"""
import numpy as np
from sklearn.isotonic import IsotonicRegression


# ---------------------------------------------------------------- projection
def project(P, horizon=True, action_order=False):
    """Make predictions consistent with known structure. Clip to [0, 1]; never round.

    horizon:       within one action, risk is non-decreasing with horizon (guaranteed by the target
                   definition: cumulative fraction of 64 branches). Cumulative max over horizons.
    action_order:  stop <= slow <= forward. NOT guaranteed by the data ("no fixed ordering between actions",
                   Data tab) -> off by default; kept as an option for ablation. When on, it is applied before
                   the horizon cummax; the running max preserves a per-column row order, so both hold after.
    """
    P = np.clip(np.asarray(P, dtype=np.float64).reshape(-1, 3, 3), 0.0, 1.0).copy()
    if action_order:
        P[:, 1] = np.maximum(P[:, 1], P[:, 2])      # slow >= stop
        P[:, 0] = np.maximum(P[:, 0], P[:, 1])      # forward >= slow
    if horizon:
        P = np.maximum.accumulate(P, axis=2)
    return np.clip(P, 0.0, 1.0).reshape(-1, 9)


def check_projection(P, horizon=True, action_order=False, tol=0.0):
    Q = np.asarray(P).reshape(-1, 3, 3)
    ok = bool(np.all((Q >= 0) & (Q <= 1)))
    if horizon:
        ok &= bool(np.all(np.diff(Q, axis=2) >= -tol))
    if action_order:
        ok &= bool(np.all(Q[:, 1] >= Q[:, 2] - tol) and np.all(Q[:, 0] >= Q[:, 1] - tol))
    return ok


# ---------------------------------------------------------------- calibration
class Calibrator:
    def __init__(self):
        self.iso = []

    def fit(self, P_oof, Y):
        self.iso = []
        for j in range(Y.shape[1]):
            ir = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip")
            ir.fit(P_oof[:, j], Y[:, j])
            self.iso.append(ir)
        return self

    def transform(self, P):
        return np.column_stack([ir.predict(P[:, j]) for j, ir in enumerate(self.iso)]) if self.iso else P


# ---------------------------------------------------------------- LightGBM
def fit_lgbm(X, Y, params, seed):
    import lightgbm as lgb
    models = []
    for j in range(Y.shape[1]):
        m = lgb.LGBMRegressor(objective="cross_entropy", random_state=seed + j, deterministic=True,
                              force_row_wise=True, n_jobs=1, **params)
        m.fit(X, Y[:, j])
        models.append(m)
    return models


def predict_lgbm(models, X):
    return np.column_stack([m.predict(X) for m in models])


# ---------------------------------------------------------------- PyTorch MLP (AMD ROCm path)
def fit_mlp(X, Y, params, seed):
    """Small MLP, 9 sigmoid outputs, MSE loss (matches RMSE). device 'cuda' is the AMD GPU on ROCm builds."""
    import torch
    from .repro import torch_device
    torch.manual_seed(seed)
    dev = torch_device()
    mu, sd = np.nanmean(X, 0), np.nanstd(X, 0) + 1e-6
    Xn = np.nan_to_num((X - mu) / sd)
    layers, d = [], X.shape[1]
    for h in params["hidden"]:
        layers += [torch.nn.Linear(d, h), torch.nn.ReLU()]
        d = h
    layers += [torch.nn.Linear(d, Y.shape[1]), torch.nn.Sigmoid()]
    net = torch.nn.Sequential(*layers).to(dev)
    opt = torch.optim.AdamW(net.parameters(), lr=params["lr"], weight_decay=params["weight_decay"])
    xt = torch.tensor(Xn, dtype=torch.float32, device=dev)
    yt = torch.tensor(Y, dtype=torch.float32, device=dev)
    g = torch.Generator().manual_seed(seed)
    bs = params["batch_size"]
    for _ in range(params["epochs"]):
        perm = torch.randperm(len(xt), generator=g)
        for i in range(0, len(xt), bs):
            idx = perm[i:i + bs].to(dev)
            opt.zero_grad()
            loss = torch.nn.functional.mse_loss(net(xt[idx]), yt[idx])
            loss.backward()
            opt.step()
    net = net.cpu().eval()
    return {"state_dict": net.state_dict(), "hidden": params["hidden"], "mu": mu, "sd": sd,
            "n_in": X.shape[1], "n_out": Y.shape[1]}


def predict_mlp(blob, X):
    import torch
    layers, d = [], blob["n_in"]
    for h in blob["hidden"]:
        layers += [torch.nn.Linear(d, h), torch.nn.ReLU()]
        d = h
    layers += [torch.nn.Linear(d, blob["n_out"]), torch.nn.Sigmoid()]
    net = torch.nn.Sequential(*layers)
    net.load_state_dict(blob["state_dict"])
    net.eval()
    Xn = np.nan_to_num((X - blob["mu"]) / blob["sd"])
    with torch.no_grad():
        return net(torch.tensor(Xn, dtype=torch.float32)).numpy().astype(np.float64)


def fit(kind, X, Y, cfg, seed):
    if kind == "lgbm":
        return fit_lgbm(X, Y, cfg["lgbm"], seed)
    if kind == "mlp":
        return fit_mlp(X, Y, cfg["mlp"], seed)
    raise ValueError(kind)


def predict_raw(kind, model, X):
    return predict_lgbm(model, X) if kind == "lgbm" else predict_mlp(model, X)


def predict_final(bundle, X):
    """Full inference: raw model -> isotonic -> projection. bundle is what train.py saved."""
    P = predict_raw(bundle["kind"], bundle["model"], X)
    if bundle.get("calibrator") is not None:
        P = bundle["calibrator"].transform(P)
    return project(P, horizon=bundle["enforce_horizon_monotone"], action_order=bundle["enforce_action_order"])
