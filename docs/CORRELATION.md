# Cross-domain correlation engine

**What it does:** puts machine-health evidence (sensor anomalies, failure-risk predictions) and security evidence (auth, config, OT, network, cloud events) on one timeline, links the pieces that plausibly belong together, and states a verdict – *operational issue*, *possible security incident* or *inconclusive* – together with the arithmetic behind it.

**What it does not do:** prove causation. A link means the signals are close in time, close in the plant/network topology and of kinds that are known to co-occur. Every report says so, offers the "coincidence" hypothesis whenever both domains are present, and never takes containment actions automatically.

Code: `correlation/engine.py` (pure functions, unit-tested), `services/evidence.py` (evidence construction), `services/incidents.py` (incident upsert).

## 1. Evidence nodes

| Kind | Domain | Built from | Severity (0..1) | Confidence |
|---|---|---|---|---|
| `sensor_anomaly` | operational | An *alarm episode* on one machine (readings persisted while the alarm rule was active, gaps ≤ 30 s merged). Only episodes with ≥ 8 readings scoring ≥ 0.8 count. | Deviation magnitude, not the model score (the one-class-SVM score saturates at 1.0 for any persistent fault): `0.30 + 0.70·clip((D − 8)/22, 0, 1)` where D is the largest \|robust z\| over the monitored features, median over the episode. Calibration: [anomaly_severity_calibration](../data/reports/anomaly_severity_calibration.md). | `min(0.95, 0.55 + 0.4·min(1, duration/30 s))` |
| `failure_risk` | operational | Failure-risk predictions in the `high` band | `0.5 + 0.4·peak risk` | 0.6 |
| `auth`, `config`, `ot`, `network`, `cloud` | security | Persisted security events with severity above `info`. Base events that triggered a rule alert are dropped (the alert represents them). **Near-duplicates are collapsed**: same asset + source + event type within 60 s become one burst node whose severity is `sev·(1 + 0.2·log2 n)` (capped at 1). | `info 0 / low .25 / medium .5 / high .75 / critical 1.0` | the detector's confidence |

Why duplicates are collapsed: nine identical low-severity probe events are one observation repeated, not nine independent pieces of evidence. Treated as independent they produced a "security score" of 0.99 for a trivial burst.

## 2. Pairwise link weight

For nodes *i, j*:

```
w(i,j) = temporal(Δt) × topology(asset_i, asset_j) × type_prior(kind_i, kind_j) × √(conf_i · conf_j) × order_bonus
temporal(Δt) = exp(−|Δt| / 90 s)
topology(a,b) = exp(−d(a,b) / 3)            d = weighted shortest-path distance in the asset graph
order_bonus   = 1.1 if a security signal PRECEDES an operational one (plausible precursor ordering), else 1.0
```

Edge costs in the asset graph: `controls`, `network`, `engineering_access`, `streams_to`, `replicates_via` = 1.0; `coolant_supply`, `air_supply`, `material_flow` = 1.5. Edges with `w ≥ 0.12` are kept; **connected components are candidate incidents**. A component is *actionable* if it contains a sensor anomaly or a security node of severity ≥ 0.5.

`type_prior` encodes domain knowledge (how plausible is a mechanism linking two kinds of evidence). Selected values: sensor anomaly ↔ failure risk 0.95; config change ↔ sensor anomaly 0.90; OT write ↔ sensor anomaly 0.90; network ↔ sensor anomaly 0.50; auth ↔ sensor anomaly 0.45; cloud ↔ sensor anomaly 0.25; config ↔ OT 0.90; auth ↔ config 0.80; same-kind pairs 0.7–0.8; unlisted pairs 0.3. The full table is `PRIORS` in the code and is served by `GET /api/intelligence/methodology`. These priors are expert judgement, not learned from data – an explicit limitation.

## 3. Scores of a cluster

```
operational = noisyOR(severity·confidence of operational nodes) × (0.85 + 0.15·history)      history = 1/(1 + 0.2·earlier alarm episodes on the asset in the previous 30 min)
security    = noisyOR(severity·confidence of security nodes)
link        = weight of the strongest operational↔security edge (0 if none)
risk        = 100 × min(1, noisyOR(operational, security) × (1 + 0.25·link)) × (0.85 + 0.03·asset criticality)
severity    = critical ≥ 75, high ≥ 55, medium ≥ 35, else low
```

