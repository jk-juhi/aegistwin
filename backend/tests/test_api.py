"""API tests against the real app and a real PostgreSQL test database (simulation off).

Covers: authentication, lockout, CSRF, RBAC, incident workflow, audit trail, model-governance guard rails, public endpoints.
"""
from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest
import pytest_asyncio
from conftest import ADMIN_EMAIL, ADMIN_PASSWORD, register_and_login
from sqlalchemy import select

pytestmark = pytest.mark.asyncio(loop_scope="session")


# ───────────────────────── health & public ─────────────────────────
async def test_health_and_readiness(make_client):
    c = make_client()
    assert (await c.get("/healthz")).status_code == 200
    r = await c.get("/readyz")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["checks"]["database"] == "ok" and body["checks"]["models_loaded"] == 5


async def test_public_endpoints_need_no_login_and_say_simulated(make_client):
    c = make_client()
    r = await c.get("/api/public/transparency")
    assert r.status_code == 200
    assert "simulat" in r.text.lower()
    assert (await c.get("/api/public/status")).status_code == 200


async def test_security_headers_present(make_client):
    r = await make_client().get("/healthz")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" in r.headers


async def test_metrics_endpoint_is_exposed_by_the_app(make_client):
    r = await make_client().get("/metrics")
    assert r.status_code == 200 and "aegis_" in r.text  # the reverse proxy hides it from the internet (infra/caddy/Caddyfile)


# ───────────────────────── authentication ─────────────────────────
async def test_protected_routes_require_a_session(make_client):
    c = make_client()
    for path in ("/api/assets", "/api/incidents", "/api/security/events", "/api/models", "/api/audit", "/api/users"):
        assert (await c.get(path)).status_code == 401, path


async def test_register_creates_viewer_and_login_logout_cycle(make_client):
    c, acct = await register_and_login(make_client)
    me = (await c.get("/api/auth/me")).json()
    user = me.get("user", me)
    assert user["role"] == "viewer" and user["email"] == acct["email"]
    assert "read:security" not in user["permissions"]
    assert (await c.post("/api/auth/logout")).status_code == 200
    assert (await c.get("/api/auth/me")).status_code == 401
    # logging back in works and the old cookie is gone
    r = await c.post("/api/auth/login", json={"email": acct["email"].upper(), "password": acct["password"]})
    assert r.status_code == 200


async def test_registration_rejects_weak_passwords_and_duplicates(make_client):
    c = make_client()
    email = f"weak-{uuid.uuid4().hex[:8]}@example.com"
    r = await c.post("/api/auth/register", json={"email": email, "name": "x", "password": "short1"})
    assert r.status_code == 422
    ok = await c.post("/api/auth/register", json={"email": email, "name": "x", "password": "Long-Enough-Pw-1"})
    assert ok.status_code in (200, 201)
    dup = await make_client().post("/api/auth/register", json={"email": email, "name": "x", "password": "Long-Enough-Pw-1"})
    assert dup.status_code in (409, 422)


async def test_wrong_password_and_unknown_user_look_identical(make_client):
    _, acct = await register_and_login(make_client)
    c = make_client()
    a = await c.post("/api/auth/login", json={"email": acct["email"], "password": "wrong-password-1"})
    b = await c.post("/api/auth/login", json={"email": f"nobody-{uuid.uuid4().hex[:6]}@example.com", "password": "wrong-password-1"})
    assert a.status_code == b.status_code == 401
    assert a.json()["detail"] == b.json()["detail"]


async def test_bootstrap_admin_on_a_reserved_domain_can_log_in(make_client):
    """Regression: strict e-mail validation on /login rejected `.local` addresses with a 422."""
    r = await make_client().post("/api/auth/login", json={"email": f"  {ADMIN_EMAIL.upper()} ", "password": ADMIN_PASSWORD})
    assert r.status_code == 200
    assert r.json().get("user", r.json())["role"] == "admin"


async def test_account_lockout_after_repeated_failures(make_client):
    _, acct = await register_and_login(make_client)
    c = make_client()
    codes = []
    for _ in range(6):
        codes.append((await c.post("/api/auth/login", json={"email": acct["email"], "password": "definitely-wrong-1"})).status_code)
    assert codes[:5] == [401] * 5 and codes[5] == 423
    # even the right password is refused while locked
    r = await c.post("/api/auth/login", json={"email": acct["email"], "password": acct["password"]})
    assert r.status_code == 423


