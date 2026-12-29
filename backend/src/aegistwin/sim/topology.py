"""Static description of the SIMULATED factory: assets, machine profiles (rated values) and the asset relationship graph.

All assets here are fictional. Everything generated from this topology is labelled `simulated` throughout the platform.
"""
from __future__ import annotations

from dataclasses import dataclass, field

# Rated (design) values per machine profile. Chosen so nominal operation sits inside the AI4I operating envelope
# (rated mechanical power ~4.4-7 kW, process temperature ~10 K above ambient) which is what the PdM model was trained on.
PROFILES: dict[str, dict[str, float]] = {
    #            rpm   torque  vib(mm/s) pressure(bar) temp_rise(C) aux_kW  wear_rate(min/tick)
    "cnc":        dict(rpm=1500, torque=40, vib=2.2, pressure=6.0, rise=10, aux=1.5, wear=0.10),
    "press":      dict(rpm=900, torque=60, vib=3.0, pressure=180.0, rise=14, aux=2.5, wear=0.16),
    "conveyor":   dict(rpm=1450, torque=38, vib=1.4, pressure=4.5, rise=10, aux=0.6, wear=0.04),
    "pump":       dict(rpm=2900, torque=15, vib=1.8, pressure=8.0, rise=12, aux=0.4, wear=0.05),
    "compressor": dict(rpm=3000, torque=22, vib=2.6, pressure=9.0, rise=15, aux=0.9, wear=0.07),
    "robot":      dict(rpm=1300, torque=42, vib=1.2, pressure=5.0, rise=10, aux=1.1, wear=0.06),
    "oven":       dict(rpm=1500, torque=35, vib=1.0, pressure=1.2, rise=14, aux=4.0, wear=0.03),
    "packaging":  dict(rpm=1450, torque=36, vib=1.5, pressure=5.5, rise=10, aux=0.7, wear=0.05),
}
EFFICIENCY = 0.85


@dataclass(frozen=True)
class AssetSpec:
    id: str
    name: str
    kind: str                # machine | robot | plc | network | server | cloud
    zone: str
    pos: tuple[float, float]  # (x, z) on the 3D floor plan, metres
    profile: str | None = None
    quality: str | None = None          # AI4I product-quality variant L/M/H used by the PdM model
    initial_wear_min: float = 30.0      # tool wear at simulation start
    criticality: int = 3                # 1 (low) .. 5 (critical) – used in risk weighting
    tags: tuple[str, ...] = field(default_factory=tuple)

    @property
    def is_machine(self) -> bool:
        return self.kind in ("machine", "robot")


ASSETS: list[AssetSpec] = [
    # --- Machining zone ---
    AssetSpec("CNC-01", "CNC Milling Center A", "machine", "Machining", (-14, -8), "cnc", "M", 60, 4),
    AssetSpec("CNC-02", "CNC Milling Center B", "machine", "Machining", (-14, -2), "cnc", "M", 25, 4),
    AssetSpec("PRESS-01", "Hydraulic Press", "machine", "Machining", (-14, 5), "press", "L", 128, 5, ("high-wear",)),
    # --- Assembly zone ---
    AssetSpec("CONV-01", "Conveyor Line 1", "machine", "Assembly", (-3, -8), "conveyor", "L", 40, 3),
    AssetSpec("CONV-02", "Conveyor Line 2", "machine", "Assembly", (-3, -2), "conveyor", "L", 55, 3),
    AssetSpec("ROBOT-01", "Welding Robot Arm", "robot", "Assembly", (4, -8), "robot", "H", 35, 4),
    AssetSpec("ROBOT-02", "Assembly Robot Arm", "robot", "Assembly", (4, -2), "robot", "M", 50, 4),
    AssetSpec("ROBOT-03", "Palletizing Robot", "robot", "Assembly", (4, 5), "robot", "L", 20, 3),
    # --- Utilities & finishing zone ---
    AssetSpec("PUMP-01", "Coolant Pump", "machine", "Utilities", (12, -8), "pump", "M", 45, 4),
    AssetSpec("COMP-01", "Air Compressor", "machine", "Utilities", (12, -1), "compressor", "L", 90, 4),
    AssetSpec("OVEN-01", "Curing Oven", "machine", "Utilities", (12, 6), "oven", "H", 30, 3),
    AssetSpec("PACK-01", "Packaging Unit", "machine", "Utilities", (4, 12), "packaging", "L", 35, 2),
    # --- OT control / network ---
    AssetSpec("PLC-01", "Machining Cell PLC", "plc", "OT-Control", (-10, -12), criticality=5),
    AssetSpec("PLC-02", "Assembly Line PLC", "plc", "OT-Control", (0, -12), criticality=5),
    AssetSpec("PLC-03", "Utilities PLC", "plc", "OT-Control", (10, -12), criticality=4),
    AssetSpec("SW-CORE-01", "OT Core Switch", "network", "OT-Network", (0, -16), criticality=5),
    AssetSpec("FW-OT-01", "OT/IT Firewall", "network", "OT-Network", (0, -20), criticality=5),
    AssetSpec("GW-EDGE-01", "Edge Gateway", "network", "OT-Network", (6, -20), criticality=4),
    AssetSpec("HMI-01", "Operator HMI Workstation", "server", "OT-Network", (-8, -16), criticality=4),
    AssetSpec("HIST-01", "OT Data Historian", "server", "OT-Network", (-4, -20), criticality=4),
    # --- Cloud ---
    AssetSpec("CLOUD-IOT-01", "Cloud IoT Hub", "cloud", "Cloud", (14, -26), criticality=4),
    AssetSpec("CLOUD-DB-01", "Cloud Time-Series DB", "cloud", "Cloud", (8, -29), criticality=3),
    AssetSpec("CLOUD-ML-01", "Cloud Inference Service", "cloud", "Cloud", (20, -29), criticality=3),
]

