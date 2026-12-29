# RUL estimation – evaluation (`rul_estimator`)

Dataset: NASA C-MAPSS FD001 (version `4810917da86b`). Selected family: **xgboost**.

## Cross-validation (5-fold GroupKFold by engine, all cycles, clipped RUL)

| Model | CV RMSE | CV MAE |
|---|---|---|
| ridge | 17.13 | 13.29 |
| random_forest | 13.58 | 9.29 |
| gradient_boosting | 12.88 | 8.85 |
| xgboost | 12.66 | 8.63 |

## Official test set (100 engines, last observed cycle) – evaluated once

| Model | RMSE | RMSE vs clipped truth | MAE | NASA score (lower=better) | R² |
|---|---|---|---|---|---|
| ridge | 18.31 | 17.21 | 15.22 | 536 | 0.806 |
| random_forest | 14.19 | 13.07 | 10.59 | 283 | 0.883 |
| gradient_boosting | 14.50 | 13.35 | 10.64 | 307 | 0.878 |
| xgboost | 14.50 | 13.32 | 10.87 | 299 | 0.878 |

## Uncertainty

Method: Mondrian split-conformal (absolute residual) per predicted-RUL bin. Nominal coverage 80%; **empirical test coverage 79.0%**, mean interval width 30.3 cycles.
Half-widths per predicted-RUL bin [30.0, 70.0, 110.0]: [6.2, 14.4, 26.0, 9.6].

## Deep learning

Not evaluated in this release: the rolling-window feature models are the reference; a recurrent network is listed under future work. No LSTM claim is made.

## Caveats

Simulated turbofan data, single operating condition and fault mode (FD001). Intervals are calibrated on 20 engines only; coverage on the test set is reported above and may deviate from nominal.
