"""Idempotent start-up seeding: assets/topology, model registry mirror, optional bootstrap admin, demo account."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import Settings
from ..core.security import hash_password, new_token
from ..db.models import Asset, AssetLink, ModelVersion, User
from ..ml import registry
from ..sim.topology import ASSETS, LINKS, rated_values

DEMO_EMAIL = "demo@aegistwin.dev"


async def seed_assets(s: AsyncSession) -> None:
    existing = {a.id: a for a in (await s.execute(select(Asset))).scalars()}
    for a in ASSETS:
        row = existing.get(a.id) or Asset(id=a.id)
        row.name, row.kind, row.zone, row.pos_x, row.pos_z, row.profile, row.quality, row.criticality, row.tags, row.simulated = (
            a.name, a.kind, a.zone, a.pos[0], a.pos[1], a.profile, a.quality, a.criticality, list(a.tags), True)
        row.rated = rated_values(a) if a.is_machine else {}
        if a.id not in existing:
            s.add(row)
    await s.flush()
    have = {(lk.source_id, lk.target_id, lk.relation) for lk in (await s.execute(select(AssetLink))).scalars()}
    for src, tgt, rel in LINKS:
        if (src, tgt, rel) not in have:
            s.add(AssetLink(source_id=src, target_id=tgt, relation=rel))


async def sync_model_registry(s: AsyncSession) -> None:
    rows = {(m.name, m.version): m for m in (await s.execute(select(ModelVersion))).scalars()}
    for name in registry.list_models():
        for v in registry.list_versions(name):
            r = rows.get((name, v["version"])) or ModelVersion(name=name, version=v["version"])
            r.kind, r.family, r.task, r.is_active, r.artifact_sha256 = v["kind"], v.get("family"), v.get("task"), bool(v["active"]), v["artifact_sha256"]
            r.headline = v.get("headline", {})
            r.manifest = {k: x for k, x in v.items() if k not in ("metrics", "drift_reference")}
            if (name, v["version"]) not in rows:
                s.add(r)


async def ensure_users(s: AsyncSession, cfg: Settings) -> str | None:
    """Create the bootstrap admin (only if configured) and the demo account. Returns the demo password-less marker."""
    if cfg.bootstrap_admin_email and cfg.bootstrap_admin_password:
        email = cfg.bootstrap_admin_email.lower()
        if not (await s.execute(select(User).where(User.email == email))).scalar_one_or_none():
            s.add(User(email=email, name="Administrator", password_hash=hash_password(cfg.bootstrap_admin_password), role="admin"))
    if cfg.demo_enabled and not (await s.execute(select(User).where(User.email == DEMO_EMAIL))).scalar_one_or_none():
        # demo account is reachable ONLY through the guest-demo endpoint: its password is random and discarded
        s.add(User(email=DEMO_EMAIL, name="Guest Demo", password_hash=hash_password(new_token()), role="analyst", is_demo=True))
    return None
