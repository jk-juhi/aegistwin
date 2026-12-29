# Predictive maintenance – evaluation (`pdm_failure_risk`)

Dataset: AI4I 2020 (version `e67c53df06cf`, CC BY 4.0). Selected family: **gradient_boosting** (best CV PR-AUC).

## Cross-validated model selection (train split, 5-fold, scoring = PR-AUC)

| Family | CV PR-AUC |
|---|---|
| random_forest | 0.8955 |
| gradient_boosting | 0.9145 |
| xgboost | 0.8658 |

## Held-out test results (2000 rows, 68 failures) – evaluated once, after selection

| Model | Precision | Recall | F1 | ROC-AUC | PR-AUC | TN | FP | FN | TP |
|---|---|---|---|---|---|---|---|---|---|
| random_forest | 0.906 | 0.853 | 0.879 | 0.981 | 0.897 | 1926 | 6 | 10 | 58 |
| gradient_boosting | 1.000 | 0.779 | 0.876 | 0.968 | 0.897 | 1932 | 0 | 15 | 53 |
| xgboost | 0.949 | 0.824 | 0.882 | 0.983 | 0.897 | 1929 | 3 | 12 | 56 |

Operating threshold (selected model): 0.577, chosen on out-of-fold training predictions.

## Permutation importance (test, PR-AUC drop)

| Feature | Δ PR-AUC |
|---|---|
| temp_diff_k | 0.3435 |
| power_w | 0.3171 |
| rpm | 0.3102 |
| wear_torque | 0.2835 |
| type_L | 0.0742 |
| tool_wear_min | 0.0515 |
| torque_nm | 0.0110 |
| type_H | 0.0007 |
| air_temp_k | 0.0003 |
| type_M | 0.0002 |
| process_temp_k | -0.0006 |

## Caveats

AI4I is a synthetic dataset whose failure labels follow explicit threshold rules; scores reflect rule recovery, not field accuracy. Inference on AEGISTWIN's SIMULATED telemetry applies the model outside its training distribution (domain gap).
