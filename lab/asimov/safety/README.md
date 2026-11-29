# L://Asimov · Safety — scope for the AMD Global Physical AI Behavioral Safety Challenge

> La rejilla de riesgo informa; el humano (o el alto) decide.
> DEMO · sin datos reales · no robot · no Zindi/AMD accounts, joins, downloads or submissions were made by Hark.

Competition: <https://zindi.world/competitions/amd-global-physical-ai-safety-challenge> (facts read 2026-11-29).
Page: `lab/asimov/safety/index.html` (ES first, EN/PT toggle, toy 9-cell grid + asimov-walker hold demo).

## 1. Task (Phase 1)

- Input: recent simulated RGB-D robot observations (Habitat encounters).
- Output per ID: probability of a safety event at **1, 2, 3 s** ahead for each of **3 commands**
  (continue at reference speed · slow to 35% · stop) = **9 probabilities**.
- 2,160 test IDs. Public LB 30% (648) · private 70% (1,512).
- **Score = 1 − mean of the 9 per-column RMSE.**
- 10 submissions/day, 200 total. Teams up to 4.

### Rules that shape the design

| Rule | Consequence for us |
|---|---|
| Open-source tools only; open pretrained models OK | PyTorch / LightGBM / scikit-learn; no closed APIs |
| No AutoML | Hand-written training + small, documented hyper-parameter sweeps |
| No rounding probabilities | Write floats as computed (`float.__repr__`), never `round()` |
| Extra data only from the provided simulator, with a generation record | Any generated episodes logged (seed, config, commit) in `data/GENERATION.md` |
| Top 40 → code review, 48 h | Reproducible code, weights, seeds, **standalone inference** script ready before submitting |

### Dates

- The page conflicts: header says closes **14 Feb 2027**; prize section says **Phase 1 closes 31 January**.
- **Safe deadline: 31 Jan 2027.** Plan as if Phase 1 ends then.
- Phase 2: 14 Feb – 14 Mar 2027, closed-loop simulation. Prizes $5k / $3k / $2k.

### Eligibility (Yael's, with her own accounts)

- Join the AMD AI Developer Program.
- Complete ROCm Certified Associate.
- Show AMD hardware/software use in the code (→ PyTorch on ROCm path below).

### ⚠ Copyright flag

Winners **assign copyright of the winning code to Zindi**. This clashes with the GPL / #OpenSourceWare
habit of building in public. Options: keep shared, reusable libraries in separate public repos released
before the entry; publish only non-winning work; or accept the assignment. **The decision is Yael's.**

## 2. Baseline plan

→ Code: [`baseline/`](baseline/) — tested on synthetic toy data only; note the Data tab says there is **no fixed ordering between actions**, so only the horizon order is enforced by default.

### 2.1 Features (per frame, from depth + segmentation/detection)

- `d_min` nearest-person distance (m), and the 2nd-nearest.
- `v_close` closing speed = −Δd/Δt over the recent window (smoothed).
- `bearing` of the nearest person relative to heading (sin/cos).
- `ttc` time-to-contact = d / max(v_close, ε), clipped.
- Window statistics (last k frames): min, slope, variance; free-space ahead ratio; robot's own speed if given.

### 2.2 Model

- **A:** gradient boosting (LightGBM/XGBoost, open source), 9 regressors or one multi-output model.
- **B:** small PyTorch MLP / 1-D temporal conv over the feature window, 9 sigmoid outputs, MSE loss
  (directly matches RMSE).
- Calibration per column: isotonic or Platt on out-of-fold predictions.
- Validation: grouped K-fold by encounter/scene; report **per-column RMSE** and `1 − mean(RMSE)` exactly as the metric.

### 2.3 Monotonic priors, enforced at output

Rows ordered stop ≤ slow(35%) ≤ continue; columns 1 s ≤ 2 s ≤ 3 s.

```python
import numpy as np
def project(P):                      # P: (n, 3 cmds [cont, slow, stop], 3 horizons)
    P = P.copy()
    P[:, 1] = np.maximum(P[:, 1], P[:, 2])   # slow ≥ stop
    P[:, 0] = np.maximum(P[:, 0], P[:, 1])   # continue ≥ slow
    P = np.maximum.accumulate(P, axis=2)     # non-decreasing with horizon
    return np.clip(P, 0.0, 1.0)              # clip only — no rounding
```

Cumulative max keeps both orders at once (a row order that holds per column survives a column-wise
running max). Alternative: L2 isotonic projection on the 3×3 partial order (pool-adjacent-violators per
chain, iterate) — compare both on OOF RMSE; the cumulative max is the simple, safe default.

### 2.4 AMD requirement — PyTorch on ROCm

- Train model B with the ROCm build of PyTorch (`torch.version.hip` logged at start; device `cuda` maps to HIP).
- Log GPU name / ROCm version into each run record so the review can see AMD use in the code.

### 2.5 Reproducibility for the code review

- `seed_everything(s)`: `random`, `numpy`, `torch`, `torch.cuda` (HIP), `PYTHONHASHSEED`, deterministic flags.
- `train.py` → `weights/` + `runs/<id>.json` (config, seed, git sha, metrics).
- `infer.py` standalone: test data + weights → submission CSV, no training code imported, no network.
- Pinned `requirements.txt` / environment file.

## 3. Variant inspired by Agentic-LongLive: memory of people out of view

A person who walked behind the robot is not gone. Keep a small track memory:

- Each tracked person keeps last position, velocity and `conf`.
- When they leave the field of view, propagate with constant velocity and decay `conf ← conf · 0.5^(Δt / τ)`.
- Features from remembered tracks (weighted by `conf`) are added next to visible ones, so a person behind
  the robot still raises risk (especially for stop/slow, where the person can close in).
- Ablation: with / without memory, per-column RMSE.

The page demo shows this with the "fuera de vista hace" slider (`p' = conf·p + (1−conf)·0.05`, toy only).

## 4. How it maps to Asimov

- The 9 probabilities are **evidence, not authority**.
- Asimov proposes the least restrictive command whose 3 s risk ≤ threshold (else stop), walks to that row,
  points and says it — only after the human holds ≥900 ms on the proposal (asimov-walker `play(plan)`).
- Continue / slow need a ≥900 ms human hold. **Stop is always one tap** — stopping never waits for permission.
- Each proposal/decision leaves a sha-256 receipt.

## 5. Yael's steps (all hers)

1. Create a Zindi account.
2. Join the AMD AI Developer Program.
3. Complete ROCm Certified Associate.
4. Join the competition (read the copyright clause first).
5. Download the data.
6. Submit — unrounded probabilities, before **31 Jan 2027**.

---
Modelo: Asimov 1 © Menlo Research · CERN-OHL-S-2.0 · github.com/menloresearch/asimov-1 (sprites renderizados del modelo sin modificar).
Not affiliated with AMD or Zindi. LAB · Instituto Luterano Latinoamericano · #OSW.
