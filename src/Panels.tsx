import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  BatteryCharging,
  CircuitBoard,
  Download,
  FastForward,
  Radio,
  Sun,
  UtilityPole,
  Zap,
} from 'lucide-react'
import {
  appliances,
  capacity,
  clock,
  devices,
  explanation,
  forecast,
  inverter,
  measure,
  priorities,
  type Change,
  type Point,
  type Rule,
  type Session,
} from './model'
import { useLive } from './useLive'

type Props = { s: Session; change: Change }
function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  )
}
function Toggle({ label, checked, click }: { label: string; checked: boolean; click: () => void }) {
  return (
    <button role="switch" aria-label={label} aria-checked={checked} onClick={click}>
      <span className="switch" />
    </button>
  )
}
const hourMinute = (m: number) =>
  [Math.floor(m / 60), m % 60].map((n) => String(n).padStart(2, '0')).join(':')
const kwh = (n: number) => n.toFixed(3) + ' kWh'
const money = (n: number) =>
  'PKR ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function Automation({ s, change }: Props) {
  const r = measure(s)
  return (
    <>
      <section className="panel pad">
        <h2>Power management</h2>
        <div className="fields">
          <label>
            Battery backup
            <select
              value={Number(s.battery)}
              onChange={(e) => change({ battery: !!+e.target.value }, 'Battery backup changed')}
            >
              <option value={1}>Enabled · 4 kWh</option>
              <option value={0}>Disconnected</option>
            </select>
          </label>
          <label>
            Minimum charge
            <select
              value={s.reserve}
              onChange={(e) => change({ reserve: +e.target.value }, 'Battery reserve changed')}
            >
              {[0, 10, 20, 30, 40, 50, 60, 70, 80].map((n) => (
                <option value={n} key={n}>
                  {n}%
                </option>
              ))}
            </select>
          </label>
          <label>
            Home power limit
            <select
              value={s.limit}
              onChange={(e) => change({ limit: +e.target.value }, 'Home limit changed')}
            >
              {[500, 1000, 1500, 2000, 3000, 3500, 5000, 8000].map((n) => (
                <option value={n} key={n}>
                  {n.toLocaleString('en-US')} W
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>
          The battery can supply or absorb up to {inverter} W. WAPDA takes the entire load if solar and
          storage fall short. During an outage or overload, the controller serves essential devices first,
          then normal and flexible devices in table order. Custom load comes last.
        </p>
      </section>
      <section className="panel pad">
        <h2>Appliance schedules</h2>
        <p>
          Enable a daily window to run an appliance automatically. Overnight windows cross midnight. A manual
          switch overrides and disables its schedule.
        </p>
        <div className="scroll">
          <table className="rules">
            <thead>
              <tr>
                <th>Appliance</th>
                <th>Priority</th>
                <th>Start</th>
                <th>Stop</th>
                <th>Schedule</th>
                <th>Relay</th>
              </tr>
            </thead>
            <tbody>
              {devices.map((id) => {
                const rule = s.rules[id]
                const name = appliances[id].name
                function set(edit: Partial<Rule>) {
                  change(
                    { rules: { ...s.rules, [id]: { ...rule, ...edit } } },
                    name + ' · automation changed',
                  )
                }
                return (
                  <tr key={id}>
                    <td>{name}</td>
                    <td>
                      <select
                        aria-label={name + ' priority'}
                        value={rule.priority}
                        onChange={(e) => set({ priority: +e.target.value })}
                      >
                        {priorities.map((p, i) => (
                          <option value={i} key={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </td>
                    {(['from', 'to'] as const).map((key) => (
                      <td key={key}>
                        <input
                          type="time"
                          aria-label={name + ' ' + key}
                          value={hourMinute(rule[key])}
                          onChange={(e) => {
                            if (!e.target.value) return
                            const [h, m] = e.target.value.split(':').map(Number)
                            set({ [key]: h * 60 + m })
                          }}
                        />
                      </td>
                    ))}
                    <td>
                      <Toggle
                        label={name + ' schedule'}
                        checked={rule.enabled}
                        click={() => set({ enabled: !rule.enabled })}
                      />
                      {rule.enabled && rule.from === rule.to && <small>All day</small>}
                    </td>
                    <td>
                      {r.powered[id] ? (
                        <b className="Solar">On</b>
                      ) : r.request[id] ? (
                        <em>Suspended</em>
                      ) : (
                        'Off'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

const series = [
  { key: 'solar', name: 'Available solar', color: '#e59800' },
  { key: 'demand', name: 'Requested', color: '#c15f56' },
  { key: 'load', name: 'Home load', color: '#2979ce' },
  { key: 'grid', name: 'WAPDA', color: '#7851ce' },
  { key: 'soc', name: 'Battery', color: '#00896c' },
]
function Plot({ data }: { data: Point[] }) {
  const [hidden, hide] = useState<string[]>(['demand'])
  return (
    <>
      <div className="legend">
        {series.map(({ key, name, color }) => (
          <button
            key={key}
            aria-pressed={!hidden.includes(key)}
            onClick={() => hide(hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key])}
          >
            <i style={{ background: color }} />
            {name}
          </button>
        ))}
      </div>
      <div className="plot">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, bottom: 4, right: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#e6edf2" strokeDasharray="5 5" />
            <XAxis
              ticks={Array.from({ length: Math.min(data.length, 9) }, (_, i) =>
                Math.round(((data.length - 1) * i) / Math.min(data.length - 1, 8)),
              )}
              tickFormatter={(i) => hourMinute(data[i]?.minute ?? 0)}
              minTickGap={34}
              tickLine={false}
              axisLine={false}
              tickMargin={12}
            />
            <YAxis width={68} tickFormatter={(v) => v + ' W'} axisLine={false} tickLine={false} />
            <YAxis
              width={47}
              yAxisId="soc"
              orientation="right"
              domain={[0, 100]}
              unit="%"
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              labelFormatter={(i) => clock(data[Number(i)]?.minute ?? 0).join(' ')}
              contentStyle={{ borderRadius: 10 }}
            />
            {series.map(({ key, name, color }) => (
              <Area
                key={key}
                hide={hidden.includes(key)}
                type="linear"
                dataKey={key}
                name={name}
                stroke={color}
                fill={color}
                fillOpacity={key === 'soc' || key === 'demand' ? 0 : 0.07}
                strokeDasharray={key === 'soc' || key === 'demand' ? '6 4' : undefined}
                strokeWidth={2.25}
                yAxisId={key === 'soc' ? 'soc' : 0}
                unit={key === 'soc' ? '%' : ' W'}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}
export function Analytics({ s, advance, busy }: { s: Session; busy: boolean; advance: (n: number) => void }) {
  const { data, total } = forecast(s)
  const r = measure(s)
  const current = { ...r, minute: Math.floor(s.minute) % 1440 }
  const history = [...s.points, current].map((p) => ({ ...p, soc: +p.soc.toFixed(1) }))
  return (
    <>
      <section className="panel pad">
        <div className="row">
          <h2>Power history</h2>
          <button className="primary" disabled={busy || s.board === null} onClick={() => advance(1440)}>
            <FastForward />
            Run 24 hours
          </button>
        </div>
        <p>
          Up to 24 hours of recorded readings, one per simulated minute. Run a full day to calculate battery
          usage, grid demand and costs. Forecasts use the browser model.
        </p>
        {history.length > 1 ? <Plot data={history} /> : <p>Waiting for the first minute of readings.</p>}
      </section>
      <section className="panel pad">
        <h2>Next 24 hours</h2>
        <p>
          Forecast using current weather, faults, manual switches and daily schedules. The chart samples every
          15 minutes.
        </p>
        <div className="summary">
          <Metric label="Solar potential" value={kwh(total.solar)} />
          <Metric label="Delivered load" value={kwh(total.load)} />
          <Metric label="Grid import" value={kwh(total.grid)} />
          <Metric label="Unserved demand" value={kwh(total.unmet)} />
        </div>
        <Plot data={data.map((p) => ({ ...p, soc: +p.soc.toFixed(1) }))} />
      </section>
    </>
  )
}

function Telemetry() {
  const { snapshot, link, lastError } = useLive()
  const sample = snapshot?.sample
  return (
    <div>
      <p>
        FastAPI transport · {link} {lastError && ' · ' + lastError}
      </p>
      {snapshot && (
        <>
          <div className="summary">
            <Metric
              label="MQTT"
              value={snapshot.mqtt.connected ? 'Connected' : 'Disconnected'}
              detail={snapshot.mqtt.broker ?? 'No broker'}
            />
            <Metric
              label="ESP32 node"
              value={snapshot.online ? 'Online' : 'Offline'}
              detail={snapshot.mqtt.messages_in + ' messages received'}
            />
            <Metric label="Relay 1" value={snapshot.relays['1'] ? 'On' : 'Off'} />
            <Metric label="Relay 2" value={snapshot.relays['2'] ? 'On' : 'Off'} />
          </div>
          <p>
            {snapshot.mqtt.telemetry_topic} · {snapshot.mqtt.command_topic}
          </p>
          {sample && (
            <p>
              Last sample · {sample.solar_w} W solar · {sample.load_w} W home · {sample.grid_w} W grid ·{' '}
              {sample.v_rms} V
            </p>
          )}
        </>
      )}
      <a href="/?live" target="_blank" rel="noreferrer">
        Open hardware dashboard
      </a>
    </div>
  )
}
export function Hardware({
  s,
  change,
  command,
  status,
}: Props & { command: (c: 'stop' | 'boot') => void; status: string }) {
  const [connected, connect] = useState(false)
  const r = measure(s)
  const packet = {
    seq: s.elapsed,
    time: hourMinute(Math.floor(s.minute) % 1440),
    solar_w: s.sensor ? r.solar : null,
    load_w: r.load,
    grid_w: r.grid,
    battery_w: r.discharge - r.charge,
    soc_pct: +r.soc.toFixed(2),
    source: r.source,
    relays: r.powered,
  }
  return (
    <>
      <section className="panel pad">
        <div className="row">
          <h2>
            <CircuitBoard />
            {s.board === undefined ? 'Browser simulation' : 'ESP32-S3 · QEMU'}
          </h2>
          {s.board === undefined ? (
            <span className="count">Standalone</span>
          ) : (
            <button className="primary" onClick={() => command(s.board ? 'stop' : 'boot')}>
              {s.board ? 'Stop ESP32' : 'Start ESP32'}
            </button>
          )}
        </div>
        {s.board !== undefined && (
          <div className="serialStatus">
            <b className="deviceStatus">
              <i className={s.board ? 'onlineDot' : 'offlineDot'} />
              {status}
            </b>
            {s.board && (
              <>
                {' '}
                <span>QEMU PID {s.board.pid}</span>
                <span>UART round trip {s.board.ms} ms</span>
                <span>Frame #{s.board.seq}</span>
              </>
            )}
          </div>
        )}
        <p>{explanation(s, r)}</p>
        <div className="summary">
          <Metric
            label="PV input"
            value={s.sensor ? r.solar + ' W' : 'Fault'}
            detail={s.sensor ? (r.solar / 230).toFixed(3) + ' A' : 'Reading unavailable'}
          />
          <Metric label="Home output" value={r.load + ' W'} detail={(r.load / 230).toFixed(3) + ' A'} />
          <Metric label="WAPDA input" value={r.grid + ' W'} detail={(r.grid / 230).toFixed(3) + ' A'} />
          <Metric
            label="Stored energy"
            value={(s.energy / 1000).toFixed(2) + ' kWh'}
            detail={
              r.charge
                ? 'Charging · ' + r.charge + ' W'
                : r.discharge
                  ? 'Discharging · ' + r.discharge + ' W'
                  : s.battery
                    ? 'Standby'
                    : 'Disconnected'
            }
          />
        </div>
        <p>
          AC equivalent at 230 V and unity power factor. Battery capacity {capacity / 1000} kWh with a{' '}
          {s.reserve}% reserve. A solar sensor fault isolates PV and storage.
        </p>
      </section>
      <div className="split">
        <section className="panel pad">
          <h2>Fault simulation</h2>
          <div className="row reading">
            <span>
              <UtilityPole />
              WAPDA outage
            </span>
            <Toggle
              label="WAPDA outage"
              checked={!s.grid}
              click={() => change({ grid: !s.grid }, s.grid ? 'WAPDA outage' : 'WAPDA restored')}
            />
          </div>
          <div className="row reading">
            <span>
              <Sun />
              Solar sensor fault
            </span>
            <Toggle
              label="Solar sensor fault"
              checked={!s.sensor}
              click={() => change({ sensor: !s.sensor }, s.sensor ? 'Sensor failure' : 'Sensor restored')}
            />
          </div>
          <div className="row reading">
            <span>
              <BatteryCharging />
              Battery disconnected
            </span>
            <Toggle
              label="Battery disconnected"
              checked={!s.battery}
              click={() =>
                change({ battery: !s.battery }, s.battery ? 'Battery disconnected' : 'Battery connected')
              }
            />
          </div>
          <h2 className="spaced">
            <Zap />
            Appliance relays
          </h2>
          {devices.map((id) => (
            <div className="row reading" key={id}>
              {appliances[id].name}
              {r.powered[id] ? (
                <b className="Solar">Closed · on</b>
              ) : r.request[id] ? (
                <em>Open · suspended</em>
              ) : (
                <span>Open · off</span>
              )}
            </div>
          ))}
        </section>
        <section className="panel pad">
          <h2>
            <Radio />
            {s.board === undefined ? 'Telemetry preview' : 'UART monitor'}
          </h2>
          {s.board === undefined ? (
            <>
              <p>Browser model · local only</p>
              <pre>{JSON.stringify(packet, null, 2)}</pre>
            </>
          ) : (
            <>
              <p>React ↔ FastAPI ↔ UART0 ↔ C++ firmware</p>
              <pre className="serial">
                {s.board ? `TX  ${s.board.tx}\n\nRX  ${s.board.rx}` : 'Waiting for firmware'}
              </pre>
              <p>
                TX carries the frame number, PV watts, stored mWh, reserve, connection flags, load limit,
                requested watts and priorities.
              </p>
              <p>
                RX returns the matching frame number, relay bitmask, home watts, WAPDA watts, discharge watts,
                charge watts and source.
              </p>
              {s.board && (
                <pre>
                  {JSON.stringify(
                    {
                      source: s.board.source,
                      relay_bits: s.board.mask.toString(2).padStart(7, '0'),
                      battery_w: s.board.discharge - s.board.charge,
                      grid_w: s.board.grid,
                    },
                    null,
                    2,
                  )}
                </pre>
              )}
              <p>Every successful exchange is recorded in the local SQLite database.</p>
            </>
          )}
        </section>
      </div>
      {s.board === undefined && (
        <section className="panel pad">
          <h2>MQTT hardware monitor</h2>
          {import.meta.env.MODE === 'presentation' ? (
            <p>
              This portable file runs offline. Open Hardware in the local web app to connect to the FastAPI
              service.
            </p>
          ) : (
            <>
              <p>
                Read the separate FastAPI and MQTT feed from the ESP32 or Python node. Simulation controls
                never send commands to the live board.
              </p>
              <button className="primary" onClick={() => connect(!connected)}>
                {connected ? 'Disconnect monitor' : 'Connect monitor'}
              </button>
              {connected && <Telemetry />}
            </>
          )}
        </section>
      )}
    </>
  )
}

export function Reports({ s, change }: Props) {
  const { total } = forecast(s, 30)
  const first = Math.ceil(s.elapsed / 1440) || 1
  const rows = s.days
    .map((day, i) => ({
      day: first - s.days.length + i + 1,
      ...day,
      cost: day.grid * s.tariff,
      savings: (day.load - day.grid) * s.tariff,
    }))
    .reverse()
  const past = rows.reduce((a, t) => a + t.cost, 0)
  function download() {
    const body = [
      'Day,Minutes,Solar potential kWh,Delivered kWh,Grid kWh,Unserved kWh,Battery input kWh,Battery output kWh,Cost PKR,Savings PKR',
      ...rows.map((t) =>
        [t.day, t.minutes, t.solar, t.load, t.grid, t.unmet, t.charge, t.discharge, t.cost, t.savings]
          .map((v) => +v.toFixed(5))
          .join(','),
      ),
    ].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' }))
    a.download = 'SolarSync-daily.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  return (
    <>
      <section className="panel pad">
        <div className="row">
          <h2>Monthly estimate</h2>
          <label className="rate">
            PKR per kWh
            <input
              type="number"
              value={s.tariff || ''}
              placeholder="0"
              min="0"
              max="999"
              step=".01"
              onChange={(e) => change({ tariff: Math.min(999, Math.max(0, Number(e.target.value))) })}
            />
          </label>
        </div>
        <p>
          A 30-day browser forecast with current settings, daily schedules and battery carryover at your
          example flat rate. Estimates exclude taxes, fixed fees and slab pricing. Savings compare the same
          delivered load against grid-only supply.
        </p>
        <div className="summary">
          <Metric label="Monthly grid import" value={kwh(total.grid)} />
          <Metric label="Grid-only cost" value={money(total.load * s.tariff)} />
          <Metric label="Estimated bill" value={money(total.grid * s.tariff)} />
          <Metric label="Estimated savings" value={money((total.load - total.grid) * s.tariff)} />
        </div>
      </section>
      <section className="panel pad">
        <div className="row">
          <h2>Daily reports</h2>
          <button className="primary" onClick={download}>
            <Download />
            CSV
          </button>
        </div>
        <p>
          Each day covers 24 hours of simulated runtime. Clock adjustments skip billing. Recorded cost at the
          selected rate across the last {rows.length} {rows.length === 1 ? 'day' : 'days'} is {money(past)}.
        </p>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {['Day', 'Runtime', 'PV potential', 'Delivered', 'Grid', 'Unserved', 'Bill', 'Saved'].map(
                  (h) => (
                    <th key={h}>{h}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.day}>
                  <td>{t.day}</td>
                  <td>
                    {Math.floor(t.minutes / 60)}h {t.minutes % 60}m
                  </td>
                  <td>{kwh(t.solar)}</td>
                  <td>{kwh(t.load)}</td>
                  <td>{kwh(t.grid)}</td>
                  <td>{kwh(t.unmet)}</td>
                  <td>{money(t.cost)}</td>
                  <td>{money(t.savings)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
export function Events({ s }: { s: Session }) {
  return (
    <section className="panel pad">
      <h2>Controller events</h2>
      <p>
        Last 200 decisions and control changes, newest first. Suspended appliances reconnect automatically
        when supply recovers.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {['Clock', 'Source', 'PV', 'Delivered', 'Battery', 'Trigger', 'Suspended'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.history.map((e, i) => (
              <tr key={i}>
                <td>{clock(e.minute).join(' ')}</td>
                <td className={e.source}>{e.source}</td>
                <td>{e.solar} W</td>
                <td>{e.load} W</td>
                <td>{Math.round(e.soc)}%</td>
                <td>{e.reason}</td>
                <td>{e.shed.join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
