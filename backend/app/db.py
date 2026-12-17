"""SQLite persistence.

One connection, one lock. SQLite in WAL mode handles a 1 Hz writer plus a
handful of dashboard readers without contention, and a lab demo does not
justify a server database.

Timestamps are Unix milliseconds throughout, matching the telemetry ``ts``
field the node publishes.
"""

from __future__ import annotations

import sqlite3
import threading
from pathlib import Path
from typing import Any, Iterable

from .schemas import Alert, Telemetry

SCHEMA = """
CREATE TABLE IF NOT EXISTS readings (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    ts       INTEGER NOT NULL,
    solar_w  REAL    NOT NULL,
    load_w   REAL    NOT NULL,
    grid_w   REAL    NOT NULL,
    v_rms    REAL    NOT NULL,
    relay_1  INTEGER NOT NULL,
    relay_2  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_readings_ts ON readings(ts);

CREATE TABLE IF NOT EXISTS alerts (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    ts       INTEGER NOT NULL,
    severity TEXT    NOT NULL,
    code     TEXT    NOT NULL,
    message  TEXT    NOT NULL,
    source   TEXT    NOT NULL DEFAULT 'rules'
);
CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts(ts);

CREATE TABLE IF NOT EXISTS schedules (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL,
    relay      INTEGER NOT NULL CHECK (relay IN (1, 2)),
    start_min  INTEGER NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
    end_min    INTEGER NOT NULL CHECK (end_min BETWEEN 0 AND 1439),
    days       TEXT    NOT NULL DEFAULT '0,1,2,3,4,5,6',
    enabled    INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
);
"""


