"""WAPDA slab tariff engine.

Cost model
----------
Energy is priced *progressively*: each unit is charged at the rate of the slab
it falls into, so a 150 kWh month pays 100 units at the first rate plus 50 at
the second. That is how the WAPDA domestic tariff actually stacks, and it is
why a single "average rate" number cannot be used for a live counter -- the
counter has to know the month-to-date unit position to pick the marginal rate.

Taxes (GST / income tax / electricity duty) are separate editable fields in
config.json and are applied as a percentage of the energy charge only. The
fixed charge is a flat monthly amount and is never taxed here.

  # VERIFY: the slab boundaries and per-unit rates in config.json are
  # placeholders shaped like WAPDA domestic slabs. They are NOT authoritative.
  # Replace them from a real bill before quoting a rupee figure to anyone.
  # The engine's arithmetic is independent of the numbers, so swapping the
  # table is the only change required.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable


class TariffError(ValueError):
    """Raised when a slab table is malformed."""


@dataclass(frozen=True)
class Slab:
    """One tariff step. ``upto`` is the cumulative unit ceiling, None = open-ended."""

    upto: float | None
    rate: float
    label: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {"upto": self.upto, "rate": self.rate, "label": self.label}


@dataclass(frozen=True)
class Tax:
    name: str
    pct: float
    applies_to: str = "energy"

    def as_dict(self) -> dict[str, Any]:
        return {"name": self.name, "pct": self.pct, "applies_to": self.applies_to}


def _validate(slabs: list[Slab]) -> None:
    if not slabs:
        raise TariffError("tariff needs at least one slab")
    last = 0.0
    for i, s in enumerate(slabs):
        if s.upto is None:
            if i != len(slabs) - 1:
                raise TariffError("only the final slab may be open-ended")
            continue
        if s.upto <= last:
            raise TariffError(f"slab ceilings must ascend, got {s.upto} after {last}")
        last = s.upto
    if slabs[-1].upto is not None:
        raise TariffError("final slab must be open-ended (upto: null)")


class Tariff:
    """Progressive slab calculator. Pure, stateless, unit-tested."""

    def __init__(
        self,
        slabs: Iterable[Slab],
        fixed_charge: float = 0.0,
        taxes: Iterable[Tax] = (),
        currency: str = "PKR",
        unit: str = "kWh",
        verified: bool = False,
    ) -> None:
        self.slabs: list[Slab] = list(slabs)
        _validate(self.slabs)
        self.fixed_charge = float(fixed_charge)
        self.taxes: list[Tax] = list(taxes)
        self.currency = currency
        self.unit = unit
        self.verified = bool(verified)

    # ---------------------------------------------------------------- builders
    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Tariff":
        slabs = [
            Slab(
                upto=None if s.get("upto") is None else float(s["upto"]),
                rate=float(s["rate"]),
                label=str(s.get("label", "")),
            )
            for s in data.get("slabs", [])
        ]
        taxes = [
            Tax(str(t.get("name", "tax")), float(t.get("pct", 0.0)), str(t.get("applies_to", "energy")))
            for t in data.get("taxes", [])
        ]
        return cls(
            slabs=slabs,
            fixed_charge=float(data.get("fixed_charge", 0.0)),
            taxes=taxes,
            currency=str(data.get("currency", "PKR")),
            unit=str(data.get("unit", "kWh")),
            verified=bool(data.get("verified", False)),
        )

    def as_dict(self) -> dict[str, Any]:
        return {
            "currency": self.currency,
            "unit": self.unit,
            "verified": self.verified,
            "slabs": [s.as_dict() for s in self.slabs],
            "fixed_charge": self.fixed_charge,
            "taxes": [t.as_dict() for t in self.taxes],
            "tax_pct_total": self.tax_pct_total,
        }

    # ------------------------------------------------------------------- rates
    @property
    def tax_pct_total(self) -> float:
        return sum(t.pct for t in self.taxes if t.applies_to == "energy")

    def slab_for(self, kwh: float) -> Slab:
        """Slab containing the *marginal* unit at cumulative position ``kwh``."""
        kwh = max(0.0, float(kwh))
        for s in self.slabs:
            if s.upto is None or kwh < s.upto:
                return s
        return self.slabs[-1]

    def marginal_rate(self, kwh: float) -> float:
        """Per-unit price of the next unit consumed at position ``kwh``."""
        return self.slab_for(kwh).rate

    def slab_index(self, kwh: float) -> int:
        return self.slabs.index(self.slab_for(kwh))

    # -------------------------------------------------------------------- cost
    def energy_cost(self, kwh: float) -> float:
        """Progressive energy charge for ``kwh`` cumulative units, pre-tax."""
        remaining = max(0.0, float(kwh))
        if remaining == 0.0:
            return 0.0
        total = 0.0
        floor = 0.0
        for s in self.slabs:
            if s.upto is None:
                total += remaining * s.rate
                break
            span = s.upto - floor
            take = min(remaining, span)
            total += take * s.rate
            remaining -= take
            floor = s.upto
            if remaining <= 0.0:
                break
        return total

    def variable_cost(self, kwh: float) -> float:
        """Energy charge plus percentage taxes."""
        return self.energy_cost(kwh) * (1.0 + self.tax_pct_total / 100.0)

    def total_bill(self, kwh: float) -> float:
        """Full monthly bill for ``kwh`` units: energy + taxes + fixed charge."""
        return self.variable_cost(kwh) + self.fixed_charge

    def incremental_cost(self, delta_kwh: float, prior_kwh: float) -> float:
        """Cost of the next ``delta_kwh`` units starting from ``prior_kwh``.

        This is what the live counter adds per sample: the difference between
        the bill at the new position and the bill at the old one, so crossing a
        slab boundary mid-stream is priced correctly instead of being charged
        entirely at the old rate.
        """
        delta = max(0.0, float(delta_kwh))
        prior = max(0.0, float(prior_kwh))
        if delta == 0.0:
            return 0.0
        return self.variable_cost(prior + delta) - self.variable_cost(prior)

    def cost_of_units(self, kwh: float) -> float:
        """Convenience: variable cost of a standalone block of units from zero."""
        return self.variable_cost(kwh)
