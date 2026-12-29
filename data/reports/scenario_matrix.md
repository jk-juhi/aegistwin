# Scenario matrix – end-to-end verification (SIMULATED scenarios)

Run: 2026-12-29 on a development machine with `scripts/scenario_matrix.sh`. For **each** scenario the script truncates all runtime tables, restarts the API (so no state leaks between runs), logs in as the guest demo analyst, runs `scripts/smoke_e2e.py` (health, auth/RBAC, live data, ML inference, scenario launch, detection → correlation → incident, report checks) and records the result. The full log is `.run/scenario_matrix.log` (not committed).

| Scenario | Target | Expected verdict | Observed verdict | Risk / severity | Operational · Security · Link | Checks passed / failed |
|---|---|---|---|---|---|---|
| `bearing_degradation` | CNC-02 | operational_issue | **operational_issue** ✓ | 82.1 / critical | 0.788 · 0.125 · 0.158 | 26 / 0 |
| `cooling_failure` | OVEN-01 | operational_issue | **operational_issue** ✓ | 89.3 / critical | 0.95 · 0.0 · 0.0 | 26 / 0 |
| `pressure_leak` | COMP-01 | operational_issue | **operational_issue** ✓ | 80.2 / critical | 0.826 · 0.0 · 0.0 | 26 / 0 |
| `unauthorized_plc_change` | CNC-01 | possible_security_incident | **possible_security_incident** ✓ | 97.0 / critical | 0.592 · 0.999 · 0.596 | 26 / 0 |
| `credential_bruteforce` | CNC-01 | possible_security_incident | **possible_security_incident** ✓ | 96.9 / critical | 0.0 · 0.998 · 0.0 | 26 / 0 |
| `cloud_exfiltration` | CNC-01 | possible_security_incident | **possible_security_incident** ✓ | 96.3 / critical | 0.0 · 0.993 · 0.0 | 26 / 0 |
| `coincidental_noise` | CONV-02 | inconclusive | **inconclusive** ✓ | 28.3 / low | 0.301 · 0.0 · 0.0 | 26 / 0 |

## How to read this

* The scenarios, their expected verdicts and the simulator's fault physics were all written by the same authors; this matrix verifies that the *pipeline* (simulation → detection → correlation → explanation → API) behaves as designed and does not fragment or mis-label evidence. It is **not** a measure of accuracy on real plants.
* Each scenario produced exactly one consolidated incident (the smoke test checks this).
* `coincidental_noise` is the negative control: a mild sensor drift plus two unrelated low-severity events must NOT be presented as a confident conclusion – the engine returns *inconclusive* with a low risk.
* History of this matrix (kept for honesty): the first isolated runs exposed (1) background false alarms right after machines restarted, (2) a benign administrator login pattern that tripped the lateral-movement rule, (3) lateral-movement alerts anchored to a user name instead of an asset (so one attack produced two incidents), (4) severity saturation that rated the negative control *critical 87/100*. All four were fixed and are covered by regression tests or by this matrix.


> Note (2026-12-29): this matrix was produced before three late correlation changes (sticky verdicts on open incidents, a corroboration rule for model-only security evidence, and incident gating for lone weak signals). `credential_bruteforce` and `cloud_exfiltration` were re-run afterwards on reset data (26/26 each); the full matrix was not repeated.
