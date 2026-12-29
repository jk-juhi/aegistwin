# Data quality report – kddcup99 (version `c78f951627fd`)

Generated: 2026-12-29T15:14:20+00:00

**Source:** UCI ML Repository #130 – KDD Cup 1999 Data (Stolfo et al., 1999), DOI 10.24432/C51C7N; 10 % subset (figshare mirror used by scikit-learn)  
**Licence:** CC BY 4.0

## Notes / caveats

- 1998 DARPA/MIT Lincoln Lab simulated network traffic: a standard benchmark, but old and known to be unrepresentative of modern traffic. Scores indicate benchmark performance only.
- 348435 duplicate records (70.5% of the raw 10 % file) removed BEFORE the train/test split; naive random splits of the raw file leak duplicates and inflate results.
- u2r and r2l are extremely rare; per-class metrics are reported separately and treated with caution.
- In AEGISTWIN, held-out KDD test records are replayed as 'network connection events' attached to SIMULATED assets and labelled as dataset-derived.

## Summary

- **raw_rows:** 494021
- **rows_after_dedup:** 145586
- **duplicates_removed:** 348435
- **train_rows:** 116468
- **test_rows:** 29118
- **split:** stratified 80/20 by category, seed 42

## Validation checks

| Check | Result | Detail |
|---|---|---|
| 41 feature columns + label | PASS | shape=(494021, 43) |
| no missing values | PASS |  |
| all labels map to a category | PASS | unmapped: [] |
| rates within [0,1] | PASS |  |

## Outlier analysis (reported, not removed)

| Column | IQR outliers | % | |z|>4 |
|---|---|---|---|
| duration | 10611 | 7.288 | 1193 |
| src_bytes | 13412 | 9.212 | 1 |
| dst_bytes | 19789 | 13.593 | 102 |
| count | 1034 | 0.71 | 804 |
| srv_count | 6638 | 4.56 | 1254 |

## Class balance

- normal: 87832
- dos: 54572
- probe: 2131
- r2l: 999
- u2r: 52

## Column profile

| Column | dtype | missing | unique | min | max | mean |
|---|---|---|---|---|---|---|
| duration | int64 | 0 | 2495 | 0.0 | 58329.0 | 132.02518 |
| src_bytes | int64 | 0 | 3300 | 0.0 | 693375640.0 | 7995.69963 |
| dst_bytes | int64 | 0 | 10725 | 0.0 | 5155468.0 | 2859.78002 |
| land | int64 | 0 | 2 | 0.0 | 1.0 | 0.00014 |
| wrong_fragment | int64 | 0 | 3 | 0.0 | 3.0 | 0.0202 |
| urgent | int64 | 0 | 4 | 0.0 | 3.0 | 5e-05 |
| hot | int64 | 0 | 22 | 0.0 | 30.0 | 0.10017 |
| num_failed_logins | int64 | 0 | 6 | 0.0 | 5.0 | 0.00052 |
| logged_in | int64 | 0 | 2 | 0.0 | 1.0 | 0.49149 |
| num_compromised | int64 | 0 | 23 | 0.0 | 884.0 | 0.02618 |
| root_shell | int64 | 0 | 2 | 0.0 | 1.0 | 0.00038 |
| su_attempted | int64 | 0 | 3 | 0.0 | 2.0 | 0.00012 |
