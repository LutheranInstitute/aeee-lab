<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
# Generation record — extra training data (template)

Rule (Zindi, read 2026-11-29): *"you may use the provided training data and independent training episodes
generated with the provided simulator. Keep a record of how you generated any additional data. Test is for
inference only."* Copy this file to `data/GENERATION.md` and fill **one block per generation run**.
Never use Test (inputs or anything derived from it) to generate, select or filter training episodes.

```yaml
run_id:              # e.g. gen-2026-12-05-a
date_utc:            #
operator:            # Yael Méndez
generator:           # Phase1TrainGenerator.zip  (sha256: ...)
generator_files_changed: none   # or list + diff path (keep label definition: 64 branches, 0.20 m clearance)
habitat_sim: 0.3.3
habitat_lab:         #
python_sim: 3.9      # tested setup per simulator/README.md
host:                # OS, CPU, GPU (AMD model + ROCm version if used)
assets:              # download_assets.py output / pinned asset hashes
recipe:              # TRAIN_GENERATION.json (sha256: ...) or the exact overrides used
seed:                # fresh seed, different from the reference 864-episode set
workspace:           # separate workspace path for this run
n_episodes:          #
encounter_family_mix: default   # or the changed mix (logged)
outputs:
  train_csv:         # generated/Train.csv (sha256: ...)
  npz_count:         #
  npz_manifest_sha256: #  sha256 of the sorted list "path sha256"
notes:               # anything unusual (crashes, re-runs, skipped seeds)
```

| run_id | seed | n_episodes | recipe | Train.csv sha256 | used in model run |
|---|---|---|---|---|---|
|  |  |  |  |  |  |
