"""Application settings (12-factor: everything from environment variables / .env). No secrets have defaults that are safe for production."""
from __future__ import annotations

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="AEGIS_", extra="ignore")

    env: str = "development"                       # development | test | production
    database_url: str = "postgresql+psycopg://aegis@127.0.0.1:54329/aegistwin"
    cors_origins: str = "http://localhost:3000"
    public_base_url: str = "http://localhost:3000"

    # auth
    session_ttl_hours: int = 12
    cookie_name: str = "aegis_session"
    cookie_secure: bool = False                    # MUST be true in production (HTTPS)
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None
    allow_registration: bool = True
    demo_enabled: bool = True
    ws_token_ttl_s: int = 120

    # simulation / realtime
    sim_enabled: bool = True
    sim_seed: int = 7
    tick_seconds: float = 1.0
    retention_hours: float = 6.0                   # sensor_readings retention
    max_concurrent_scenarios: int = 3
    # Alarm persistence rule: alarm when >= K of the last N one-second decisions score >= CUT. Chosen with scripts/tune_alarm_rule.py (see
    # data/reports/alarm_rule_tuning.md): the original 3-of-5 @ 0.5 gave ~3.6 false-alarm episodes per machine-hour on a healthy simulated fleet.
    alarm_hits_k: int = 8
    alarm_window_n: int = 12
    alarm_score_cut: float = 0.8
    warmup_inhibit_s: float = 20.0                 # start-up inhibit after idle/maintenance -> running (5x the simulated thermal time constant of ~4 s)

    # assistant
    anthropic_api_key: str | None = Field(default=None)   # optional; assistant falls back to rules-based mode when unset
    anthropic_model: str = "claude-sonnet-5-6"
    assistant_effort: str = "medium"               # low | medium | high  (Sonnet 5.6 always thinks; effort is the depth control)
    assistant_max_tokens: int = 8000               # includes thinking tokens
    assistant_server_fallbacks: bool = True        # Anthropic server-side refusal fallback (beta); auto-disabled if the API rejects it
    assistant_daily_token_budget: int = 400_000    # per-process cap on LLM tokens per UTC day; beyond it the assistant uses the rules-based mode
    assistant_rate_limit: int = 20                 # chat requests per user per 5 minutes

    # mail (optional): without SMTP the password-reset link is written to the server log (dev only)
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    mail_from: str = "no-reply@aegistwin.local"

    # model artifacts
    models_dir: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
