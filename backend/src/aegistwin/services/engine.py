"""Real-time engine: simulator -> ML inference -> persistence -> security pipeline -> correlation -> WebSocket fan-out.

One engine instance owns the simulation (guarded by a Postgres advisory lock so that scaling API replicas cannot run the
simulation twice). All data it produces is SIMULATED (or replayed from public datasets) and is labelled as such.
"""
from __future__ import annotations

import asyncio
import heapq
import itertools
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

import pandas as pd
from sqlalchemy import delete, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..core import metrics as M
from ..core.config import Settings
from ..core.logging import get_logger
from ..core.permissions import perms
from ..db.models import CloudMetric, ModelPrediction, SecurityEvent, SensorReading, SimulationRun
from ..db.session import session_maker
from ..detection.pipeline import ScoredEvent, SecurityPipeline
from ..ml.common import load_split
from ..services.inference import ModelService
from ..sim.events import RawEvent, SecurityEventSimulator
from ..sim.factory import FactorySimulator
from ..sim.scenarios import SCENARIOS, Ctx, validate_target
from ..sim.topology import MACHINES
from . import bootstrap
from .common import dt, notify
from .hub import Hub
from .incidents import run_correlation

log = get_logger("engine")
ADVISORY_KEY = 727001
SEV_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}


@dataclass
class AlarmState:
    window: deque   # last N one-second decisions: (ts, is_anomalous, score)
    active: bool = False
    start_ts: float = 0.0
    peak: float = 0.0


@dataclass
class RunningScenario:
    id: str
    key: str
    asset_id: str | None
    user_id: str | None
    started: float
    end: float
    actions: list[tuple[float, Any]]
    status: str = "running"


