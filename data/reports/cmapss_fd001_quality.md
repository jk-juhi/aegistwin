# Data quality report – cmapss_fd001 (version `4810917da86b`)

Generated: 2026-12-29T15:14:06+00:00

**Source:** NASA Prognostics Center of Excellence – C-MAPSS turbofan engine degradation simulation, FD001 (Saxena, Goebel, Simon, Eklund; PHM08). data.nasa.gov/dataset/cmapss-jet-engine-simulated-data  
**Licence:** Publicly listed by NASA PCoE; the catalogue page states 'License not specified'. Used for research/demonstration with attribution; raw files are NOT redistributed in this repository (downloaded by the ingest script).

## Notes / caveats

- Simulated run-to-failure data (single operating condition, single fault mode in FD001). Not field data.
- RUL target is piece-wise linear: clipped at 125 cycles (standard practice; early life shows no measurable degradation).
- Held-out evaluation uses the official test set (last observed cycle per engine vs. RUL_FD001.txt). Model selection uses GroupKFold by engine on the training set.
- Constant channels dropped from modelling: op3, s1, s5, s10, s16, s18, s19.

## Summary

- **train_rows:** 20631
- **test_rows:** 13096
- **engines_train:** 100
- **engines_test:** 100
- **train_cycles_min/median/max:** 128/199/362
- **informative_sensors:** 15

## Validation checks

| Check | Result | Detail |
|---|---|---|
| no missing values | PASS |  |
| 100 train engines | PASS | 100 |
| 100 test engines | PASS | 100 |
| RUL file aligns with test engines | PASS |  |
| cycles contiguous and start at 1 | PASS |  |
| constant channels detected (informational) | PASS | op3, s1, s5, s10, s16, s18, s19 |

## Outlier analysis (reported, not removed)

| Column | IQR outliers | % | |z|>4 |
|---|---|---|---|
| s2 | 128 | 0.62 | 0 |
| s3 | 165 | 0.8 | 1 |
| s4 | 120 | 0.582 | 0 |
| s6 | 406 | 1.968 | 406 |
| s7 | 110 | 0.533 | 0 |
| s8 | 320 | 1.551 | 6 |
| s9 | 1686 | 8.172 | 223 |
| s11 | 167 | 0.809 | 0 |
| s12 | 146 | 0.708 | 0 |
| s13 | 161 | 0.78 | 7 |
| s14 | 1543 | 7.479 | 207 |
| s15 | 120 | 0.582 | 0 |
| s17 | 81 | 0.393 | 1 |
| s20 | 117 | 0.567 | 0 |
| s21 | 136 | 0.659 | 0 |

## Column profile

| Column | dtype | missing | unique | min | max | mean |
|---|---|---|---|---|---|---|
| cycle | int64 | 0 | 362 | 1.0 | 362.0 | 108.80786 |
| op1 | float64 | 0 | 158 | -0.0087 | 0.0087 | -1e-05 |
| op2 | float64 | 0 | 13 | -0.0006 | 0.0006 | 0.0 |
| op3 | float64 | 0 | 1 | 100.0 | 100.0 | 100.0 |
| s2 | float64 | 0 | 310 | 641.21 | 644.53 | 642.68093 |
| s3 | float64 | 0 | 3012 | 1571.04 | 1616.91 | 1590.52312 |
| s4 | float64 | 0 | 4051 | 1382.25 | 1441.49 | 1408.93378 |
| s6 | float64 | 0 | 2 | 21.6 | 21.61 | 21.6098 |
| s7 | float64 | 0 | 513 | 549.85 | 556.06 | 553.36771 |
| s8 | float64 | 0 | 53 | 2387.9 | 2388.56 | 2388.09665 |
| s9 | float64 | 0 | 6403 | 9021.73 | 9244.59 | 9065.24294 |
| s11 | float64 | 0 | 159 | 46.85 | 48.53 | 47.54117 |
| s12 | float64 | 0 | 427 | 518.69 | 523.38 | 521.41347 |
| s13 | float64 | 0 | 56 | 2387.88 | 2388.56 | 2388.09615 |
| s14 | float64 | 0 | 6078 | 8099.94 | 8293.72 | 8143.75272 |
| s15 | float64 | 0 | 1918 | 8.3249 | 8.5848 | 8.44215 |
| s17 | int64 | 0 | 13 | 388.0 | 400.0 | 393.21065 |
| s20 | float64 | 0 | 120 | 38.14 | 39.43 | 38.81627 |
| s21 | float64 | 0 | 4745 | 22.8942 | 23.6184 | 23.28971 |
| rul | int64 | 0 | 362 | 0.0 | 361.0 | 107.80786 |
| rul_clipped | int64 | 0 | 126 | 0.0 | 125.0 | 86.82929 |
