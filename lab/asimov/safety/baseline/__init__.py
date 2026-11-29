# SPDX-License-Identifier: GPL-2.0-or-later
# L://Asimov · Safety baseline — Instituto Luterano Latinoamericano LAB · #OSW
"""Baseline for the AMD Global Physical AI Behavioral Safety Challenge (Zindi, Phase 1).

Canonical internal target order (9 columns): actions [forward, slow, stop] x horizons [1, 2, 3] s.
Not affiliated with AMD or Zindi.
"""
ACTIONS = ("forward", "slow", "stop")
HORIZONS = (1, 2, 3)
TARGETS = tuple(f"{a}_{h}s" for a in ACTIONS for h in HORIZONS)
__version__ = "0.1.0"
