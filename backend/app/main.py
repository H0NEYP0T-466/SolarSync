"""FastAPI application: REST + WebSocket surface for the SolarSync dashboard.

Run:
    cd backend
    uvicorn app.main:app --reload --port 8000

Everything is localhost, no auth, per the proposal's lab-demo scope.
"""

from __future__ import annotations

import asyncio
import contextlib
import datetime as dt
import logging
import time
from contextlib import asynccontextmanager
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import load_config, tariff_block
from .db import Store
from .runtime import Runtime
from .tariff import Tariff

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s %(name)s | %(message)s",
)
log = logging.getLogger("solarsync.main")

cfg = load_config()
store = Store(cfg.db_path)
tariff = Tariff.from_dict(tariff_block(cfg))
runtime = Runtime(cfg, store, tariff)


async def _schedule_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(runtime.schedule_tick)
        except Exception:  # noqa: BLE001 - a bad schedule row must not kill the loop
            log.exception("schedule tick failed")
        await asyncio.sleep(1.0)


@asynccontextmanager
async def lifespan(app: FastAPI):
    loop = asyncio.get_running_loop()
    runtime.start(loop)
    task = asyncio.create_task(_schedule_loop())
    log.info("SolarSync backend up | db=%s | brokers=%s", cfg.db_path, [b.host for b in cfg.mqtt.brokers])
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
        runtime.stop()
        store.close()
        log.info("SolarSync backend down")


app = FastAPI(title="SolarSync", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(cfg.cors_origins),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --------------------------------------------------------------------- models
class RelayCommand(BaseModel):
    relay: Literal[1, 2]
    state: bool


class ThresholdUpdate(BaseModel):
    overload_w: float | None = Field(default=None, gt=0, le=100_000)
    overload_hold_s: float | None = Field(default=None, ge=0, le=600)
    appliance_on_w: float | None = Field(default=None, gt=0, le=100_000)
    appliance_on_hold_s: float | None = Field(default=None, ge=0, le=86_400)
    step_w: float | None = Field(default=None, gt=0, le=100_000)
    alert_cooldown_s: float | None = Field(default=None, ge=0, le=86_400)


class ScheduleIn(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    relay: Literal[1, 2]
    start_min: int = Field(ge=0, le=1439)
    end_min: int = Field(ge=0, le=1439)
    days: list[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6])
    enabled: bool = True


class SchedulePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=64)
    relay: Literal[1, 2] | None = None
    start_min: int | None = Field(default=None, ge=0, le=1439)
    end_min: int | None = Field(default=None, ge=0, le=1439)
    days: list[int] | None = None
    enabled: bool | None = None


# ----------------------------------------------------------------------- meta
@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "ts": int(time.time() * 1000),
        "db": str(cfg.db_path),
        "readings": store.reading_count(),
        "mqtt": runtime.bus.status(),
        "ws_clients": runtime.hub.count,
    }


@app.get("/health")
def health_alias() -> dict[str, Any]:
    """Plain /health alias. Some tooling probes this path by convention."""
    return health()


@app.get("/api/state")
def state() -> dict[str, Any]:
    return runtime.snapshot()


@app.get("/api/tariff")
def get_tariff() -> dict[str, Any]:
    data = tariff.as_dict()
    data["note"] = (
        "# VERIFY: slab rates in backend/config.json are placeholders. "
        "Replace with the figures from a current WAPDA bill before quoting costs."
    )
    return data


# -------------------------------------------------------------------- history
@app.get("/api/history")
def history(
    start: int | None = Query(default=None, description="unix ms, inclusive"),
    end: int | None = Query(default=None, description="unix ms, inclusive"),
    limit: int = Query(default=cfg.history_default_limit, ge=1, le=cfg.history_max_limit),
    bucket: int | None = Query(default=None, ge=1, le=3600, description="aggregation bucket in seconds"),
    window: int | None = Query(default=None, ge=1, le=86_400, description="convenience: last N seconds"),
) -> dict[str, Any]:
    if window is not None:
        end = end or int(time.time() * 1000)
        start = end - window * 1000
    points = store.history(start_ms=start, end_ms=end, limit=limit, bucket_s=bucket)
    return {"count": len(points), "start": start, "end": end, "bucket": bucket, "points": points}


