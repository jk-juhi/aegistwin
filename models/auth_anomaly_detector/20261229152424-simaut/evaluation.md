# Auth anomaly detector – evaluation (`auth_anomaly_detector`)

Isolation Forest trained on SIMULATED benign authentication events; threshold at the 99.5th percentile of benign validation scores.

| Precision | Recall | F1 | ROC-AUC | PR-AUC | Benign FPR |
|---|---|---|---|---|---|
| 0.810 | 0.602 | 0.690 | 0.866 | 0.666 | 0.0061 |

Test: 558 events, 113 attack events (brute force, off-hours new-IP login, lateral movement). Confusion: {'tn': 429, 'fp': 16, 'fn': 45, 'tp': 68}

## Caveats

Trained and evaluated on simulated auth logs with three attack patterns written by the same authors. Real environments need local baselines; rule-based detections run alongside this model.
