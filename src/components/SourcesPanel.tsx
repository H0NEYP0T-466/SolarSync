import type { CSSProperties } from 'react'
import type { Sample, Snapshot } from '../api'
import { fmtKw, fmtWatts } from '../format'

type Props = {
  sample: Sample | null
  source: Snapshot['source'] | undefined
  overloadW: number
}

const SCALE_W = 6000

function pct(v: number): number {
  return Math.max(0, Math.min(100, (v / SCALE_W) * 100))
}

const SOURCE_COLOR: Record<string, string> = {
  solar: 'var(--solar)',
  mixed: 'var(--warn)',
  grid: 'var(--grid)',
  idle: 'var(--text-4)',
}

export function SourcesPanel({ sample, source, overloadW }: Props) {
  const solar = sample?.solar_w ?? 0
  const load = sample?.load_w ?? 0
  const grid = sample?.grid_w ?? 0
  const over = load > overloadW
  const mode = source ?? 'idle'

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Sources</span>
        <span className="panel-note">{sample ? `${sample.v_rms.toFixed(1)} V RMS` : 'No data'}</span>
      </div>

      <div>
        <Readout
          label="Solar"
          dot={solar > 1 ? 'solar' : 'off'}
          barClass="solar"
          bar={pct(solar)}
          value={fmtWatts(solar)}
        />
        <Readout
          label="Load"
          dot={over ? 'alert' : 'load'}
          barClass={over ? 'alert' : ''}
          bar={pct(load)}
          value={fmtWatts(load)}
        />
        <Readout
          label="Grid draw"
          dot={grid > 1 ? 'grid' : 'off'}
          barClass="grid"
          bar={pct(grid)}
          value={fmtWatts(grid)}
        />
      </div>

      <div
        className="row-between"
        style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}
      >
        <span className="micro">Supply mode</span>
        <span className="val" style={{ color: SOURCE_COLOR[mode], textTransform: 'capitalize' }}>
          {mode}
        </span>
      </div>

      <div className="row-between" style={{ marginTop: 8 }}>
        <span className="micro">Total load</span>
        <span className="val">{fmtKw(load)} kW</span>
      </div>
    </section>
  )
}

function Readout({
  label,
  dot,
  bar,
  barClass,
  value,
}: {
  label: string
  dot: string
  bar: number
  barClass: string
  value: string
}) {
  return (
    <div className="readout">
      <span className={`dot ${dot === 'solar' ? '' : dot}`} style={dotStyle(dot)} />
      <div className="readout-main">
        <span className="micro">{label}</span>
        <div className="bar">
          <div className={`bar-fill ${barClass}`} style={{ width: `${bar}%` }} />
        </div>
      </div>
      <div className="readout-value">
        <span className="val">{value}</span>
        <span className="micro" style={{ marginLeft: 3 }}>
          W
        </span>
      </div>
    </div>
  )
}

function dotStyle(dot: string): CSSProperties | undefined {
  if (dot === 'solar') return { background: 'var(--solar)' }
  if (dot === 'load') return { background: 'var(--load)' }
  if (dot === 'grid') return { background: 'var(--grid)' }
  return undefined
}