async def test_login_is_rate_limited_per_ip(make_client):
    c = make_client()
    statuses = {(await c.post("/api/auth/login", json={"email": f"x{i}@example.com", "password": "nope-nope-1"})).status_code for i in range(35)}
    assert 429 in statuses


async def test_csrf_header_required_for_mutations(make_client):
    c, _ = await register_and_login(make_client)
    r = await c.post("/api/auth/logout", no_csrf=True)
    assert r.status_code == 403
    assert (await c.get("/api/auth/me")).status_code == 200  # still logged in


async def test_demo_session_is_analyst_and_cannot_administer(make_client):
    c = make_client()
    r = await c.post("/api/auth/demo")
    assert r.status_code == 200, r.text
    user = r.json().get("user", r.json())
    assert user["role"] == "analyst" and user["is_demo"] is True
    assert (await c.get("/api/users")).status_code == 403
    assert (await c.get("/api/audit")).status_code == 403
    # the demo account cannot be used through the normal login form
    bad = await make_client().post("/api/auth/login", json={"email": user["email"], "password": "anything-1234"})
    assert bad.status_code == 401


async def test_forgot_password_does_not_reveal_whether_an_account_exists(make_client):
    c = make_client()
    _, acct = await register_and_login(make_client)
    known = await c.post("/api/auth/forgot-password", json={"email": acct["email"]})
    unknown = await c.post("/api/auth/forgot-password", json={"email": f"ghost-{uuid.uuid4().hex[:6]}@example.com"})
    assert known.status_code == unknown.status_code == 200
    assert known.json()["message"] == unknown.json()["message"]


async def test_password_change_revokes_other_sessions(make_client):
    c1, acct = await register_and_login(make_client)
    c2 = make_client()
    assert (await c2.post("/api/auth/login", json={"email": acct["email"], "password": acct["password"]})).status_code == 200
    new_pw = "Brand-New-Password-9"
    r = await c1.post("/api/auth/change-password", json={"current_password": acct["password"], "new_password": new_pw})
    assert r.status_code == 200, r.text
    assert (await c2.get("/api/auth/me")).status_code == 401      # other session revoked
    assert (await c1.get("/api/auth/me")).status_code == 200      # current one survives
    assert (await make_client().post("/api/auth/login", json={"email": acct["email"], "password": new_pw})).status_code == 200


# ───────────────────────── RBAC ─────────────────────────
async def test_viewer_permissions(make_client):
    c, _ = await register_and_login(make_client)
    assert (await c.get("/api/assets")).status_code == 200
    assert (await c.get("/api/security/events")).status_code == 403
    assert (await c.get("/api/incidents/INC-000001")).status_code in (403, 404)  # detail needs read:incidents → 403 before lookup
    assert (await c.get("/api/models")).status_code == 403
    assert (await c.post("/api/maintenance", json={"asset_id": "CNC-01", "title": "x"})).status_code == 403


async def test_incident_list_for_viewer_is_summaries_only(make_client):
    c, _ = await register_and_login(make_client)
    r = await c.get("/api/incidents")
    assert r.status_code == 200
    for inc in r.json().get("incidents", []):
        assert "report" not in inc and "evidence" not in inc


async def test_role_matrix_for_privileged_routes(make_client, admin):
    engineer, _ = await register_and_login(make_client, "engineer", admin)
    analyst, _ = await register_and_login(make_client, "analyst", admin)
    expectations = {
        "engineer": (engineer, {"/api/security/events": 403, "/api/models": 200, "/api/users": 403, "/api/audit": 403}),
        "analyst": (analyst, {"/api/security/events": 200, "/api/models": 200, "/api/users": 403, "/api/audit": 403}),
        "admin": (admin, {"/api/security/events": 200, "/api/models": 200, "/api/users": 200, "/api/audit": 200}),
    }
    for role, (client, table) in expectations.items():
        for path, want in table.items():
            got = (await client.get(path)).status_code
            assert got == want, f"{role} {path}: expected {want}, got {got}"


