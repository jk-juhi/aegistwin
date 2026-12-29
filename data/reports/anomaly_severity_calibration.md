# Anomaly evidence severity – calibration (SIMULATED data)

D = largest |robust z| over the monitored features, median over the episode's readings with score >= alarm cut. Faults: 4 seeds x 12 injected faults per simulator severity.

| injected fault severity | D median (min–max of per-fault medians) |
|---|---|
| 0.20 | 7.6 (5.4–12.2), n=10 |
| 0.35 | 10.1 (6.7–22.5), n=10 |
| 0.50 | 15.4 (11.5–23.3), n=9 |
| 0.70 | 27.1 (19.5–44.0), n=10 |
| 1.00 | 29.0 (21.5–50.2), n=9 |

Healthy-run false-alarm episodes under the runtime rule: n=9, D per episode [8.3, 8.5, 9.2, 9.3, 9.4, 9.5, 9.8, 9.9, 10.0].
Healthy rows overall: D quantiles 50/90/99/99.9% = [2.9, 8.2, 9.8, 10.3].

Reading: the single-feature deviation of a MILD fault overlaps the healthy tail, so deviation alone cannot separate them – persistence and the multivariate score do that (see alarm_rule_tuning.md). Deviation is used only to grade how bad a persistent alarm is: severity = 0.30 + 0.70 * clip((D - 8) / 22, 0, 1).
