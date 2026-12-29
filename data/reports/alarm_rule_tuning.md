# Alarm persistence rule – measured trade-off (`anomaly_detector` 20261229153501-sim11)

Healthy exposure: **193.9 machine-hours** of simulated healthy running time (seeds [41, 42, 43], first 20 s after each start-up excluded, as at runtime). Fault runs: 3 seeds × 12 injected faults (severity 0.2–1.0, never used for training or model selection). All SIMULATED.

| Rule (>= K of last N, score >= CUT) | False-alarm episodes | per machine-hour | mild detected (median delay s) | moderate detected (median delay s) | severe detected (median delay s) |
|---|---|---|---|---|---|
| K=3, N=5, CUT=0.5 | 690 | **3.558** | 15/15 (31) | 7/7 (14) | 14/14 (10) |
| K=5, N=8, CUT=0.5 | 162 | **0.835** | 15/15 (33) | 7/7 (15) | 14/14 (12) |
| K=8, N=12, CUT=0.5 | 45 | **0.232** | 15/15 (35) | 7/7 (18) | 14/14 (15) |
| K=10, N=15, CUT=0.5 | 33 | **0.170** | 15/15 (36) | 7/7 (21) | 14/14 (17) |
| K=12, N=20, CUT=0.5 | 30 | **0.155** | 15/15 (38) | 7/7 (23) | 14/14 (19) |
| K=5, N=8, CUT=0.8 | 80 | **0.412** | 15/15 (34) | 7/7 (17) | 14/14 (12) |
| K=8, N=12, CUT=0.65 | 35 | **0.180** | 15/15 (38) | 7/7 (20) | 14/14 (15) |
| K=8, N=12, CUT=0.8 | 18 | **0.093** | 15/15 (38) | 7/7 (21) | 14/14 (16) |
| K=10, N=15, CUT=0.65 | 24 | **0.124** | 15/15 (39) | 7/7 (22) | 14/14 (17) |
| K=10, N=15, CUT=0.8 | 12 | **0.062** | 15/15 (39) | 7/7 (23) | 14/14 (18) |
| K=12, N=20, CUT=0.65 | 24 | **0.124** | 15/15 (40) | 7/7 (24) | 14/14 (19) |
| K=12, N=20, CUT=0.8 | 11 | **0.057** | 15/15 (41) | 7/7 (25) | 14/14 (20) |

Episodes are alarm starts of the runtime state machine (alarm ends when none of the last N decisions is anomalous). Small counts are noisy: treat rates as order-of-magnitude.
