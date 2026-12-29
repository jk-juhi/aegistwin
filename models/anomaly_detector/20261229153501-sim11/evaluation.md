# Anomaly detection – evaluation (`anomaly_detector`)

Selected family: **one_class_svm**. Training data: simulated healthy telemetry (28310 running rows).

## Per-tick evaluation on held-out simulated fault run (seed 13)

| Family | Val PR-AUC | Test precision | Test recall | Test F1 | Test ROC-AUC | Test PR-AUC |
|---|---|---|---|---|---|---|
| isolation_forest | 0.826 | 0.886 | 0.466 | 0.611 | 0.963 | 0.823 |
| one_class_svm | 0.992 | 0.953 | 0.975 | 0.964 | 0.998 | 0.993 |
| autoencoder | 0.987 | 0.970 | 0.893 | 0.930 | 0.990 | 0.973 |

## Recall by fault severity (per tick, test run) – mild faults are intentionally hard

| Family | mild (<0.4) | moderate (0.4-0.7) | severe (>=0.7) |
|---|---|---|---|
| isolation_forest | 0.282 | 0.438 | 0.947 |
| one_class_svm | 0.956 | 0.987 | 0.991 |
| autoencoder | 0.763 | 0.974 | 0.983 |

## Runtime alarm rule (>=3 of last 5 ticks above threshold) – delay from true fault start & false alarms

| Family | Faults | Detected | Median delay (s) | P90 delay (s) | False alarms / 1000 healthy ticks |
|---|---|---|---|---|---|
| isolation_forest | 12 | 9 | 32.0 | 98.4 | 3.67 |
| one_class_svm | 12 | 12 | 14.0 | 28.6 | 1.48 |
| autoencoder | 12 | 12 | 19.0 | 27.7 | 0.13 |

## Secondary benchmark: AI4I 2020 (train on non-failures only, detect failures)

| Family | Precision | Recall | F1 | ROC-AUC | PR-AUC |
|---|---|---|---|---|---|
| isolation_forest | 0.464 | 0.191 | 0.271 | 0.862 | 0.270 |
| one_class_svm | 0.576 | 0.279 | 0.376 | 0.878 | 0.405 |
| autoencoder | 0.211 | 0.059 | 0.092 | 0.643 | 0.098 |

## Caveats

Trained and evaluated on SIMULATED data whose fault physics were written by the same authors; results show the pipeline works, NOT that it will detect real machine faults. Re-train on authorised customer baselines before operational use.
