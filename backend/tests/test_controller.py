"""Exercise the actual Xtensa binary, virtual serial port and SQLite bridge."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import controller

SENSORS = dict(minute=600, solar=1732, energy=2400000, reserve=20, grid=True,
               sensor=True, battery=True, limit=3500, loads=[150,150,60,100,0,0,0],
               priorities=[0,1,0,2,2,2])
HEADERS = {"origin": "http://127.0.0.1:8765", "host": "127.0.0.1:8765"}


@pytest.fixture
def lab(monkeypatch, tmp_path):
    if not (controller.TOOLS / 'controller.elf').exists():
        pytest.skip("Run npm run test:lab to install the toolchain and build the ESP32 firmware")
    monkeypatch.setattr(controller, "DB", tmp_path / 'test.sqlite3')
    with TestClient(controller.app) as client:
        with client.websocket_connect('/controller/ws', headers=HEADERS) as ws:
            def exchange(frame):
                ws.send_json(frame)
                return ws.receive_json()
            yield exchange


def test_embedded_power_paths(lab):
    initial = lab(SENSORS)
    assert (initial["source"], initial["mask"], initial["charge"]) == ("Solar", 15, 1000)
    heavy = dict(SENSORS, loads=[150,150,60,100,0,1500,0])
    hybrid = lab(heavy)
    assert hybrid["rx"] == "OUT 2 47 1960 0 228 0 Hybrid"
    cloud = dict(heavy, solar=520)
    assert lab(cloud)["grid"] == 1960
    outage = lab(dict(cloud, grid=False))
    assert outage["mask"] == 15 and outage["load"] == 460 and outage["grid"] == 0
    assert lab(dict(cloud, grid=False, sensor=False))["source"] == "Blackout"
    assert lab(dict(SENSORS, solar=0))["source"] == "Battery"
    assert lab(dict(SENSORS, solar=0, energy=800000))["source"] == "WAPDA"
    assert lab(dict(SENSORS, solar=460))["source"] == "Solar"
    assert lab(dict(SENSORS, loads=[0]*7))["source"] == "Idle"


def test_stop_restart_and_sqlite(lab):
    first = lab(SENSORS)
    assert 'error' in lab('stop')
    assert 'error' in lab(SENSORS)
    assert lab('boot') == {'booted': True}
    restarted = lab(dict(SENSORS, battery=False, solar=0))
    assert restarted['pid'] != first['pid']
    assert restarted['grid'] == 460
    with sqlite3.connect(controller.DB) as db:
        assert db.execute("select source from telemetry order by id").fetchall() == [('Solar',),('WAPDA',)]


def test_frame_validation_and_priority(lab):
    for invalid in [dict(solar=-1), dict(energy=4000001), dict(loads=[10]), dict(grid='yes')]:
        assert 'error' in lab(dict(SENSORS, **invalid))
    reply = lab(dict(SENSORS, limit=210, loads=[150,150,60,100,0,0,100]))
    assert reply['seq'] == 1
    assert reply['mask'] == 5 and reply['load'] == 210
