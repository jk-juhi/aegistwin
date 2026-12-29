from __future__ import annotations

from alembic import context
from sqlalchemy import create_engine

from aegistwin.core.config import get_settings
from aegistwin.db import models  # noqa: F401  (register tables)
from aegistwin.db.session import Base, async_url

target_metadata = Base.metadata


def _sync_url() -> str:
    return async_url(get_settings().database_url)  # psycopg3 works for both sync and async


def run_migrations_offline() -> None:
    context.configure(url=_sync_url(), target_metadata=target_metadata, literal_binds=True, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(_sync_url())
    with engine.connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