`noisyOR(x₁…xₙ) = 1 − Π(1 − xᵢ)`. The history discount makes assets that alarm repeatedly slightly less alarming (flapping).

For an *inconclusive* verdict the two domains are **not compounded**: risk uses `max(operational, security)` with no link synergy, and the weak/mixed case (R5) is capped at 54 so it can never present as *high* or *critical*.

## 4. Verdict rules (first match wins)

| Rule | Condition | Verdict |
|---|---|---|
| R1 | operational ≥ 0.45 **and** security ≥ 0.45 **and** link ≥ 0.25 | possible security incident |
| R2 | security ≥ 0.55 and operational < 0.30 | possible security incident (no machine impact observed) |
| R3 | operational ≥ 0.45 and security < 0.30 | operational issue |
| R4 | operational ≥ 0.45 and security ≥ 0.45 but link < 0.25 | inconclusive – possibly two independent problems |
| R5 | anything else | inconclusive – evidence weak or mixed |

**Corroboration rule (security evidence).** If every security node in a cluster comes from a statistical detector (detector name `model:…`) and none of them is strong on its own (impact < 0.60 = severity × confidence), the security score is capped at 0.54 – just under the R2 threshold. A rule hit (`rule:…`), several independent signals, or one strong model signal lift the cap. Reason: on a healthy simulated fleet two weak flags from the authentication model (about 0.9 % false-positive rate per event, measured) opened a "possible security incident" at risk 55; the events remain visible in the security console, they just no longer create an incident on their own.

**Which clusters become incidents.** Any non-inconclusive verdict does. An *inconclusive* cluster does only if it spans both domains (two things that might be related), or belongs to a simulation scenario run; a lone weak signal in one domain is an alert/notification, not an incident.

`verdict_strength` is a heuristic evidence strength, **not a calibrated probability**, and is labelled that way everywhere.

## 5. The narrative

For every cluster the engine produces: a plain-language summary; **hypotheses** (each with a plausibility band, supporting evidence and evidence against; whenever both domains are present the alternative "independent events that happen to coincide" is always included); **recommended safe actions** (verification steps; containment is *never automatic*); and **caveats** (correlation ≠ causation, simulated environment, limits of the priors). A telemetry context table compares the machine's mean sensor values in the 120 s before the first evidence with the period since.

### Incident lifecycle: re-assessment and verdicts that do not downgrade

The engine re-runs over a sliding 5-minute window, so an open incident is re-assessed as evidence arrives and ages. If the new reading is at least as strong as the stored verdict (strength order: *inconclusive* < *operational issue* < *possible security incident*), it replaces the old one and risk can go up or down. If it is **weaker**, the incident keeps its verdict, risk and evidence report and stores the newer reading next to it as `report.latest_assessment` with an explanatory note. Reason: evidence ageing out of a window (a PLC change seen at minute 1 has left the window at minute 6) says nothing about whether the suspected intrusion or fault has ended, and measured behaviour before this rule was a security incident silently turning into an "operational issue" a few minutes later. Only an analyst downgrades or closes an incident (status → resolved / false positive). Every window's result is also kept in `correlation_results` for audit.

An *inconclusive* verdict from rule R4 (both domains strongly present, no link) can still carry a high or critical risk: it means "two serious problems that do not look related", not "nothing to see". Only the weak/mixed case R5 is capped at 54.

## 6. Known limitations

* Priors and thresholds are hand-set and calibrated only against the project's own simulated scenarios (see [TESTING.md](TESTING.md)); they have never been evaluated on real plant data.
* The temporal scale (90 s) and the 5-minute evidence window are tuned for the accelerated demo clock; a real deployment needs its own scales.
* Topology is a static asset graph; it does not model dynamic network paths.
* Several scenarios running at the same time share evidence: the platform attributes an incident to one `scenario_id`, so with overlapping runs an incident can be tagged with another run's id, and the Simulation Lab can show a run as 'no incident' although its events are linked to an incident of an overlapping run. The scenario matrix therefore runs one scenario at a time on freshly reset data.
* The engine reasons about assets that exist in the graph; events about unknown entities cannot be placed in the topology and form their own clusters.
