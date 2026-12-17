"""Loopback-only SolarSync lab. The separate MQTT application is app.main."""
import asyncio
from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
import signal
import sqlite3
import time
from typing import Annotated

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .terminal import DecisionFeed, event

ROOT = Path(__file__).resolve().parents[2]
TOOLS = ROOT / ".tools"
DB = ROOT / "backend/controller.sqlite3"
Watt = Annotated[int, Field(ge=0, le=8000)]
Priority = Annotated[int, Field(ge=0, le=2)]


class Sensors(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    minute: int = Field(ge=0, lt=1440)
    solar: Watt
    energy: int = Field(ge=0, le=4_000_000)
    reserve: int = Field(ge=0, le=100)
    grid: bool
    sensor: bool
    battery: bool
    limit: Watt
    loads: list[Watt] = Field(min_length=7, max_length=7)
    priorities: list[Priority] = Field(min_length=6, max_length=6)

    def frame(self, seq: int) -> str:
        flags = self.grid | self.sensor << 1 | self.battery << 2
        values = [seq, self.solar, self.energy, self.reserve, flags, self.limit,
                  *self.loads, *self.priorities, 3]
        return " ".join(map(str, values))


class Controller:
    def __init__(self, path: Path):
        self.lock = asyncio.Lock()
        self.process = None
        self.seq = 0
        self.feed = DecisionFeed()
        self.db = sqlite3.connect(path)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=NORMAL")
        self.db.execute("""CREATE TABLE IF NOT EXISTS telemetry (
            id INTEGER PRIMARY KEY, received_ms INTEGER, seq INTEGER, sensors TEXT,
            source TEXT, relay_mask INTEGER, load_w INTEGER, grid_w INTEGER,
            discharge_w INTEGER, charge_w INTEGER, uart_ms REAL, response TEXT)""")

    async def boot(self):
        await self.stop()
        env = dict(os.environ)
        env['LD_LIBRARY_PATH'] = str(TOOLS / 'usr/lib') + ':' + env.get('LD_LIBRARY_PATH', '')
        p = self.process = await asyncio.create_subprocess_exec(
            str(TOOLS / 'qemu/bin/qemu-system-xtensa'), '-M', 'esp32s3',
            '-nographic', '-monitor', 'none', '-serial', 'stdio', '-nic', 'none',
            '-kernel', str(TOOLS / 'controller.elf'),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, env=env)
        try:
            line = await asyncio.wait_for(p.stdout.readline(), 5)
            if line.strip() != b'READY SolarSync/1 ESP32-S3':
                raise RuntimeError(f'ESP32 did not boot: {line!r}')
            # The bare-metal UART is polled. Park the CPU between frames.
            p.send_signal(signal.SIGSTOP)
            self.feed = DecisionFeed()
            event(f"ESP32-S3 ready | QEMU PID {p.pid} | UART0 connected", 32)
            event("Open http://127.0.0.1:8765/ for live decisions. TIME uses the simulated clock.")
        except BaseException:
            await self.stop()
            raise

    async def stop(self):
        p, self.process = self.process, None
        if p is not None:
            if p.returncode is None:
                try:
                    p.kill()
                except ProcessLookupError:
                    pass
            await p.wait()
            event("ESP32-S3 offline | All virtual relays open", 31)

    async def read(self, sensors: Sensors):
        p = self.process
        if p is not None and p.returncode is not None:
            await self.stop()
        if p is None or p.returncode is not None:
            return {'error': 'ESP32 stopped'}
        self.seq = self.seq % 99999999 + 1
        tx = sensors.frame(self.seq)
        t0 = time.perf_counter()
        try:
            p.send_signal(signal.SIGCONT)
            p.stdin.write((tx + '\n').encode('ascii'))
            await p.stdin.drain()
            rx = (await asyncio.wait_for(p.stdout.readline(), 1.5)).decode('ascii').strip()
            p.send_signal(signal.SIGSTOP)
            ms = round(1000 * (time.perf_counter() - t0), 2)
            tag, seq, mask, load, grid, discharge, charge, source = rx.split()
            mask, load, grid, discharge, charge = map(int, (mask, load, grid, discharge, charge))
            if (tag != 'OUT' or int(seq) != self.seq or not 0 <= mask < 128
                    or source not in ('Solar', 'Battery', 'Hybrid', 'WAPDA', 'Blackout', 'Idle')
                    or load != sum(w for i, w in enumerate(sensors.loads) if mask & (1 << i))
                    or not 0 <= load <= sensors.limit or grid not in (0, load)
                    or not 0 <= charge <= 1000 or not 0 <= discharge <= 1000):
                raise ValueError('Invalid UART response')
        except (OSError, ValueError, TimeoutError):
            event("UART interrupted. No valid firmware reply.", 31)
            await self.stop()
            return {'error': 'UART interrupted'}
        with self.db:
            self.db.execute("""INSERT INTO telemetry VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?)""",
                (time.time_ns() // 1000000, self.seq, sensors.model_dump_json(), source, mask,
                 load, grid, discharge, charge, ms, rx))
        self.feed.show(sensors, source, mask, load, grid, discharge, charge, ms)
        return dict(source=source, mask=mask, load=load, grid=grid, discharge=discharge,
                    charge=charge, seq=self.seq, tx=tx, rx=rx, ms=ms, pid=p.pid)


@asynccontextmanager
async def lifespan(app: FastAPI):
    board = app.state.board = Controller(DB)
    try:
        await board.boot()
        yield
    finally:
        await board.stop()
        board.db.close()


app = FastAPI(lifespan=lifespan)


@app.websocket('/controller/ws')
async def uart(ws: WebSocket):
    host = ws.headers.get('host', '')
    if host.split(':')[0] not in ('127.0.0.1', 'localhost') or ws.headers.get('origin') != 'http://' + host:
        await ws.close(code=1008)
        return
    await ws.accept()
    event("Dashboard connected", 32)
    board = ws.app.state.board
    try:
        while True:
            try:
                msg = await ws.receive_json()
                async with board.lock:
                    if msg == 'stop':
                        await board.stop()
                        result = {'error': 'ESP32 stopped'}
                    elif msg == 'boot':
                        await board.boot()
                        result = {'booted': True}
                    else:
                        result = await board.read(Sensors.model_validate(msg))
            except (json.JSONDecodeError, ValidationError):
                result = {'error': 'Invalid sensor frame'}
            except (RuntimeError, OSError, TimeoutError):
                result = {'error': 'ESP32 boot failed'}
            await ws.send_json(result)
    except WebSocketDisconnect:
        event("Dashboard disconnected. Waiting for a connection.")


app.mount('/', StaticFiles(directory=ROOT / 'dist-lab', html=True, check_dir=False), name='dashboard')