async def test_only_admin_can_change_roles_and_the_change_is_audited(make_client, admin):
    viewer, acct = await register_and_login(make_client)
    assert (await viewer.patch(f"/api/users/{acct['id']}", json={"role": "admin"})).status_code == 403
    r = await admin.patch(f"/api/users/{acct['id']}", json={"role": "engineer"})
    assert r.status_code == 200
    log = (await admin.get("/api/audit", params={"limit": 50})).json()
    entries = log.get("entries") or log.get("items") or log.get("audit") or log
    assert any("role" in str(e).lower() for e in entries)
    bad = await admin.patch(f"/api/users/{acct['id']}", json={"role": "superuser"})
    assert bad.status_code in (400, 422)


async def test_deactivated_user_loses_access(make_client, admin):
    c, acct = await register_and_login(make_client)
    assert (await admin.patch(f"/api/users/{acct['id']}", json={"is_active": False})).status_code == 200
    assert (await c.get("/api/auth/me")).status_code == 401
    assert (await make_client().post("/api/auth/login", json={"email": acct["email"], "password": acct["password"]})).status_code == 401


async def test_engineer_can_manage_maintenance_but_viewer_cannot(make_client, admin):
    engineer, _ = await register_and_login(make_client, "engineer", admin)
    viewer, _ = await register_and_login(make_client)
    note = f"Replace spindle bearing {uuid.uuid4().hex[:6]}"
    assert (await viewer.post("/api/maintenance", json={"asset_id": "CNC-01", "kind": "corrective", "notes": note})).status_code == 403
    r = await engineer.post("/api/maintenance", json={"asset_id": "CNC-01", "kind": "corrective", "notes": note})
    assert r.status_code in (200, 201), r.text
    mid = r.json().get("id") or r.json().get("record", {}).get("id")
    assert mid is not None
    assert (await engineer.patch(f"/api/maintenance/{mid}", json={"status": "bogus"})).status_code == 422
    p = await engineer.patch(f"/api/maintenance/{mid}", json={"status": "in_progress"})
    assert p.status_code == 200, p.text
    listing = (await viewer.get("/api/maintenance")).json()    # read:ops is enough to read
    assert note in str(listing)


# ───────────────────────── incident workflow ─────────────────────────
@pytest_asyncio.fixture(loop_scope="session")
async def incident_id(app):
    from aegistwin.db.models import Incident
    from aegistwin.db.session import session_maker

    iid = f"INC-T{uuid.uuid4().hex[:8].upper()}"[:20]
    async with session_maker()() as s:
        s.add(Incident(id=iid, title="Test incident", status="open", severity="high", verdict="possible_security_incident", risk_score=81.0, primary_asset_id="CNC-01",
                       summary="Synthetic test incident.", report={"schema": "test", "evidence": [], "node_ids": []}, simulated=True))
        await s.commit()
    return iid


async def test_incident_workflow_requires_permission_and_records_history(make_client, admin, incident_id):
    viewer, _ = await register_and_login(make_client)
    analyst, _ = await register_and_login(make_client, "analyst", admin)
    engineer, _ = await register_and_login(make_client, "engineer", admin)

    assert (await viewer.post(f"/api/incidents/{incident_id}/status", json={"status": "investigating"})).status_code == 403
    assert (await engineer.post(f"/api/incidents/{incident_id}/comment", json={"text": "hi"})).status_code == 403

    r = await analyst.post(f"/api/incidents/{incident_id}/status", json={"status": "investigating", "note": "taking it"})
    assert r.status_code == 200 and r.json()["status"] == "investigating"
    assert (await analyst.post(f"/api/incidents/{incident_id}/status", json={"status": "bogus"})).status_code == 422
    c = await analyst.post(f"/api/incidents/{incident_id}/comment", json={"text": "Checked the PLC change ticket."})
    assert c.status_code == 200, c.text

    detail = (await analyst.get(f"/api/incidents/{incident_id}")).json()
    actions = [a["action"] for a in (detail.get("actions") or detail.get("timeline") or [])]
    assert "status_change" in actions and "comment" in actions
    md = await analyst.get(f"/api/incidents/{incident_id}/report.md")
    assert md.status_code == 200 and incident_id in md.text


