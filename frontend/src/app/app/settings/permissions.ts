// Plain-language descriptions of the backend permission strings (backend/src/aegistwin/core/permissions.py is the source of truth).
export const PERMISSION_TEXT: Record<string, string> = {
  "read:ops": "See machines, telemetry, the digital twin, predictive maintenance, cloud metrics and analytics",
  "read:incident_summary": "See the list and summaries of incidents",
  "read:incidents": "Open full incident details, evidence and the cross-domain intelligence views",
  "read:security": "See cybersecurity events, detections and security reports",
  "write:incidents": "Change incident status and add comments",
  "write:maintenance": "Create and update maintenance records",
  "simulate:operational": "Run operational (machine-fault) scenarios in the Simulation Lab",
  "simulate:security": "Run simulated security scenarios in the Simulation Lab (nothing real is scanned or attacked)",
  "read:models": "See model evaluations, versions and drift monitoring",
  "admin:models": "Promote, roll back and retrain models",
  "admin:users": "Manage users and read the admin inbox (contact messages and feedback)",
  "read:audit": "Read the audit log",
  "read:analytics_admin": "See usage statistics in the analytics page",
};

export const ROLE_TEXT: Record<string, string> = {
  viewer: "Read-only view of plant operations and incident summaries.",
  engineer: "Viewer plus full incident details, maintenance records, operational simulations and model results.",
  analyst: "Engineer plus security data, incident handling and security simulations.",
  admin: "Everything, including user management, model administration and the audit log.",
};

export const ROLES = ["viewer", "engineer", "analyst", "admin"] as const;