class Engine:
    def __init__(self, settings: Settings, models: ModelService, hub: Hub):
        self.cfg, self.models, self.hub = settings, models, hub
        self.factory = FactorySimulator(seed=settings.sim_seed)
        self.events = SecurityEventSimulator(seed=settings.sim_seed + 11)
        self.pipeline = SecurityPipeline(models)
        self.alarm: dict[str, AlarmState] = {m.id: AlarmState(deque(maxlen=self.cfg.alarm_window_n)) for m in MACHINES}
        self._running_since: dict[str, float] = {}     # asset -> time it last returned to `running` (start-up inhibit)
        self._prev_status: dict[str, str] = {}
        self.latest: dict[str, dict[str, Any]] = {}
        self.asset_security: dict[str, tuple[float, float]] = {}   # asset -> (severity value, ts)
        self.scenarios: dict[str, RunningScenario] = {}
        self._future: list[tuple[float, int, RawEvent]] = []
        self._seq = itertools.count()
        self._finished: list[RunningScenario] = []
        self.tick_no = 0
        self.leader = False
        self._tasks: list[asyncio.Task] = []
        self._lock_conn = None
        self._corr_due = 0.0
        self._corr_until = 0.0
        self._corr_lock = asyncio.Lock()
        self._last_high_risk: dict[str, float] = {}
        self._bg_tasks: set[asyncio.Task] = set()   # strong references to fire-and-forget tasks (an unreferenced task can be garbage-collected mid-run)
        self._high_streak: dict[str, int] = {}   # consecutive PdM inferences (every 5 s) in the 'high' band, per asset
        self._sim_counter = 0
        self.last_tick_ms = 0.0
        self.started_at = time.time()
        self.last_error: str | None = None

    # ---- lifecycle -------------------------------------------------------------------------------------
    async def start(self) -> None:
        maker = session_maker()
        async with maker() as s:
            await bootstrap.seed_assets(s)
            await bootstrap.sync_model_registry(s)
            await bootstrap.ensure_users(s, self.cfg)
            await s.commit()
        if not self.cfg.sim_enabled:
            log.info("simulation disabled (AEGIS_SIM_ENABLED=false)")
            return
        # leader election: only one process may drive the simulation
        from ..db.session import get_engine
        self._lock_conn = await get_engine().connect()
        got = (await self._lock_conn.execute(text("select pg_try_advisory_lock(:k)"), {"k": ADVISORY_KEY})).scalar_one()
        if not got:
            log.warning("another instance owns the simulation (advisory lock) – running as follower")
            await self._lock_conn.close()
            self._lock_conn = None
            return
        self.leader = True
        try:
            tdf = load_split("kddcup99", "test")
            pool = pd.concat([tdf[tdf.category == "normal"].sample(3000, random_state=1), *[tdf[tdf.category == c].head(600) for c in ("dos", "probe", "r2l", "u2r")]])
            self.events.set_kdd_pool(pool.reset_index(drop=True))
        except FileNotFoundError:
            log.warning("KDD replay pool unavailable – network events disabled (run `python -m aegistwin.ml.ingest`)")
        self._tasks = [asyncio.create_task(self._loop(), name="engine-loop"), asyncio.create_task(self._housekeeping(), name="engine-housekeeping")]
        log.info("engine started", leader=True, models=self.models.models.keys().__len__())

    async def stop(self) -> None:
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        if self._lock_conn is not None:
            try:
                await self._lock_conn.execute(text("select pg_advisory_unlock(:k)"), {"k": ADVISORY_KEY})
                await self._lock_conn.close()
            except Exception:
                pass

    # ---- main loop -------------------------------------------------------------------------------------
    async def _loop(self) -> None:
        period = self.cfg.tick_seconds
        nxt = time.time()
        while True:
            try:
                await self.tick()
                self.last_error = None
            except asyncio.CancelledError:
                raise
            except Exception as e:
                self.last_error = repr(e)
                log.error("tick failed", error=repr(e), exc_info=True)
            nxt += period
            await asyncio.sleep(max(0.0, nxt - time.time()))
            if time.time() - nxt > 5:  # fell behind (e.g. suspended laptop) – resynchronise instead of bursting
                nxt = time.time()

    async def tick(self) -> None:
        t_start = time.perf_counter()
        now = time.time()
        self.tick_no += 1
        self._run_scenarios(now)
        readings = self.factory.step(now)
        scoring = self._apply_startup_inhibit(now, readings)
        raw = self._release_due(now) + self.events.baseline(now)
        cloud = self.events.cloud_metrics(now) if self.tick_no % 5 == 0 else []
        pdm_due = self.tick_no % 5 == 1
        out = await asyncio.to_thread(self._compute, scoring, raw, cloud, pdm_due)
        anomaly, pdm, scored, cloud_scored, _proc_ms = out
        alarm_events = self._update_alarms(now, readings, anomaly)
        for e in cloud_scored:
            scored.append(e)

        maker = session_maker()
        async with maker() as s:
            s.add_all([SensorReading(ts=dt(r["ts"]), asset_id=r["asset_id"], status=r["status"], maintenance_status=r["maintenance_status"], temperature_c=r["temperature_c"],
                                     ambient_temp_c=r["ambient_temp_c"], humidity_pct=r["humidity_pct"], vibration_mms=r["vibration_mms"], pressure_bar=r["pressure_bar"],
                                     rpm=r["rpm"], energy_kw=r["energy_kw"], torque_nm=r["torque_nm"], tool_wear_min=r["tool_wear_min"], simulated=True) for r in readings])
            s.add_all([CloudMetric(ts=dt(c["ts"]), asset_id=c["asset_id"], cpu_pct=c["cpu_pct"], mem_pct=c["mem_pct"], egress_mbps=c["egress_mbps"], ingest_msgs_s=c["ingest_msgs_s"],
                                   api_error_rate=c["api_error_rate"], simulated=True) for c in cloud])
            self._persist_predictions(s, now, readings, anomaly, pdm, alarm_events)
            await self._persist_events(s, scored, now)
            for a in alarm_events:
                if a["type"] == "start":
                    await notify(s, f"Anomaly detected on {a['asset_id']}", f"Anomaly score {a['peak']:.2f}. Pattern: {a.get('pattern') or 'unclassified'}.", "warning", f"/app/machines/{a['asset_id']}")
            for p in pdm:
                # a single 'high' inference (5 s cadence) is not alert-worthy: require 3 in a row (>= 10 s of persistence)
                self._high_streak[p["asset_id"]] = self._high_streak.get(p["asset_id"], 0) + 1 if p["band"] == "high" else 0
                if self._high_streak[p["asset_id"]] >= 3 and now - self._last_high_risk.get(p["asset_id"], 0) > 600:
                    self._last_high_risk[p["asset_id"]] = now
                    await notify(s, f"High failure risk: {p['asset_id']}", f"Predicted failure risk {p['score']:.0%} (model {p['model']}@{p['version']}).", "warning", f"/app/machines/{p['asset_id']}")
            await self._finish_scenarios(s)
            await s.commit()

        # ---- real-time fan-out ------------------------------------------------------------------------------------
        self._broadcast_frame(now, readings, anomaly, pdm)
        for e in scored:
            if SEV_RANK[e.severity] >= 1 and e.persist:
                self.hub.broadcast({"type": "security_event", "event": self._event_dict(e)}, "read:security", perms)
        for a in alarm_events:
            self.hub.broadcast({"type": "alarm", "state": a["type"], "asset_id": a["asset_id"], "ts": a["ts"], "peak": round(a["peak"], 3), "pattern": a.get("pattern")}, "read:ops", perms)
        M.TICKS.inc()
        # ---- correlation (debounced) -----------------------------------------------------------------------------------
        if now >= self._corr_due > 0 or (now < self._corr_until and self.tick_no % 6 == 0):
            self._corr_due = 0.0
            task = asyncio.create_task(self._correlate())
            self._bg_tasks.add(task)
            task.add_done_callback(self._bg_tasks.discard)
        dur = (time.perf_counter() - t_start) * 1000
        self.last_tick_ms = dur
        M.TICK_SEC.observe(dur / 1000)
        M.TICK_MS.add(dur)

    # ---- start-up inhibit ------------------------------------------------------------------------------------------
    def _apply_startup_inhibit(self, now: float, readings: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Alarm suppression by design (ISA-18.2 style): for `warmup_inhibit_s` after a machine returns to `running` (end of a changeover or maintenance) its thermal state
        is still converging (simulated time constant ~4 s, so 20 s ~ 5 time constants). In that window the temperature-rise features and the AI4I heat-dissipation rule look
        like a fault although nothing is wrong, so readings are NOT scored and the persistence window is cleared. Readings carry `warming_up=True` so the UI says so.
        Measured on this simulator before the change: every spurious alarm on a healthy fleet began within 1 s of an idle->running transition."""
        out = []
        for r in readings:
            a = r["asset_id"]
            prev = self._prev_status.get(a, "running")
            self._prev_status[a] = r["status"]
            if r["status"] == "running" and prev != "running":
                self._running_since[a] = now
            warming = r["status"] == "running" and (now - self._running_since.get(a, float("-inf"))) < self.cfg.warmup_inhibit_s
            r["warming_up"] = warming
            if r["status"] != "running" or warming:
                st = self.alarm.get(a)
                if st is not None and not st.active:
                    st.window.clear()
            if r["status"] == "running" and not warming:
                out.append(r)
        return out

    # ---- compute (runs in a worker thread) -------------------------------------------------------------------------
    def _compute(self, readings, raw, cloud, pdm_due):
        t = time.perf_counter()
        anomaly = self.models.anomaly(readings)
        pdm = self.models.pdm(readings) if pdm_due else []
        scored: list[ScoredEvent] = []
        tev = time.perf_counter()
        for ev in raw:
            scored += self.pipeline.process(ev)
        for c in cloud:
            scored += self.pipeline.process_cloud_metric(c, scenario_id=self._cloud_scenario())
        n_ev = len(raw) + len(cloud)
        proc_ms = (time.perf_counter() - tev) * 1000 / n_ev if n_ev else 0.0
        if n_ev:
            M.EVENT_PROC_MS.add(proc_ms)
        M.INFER_SEC.labels("anomaly_detector").observe((time.perf_counter() - t) / max(len(readings), 1))
        return anomaly, pdm, scored, [], proc_ms

    def _cloud_scenario(self) -> str | None:
        return next((s.id for s in self.scenarios.values() if s.key == "cloud_exfiltration" and s.status == "running"), None)

    # ---- alarms ----------------------------------------------------------------------------------------------------
    def _update_alarms(self, now: float, readings, anomaly) -> list[dict[str, Any]]:
        out = []
        for a in anomaly:
            st = self.alarm[a["asset_id"]]
            st.window.append((a["ts"], a["is_anomaly"], a["score"]))
            # persistence rule chosen from measurements (scripts/tune_alarm_rule.py): >= K of the last N decisions with score >= CUT
            hits = [w for w in st.window if w[2] >= self.cfg.alarm_score_cut]
            if not st.active and len(hits) >= self.cfg.alarm_hits_k:
                st.active, st.start_ts, st.peak = True, min(w[0] for w in hits), max(w[2] for w in hits)
                ex = a["explanation"]
                out.append({"type": "start", "asset_id": a["asset_id"], "ts": st.start_ts, "peak": st.peak, "pattern": ex["pattern_hint"], "explanation": ex})
                self._corr_due = max(self._corr_due, now + 4.0)
                self._corr_until = now + 240
            elif st.active:
                st.peak = max(st.peak, a["score"])
                if not hits:
                    st.active = False
                    out.append({"type": "end", "asset_id": a["asset_id"], "ts": now, "peak": st.peak})
        return out

    # ---- persistence ----------------------------------------------------------------------------------------------
    def _persist_predictions(self, s: AsyncSession, now, readings, anomaly, pdm, alarm_events) -> None:
        by_asset = {r["asset_id"]: r for r in readings}
        starts = {a["asset_id"]: a for a in alarm_events if a["type"] == "start"}
        for a in anomaly:
            st = self.alarm[a["asset_id"]]
            persist = st.active or a["is_anomaly"] or self.tick_no % 5 == 0
            if not persist:
                continue
            r = by_asset[a["asset_id"]]
            ex = a["explanation"]
            ts = st.start_ts if a["asset_id"] in starts else a["ts"]
            s.add(ModelPrediction(ts=dt(ts), asset_id=a["asset_id"], model_name=a["model"], model_version=a["version"], task="anomaly", score=a["score"],
                                  label="anomaly" if st.active else "normal", latency_ms=a["latency_ms"],
                                  details={"contributing_features": ex["contributing_features"], "pattern_hint": ex["pattern_hint"], "pattern_similarity": ex["pattern_similarity"],
                                           "raw_score_above_threshold": a["is_anomaly"], "sim_ground_truth_fault_level": r.get("sim_fault_level"),
                                           "sim_scenario_id": self._scenario_of(a["asset_id"], now), "simulated": True}))
        for p in pdm:
            r = by_asset[p["asset_id"]]
            s.add(ModelPrediction(ts=dt(p["ts"]), asset_id=p["asset_id"], model_name=p["model"], model_version=p["version"], task="failure_risk", score=p["score"], label=p["band"],
                                  latency_ms=p["latency_ms"], details={"contributors": p["contributors"], "above_threshold": p["above_threshold"], "tool_wear_min": r["tool_wear_min"], "simulated": True}))
        for p in pdm + anomaly:
            self.latest.setdefault(p["asset_id"], {})["pdm" if "band" in p else "anomaly"] = p
        for r in readings:
            self.latest.setdefault(r["asset_id"], {})["reading"] = r

    def _scenario_of(self, asset_id: str, now: float) -> str | None:
        for f in self.factory.faults:
            if f.asset_id == asset_id and f.envelope(now) > 0:
                return f.scenario_id
        return None

    async def _persist_events(self, s: AsyncSession, scored: list[ScoredEvent], now: float) -> None:
        for e in scored:
            M.EVENT_COUNT.add(1)
            if not e.persist:
                continue
            s.add(SecurityEvent(id=e.id, ts=dt(e.ts), asset_id=e.asset_id, source=e.source, event_type=e.event_type, severity=e.severity, title=e.title, confidence=e.confidence,
                                classification=e.classification, detector=e.detector, mitre=e.mitre, attrs=e.attrs, origin=e.origin, scenario_id=e.scenario_id))
            M.EVENTS.labels(e.source, e.severity).inc()
            if SEV_RANK[e.severity] >= 1:
                prev = self.asset_security.get(e.asset_id, (0.0, 0.0))[0]
                self.asset_security[e.asset_id] = (max(prev * 0.5, {"low": 0.25, "medium": 0.5, "high": 0.75, "critical": 1.0}[e.severity]), now)
            if SEV_RANK[e.severity] >= 2:
                self._corr_due = max(self._corr_due, now + 5.0)
                self._corr_until = now + 240
            if SEV_RANK[e.severity] >= 3 and e.event_type.startswith("alert."):
                await notify(s, f"{e.severity.upper()} alert: {e.title}", f"{e.asset_id} · {e.detector}", "critical" if e.severity == "critical" else "warning", "/app/cybersecurity")

    # ---- correlation ------------------------------------------------------------------------------------------------
    async def _correlate(self) -> None:
        if self._corr_lock.locked():
            return
        async with self._corr_lock:
            try:
                async with session_maker()() as s:
                    before = {i for i in (await s.execute(select(SecurityEvent.incident_id).where(SecurityEvent.incident_id.is_not(None)))).scalars()}
                    incs = await run_correlation(s, time.time())
                    await s.commit()
                for i in incs:
                    is_new = i.id not in before and i.created_at.timestamp() > time.time() - 30
                    if is_new:
                        M.INCIDENTS.labels(i.verdict).inc()
                    self.hub.broadcast({"type": "incident", "incident": {"id": i.id, "title": i.title, "severity": i.severity, "verdict": i.verdict, "risk_score": i.risk_score,
                                                                       "primary_asset_id": i.primary_asset_id, "status": i.status, "scenario_id": i.scenario_id, "updated": True}},
                                       "read:incident_summary", perms)
            except Exception as e:
                log.error("correlation failed", error=repr(e), exc_info=True)

    async def correlate_now(self) -> None:
        await self._correlate()

    # ---- broadcast --------------------------------------------------------------------------------------------------
    def _broadcast_frame(self, now: float, readings, anomaly, pdm) -> None:
        an = {a["asset_id"]: a for a in anomaly}
        frame_assets = []
        for r in readings:
            st = self.alarm[r["asset_id"]]
            risk = (self.latest.get(r["asset_id"], {}).get("pdm") or {})
            a = an.get(r["asset_id"])
            frame_assets.append({"asset_id": r["asset_id"], "status": r["status"], "maintenance_status": r["maintenance_status"], "temperature_c": r["temperature_c"], "vibration_mms": r["vibration_mms"],
                                 "pressure_bar": r["pressure_bar"], "rpm": r["rpm"], "energy_kw": r["energy_kw"], "humidity_pct": r["humidity_pct"], "torque_nm": r["torque_nm"],
                                 "tool_wear_min": r["tool_wear_min"], "warming_up": bool(r.get("warming_up")), "anomaly_score": round(a["score"], 3) if a else None, "alarm": st.active,
                                 "failure_risk": round(risk["score"], 3) if risk else None, "risk_band": risk.get("band") if risk else None})
        sec = {k: round(v * max(0.0, 1 - (now - ts) / 180.0), 3) for k, (v, ts) in self.asset_security.items() if now - ts < 180}
        self.hub.broadcast({"type": "telemetry", "ts": now, "simulated": True, "assets": frame_assets, "security": sec,
                            "scenarios": [{"id": sc.id, "key": sc.key, "asset_id": sc.asset_id, "elapsed_s": round(now - sc.started, 1), "duration_s": round(sc.end - sc.started)} for sc in self.scenarios.values() if sc.status == "running"]},
                           "read:ops", perms)

    @staticmethod
    def _event_dict(e: ScoredEvent) -> dict[str, Any]:
        return {"id": e.id, "ts": e.ts, "asset_id": e.asset_id, "source": e.source, "event_type": e.event_type, "severity": e.severity, "title": e.title, "confidence": e.confidence,
                "classification": e.classification, "detector": e.detector, "mitre": e.mitre, "origin": e.origin, "scenario_id": e.scenario_id}

    # ---- scenarios -----------------------------------------------------------------------------------------------------
    def emit(self, events: list[RawEvent]) -> None:
        for e in events:
            heapq.heappush(self._future, (e.ts, next(self._seq), e))

    def _release_due(self, now: float) -> list[RawEvent]:
        out = []
        while self._future and self._future[0][0] <= now:
            out.append(heapq.heappop(self._future)[2])
        return out

    def start_scenario(self, key: str, asset_id: str | None, user_id: str | None) -> RunningScenario:
        if key not in SCENARIOS:
            raise ValueError("unknown scenario")
        err = validate_target(key, asset_id)
        if err:
            raise ValueError(err)
        if sum(1 for s in self.scenarios.values() if s.status == "running") >= self.cfg.max_concurrent_scenarios:
            raise RuntimeError("too many scenarios are running; wait for one to finish or stop it")
        now = time.time()
        self._sim_counter += 1
        sid = f"SIM-{int(now)}-{self._sim_counter}"
        d = SCENARIOS[key]
        acts = sorted(((now + off, fn) for off, fn in d.build(asset_id)), key=lambda x: x[0])
        sc = RunningScenario(sid, key, asset_id, user_id, now, now + d.duration_s, acts)
        self.scenarios[sid] = sc
        self._corr_until = now + d.duration_s + 120
        return sc

    def stop_scenario(self, sid: str) -> bool:
        sc = self.scenarios.get(sid)
        if not sc or sc.status != "running":
            return False
        self._end_scenario(sc, "stopped")
        return True

    def _end_scenario(self, sc: RunningScenario, status: str) -> None:
        sc.status = status
        self.factory.clear(scenario_id=sc.id, t=time.time())
        self._future = [x for x in self._future if x[2].scenario_id != sc.id] if status == "stopped" else self._future
        heapq.heapify(self._future)
        self._finished.append(sc)

    def _run_scenarios(self, now: float) -> None:
        ctx_for = lambda sc: Ctx(self.factory, self.events, self.emit, sc.id)  # noqa: E731
        for sc in list(self.scenarios.values()):
            if sc.status != "running":
                continue
            while sc.actions and sc.actions[0][0] <= now:
                due, fn = sc.actions.pop(0)
                fn(ctx_for(sc), due)
            if now >= sc.end:
                self._end_scenario(sc, "completed")

    async def _finish_scenarios(self, s: AsyncSession) -> None:
        for sc in self._finished:
            await s.execute(update(SimulationRun).where(SimulationRun.id == sc.id).values(status=sc.status, ended_at=dt(time.time())))
            self.hub.broadcast({"type": "scenario", "id": sc.id, "key": sc.key, "status": sc.status}, "read:ops", perms)
        self._finished.clear()
        for sid in [k for k, v in self.scenarios.items() if v.status != "running" and time.time() > v.end + 300]:
            self.scenarios.pop(sid, None)

    # ---- housekeeping (retention) -----------------------------------------------------------------------------------
    async def _housekeeping(self) -> None:
        while True:
            await asyncio.sleep(120)
            try:
                now = time.time()
                async with session_maker()() as s:
                    await s.execute(delete(SensorReading).where(SensorReading.ts < dt(now - self.cfg.retention_hours * 3600)))
                    await s.execute(delete(CloudMetric).where(CloudMetric.ts < dt(now - self.cfg.retention_hours * 3600)))
                    await s.execute(delete(ModelPrediction).where(ModelPrediction.ts < dt(now - 24 * 3600)))
                    await s.execute(delete(SecurityEvent).where(SecurityEvent.ts < dt(now - 24 * 3600), SecurityEvent.severity == "info", SecurityEvent.incident_id.is_(None)))
                    await s.commit()
            except Exception as e:
                log.error("housekeeping failed", error=repr(e))

    # ---- status ------------------------------------------------------------------------------------------------------
    def status(self) -> dict[str, Any]:
        return {"leader": self.leader, "ticks": self.tick_no, "last_tick_ms": round(self.last_tick_ms, 1), "last_error": self.last_error, "ws_clients": self.hub.client_count,
                "running_scenarios": [s.id for s in self.scenarios.values() if s.status == "running"], "uptime_s": round(time.time() - self.started_at, 1)}