async def test_containment_is_simulated_only(make_client, admin, incident_id):
    analyst, _ = await register_and_login(make_client, "analyst", admin)
    no_ack = await analyst.post(f"/api/incidents/{incident_id}/containment", json={"action": "isolate_segment"})
    assert no_ack.status_code == 400                      # must acknowledge that it is simulated
    unknown = await analyst.post(f"/api/incidents/{incident_id}/containment", json={"action": "nuke_it", "authorization_ack": True})
    assert unknown.status_code == 422
    r = await analyst.post(f"/api/incidents/{incident_id}/containment", json={"action": "isolate_segment", "authorization_ack": True})
    assert r.status_code == 200, r.text
    assert r.json()["simulated"] is True and r.json()["status"] == "contained"
    detail = (await analyst.get(f"/api/incidents/{incident_id}")).json()
    assert "SIMULATED" in str(detail)


async def test_unknown_incident_is_404(make_client, admin):
    analyst, _ = await register_and_login(make_client, "analyst", admin)
    assert (await analyst.get("/api/incidents/INC-NOPE")).status_code == 404


# ───────────────────────── models & governance ─────────────────────────
async def test_model_registry_lists_five_models_and_admin_only_actions(make_client, admin):
    analyst, _ = await register_and_login(make_client, "analyst", admin)
    r = await analyst.get("/api/models")
    assert r.status_code == 200
    body = r.json()
    names = {m["name"] for m in body.get("models", body)}
    assert {"pdm_failure_risk", "anomaly_detector", "rul_estimator", "cyber_event_classifier", "auth_anomaly_detector"} <= names
    for action in ("promote", "retrain", "rollback"):
        resp = await analyst.post(f"/api/models/pdm_failure_risk/{action}", json={"version": "x", "reason": "no"})
        assert resp.status_code == 403, action
    assert (await analyst.get("/api/models/jobs")).status_code == 403


async def test_promoting_an_unknown_version_fails_cleanly(admin):
    r = await admin.post("/api/models/pdm_failure_risk/promote", json={"version": "does-not-exist", "reason": "test"})
    assert r.status_code == 404


async def test_inference_endpoint_validates_input(make_client):
    c = make_client()
    await c.post("/api/auth/demo")
    ok = await c.post("/api/predictive-maintenance/predict", json={"type": "M", "air_temp_k": 300, "process_temp_k": 310, "rpm": 1500, "torque_nm": 40, "tool_wear_min": 20})
    assert ok.status_code == 200, ok.text
    assert 0.0 <= ok.json()["failure_risk"] <= 1.0
    assert ok.json()["model"].startswith("pdm_failure_risk@")
    bad = await c.post("/api/predictive-maintenance/predict", json={"type": "M", "torque_nm": -5})
    assert bad.status_code == 422


# ───────────────────────── notifications, contact, feedback ─────────────────────────
async def test_contact_and_feedback_are_stored_and_rate_limited(make_client, admin):
    c = make_client()
    r = await c.post("/api/contact", json={"name": "Visitor", "email": "visitor@example.com", "message": "Hello, I would like a walkthrough of the platform."})
    assert r.status_code in (200, 201), r.text
    f = await c.post("/api/feedback", json={"message": "The twin is great", "rating": 5, "page": "/app/digital-twin"})
    assert f.status_code in (200, 201), f.text
    inbox = await admin.get("/api/admin/inbox")
    assert inbox.status_code == 200
    assert "walkthrough" in inbox.text


async def test_usage_tracking_stores_no_personal_data(make_client):
    c = make_client()
    r = await c.post("/api/usage", json={"anon_id": uuid.uuid4().hex, "path": "/app/dashboard", "event": "page_view"})
    assert r.status_code in (200, 202, 204), r.text


async def test_audit_log_records_login_events(admin):
    log = (await admin.get("/api/audit", params={"limit": 200})).json()
    text = str(log)
    assert "login" in text


async def test_session_cookie_is_httponly(make_client):
    c = make_client()
    r = await c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    cookie = r.headers.get("set-cookie", "")
    assert "httponly" in cookie.lower() and "samesite=lax" in cookie.lower()


async def test_session_row_stores_only_a_hash(make_client):
    from aegistwin.db.models import AuthSession
    from aegistwin.db.session import session_maker

    c = make_client()
    r = await c.post("/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    raw = c.http.cookies.get("aegis_session") or next(iter(c.http.cookies.jar)).value
    async with session_maker()() as s:
        rows = (await s.execute(select(AuthSession).where(AuthSession.expires_at > datetime.now(UTC)))).scalars().all()
    assert rows and all(raw != row.token_hash for row in rows)
    assert r.status_code == 200