# --------------------------------------------------------------------- relays
@app.post("/api/relay")
def set_relay(cmd: RelayCommand) -> dict[str, Any]:
    delivered = runtime.set_relay(cmd.relay, cmd.state)
    return {
        "relay": cmd.relay,
        "state": cmd.state,
        "delivered": delivered,
        "broker": runtime.bus.broker_name,
        "relays": {"1": runtime.relays[1], "2": runtime.relays[2]},
    }


# ------------------------------------------------------------------ schedules
@app.get("/api/schedules")
def list_schedules() -> dict[str, Any]:
    items = store.list_schedules()
    return {"count": len(items), "schedules": items}


@app.post("/api/schedules", status_code=201)
def create_schedule(body: ScheduleIn) -> dict[str, Any]:
    if body.start_min == body.end_min:
        raise HTTPException(status_code=422, detail="start_min and end_min must differ")
    bad = [d for d in body.days if d < 0 or d > 6]
    if bad:
        raise HTTPException(status_code=422, detail=f"days must be 0-6, got {bad}")
    return store.create_schedule(
        name=body.name,
        relay=body.relay,
        start_min=body.start_min,
        end_min=body.end_min,
        days=body.days,
        enabled=body.enabled,
    )


@app.put("/api/schedules/{sid}")
def update_schedule(sid: int, body: SchedulePatch) -> dict[str, Any]:
    fields = body.model_dump(exclude_none=True)
    if fields.get("start_min") is not None and fields.get("end_min") is not None:
        if fields["start_min"] == fields["end_min"]:
            raise HTTPException(status_code=422, detail="start_min and end_min must differ")
    updated = store.update_schedule(sid, fields)
    if updated is None:
        raise HTTPException(status_code=404, detail="schedule not found")
    return updated


@app.delete("/api/schedules/{sid}", status_code=204)
def delete_schedule(sid: int) -> None:
    if not store.delete_schedule(sid):
        raise HTTPException(status_code=404, detail="schedule not found")


# ----------------------------------------------------------------- thresholds
@app.get("/api/threshold")
def get_threshold() -> dict[str, Any]:
    return runtime.rules.config.__dict__


@app.put("/api/threshold")
def set_threshold(body: ThresholdUpdate) -> dict[str, Any]:
    try:
        updated = runtime.rules.update(**body.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    runtime._broadcast({"type": "threshold", "rules": runtime.rules.snapshot().as_dict()})
    return updated.__dict__


@app.post("/api/rules/reset")
def reset_rules() -> dict[str, Any]:
    runtime.rules.reset()
    runtime.trip_load_w = None
    runtime._broadcast({"type": "rules", "rules": runtime.rules.snapshot().as_dict()})
    return {"tripped": runtime.rules.tripped, "rules": runtime.rules.snapshot().as_dict()}


# --------------------------------------------------------------------- alerts
@app.get("/api/alerts")
def alerts(limit: int = Query(default=50, ge=1, le=500)) -> dict[str, Any]:
    items = store.alerts(limit=limit)
    return {"count": len(items), "alerts": items}


@app.post("/api/alerts/clear")
def clear_alerts() -> dict[str, Any]:
    removed = store.clear_alerts()
    runtime._broadcast({"type": "alerts", "alerts": []})
    return {"removed": removed}


# ------------------------------------------------------------------ websocket
@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await runtime.hub.connect(ws)
    try:
        await ws.send_json(
            {
                "type": "snapshot",
                "state": runtime.snapshot(),
                "history": store.history(limit=180),
                "alerts": store.alerts(limit=40),
                "server_ts": int(time.time() * 1000),
            }
        )
        while True:
            # Client sends nothing of substance; this keeps the socket open and
            # surfaces disconnects promptly.
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        pass
    finally:
        await runtime.hub.disconnect(ws)


@app.get("/")
def root() -> dict[str, Any]:
    return {
        "name": "SolarSync",
        "docs": "/docs",
        "ws": "/ws",
        "endpoints": [
            "/api/health",
            "/api/state",
            "/api/history",
            "/api/relay",
            "/api/schedules",
            "/api/threshold",
            "/api/alerts",
            "/api/tariff",
            "/api/rules/reset",
        ],
    }
