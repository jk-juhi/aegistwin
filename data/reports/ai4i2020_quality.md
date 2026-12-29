# Data quality report – ai4i2020 (version `e67c53df06cf`)

Generated: 2026-12-29T15:14:06+00:00

**Source:** UCI ML Repository #601 – AI4I 2020 Predictive Maintenance Dataset (Matzka, 2020), DOI 10.24432/C5HS5C  
**Licence:** CC BY 4.0

## Notes / caveats

- The dataset is SYNTHETIC (published as such by its author) and failure labels follow explicit threshold rules (tool wear, heat dissipation, power, overstrain, random). High scores therefore partly reflect rule recovery and must not be read as field accuracy.
- Failure-mode columns (TWF/HDF/PWF/OSF/RNF) are LABEL-DERIVED and excluded from model features to avoid target leakage.
- Outliers are reported but kept: extreme torque/wear values are exactly the failure signal.
- Missing-value strategy: none present; training pipeline still applies median imputation fitted on the training split.

## Summary

- **raw_rows:** 10000
- **rows_after_cleaning:** 10000
- **duplicate_feature_rows_removed:** 0
- **train_rows:** 8000
- **test_rows:** 2000
- **split:** stratified 80/20, seed 42
- **failure_rate:** 3.3900%

## Validation checks

| Check | Result | Detail |
|---|---|---|
| expected columns present | PASS | 14 columns |
| no missing values | PASS | 0 missing cells |
| udi unique | PASS |  |
| type in {L,M,H} | PASS |  |
| air temperature physically plausible (280-320 K) | PASS |  |
| process temperature physically plausible (290-330 K) | PASS |  |
| rpm in 0-5000 | PASS |  |
| torque in 0-100 Nm | PASS |  |
| tool wear in 0-300 min | PASS |  |
| labels binary | PASS |  |
| machine_failure == any(failure mode) (informational) | PASS | 27 rows disagree; kept as published |

## Outlier analysis (reported, not removed)

| Column | IQR outliers | % | |z|>4 |
|---|---|---|---|
| air_temp_k | 0 | 0.0 | 0 |
| process_temp_k | 0 | 0.0 | 0 |
| rpm | 418 | 4.18 | 77 |
| torque_nm | 69 | 0.69 | 0 |
| tool_wear_min | 0 | 0.0 | 0 |
| power_w | 60 | 0.6 | 5 |

## Class balance

- machine_failure=0: 9661
- machine_failure=1: 339
- TWF=1: 46
- HDF=1: 115
- PWF=1: 95
- OSF=1: 98
- RNF=1: 19

## Column profile

| Column | dtype | missing | unique | min | max | mean |
|---|---|---|---|---|---|---|
| udi | int64 | 0 | 10000 | 1.0 | 10000.0 | 5000.5 |
| product_id | str | 0 | 10000 |  |  |  |
| type | str | 0 | 3 |  |  |  |
| air_temp_k | float64 | 0 | 93 | 295.3 | 304.5 | 300.00493 |
| process_temp_k | float64 | 0 | 82 | 305.7 | 313.8 | 310.00556 |
| rpm | int64 | 0 | 941 | 1168.0 | 2886.0 | 1538.7761 |
| torque_nm | float64 | 0 | 577 | 3.8 | 76.6 | 39.98691 |
| tool_wear_min | int64 | 0 | 246 | 0.0 | 253.0 | 107.951 |
| temp_diff_k | float64 | 0 | 83 | 7.599999999999966 | 12.100000000000023 | 10.00063 |
| power_w | float64 | 0 | 9118 | 1148.4406104462846 | 10469.923004765633 | 6279.74495 |
| wear_torque | float64 | 0 | 8563 | 0.0 | 16497.0 | 4314.66455 |
| type_L | float64 | 0 | 2 | 0.0 | 1.0 | 0.6 |
| type_M | float64 | 0 | 2 | 0.0 | 1.0 | 0.2997 |
| type_H | float64 | 0 | 2 | 0.0 | 1.0 | 0.1003 |
| machine_failure | int64 | 0 | 2 | 0.0 | 1.0 | 0.0339 |
| twf | int64 | 0 | 2 | 0.0 | 1.0 | 0.0046 |
| hdf | int64 | 0 | 2 | 0.0 | 1.0 | 0.0115 |
| pwf | int64 | 0 | 2 | 0.0 | 1.0 | 0.0095 |
| osf | int64 | 0 | 2 | 0.0 | 1.0 | 0.0098 |
| rnf | int64 | 0 | 2 | 0.0 | 1.0 | 0.0019 |
