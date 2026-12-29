"""Role -> permission matrix (single source of truth, enforced server-side in dependencies and in the assistant tools)."""
from __future__ import annotations

PERMISSIONS: dict[str, frozenset[str]] = {
    "viewer": frozenset({"read:ops", "read:incident_summary"}),
    "engineer": frozenset({"read:ops", "read:incident_summary", "read:incidents", "write:maintenance", "simulate:operational", "read:models"}),
    "analyst": frozenset({"read:ops", "read:incident_summary", "read:incidents", "read:security", "write:incidents", "simulate:operational", "simulate:security", "read:models"}),
    "admin": frozenset({"read:ops", "read:incident_summary", "read:incidents", "read:security", "write:incidents", "write:maintenance", "simulate:operational", "simulate:security",
                        "read:models", "admin:models", "admin:users", "read:audit", "read:analytics_admin"}),
}


def perms(role: str) -> frozenset[str]:
    return PERMISSIONS.get(role, frozenset())


def can(role: str, permission: str) -> bool:
    return permission in perms(role)
