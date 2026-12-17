import type { Cost } from '../api'
import { fmtPkr, fmtUnits } from '../format'

type Props = {
  cost: Cost | null
}

export function CostPanel({ cost }: Props) {
  const c = cost
  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Running cost</span>
        <span className="panel-note">{c ? c.currency : 'PKR'}</span>
      </div>

      <div className="stack" style={{ gap: 14 }}>
        <div>
          <div className="val-lg">
            {c ? fmtPkr(c.session_pkr) : '0.00'}
            <span className="val-unit">PKR</span>
          </div>
          <div className="micro" style={{ marginTop: 8 }}>
            This session · {c ? fmtUnits(c.session_grid_kwh) : '0.00'} kWh grid import
          </div>
        </div>

        <div className="bar">
          <div
            className={`bar-fill ${c && !c.verified ? 'warning' : 'secondary'}`}
            style={{ width: `${c ? Math.min(100, (c.month_units_kwh / 600) * 100) : 0}%` }}
          />
        </div>

        <div className="stack-sm">
          <Row label="Month to date" value={c ? `${fmtPkr(c.month_pkr)} PKR` : '---'} />
          <Row label="Units this month" value={c ? `${fmtUnits(c.month_units_kwh)} kWh` : '---'} />
          <Row
            label="Marginal rate"
            value={c ? `${fmtPkr(c.marginal_rate)} /kWh · slab ${c.slab}` : '---'}
          />
          <Row
            label="Solar offset"
            value={c ? `${fmtPkr(c.solar_offset_pkr)} PKR` : '---'}
            color="var(--solar)"
          />
        </div>

        {c && !c.verified && (
          <div className="row" style={{ gap: 8, paddingTop: 2 }}>
            <span className="dot warning" />
            <span className="micro" style={{ color: 'var(--warn)' }}>
              Tariff unverified — config.json slabs are placeholders
            </span>
          </div>
        )}
      </div>
    </section>
  )
}

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="row-between" style={{ gap: 12 }}>
      <span className="micro">{label}</span>
      <span className="val" style={{ color, whiteSpace: 'nowrap' }}>
        {value}
      </span>
    </div>
  )
}
