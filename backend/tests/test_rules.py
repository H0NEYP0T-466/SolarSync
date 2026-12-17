"""Unit tests for the rules engine.

Time is passed in explicitly as seconds, so every debounce, latch and cooldown
test is deterministic -- no sleeps, no flakiness.
"""

from __future__ import annotations

import pytest

from app.config import RulesConfig
from app.rules import (
    APPLIANCE_LEFT_ON,
    CONSUMPTION_STEP,
    OVERLOAD_TRIP,
    RulesEngine,
)
from app.schemas import Telemetry


def tel(load_w: float, solar_w: float = 0.0, relay_1: bool = False, relay_2: bool = False) -> Telemetry:
    return Telemetry(
        solar_w=solar_w,
        load_w=load_w,
        grid_w=max(0.0, load_w - solar_w),
        v_rms=220.0,
        relay_1=relay_1,
        relay_2=relay_2,
        ts=0,
    )


def engine(**overrides) -> RulesEngine:
    defaults = dict(
        overload_w=3000.0,
        overload_hold_s=3.0,
        appliance_on_w=2000.0,
        appliance_on_hold_s=600.0,
        step_w=5000.0,  # high by default so step alerts don't pollute other tests
        alert_cooldown_s=60.0,
    )
    defaults.update(overrides)
    return RulesEngine(RulesConfig(**defaults))


def codes(decision) -> list[str]:
    return [a.code for a in decision.alerts]


# ------------------------------------------------------------------- overload
def test_no_trip_below_threshold() -> None:
    e = engine()
    for i in range(10):
        d = e.evaluate(tel(2500), now=float(i))
        assert not d.relay_cutoff
        assert not e.tripped


def test_trip_after_hold_window() -> None:
    e = engine(overload_hold_s=3.0)
    assert not e.evaluate(tel(3500), now=0.0).relay_cutoff
    assert not e.evaluate(tel(3500), now=1.0).relay_cutoff
    assert not e.evaluate(tel(3500), now=2.9).relay_cutoff
    d = e.evaluate(tel(3500), now=3.0)
    assert d.relay_cutoff is True
    assert e.tripped is True
    assert OVERLOAD_TRIP in codes(d)


def test_short_spike_does_not_trip() -> None:
    """Motor inrush: a 2 s spike under a 3 s hold must not cut the house."""
    e = engine(overload_hold_s=3.0)
    e.evaluate(tel(4200), now=0.0)
    e.evaluate(tel(4200), now=2.0)
    d = e.evaluate(tel(400), now=3.0)  # spike ended
    assert not d.relay_cutoff
    assert not e.tripped


def test_timer_resets_when_load_falls_back() -> None:
    e = engine(overload_hold_s=3.0)
    e.evaluate(tel(3500), now=0.0)
    e.evaluate(tel(3500), now=2.0)
    e.evaluate(tel(500), now=2.5)  # back under the limit -> timer cleared
    e.evaluate(tel(3500), now=3.0)  # timer restarts here
    assert not e.evaluate(tel(3500), now=5.0).relay_cutoff
    assert e.evaluate(tel(3500), now=6.1).relay_cutoff


def test_trip_is_latched_and_not_repeated() -> None:
    e = engine(overload_hold_s=1.0)
    first = e.evaluate(tel(3500), now=0.0)
    second = e.evaluate(tel(3500), now=1.0)
    assert first.relay_cutoff is False
    assert second.relay_cutoff is True
    for i in range(2, 20):
        d = e.evaluate(tel(3500), now=float(i))
        assert d.relay_cutoff is False, "cutoff must fire once, not every sample"
        assert OVERLOAD_TRIP not in codes(d)


def test_reset_clears_latch_and_allows_retrip() -> None:
    e = engine(overload_hold_s=1.0)
    e.evaluate(tel(3500), now=0.0)
    assert e.evaluate(tel(3500), now=1.0).relay_cutoff
    e.reset()
    assert e.tripped is False
    assert not e.evaluate(tel(3500), now=10.0).relay_cutoff
    assert e.evaluate(tel(3500), now=11.0).relay_cutoff


def test_cutoff_does_not_report_its_own_load_drop_as_a_step() -> None:
    """The trip removes kilowatts; that drop is our action, not an anomaly."""
    e = engine(overload_hold_s=1.0, step_w=500.0)
    e.evaluate(tel(3800), now=0.0)
    d = e.evaluate(tel(3800), now=1.0)
    assert d.relay_cutoff
    after = e.evaluate(tel(1200), now=2.0)  # relays now open
    assert CONSUMPTION_STEP not in codes(after)


def test_step_detection_resumes_after_the_suppressed_sample() -> None:
    e = engine(overload_hold_s=1.0, step_w=500.0)
    e.evaluate(tel(3800), now=0.0)
    e.evaluate(tel(3800), now=1.0)
    e.evaluate(tel(1200), now=2.0)  # suppressed
    d = e.evaluate(tel(2600), now=3.0)  # a real appliance switching on
    assert CONSUMPTION_STEP in codes(d)


