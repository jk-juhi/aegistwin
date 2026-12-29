# Machine-learning models

Five models are trained by scripts in `backend/src/aegistwin/ml/`, versioned in a file-based registry (`models/<name>/<version>/{model.joblib, manifest.json, evaluation.md, evaluation.json}`, an `ACTIVE` pointer and an append-only `history.jsonl`) and served in-process. Every number below was produced by those scripts and is stored with the model; nothing here is estimated by hand. **Read the limitations: three of the five models are trained and evaluated on synthetic or simulated data.**

| Model | Task | Data | Family (selected by CV) | Held-out result |
|---|---|---|---|---|
| `pdm_failure_risk` | Probability that a machine fails soon (AI4I features) | AI4I 2020 (synthetic, 10 000 rows, 3.4 % failures) | gradient boosting | test (2 000 rows, 68 failures): precision 1.00, recall 0.78, F1 0.88, ROC-AUC 0.97, PR-AUC 0.90 |
| `anomaly_detector` | Unsupervised: is this machine's multivariate behaviour abnormal? | Simulated *healthy* telemetry only | one-class SVM (isolation forest and an MLP auto-encoder were compared on a validation run) | per-tick on an independent simulated faulted run: precision 0.95, recall 0.98, F1 0.96, PR-AUC 0.99; runtime alarm rule below |
| `rul_estimator` | Remaining useful life of a turbofan engine (cycles) | NASA C-MAPSS FD001 (simulated engines) | XGBoost on rolling-window features | official test set (100 engines, last cycle): RMSE 14.5, MAE 10.9, NASA score 299; 80 % conformal interval covered 79 % |
| `cyber_event_classifier` | Classify a network connection record: normal / dos / probe / r2l / u2r | KDD Cup 99 (10 %, de-duplicated) | XGBoost (+ isolation-forest novelty score) | test (29 118 records): accuracy 0.9996, macro-F1 0.986; u2r (10 records) recall 0.90 |
| `auth_anomaly_detector` | Is this login event abnormal for this account? | Simulated benign authentication logs | isolation forest | event-level on simulated attacks: precision 0.86, **recall 0.20**, F1 0.32, ROC-AUC 0.91 |

## How to read these numbers

* **PdM (AI4I):** the dataset is synthetic and its failure labels follow explicit threshold rules, so the model largely *recovers the rules*. High scores say the pipeline works; they are not field accuracy. In AEGISTWIN the model is applied to simulated machine telemetry, i.e. outside its training distribution. Its alerts therefore follow the AI4I physics: for example a high tool-wear × torque product (the "overstrain" rule) raises the risk, which is why a machine whose simulated `maintenance_status` is `due` shows a high failure risk.
* **Anomaly detector:** trained only on healthy simulated telemetry (no public dataset has the six sensors AEGISTWIN monitors) and evaluated on faults whose physics were written by the same authors. The per-tick figures are optimistic; what matters operationally is the runtime alarm rule, which was **measured**:
  * rule: alarm when ≥ 8 of the last 12 one-second decisions score ≥ 0.8 (previously ≥ 3 of the last 5 at ≥ 0.5);
  * 194 simulated healthy machine-hours (start-up warm-up excluded as at runtime): 0.093 false-alarm episodes per machine-hour (the old rule: 3.56);
  * 36 injected faults (3 seeds × 12, severity 0.2–1.0, never used for selection): 36/36 detected; median delay 16 s (severe), 21 s (moderate), 38 s (mild).
  * Full trade-off table: `data/reports/alarm_rule_tuning.md` (`scripts/tune_alarm_rule.py`). The registry's `evaluation.md` for the model records the training-time evaluation under the *old* rule and is kept unchanged as the historical record.
* **Anomaly severity:** the one-class-SVM score saturates at 1.0 for any persistent fault, so incident severity uses the deviation magnitude instead (`data/reports/anomaly_severity_calibration.md`). Mild faults deviate no more on a single feature than the healthy tail does – persistence and the multivariate score are what separate them, deviation only grades how bad a persistent alarm is.
* **RUL:** FD001 has one operating condition and one fault mode; the conformal intervals are calibrated on 20 engines. No recurrent network (LSTM) was trained or evaluated: gradient-boosted rolling-window features were the reference and the deep-learning variant is listed in [FUTURE.md](FUTURE.md). No LSTM claim is made anywhere in the product.
* **Cyber classifier:** KDD Cup 99 is a 1998–99 simulated benchmark; near-perfect scores are known for it and say little about modern traffic. u2r (10 test records) and r2l are high-variance. In the product, test-split records are *replayed* as events on simulated assets and labelled `dataset_replay:kddcup99`.
* **Auth anomaly model:** this baseline has low recall by design of its operating threshold (set at the 99.5th percentile of benign validation scores to keep false positives rare). It was retrained when the benign-login generator was made more realistic (the first generator logged in far too often, which made the rules fire on benign traffic). Detection of the scripted attack patterns relies on the rule engine; the model is a secondary signal.

## Lifecycle

* **Registry:** `ml/registry.py`. Versions are immutable; `ACTIVE` is a pointer; every change is appended to `history.jsonl` and to the `model_versions` / `audit_logs` tables.
* **Retraining:** `POST /api/models/{name}/retrain` (admin) runs a background job that trains a **candidate**; it is never activated automatically.
* **Promotion gate:** a candidate whose metrics do not clear the gate against the active model is recorded as `gate_failed`; promoting it returns HTTP 409 unless the administrator sends `override_gate: true`, which is audited as `gate_overridden`.
* **Rollback:** `POST /api/models/{name}/rollback` re-points `ACTIVE` at the previous version.
* **Monitoring:** `GET /api/models/monitoring` reports per-feature population-stability-index drift against the training reference, prediction distributions and inference latency.

## Reproducing

```
python -I -m aegistwin.ml.ingest --dataset all            # download + validate the public datasets (checksums, quality reports)
python -I -m aegistwin.ml.train_pdm
python -I -m aegistwin.ml.train_anomaly
python -I -m aegistwin.ml.train_rul
python -I -m aegistwin.ml.train_cyber                      # classifier and auth model (--only classifier | auth)
python -I scripts/tune_alarm_rule.py --out data/reports/alarm_rule_tuning.md
python -I scripts/calibrate_anomaly_severity.py
```

Run them from outside the repository directory (the `-I` flag keeps stray files from shadowing imports). Seeds are fixed; dataset versions are content hashes recorded in each model manifest.
