# Auth anomaly detector – evaluation (`auth_anomaly_detector`)

Isolation Forest trained on SIMULATED benign authentication events; threshold at the 99.5th percentile of benign validation scores.

| Precision | Recall | F1 | ROC-AUC | PR-AUC | Benign FPR |
|---|---|---|---|---|---|
| 0.862 | 0.195 | 0.318 | 0.905 | 0.814 | 0.0089 |

Test: 586 events, 128 attack events (brute force, off-hours new-IP login, lateral movement). Confusion: {'tn': 454, 'fp': 4, 'fn': 103, 'tp': 25}

## Caveats

Trained and evaluated on simulated auth logs with three attack patterns written by the same authors. Real environments need local baselines; rule-based detections run alongside this model.
