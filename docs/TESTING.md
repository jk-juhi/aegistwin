# Testing

What exists, what it proves, and what it does not. Every command below was run during development unless marked *(not run here)*.

## Backend (pytest) – `backend/tests/`

```
cd backend && uv run pytest -q          # or: python -I -m pytest backend/tests  from outside the repo
uv run ruff check src tests              # lint (rules: E, F, I, UP, B, RUF – see pyproject.toml)
```

| File | Covers |
|---|---|
| `test_correlation.py` | Verdict logic on canonical situations: operational-only with unrelated noise, cross-domain PLC change → machine anomaly, security-only brute force, weak unrelated signals stay *inconclusive*, distant-in-time evidence does not link, topology weighting, history discount, determinism; **calibration regressions**: R5 is never high/critical, unlinked domains do not compound risk, repeated events collapse into one burst. |
| `test_rules.py` | Scripted lateral movement fires; an administrator touching several hosts over minutes does not; brute force fires R-AUTH-001/002; **60 simulated days of benign logins trigger no auth rule** (regression for a measured false positive). |
| `test_ws_origin.py` | The WebSocket origin guard: no header, configured origin, same origin (also when the public hostname changes), cross-site / look-alike / malformed / `null` origins rejected. |
| `test_api.py` | **32 API tests against the real app and a real PostgreSQL database** (`aegistwin_test`, simulation off, Alembic migrations applied first): health/readiness, security headers, login/logout/registration, weak-password and duplicate rejection, identical responses for wrong password and unknown user, reserved-domain admin login (regression), account lockout (5 failures → 423), per-IP rate limit, CSRF header, guest demo (analyst, cannot administer, not usable via the login form), forgot-password without account enumeration, password change revoking other sessions, session cookie flags, hashed session storage, the role matrix over privileged routes (viewer / engineer / analyst / admin), admin-only role changes that are audited, deactivation, maintenance work orders, the incident workflow (status, comment, report export, simulated containment requires acknowledgement), model-governance guard rails (non-admins refused, unknown version 404), what-if input validation, contact/feedback/usage endpoints. The fixtures refuse to run unless the database name ends in `_test`. |
| `test_assistant_llm.py` | The Claude tool loop against a scripted fake client (request shape, echoed assistant content, one user message with all tool results, error results, refusal / schema-failure fallback, no-key and budget exhaustion never call the API, runaway tool use ends with `tool_choice: none`, max-tokens partial answers), SDK error mapping, tool visibility vs the permission matrix, argument validation, result size cap, citation stripping, permission-filtered retrieval, entity extraction. |

Last full run: **70 passed** (38 unit + 32 API). `ruff check src tests` clean.

**Not covered by automated tests:** the LLM path against the live API (no key in the development environment – only the scripted fake is tested); promoting/retraining models through the API (it would modify the model registry on disk – only the guard rails are tested); the engine's live loop (covered by the smoke test below); load testing.

## End-to-end smoke test – `scripts/smoke_e2e.py`

Runs against any running deployment (`python scripts/smoke_e2e.py https://host [--scenario K] [--asset ID] [--insecure]`): health and readiness; unauthenticated access rejected; public transparency payload; registration → viewer role; RBAC denials for a viewer; guest demo login; live data, ML inference and what-if endpoints; launches a scenario as the demo analyst and waits for detection → correlation → incident; checks the verdict against the scenario's expected verdict, that evidence was consolidated into **one** incident, report structure (hypotheses, safe actions, correlation-≠-causation caveat), graph/evidence consistency and the Markdown export. 26 checks.

## Scenario matrix – `scripts/scenario_matrix.sh`

Repeats the smoke test for all 7 scenarios with a clean slate each time (truncate runtime tables, restart the API). Result of the full run: **7/7 scenarios, 26/26 checks each** – see `data/reports/scenario_matrix.md`. Takes about 25 minutes. That run predates three late correlation changes (open incidents never downgrade; weak model-only security evidence cannot open an incident; lone single-domain weak signals are alerts, not incidents). After those changes only `credential_bruteforce` and `cloud_exfiltration` were re-run (each on freshly reset data: 26/26) plus the PLC-change scenario through the browser suite; **the full matrix was not repeated**. Running scenarios back to back *without* resetting the data makes the later one merge into the earlier open incident and the smoke test then reports 'no incident created' – an isolation artefact, which is why the matrix script resets between scenarios.

## Measurements (not pass/fail tests)

* `scripts/tune_alarm_rule.py` – false-alarm episodes per machine-hour and detection delay for candidate alarm rules (`data/reports/alarm_rule_tuning.md`).
* `scripts/calibrate_anomaly_severity.py` – deviation magnitude of injected faults vs healthy false alarms (`data/reports/anomaly_severity_calibration.md`).
* `scripts/measure_false_alarms.py` – counts alarm episodes, risk alerts and incidents on the *live* healthy fleet from the database (refuses to report if a scenario ran in the window).

## Frontend

```
cd frontend
npx tsc --noEmit        # strict type check
npm test                # vitest unit tests (formatting helpers, API client: CSRF header, error mapping, query building)
npm run build           # production build
npm run e2e             # Playwright browser tests against a running stack (E2E_BASE_URL, default http://localhost:3000)
```

Last run: 74 tests, all passing, against the production build (standalone server) and a sandbox backend. The Playwright suite (`frontend/e2e/`) does not start servers; it targets a running stack. `auth.setup.ts` creates one guest session that the app and scenario suites reuse (the guest-demo endpoint is rate limited to 40 launches per hour per IP).

| Spec | Covers |
|---|---|
| `public.spec.ts` (desktop + mobile) | landing headline and both calls to action, all 11 public routes render with one `h1`, no horizontal overflow and no failed API calls, "simulated" is stated, friendly 404, contact form validation + submit |
| `auth.spec.ts` | anonymous redirect to login, guest demo, wrong password, a new account is a viewer (no security console, no admin tabs), sign-out, weak-password rejection |
| `app.spec.ts` | every `/app/*` route renders without page errors, 5xx responses or console errors; fleet visible and live; machine search; what-if prediction; AI analyst answers with sources and states its mode; guided tour; feedback dialog; the guest cannot reach administration |
| `scenario.spec.ts` | the headline flow: launch "Unauthorised PLC change" → wait for the correlation engine → open the incident → verdict *possible security incident*, competing hypotheses incl. coincidence, correlation-≠-causation caveat |

Playwright needs a Chromium and its system libraries. On a machine without root, `npx playwright install chromium` downloads the browser and the three missing shared libraries (`libnspr4`, `libnss3`, `libasound2`) can be unpacked locally with `apt-get download … && dpkg -x …` into `~/.local/opt/chromelibs/root`; `frontend/scripts/shot.mjs` (screenshot + console-error probe) and the Playwright config pick that directory up automatically.

## CI – `.github/workflows/ci.yml` *(not run here – there is no GitHub access in the development environment)*

Backend lint + migration + pytest against a PostgreSQL service; frontend typecheck + vitest + build; Docker image builds; a compose-stack end-to-end smoke test. The workflow files are valid YAML and use only documented actions, but **they have not been executed**; expect to fix small issues on the first run.

## Honest summary

The tests establish that the pipeline behaves as designed on simulated scenarios and that known failure modes found during development (false alarms on healthy machines, benign-traffic rule triggers, severity saturation, evidence fragmentation) stay fixed. They do not establish detection accuracy on real plants, and the LLM integration has not been exercised against the live API.
