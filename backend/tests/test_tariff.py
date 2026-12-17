"""Unit tests for the WAPDA slab tariff engine.

The tariff table here is deliberately synthetic (10/20/30 per unit) so the
arithmetic is checkable by hand. The real table lives in config.json and is
marked unverified on purpose.
"""

from __future__ import annotations

import pytest

from app.tariff import Slab, Tariff, TariffError


def make_tariff() -> Tariff:
    return Tariff(
        slabs=[Slab(100, 10.0, "01-100"), Slab(200, 20.0, "101-200"), Slab(None, 30.0, "201+")],
        fixed_charge=0.0,
        currency="PKR",
    )


def make_tariff_taxed(tax_pct: float, fixed: float = 0.0) -> Tariff:
    from app.tariff import Tax

    return Tariff(
        slabs=[Slab(100, 10.0, "01-100"), Slab(200, 20.0, "101-200"), Slab(None, 30.0, "201+")],
        fixed_charge=fixed,
        taxes=[Tax("GST", tax_pct)],
    )


# ------------------------------------------------------------------ slab math
def test_zero_units_costs_nothing() -> None:
    assert make_tariff().energy_cost(0) == 0.0


def test_first_slab_only() -> None:
    assert make_tariff().energy_cost(50) == pytest.approx(500.0)


def test_exact_slab_boundary() -> None:
    # 100 units, all at the first rate.
    assert make_tariff().energy_cost(100) == pytest.approx(1000.0)


def test_second_slab_progressive() -> None:
    # 100 @ 10 + 50 @ 20
    assert make_tariff().energy_cost(150) == pytest.approx(2000.0)


def test_third_slab_progressive() -> None:
    # 100 @ 10 + 100 @ 20 + 50 @ 30
    assert make_tariff().energy_cost(250) == pytest.approx(4500.0)


def test_open_ended_slab() -> None:
    # 1000 units: 1000 + 2000 + 800 @ 30
    assert make_tariff().energy_cost(1000) == pytest.approx(1000 + 2000 + 24_000)


def test_negative_units_are_clamped() -> None:
    assert make_tariff().energy_cost(-25) == 0.0


# --------------------------------------------------------------- marginal rate
@pytest.mark.parametrize(
    ("kwh", "expected"),
    [(0, 10.0), (99.9, 10.0), (100, 20.0), (199.9, 20.0), (200, 30.0), (5000, 30.0)],
)
def test_marginal_rate_picks_containing_slab(kwh: float, expected: float) -> None:
    assert make_tariff().marginal_rate(kwh) == pytest.approx(expected)


def test_slab_label_is_exposed() -> None:
    assert make_tariff().slab_for(250).label == "201+"


# -------------------------------------------------------------------- taxes
def test_tax_applies_to_energy_charge_only() -> None:
    t = make_tariff_taxed(tax_pct=10.0, fixed=50.0)
    assert t.energy_cost(150) == pytest.approx(2000.0)
    assert t.variable_cost(150) == pytest.approx(2200.0)
    assert t.total_bill(150) == pytest.approx(2250.0)


def test_tax_pct_total_sums_energy_taxes() -> None:
    from app.tariff import Tax

    t = Tariff(
        slabs=[Slab(None, 10.0)],
        taxes=[Tax("GST", 18.0), Tax("Duty", 1.5), Tax("Other", 5.0, applies_to="fixed")],
    )
    assert t.tax_pct_total == pytest.approx(19.5)


# ------------------------------------------------------- incremental costing
def test_incremental_cost_inside_one_slab() -> None:
    t = make_tariff()
    assert t.incremental_cost(10, 50) == pytest.approx(100.0)


def test_incremental_cost_crosses_boundary() -> None:
    # From 95 to 105: 5 @ 10 + 5 @ 20 = 150
    t = make_tariff()
    assert t.incremental_cost(10, 95) == pytest.approx(150.0)


def test_incremental_cost_equals_difference_of_bills() -> None:
    t = make_tariff_taxed(18.0)
    for prior in (0, 90, 150, 400):
        for delta in (0.5, 7, 33):
            expected = t.variable_cost(prior + delta) - t.variable_cost(prior)
            assert t.incremental_cost(delta, prior) == pytest.approx(expected)


def test_incremental_cost_zero_delta() -> None:
    assert make_tariff().incremental_cost(0, 123) == 0.0


def test_incremental_cost_negative_delta_is_zero() -> None:
    assert make_tariff().incremental_cost(-5, 123) == 0.0


def test_sum_of_increments_equals_total() -> None:
    """The live counter adds increments; they must reconstruct the bill."""
    t = make_tariff_taxed(18.0)
    position = 0.0
    total = 0.0
    for _ in range(500):
        total += t.incremental_cost(0.5, position)
        position += 0.5
    assert total == pytest.approx(t.variable_cost(position), rel=1e-9)


# --------------------------------------------------------------- validation
def test_rejects_empty_table() -> None:
    with pytest.raises(TariffError):
        Tariff(slabs=[])


def test_rejects_non_ascending_ceilings() -> None:
    with pytest.raises(TariffError):
        Tariff(slabs=[Slab(200, 10.0), Slab(100, 20.0), Slab(None, 30.0)])


def test_rejects_open_ended_slab_in_the_middle() -> None:
    with pytest.raises(TariffError):
        Tariff(slabs=[Slab(None, 10.0), Slab(200, 20.0)])


def test_rejects_table_without_open_end() -> None:
    with pytest.raises(TariffError):
        Tariff(slabs=[Slab(100, 10.0), Slab(200, 20.0)])


# ------------------------------------------------------------------- config
def test_from_dict_roundtrip() -> None:
    data = {
        "currency": "PKR",
        "verified": False,
        "slabs": [{"upto": 100, "rate": 10.0, "label": "01-100"}, {"upto": None, "rate": 20.0, "label": "101+"}],
        "fixed_charge": 100.0,
        "taxes": [{"name": "GST", "pct": 18.0, "applies_to": "energy"}],
    }
    t = Tariff.from_dict(data)
    assert t.currency == "PKR"
    assert t.verified is False
    assert t.marginal_rate(150) == 20.0
    assert t.total_bill(100) == pytest.approx(1000.0 * 1.18 + 100.0)
    assert t.as_dict()["tax_pct_total"] == pytest.approx(18.0)


def test_repo_config_loads_and_is_marked_unverified() -> None:
    """Guards against someone quietly publishing placeholder prices as fact."""
    from app.config import load_config, tariff_block

    t = Tariff.from_dict(tariff_block(load_config()))
    assert t.verified is False
    assert len(t.slabs) >= 2
    assert t.slabs[-1].upto is None
