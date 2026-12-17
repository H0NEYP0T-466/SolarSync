import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Sample } from '../api'
import { fmtShortClock, fmtWatts } from '../format'

type Props = {
  samples: Sample[]
  threshold: number
  tripped: boolean
}

type TipPayload = {
  dataKey?: string | number
  value?: number
  color?: string
  name?: string
}

type TipProps = {
  active?: boolean
  payload?: TipPayload[]
  label?: number | string
}

const SERIES_LABEL: Record<string, string> = {
  solar_w: 'Solar',
  load_w: 'Load',
  grid_w: 'Grid draw',
}

const SERIES_COLOR: Record<string, string> = {
  solar_w: '#10B981',
  load_w: '#F7F8F8',
  grid_w: '#7170FF',
}

function ChartTip({ active, payload, label }: TipProps) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div
      style={{
        background: '#191A1B',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: 8,
        padding: '10px 12px',
        boxShadow: 'rgba(0,0,0,0.4) 0px 2px 4px',
        minWidth: 150,
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 400,
          color: '#62666D',
          marginBottom: 8,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {typeof label === 'number' ? fmtShortClock(label) : label}
      </div>
      {payload.map((p) => (
        <div
          key={String(p.dataKey)}
          style={{ display: 'flex', gap: 14, justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              color: '#8A8F98',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: SERIES_COLOR[String(p.dataKey)] ?? p.color,
              }}
            />
            {SERIES_LABEL[String(p.dataKey)] ?? p.dataKey}
          </span>
          <span
            style={{
              fontSize: 12,
              fontWeight: 510,
              color: '#F7F8F8',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {fmtWatts(Number(p.value ?? 0))} W
          </span>
        </div>
      ))}
    </div>
  )
}

export function ChartPanel({ samples, threshold, tripped }: Props) {
  const hasData = samples.length > 0

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Live power</span>
        <div className="chart-legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--solar)' }} />
            <span className="micro">Solar</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--load)' }} />
            <span className="micro">Load</span>
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--grid)' }} />
            <span className="micro">Grid</span>
          </span>
        </div>
        <span className="panel-note">{samples.length}/240 s</span>
      </div>

      <div className="chart-wrap">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={samples} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="ts"
                type="number"
                domain={['dataMin', 'dataMax']}
                tickFormatter={(v: number) => fmtShortClock(v)}
                axisLine={false}
                tick={{ fill: '#62666D', fontSize: 11, fontFamily: 'Inter' }}
                tickLine={false}
                tickMargin={10}
                minTickGap={64}
              />
              <YAxis
                domain={[0, 'auto']}
                tickFormatter={(v: number) => fmtWatts(v)}
                axisLine={false}
                tick={{ fill: '#62666D', fontSize: 11, fontFamily: 'Inter' }}
                tickLine={false}
                tickMargin={8}
                width={54}
              />
              <Tooltip
                content={<ChartTip />}
                cursor={{ stroke: 'rgba(255,255,255,0.16)', strokeWidth: 1 }}
              />
              {threshold > 0 && (
                <ReferenceLine
                  y={threshold}
                  stroke={tripped ? '#F2555A' : '#F5B544'}
                  strokeDasharray="4 4"
                  strokeOpacity={0.6}
                  label={{
                    value: 'Limit',
                    position: 'insideTopRight',
                    fill: tripped ? '#F2555A' : '#F5B544',
                    fontSize: 10,
                    fontFamily: 'Inter',
                    fontWeight: 510,
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="solar_w"
                stroke="#10B981"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="load_w"
                stroke="#F7F8F8"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="grid_w"
                stroke="#7170FF"
                strokeWidth={1.5}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="chart-empty">Waiting for telemetry</div>
        )}
      </div>
    </section>
  )
}
