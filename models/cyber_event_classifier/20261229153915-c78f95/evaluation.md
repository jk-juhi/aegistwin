# Cyber event classifier – evaluation (`cyber_event_classifier`)

Dataset: KDD Cup 99, 10 % (deduplicated; version `c78f951627fd`, CC BY 4.0). Selected family: **xgboost**.

## CV (train)

| Model | CV macro-F1 | CV accuracy |
|---|---|---|
| random_forest | 0.9368 | 0.9991 |
| xgboost | 0.9398 | 0.9994 |

## Held-out test (29118 records) – evaluated once

| Model | Accuracy | Macro-F1 | Attack-vs-normal ROC-AUC | PR-AUC |
|---|---|---|---|---|
| random_forest | 0.9995 | 0.9602 | 1.0000 | 1.0000 |
| xgboost | 0.9996 | 0.9863 | 1.0000 | 1.0000 |

### Per-class (xgboost)

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| normal | 1.000 | 1.000 | 1.000 | 17567 |
| dos | 1.000 | 1.000 | 1.000 | 10915 |
| probe | 0.991 | 0.993 | 0.992 | 426 |
| r2l | 0.995 | 0.990 | 0.992 | 200 |
| u2r | 1.000 | 0.900 | 0.947 | 10 |

Confusion matrix (rows = true, cols = predicted; order: normal, dos, probe, r2l, u2r)

```
[17562, 0, 4, 1, 0]
[0, 10915, 0, 0, 0]
[3, 0, 423, 0, 0]
[2, 0, 0, 198, 0]
[1, 0, 0, 0, 9]
```

## Novelty detector (Isolation Forest on normal traffic only)

ROC-AUC 0.994, PR-AUC 0.992. Flag rate by true class at the 1 % FPR threshold: normal 1.1%, dos 96.0%, probe 61.0%, r2l 9.5%, u2r 20.0%

## Caveats

KDD Cup 99 is a 1998-99 simulated benchmark; scores indicate benchmark performance only. u2r/r2l have very few examples; their per-class metrics are high-variance. In AEGISTWIN, test-split records are replayed as events on SIMULATED assets (origin: dataset_replay:kddcup99).