class Store:
    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA synchronous=NORMAL")
            self._conn.executescript(SCHEMA)
            self._conn.commit()

    # ------------------------------------------------------------------ writes
    def insert_reading(self, t: Telemetry) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO readings (ts, solar_w, load_w, grid_w, v_rms, relay_1, relay_2)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    t.ts,
                    t.solar_w,
                    t.load_w,
                    t.grid_w,
                    t.v_rms,
                    int(t.relay_1),
                    int(t.relay_2),
                ),
            )
            self._conn.commit()

    def insert_alert(self, a: Alert) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO alerts (ts, severity, code, message, source) VALUES (?, ?, ?, ?, ?)",
                (a.ts, a.severity, a.code, a.message, a.source),
            )
            self._conn.commit()

    def clear_alerts(self) -> int:
        with self._lock:
            cur = self._conn.execute("DELETE FROM alerts")
            self._conn.commit()
            return cur.rowcount

    # ------------------------------------------------------------------ reads
    def history(
        self,
        start_ms: int | None = None,
        end_ms: int | None = None,
        limit: int = 900,
        bucket_s: int | None = None,
    ) -> list[dict[str, Any]]:
        """Newest ``limit`` rows in range, returned oldest-first for charting.

        With ``bucket_s`` set, rows are averaged into fixed buckets so a long
        range still renders as a readable line instead of 40k vertices.
        """
        limit = max(1, min(int(limit), 5000))
        where = []
        params: list[Any] = []
        if start_ms is not None:
            where.append("ts >= ?")
            params.append(int(start_ms))
        if end_ms is not None:
            where.append("ts <= ?")
            params.append(int(end_ms))
        clause = f"WHERE {' AND '.join(where)}" if where else ""

        if not bucket_s or bucket_s <= 1:
            sql = (
                "SELECT ts, solar_w, load_w, grid_w, v_rms, relay_1, relay_2 FROM readings "
                f"{clause} ORDER BY ts DESC LIMIT ?"
            )
            params.append(limit)
            with self._lock:
                rows = self._conn.execute(sql, params).fetchall()
            return [dict(r) for r in reversed(rows)]

        bucket_ms = int(bucket_s) * 1000
        sql = (
            "SELECT (ts / ?) * ? AS ts,"
            " AVG(solar_w) AS solar_w, AVG(load_w) AS load_w, AVG(grid_w) AS grid_w,"
            " AVG(v_rms) AS v_rms, AVG(relay_1) AS relay_1, AVG(relay_2) AS relay_2"
            f" FROM (SELECT * FROM readings {clause} ORDER BY ts DESC LIMIT ?)"
            " GROUP BY ts / ? ORDER BY ts ASC"
        )
        with self._lock:
            rows = self._conn.execute(
                sql, [bucket_ms, bucket_ms, *params, limit, bucket_ms]
            ).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["relay_1"] = bool(round(d["relay_1"]))
            d["relay_2"] = bool(round(d["relay_2"]))
            out.append(d)
        return out

    def alerts(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT ts, severity, code, message, source FROM alerts ORDER BY ts DESC, id DESC LIMIT ?",
                (max(1, min(int(limit), 500)),),
            ).fetchall()
        return [dict(r) for r in rows]

    def grid_energy_kwh(self, since_ms: int) -> float:
        """Sum of grid import since ``since_ms``, integrated at 1 Hz.

        Each row is one second of draw, so Wh = sum(watts) / 3600.
        """
        with self._lock:
            row = self._conn.execute(
                "SELECT COALESCE(SUM(grid_w), 0) AS w FROM readings WHERE ts >= ?",
                (int(since_ms),),
            ).fetchone()
        return float(row["w"]) / 3600.0 / 1000.0

    def reading_count(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS n FROM readings").fetchone()
        return int(row["n"])

    def last_ts(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COALESCE(MAX(ts), 0) AS ts FROM readings").fetchone()
        return int(row["ts"])

    # -------------------------------------------------------------- schedules
    def list_schedules(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, name, relay, start_min, end_min, days, enabled, created_at"
                " FROM schedules ORDER BY start_min ASC, id ASC"
            ).fetchall()
        return [_schedule_row(r) for r in rows]

    def get_schedule(self, sid: int) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT id, name, relay, start_min, end_min, days, enabled, created_at"
                " FROM schedules WHERE id = ?",
                (int(sid),),
            ).fetchone()
        return _schedule_row(row) if row else None

    def create_schedule(
        self, name: str, relay: int, start_min: int, end_min: int, days: Iterable[int], enabled: bool
    ) -> dict[str, Any]:
        days_str = ",".join(str(d) for d in sorted(set(int(x) for x in days)))
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO schedules (name, relay, start_min, end_min, days, enabled, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (name, int(relay), int(start_min), int(end_min), days_str, int(enabled), _now_ms()),
            )
            self._conn.commit()
            sid = int(cur.lastrowid)
        got = self.get_schedule(sid)
        assert got is not None
        return got

    def update_schedule(self, sid: int, fields: dict[str, Any]) -> dict[str, Any] | None:
        allowed = {"name", "relay", "start_min", "end_min", "days", "enabled"}
        sets, params = [], []
        for key, value in fields.items():
            if key not in allowed or value is None:
                continue
            if key == "days":
                value = ",".join(str(d) for d in sorted(set(int(x) for x in value)))
            if key == "enabled":
                value = int(bool(value))
            if key in ("relay", "start_min", "end_min"):
                value = int(value)
            sets.append(f"{key} = ?")
            params.append(value)
        if not sets:
            return self.get_schedule(sid)
        params.append(int(sid))
        with self._lock:
            self._conn.execute(f"UPDATE schedules SET {', '.join(sets)} WHERE id = ?", params)
            self._conn.commit()
        return self.get_schedule(sid)

    def delete_schedule(self, sid: int) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM schedules WHERE id = ?", (int(sid),))
            self._conn.commit()
            return cur.rowcount > 0

    # ------------------------------------------------------------------ close
    def close(self) -> None:
        with self._lock:
            self._conn.close()


def _schedule_row(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d["days"] = [int(x) for x in str(d["days"]).split(",") if x != ""]
    d["enabled"] = bool(d["enabled"])
    return d


def _now_ms() -> int:
    import time

    return int(time.time() * 1000)
