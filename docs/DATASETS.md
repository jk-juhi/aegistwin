# Datasets

Only public datasets with a verified source are used. Raw files are **downloaded by the ingest script and never committed**; each download is checksummed, validated and summarised in a quality report (`data/reports/<dataset>_quality.md|json`). Processed versions are content-hashed (`data/processed/<dataset>/<version>/`).

| Dataset | Used for | Source | Licence | Size |
|---|---|---|---|---|
| **AI4I 2020 Predictive Maintenance** | `pdm_failure_risk` model; what-if sandbox | UCI Machine Learning Repository #601 (Matzka, 2020), DOI 10.24432/C5HS5C | CC BY 4.0 | 10 000 rows, 14 columns; 3.39 % failures; stratified 80/20 split (seed 42) |
| **NASA C-MAPSS (FD001)** | `rul_estimator` model; RUL explorer | NASA Prognostics Center of Excellence – turbofan engine degradation simulation (Saxena, Goebel, Simon, Eklund; PHM08) | The NASA catalogue page states "License not specified". Used for research/demonstration with attribution; **raw files are not redistributed here**. | 100 training / 100 test engines |
| **KDD Cup 1999 (10 %)** | `cyber_event_classifier`; replayed as network events | UCI Machine Learning Repository #130 (Stolfo et al., 1999), DOI 10.24432/C51C7N; 10 % subset via the figshare mirror used by scikit-learn | CC BY 4.0 | ~145 k de-duplicated records |

## What is *not* a public dataset

* **The plant.** Machines, sensors, faults, PLC changes, authentication logs and cloud metrics are produced by the simulator in `backend/src/aegistwin/sim/`. They are generated with explicit physics/behaviour models (first-order thermal response, tool wear, changeovers, per-user paced login behaviour…) written for this project. There is no public multi-sensor dataset with the signals the product monitors, so anomaly and auth models are trained on *simulated healthy* data. Everything the simulator emits is flagged `simulated` in the API and UI.
* **Attacks.** The attack scenarios (brute force, lateral movement, unauthorised PLC change, scan-like traffic, cloud egress spike) are scripted event sequences inside the simulator. No traffic is ever sent to a real host. Source addresses of the "attackers" come from RFC 5737 documentation ranges.

## Known dataset caveats (also in the quality reports)

* AI4I is synthetic; its failure labels follow threshold rules (tool wear, heat dissipation, power, overstrain, random). Label-derived failure-mode columns are excluded from the features to avoid target leakage. 27 rows where `machine_failure` disagrees with the mode columns are kept as published.
* C-MAPSS FD001 has one operating condition and one fault mode. RUL labels are clipped at 125 cycles for training (a standard practice) and reported against both clipped and unclipped truth.
* KDD99 is a 1998–99 benchmark with well-known artefacts (heavy duplication, unrealistic class balance). The product uses the de-duplicated 10 % subset and says plainly that results are benchmark results.

## Refreshing

`python -I -m aegistwin.ml.ingest --dataset all` re-downloads, validates and re-versions the data; the Docker image does this at build time. A change in the content hash creates a new dataset version, which makes the effect of data changes on models traceable.