# (source, target, relation) – undirected for graph distance, relation kept for display
LINKS: list[tuple[str, str, str]] = [
    ("PLC-01", "CNC-01", "controls"), ("PLC-01", "CNC-02", "controls"), ("PLC-01", "PRESS-01", "controls"),
    ("PLC-02", "CONV-01", "controls"), ("PLC-02", "CONV-02", "controls"), ("PLC-02", "ROBOT-01", "controls"),
    ("PLC-02", "ROBOT-02", "controls"), ("PLC-02", "ROBOT-03", "controls"),
    ("PLC-03", "PUMP-01", "controls"), ("PLC-03", "COMP-01", "controls"), ("PLC-03", "OVEN-01", "controls"),
    ("PLC-03", "PACK-01", "controls"),
    ("PLC-01", "SW-CORE-01", "network"), ("PLC-02", "SW-CORE-01", "network"), ("PLC-03", "SW-CORE-01", "network"),
    ("HMI-01", "SW-CORE-01", "network"), ("HIST-01", "SW-CORE-01", "network"),
    ("SW-CORE-01", "FW-OT-01", "network"), ("FW-OT-01", "GW-EDGE-01", "network"),
    ("GW-EDGE-01", "CLOUD-IOT-01", "streams_to"), ("CLOUD-IOT-01", "CLOUD-DB-01", "streams_to"),
    ("CLOUD-IOT-01", "CLOUD-ML-01", "streams_to"), ("HIST-01", "GW-EDGE-01", "replicates_via"),
    ("HMI-01", "PLC-01", "engineering_access"), ("HMI-01", "PLC-02", "engineering_access"), ("HMI-01", "PLC-03", "engineering_access"),
    # physical process dependencies
    ("PUMP-01", "CNC-01", "coolant_supply"), ("PUMP-01", "CNC-02", "coolant_supply"), ("COMP-01", "PRESS-01", "air_supply"),
    ("COMP-01", "PACK-01", "air_supply"), ("CONV-01", "ROBOT-01", "material_flow"), ("CONV-02", "ROBOT-02", "material_flow"),
]

ASSET_BY_ID = {a.id: a for a in ASSETS}
MACHINES = [a for a in ASSETS if a.is_machine]


def rated_values(asset: AssetSpec) -> dict[str, float]:
    """Rated columns required by `features.build_anomaly_features`."""
    p = PROFILES[asset.profile]  # type: ignore[index]
    mech_kw = p["torque"] * p["rpm"] * 2 * 3.141592653589793 / 60 / 1000
    return {
        "rated_temp_rise_c": p["rise"], "rated_vibration_mms": p["vib"], "rated_pressure_bar": p["pressure"],
        "rated_rpm": p["rpm"], "rated_torque_nm": p["torque"], "rated_energy_kw": mech_kw / EFFICIENCY + p["aux"],
    }