def test_exactly_at_threshold_does_not_trip() -> None:
    e = engine(overload_w=3000.0, overload_hold_s=1.0)
    e.evaluate(tel(3000), now=0.0)
    assert not e.evaluate(tel(3000), now=2.0).relay_cutoff


# ------------------------------------------------------- appliance left on
def test_appliance_left_on_after_hold() -> None:
    e = engine(appliance_on_w=2000.0, appliance_on_hold_s=600.0)
    assert APPLIANCE_LEFT_ON not in codes(e.evaluate(tel(2500), now=0.0))
    assert APPLIANCE_LEFT_ON not in codes(e.evaluate(tel(2500), now=300.0))
    d = e.evaluate(tel(2500), now=600.0)
    assert APPLIANCE_LEFT_ON in codes(d)
    assert d.alerts[0].severity == "warning"


def test_appliance_timer_resets_when_load_drops() -> None:
    e = engine(appliance_on_w=2000.0, appliance_on_hold_s=600.0)
    e.evaluate(tel(2500), now=0.0)
    e.evaluate(tel(300), now=500.0)  # off
    e.evaluate(tel(2500), now=600.0)  # back on, timer restarts
    assert APPLIANCE_LEFT_ON not in codes(e.evaluate(tel(2500), now=1100.0))
    assert APPLIANCE_LEFT_ON in codes(e.evaluate(tel(2500), now=1201.0))


def test_appliance_alert_is_deduped_by_cooldown() -> None:
    e = engine(appliance_on_w=2000.0, appliance_on_hold_s=10.0, alert_cooldown_s=100.0)
    e.evaluate(tel(2500), now=0.0)
    assert APPLIANCE_LEFT_ON in codes(e.evaluate(tel(2500), now=10.0))
    assert APPLIANCE_LEFT_ON not in codes(e.evaluate(tel(2500), now=20.0))
    assert APPLIANCE_LEFT_ON in codes(e.evaluate(tel(2500), now=111.0))


# ---------------------------------------------------------- consumption step
def test_positive_step_detected() -> None:
    e = engine(step_w=900.0)
    e.evaluate(tel(300), now=0.0)
    d = e.evaluate(tel(1500), now=1.0)
    assert CONSUMPTION_STEP in codes(d)
    assert "1200 W" in d.alerts[0].message


def test_negative_step_detected() -> None:
    e = engine(step_w=900.0)
    e.evaluate(tel(1500), now=0.0)
    d = e.evaluate(tel(300), now=1.0)
    assert CONSUMPTION_STEP in codes(d)


def test_step_below_threshold_ignored() -> None:
    e = engine(step_w=900.0)
    e.evaluate(tel(1000), now=0.0)
    assert CONSUMPTION_STEP not in codes(e.evaluate(tel(1800), now=1.0))


def test_first_sample_never_reports_a_step() -> None:
    e = engine(step_w=10.0)
    assert CONSUMPTION_STEP not in codes(e.evaluate(tel(5000), now=0.0))


def test_step_deduped_within_cooldown() -> None:
    e = engine(step_w=500.0, alert_cooldown_s=30.0)
    e.evaluate(tel(100), now=0.0)
    assert CONSUMPTION_STEP in codes(e.evaluate(tel(1000), now=1.0))
    assert CONSUMPTION_STEP not in codes(e.evaluate(tel(2000), now=5.0))
    assert CONSUMPTION_STEP in codes(e.evaluate(tel(3000), now=40.0))


# ------------------------------------------------------------------ settings
def test_runtime_threshold_update() -> None:
    e = engine(overload_w=3000.0)
    e.update(overload_w=5000.0)
    assert e.config.overload_w == 5000.0
    e.evaluate(tel(4000), now=0.0)
    assert not e.evaluate(tel(4000), now=10.0).relay_cutoff


def test_runtime_update_rejects_unknown_field() -> None:
    e = engine()
    with pytest.raises(ValueError):
        e.update(not_a_rule=1.0)


def test_snapshot_reports_progress() -> None:
    e = engine(overload_hold_s=3.0)
    e.evaluate(tel(3500), now=0.0)
    snap = e.evaluate(tel(3500), now=2.0)
    assert snap is not None
    s = e.snapshot().as_dict()
    assert s["tripped"] is False
    assert s["load_w"] == pytest.approx(3500.0)
    assert s["overload_elapsed_s"] == pytest.approx(2.0)


# ------------------------------------------------------------- grid derivation
def test_grid_is_derived_when_node_omits_it() -> None:
    t = Telemetry.from_payload({"solar_w": 1200, "load_w": 1800, "v_rms": 220, "ts": 1})
    assert t.grid_w == pytest.approx(600.0)


def test_grid_never_negative_when_solar_exceeds_load() -> None:
    t = Telemetry.from_payload({"solar_w": 3000, "load_w": 900})
    assert t.grid_w == 0.0


def test_payload_tolerates_garbage() -> None:
    t = Telemetry.from_payload({"solar_w": "n/a", "load_w": None, "v_rms": 219.4})
    assert t.solar_w == 0.0
    assert t.load_w == 0.0
    assert t.v_rms == pytest.approx(219.4)
