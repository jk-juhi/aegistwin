# Security

AEGISTWIN is a *defensive* demonstration platform. This document describes how the application itself is secured, what the product will and will not do, and the known gaps. Nothing here has been independently audited or penetration-tested.

## Product boundaries (what it never does)

* It does not scan, probe, exploit or send traffic to any host. Attack scenarios are scripted *events* injected into AEGISTWIN's own simulator; "attacker" addresses are RFC 5737 documentation ranges.
* It does not control machines or block traffic. "Containment" actions in an incident are **simulated records** (written to the incident timeline and the audit log) and say so on screen. The correlation engine never triggers an action by itself.
* The AI analyst is read-only: its tools can look data up; none can change state, launch scenarios or call out.

## Authentication and sessions

* Passwords: bcrypt (12 rounds; inputs are truncated to bcrypt's 72-byte limit), policy ≥ minimum length with letters and digits and a small denylist (`core/security.py`). A constant-time dummy hash equalises timing for unknown e-mail addresses (no account enumeration by timing); login errors are generic.
* Account lockout: 5 failed logins lock the account for 5 minutes (HTTP 423; counters and `locked_until` are stored on the user row), on top of the per-IP rate limit.
* Sessions: 256-bit random opaque token → only its SHA-256 hash is stored (`sessions.token_hash`); 12-hour lifetime; revocable (logout revokes server-side). Cookie `aegis_session`: `HttpOnly`, `SameSite=Lax`, `Secure` in production, path `/`.
* Password reset: single-use, expiring token, stored hashed; the response never reveals whether an address exists. Without SMTP configured the link is written to the server log (development only).
* WebSocket: a single-use, 120-second token from `POST /api/auth/ws-token`; in production the `Origin` must be a configured origin or the page's own origin (same host as the `Host` header).
* Registration creates a `viewer` (least privilege). Roles are changed only by an administrator and the change is audited.
* The **guest demo** account (`demo@aegistwin.dev`, role analyst) can only be entered through `POST /api/auth/demo`; password login for it is refused. All guests share this one account, so guest sessions are **not private** and profile/password changes are disabled for it. Disable with `AEGIS_DEMO_ENABLED=false`.

## Authorisation

Server-side permission checks on every route (`api/deps.py::require`), one source of truth in `core/permissions.py`:

| Role | Permissions |
|---|---|
| viewer | `read:ops`, `read:incident_summary` |
| engineer | viewer + `read:incidents`, `write:maintenance`, `simulate:operational`, `read:models` |
| analyst | `read:ops`, `read:incident_summary`, `read:incidents`, `read:security`, `write:incidents`, `simulate:operational`, `simulate:security`, `read:models` |
| admin | everything, plus `admin:models`, `admin:users`, `read:audit`, `read:analytics_admin` |

The UI hides what a role cannot use, but the API is what enforces it; denials are audited. WebSocket frames are filtered per client permission. The assistant's tools and its retrieval index apply the same permissions (a viewer cannot retrieve incident detail or security rules through the assistant).

## Web security

* **CSRF:** every state-changing `/api` request must carry `X-Requested-With: aegistwin`; a cross-site form or `no-cors` fetch cannot set it. Combined with `SameSite=Lax` cookies and a restrictive CORS allow-list.
* **Headers:** API responses carry `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`, a `default-src 'none'` CSP, and HSTS in production. The reverse proxy adds a CSP for the web app (see `infra/caddy/Caddyfile`; it currently allows inline scripts/styles because Next.js emits them – tightening to nonces is future work).
* **Input validation:** Pydantic models with length bounds on all bodies; parameterised SQL through SQLAlchemy; Markdown from the backend is rendered without raw HTML.
* **Rate limiting** (sliding window, per client IP unless noted): login 30/10 min, registration 10/h, guest-demo launch 40/h, password-reset requests 8/h and attempts 20/h, assistant chat 20/5 min per user+IP, contact and feedback forms. **Limitation:** the limiter is in-process; with several API replicas each keeps its own counters (move to Redis or the edge for that).
* **Metrics:** `/metrics` is refused unless the caller is on localhost or sends `Authorization: Bearer $AEGIS_METRICS_TOKEN`; the proxy additionally answers 404 for `/metrics`.

## Production hardening

* The API refuses to start with `AEGIS_ENV=production` unless cookies are `Secure`, the bootstrap administrator password is ≥ 12 characters and not a placeholder, and CORS origins are HTTPS.
* Containers run as non-root, with a read-only root filesystem, `no-new-privileges` and all capabilities dropped; only the proxy publishes ports; PostgreSQL is reachable only on the internal network.
* Secrets live in `.env` (never committed; `.env.example` has no real values). CI uses throw-away random secrets. `.gitignore` excludes keys and env files.
* Audit log (`audit_logs`): logins (success/failure/blocked while locked), permission denials, password changes and resets, profile updates, user/role changes, model promotion/rollback/retrain/gate overrides, incident status/comment/containment actions, assistant queries (mode, tools, first 200 characters of the question).

## AI analyst privacy

Without an `AEGIS_ANTHROPIC_API_KEY` the assistant runs fully locally (rules-based, no external calls). With a key, each question **and the tool results needed to answer it** (asset states, incident text the caller may read) are sent to Anthropic's API; the response carries a `privacy` notice and the UI shows it. The data is simulated in this product, but an operator deploying it against real data must decide whether that is acceptable. Anthropic's safety classifiers can occasionally refuse benign security questions; the assistant then falls back to rules mode and says so. Organisations doing legitimate security work who hit such false positives can apply to Anthropic's Cyber Verification Program. Token use is capped per process per day (`AEGIS_ASSISTANT_DAILY_TOKEN_BUDGET`).

## Known gaps and honest caveats

* No external security audit, no penetration test, no formal threat model beyond this document.
* No MFA / SSO.
* Rate limiting and the assistant token budget are per process (see above).
* The CSP for the web app allows `'unsafe-inline'` scripts and styles.
* The audit log is a database table, not tamper-evident storage.
* Dependency vulnerability scanning is not part of CI yet (`npm audit` / `pip-audit` are listed in [FUTURE.md](FUTURE.md)).

## Reporting

This is a demonstration project without a security contact. If you find a vulnerability, open an issue on the repository where you found it.
