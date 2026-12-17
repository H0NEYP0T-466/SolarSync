import { useEffect, useRef, useState } from 'react'
import {
  AirVent,
  ChevronDown,
  ChevronRight,
  CirclePower,
  BatteryCharging,
  BatteryMedium,
  CloudSun,
  ChartSpline,
  SlidersHorizontal,
  FileChartColumn,
  Clock3,
  Cpu,
  Fan,
  History,
  House,
  LayoutDashboard,
  Lightbulb,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Refrigerator,
  RotateCcw,
  Settings2,
  Sun,
  Tv,
  UtilityPole,
  X,
  Zap,
} from 'lucide-react'
import { appliances, clock, devices, measure, skies, explanation, type State } from './model'
import { Analytics, Hardware, Reports, Automation, Events } from './Panels'
import { restore, save } from './storage'
import { lab, useSimulation } from './useSimulation'
import Scene from './Scene'
import '@fontsource-variable/inter/index.css'
import './index.css'

function Iron() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M2 18c1-5 6-8 12-8h5l2 8H2ZM8 6h8q2 0 3 4M2 21h20M7 15h.2M11 15h.2M15 15h.2" />
    </svg>
  )
}
const icons = { fridge: Refrigerator, fan: Fan, lights: Lightbulb, tv: Tv, iron: Iron, ac: AirVent }
const number = (n: number) => n.toLocaleString('en-US')
function Power({ watts }: { watts: number }) {
  return (
    <>
      {number(watts)} <span className="unit">W</span>
    </>
  )
}

const session = await restore()
const sections = {
  Simulation: LayoutDashboard,
  Analytics: ChartSpline,
  Automation: SlidersHorizontal,
  Hardware: Cpu,
  Reports: FileChartColumn,
}
type Tab = keyof typeof sections | 'Switch log'
export default function App() {
  const { s, dispatch, status, remaining } = useSimulation(session)
  const [tab, open] = useState<Tab>('Simulation')
  const [saved, setSaved] = useState(true)
  useEffect(() => save(s, () => setSaved(false)), [s])
  const [fanMotion, setFanMotion] = useState(true)
  const [motion, setMotion] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [full, setFull] = useState(false)
  const confirmReset = useRef<HTMLDialogElement>(null)
  const settings = useRef<HTMLDialogElement>(null)
  const r = measure(s)
  const { load, solar, source, intensity, daylight } = r
  const [time, period] = clock(s.minute)
  const grid = source === 'WAPDA'
  const SourceIcon = grid ? UtilityPole : r.discharge ? BatteryMedium : load ? Sun : CirclePower
  const active = devices.filter((id) => r.powered[id]).length
  const change = (change: Partial<State>, reason = 'Settings changed') => dispatch({ change, reason })

  useEffect(() => {
    function sync() {
      setFull(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  function adjust(extra: number) {
    change({ extra: Math.max(0, Math.min(4000, extra)) }, 'Custom load changed')
  }
  const minute = Math.floor(s.minute) % 1440
  const toggle = () => change({ running: !s.running })
  const reset = () => {
    dispatch('reset')
    confirmReset.current?.close()
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="logo">
            <img src="/favicon.svg" alt="" />
            Solar<span>Sync</span>
          </div>
          <nav>
            {Object.entries(sections).map(([name, Icon]) => (
              <button key={name} aria-pressed={tab === name} onClick={() => open(name as Tab)}>
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="actions">
            <button
              className={'status ' + (s.running ? '' : 'paused')}
              onClick={toggle}
              title={s.running ? 'Pause simulation' : 'Resume simulation'}
            >
              <i />
              {s.running ? 'Running' : 'Paused'}
            </button>
            <button
              className="icon"
              title="Switch log"
              aria-label="Switch log"
              aria-pressed={tab === 'Switch log'}
              onClick={() => open('Switch log')}
            >
              <History />
            </button>
            <button
              className="icon"
              title="Simulation settings"
              aria-label="Simulation settings"
              onClick={() => settings.current?.showModal()}
            >
              <Settings2 />
            </button>
            {document.fullscreenEnabled && (
              <button
                className="icon fullscreen"
                title={full ? 'Exit fullscreen' : 'Fullscreen'}
                aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
                onClick={() =>
                  full ? document.exitFullscreen() : document.documentElement.requestFullscreen()
                }
              >
                {full ? <Minimize /> : <Maximize />}
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap">
        {lab && !s.board && (
          <div className="offlineBar">
            <Cpu />
            {status} · Relays open
            {tab !== 'Hardware' && (
              <button onClick={() => open('Hardware')}>
                Open hardware <ChevronRight />
              </button>
            )}
          </div>
        )}
        {remaining > 0 && (
          <div className="offlineBar">
            <Clock3 />
            Running a day on ESP32 · {remaining} minutes left
            <button onClick={() => dispatch('cancel')}>Cancel</button>
          </div>
        )}
        {!saved && <p>Browser storage unavailable. This session will only last until the tab closes.</p>}
        {tab !== 'Simulation' ? (
          <div className="workspace">
            <div className="row sectionHead">
              <h1>{tab}</h1>
              <button onClick={() => open('Simulation')}>
                <Clock3 />
                {time} {period} · {source}
                <ChevronRight />
              </button>
            </div>
            {tab === 'Analytics' && (
              <Analytics busy={remaining > 0} s={s} advance={(advance) => dispatch({ advance })} />
            )}
            {tab === 'Automation' && <Automation s={s} change={change} />}
            {tab === 'Hardware' && <Hardware s={s} change={change} status={status} command={dispatch} />}
            {tab === 'Reports' && <Reports s={s} change={change} />}
            {tab === 'Switch log' && <Events s={s} />}
          </div>
        ) : (
          <div className="layout">
            <div className="left">
              <section className="panel simulation" aria-label="Home simulation">
                <div className={'landscape ' + (daylight ? '' : 'night ') + (motion ? 'animate' : 'still')}>
                  <Scene state={s} fanMotion={fanMotion} />
                  <div className="skyControls">
                    <div className="weather">
                      <CloudSun />
                      {s.sky}
                      <ChevronDown />
                      <select
                        aria-label="Weather"
                        value={s.sky}
                        onChange={(e) =>
                          change({ sky: e.target.value as State['sky'] }, 'Weather · ' + e.target.value)
                        }
                      >
                        {Object.keys(skies).map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      className={s.grid ? '' : 'outage'}
                      title={s.grid ? 'Simulate WAPDA outage' : 'Restore WAPDA'}
                      onClick={() => change({ grid: !s.grid }, s.grid ? 'WAPDA outage' : 'WAPDA restored')}
                    >
                      <UtilityPole />
                      Grid {s.grid ? 'on' : 'off'}
                    </button>
                  </div>
                  <div className="time">
                    <strong>
                      {time} <small>{period}</small>
                    </strong>
                    <div>
                      {daylight ? <Sun /> : <Moon />} Sun intensity <b>{Math.round(intensity * 100)}%</b>
                    </div>
                  </div>
                </div>
                <div className="timeline">
                  <button
                    className="play"
                    onClick={toggle}
                    aria-label={s.running ? 'Pause' : 'Play'}
                    title={s.running ? 'Pause' : 'Play'}
                  >
                    {s.running ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
                  </button>
                  <button
                    className="icon"
                    onClick={() => confirmReset.current?.showModal()}
                    title="Reset simulation and log"
                    aria-label="Reset simulation"
                  >
                    <RotateCcw />
                  </button>
                  <div className="scrub">
                    <input
                      type="range"
                      min="0"
                      max="1439"
                      value={minute}
                      aria-label="Time of day"
                      aria-valuetext={time + ' ' + period}
                      style={{ '--pct': (minute / 1439) * 100 + '%' } as React.CSSProperties}
                      onChange={(e) => change({ minute: +e.target.value }, 'Time adjusted')}
                    />
                    <div>
                      {['12 AM', '6 AM', '12 PM', '6 PM', '12 AM'].map((label, i) => (
                        <button key={i} onClick={() => change({ minute: (i * 360) % 1440 }, 'Time adjusted')}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button className="speed" onClick={() => settings.current?.showModal()}>
                    <Clock3 />1 min = {s.speed} hr{s.speed > 1 ? 's' : ''}
                  </button>
                </div>
              </section>
              <section className="panel overview" aria-label="Power overview">
                <div className="meters">
                  <div>
                    <span className="tile lights">
                      <Sun />
                    </span>
                    <div>
                      Solar output
                      <strong>
                        <Power watts={solar} />
                      </strong>
                    </div>
                  </div>
                  <div>
                    <span className="tile fridge">
                      <House />
                    </span>
                    <div>
                      Home load
                      <strong>
                        <Power watts={load} />
                      </strong>
                    </div>
                  </div>
                  <div>
                    <span className="tile fan">{r.charge ? <BatteryCharging /> : <BatteryMedium />}</span>
                    <div>
                      Battery<strong>{s.battery ? Math.round(r.soc) + '%' : 'Off'}</strong>
                    </div>
                  </div>
                  <div>
                    <span className={'tile ' + source}>
                      <SourceIcon />
                    </span>
                    <div>
                      Active source
                      <strong className={source} aria-live="polite">
                        {source}
                      </strong>
                    </div>
                  </div>
                </div>
                <button
                  className="decision"
                  onClick={() => open('Hardware')}
                  title="View controller readings"
                >
                  <Cpu />
                  <b className={lab ? 'deviceStatus' : ''}>
                    {lab ? (
                      <>
                        <i className={s.board ? 'onlineDot' : 'offlineDot'} />
                        ESP32-S3
                      </>
                    ) : (
                      'Browser'
                    )}
                  </b>
                  <span>{explanation(s, r)}</span>
                  <ChevronRight />
                </button>
              </section>
            </div>
            <section className="panel controls">
              <div className="row">
                <h1>Appliances</h1>
                <span className="count">
                  {active} of {devices.length} on
                </span>
              </div>
              <div className="devices">
                {devices.map((id) => {
                  const Icon = icons[id]
                  const { name, watts } = appliances[id]
                  return (
                    <button
                      className="device"
                      key={id}
                      role="switch"
                      aria-checked={r.request[id]}
                      aria-label={name}
                      onClick={() =>
                        change(
                          {
                            on: { ...s.on, [id]: !r.request[id] },
                            rules: { ...s.rules, [id]: { ...s.rules[id], enabled: false } },
                          },
                          name +
                            (r.request[id] ? ' off' : ' on') +
                            (s.rules[id].enabled ? ' · manual override' : ''),
                        )
                      }
                    >
                      <span className={'tile ' + id}>
                        <Icon
                          className={id === 'fan' && fanMotion && r.powered.fan ? 'fan-icon' : undefined}
                        />
                      </span>
                      <span>
                        {name}
                        <small>
                          {number(watts)} W{' '}
                          {r.request[id] && !r.powered[id] ? (
                            <em>Suspended</em>
                          ) : s.rules[id].enabled ? (
                            ' · Scheduled'
                          ) : (
                            ''
                          )}
                        </small>
                      </span>
                      <span className="switch" />
                    </button>
                  )
                })}
              </div>
              <div className="custom">
                <div className="row">
                  <b>
                    <Zap />
                    Custom load
                  </b>
                  <output>
                    {r.shed.includes('Custom load') && <em>Suspended </em>}
                    {number(s.extra)} W
                  </output>
                </div>
                <div className="adjust">
                  <button
                    disabled={!s.extra}
                    aria-label="Decrease custom load by 50 watts"
                    onClick={() => adjust(s.extra - 50)}
                  >
                    <Minus />
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="4000"
                    step="50"
                    aria-label="Custom load"
                    aria-valuetext={s.extra + ' watts'}
                    value={s.extra}
                    onChange={(e) => adjust(+e.target.value)}
                    style={{ '--pct': s.extra / 40 + '%' } as React.CSSProperties}
                  />
                  <button
                    disabled={s.extra === 4000}
                    aria-label="Increase custom load by 50 watts"
                    onClick={() => adjust(s.extra + 50)}
                  >
                    <Plus />
                  </button>
                </div>
              </div>
              <div className="total row">
                {r.shed.length ? 'Requested load' : 'Total load'}
                <strong>
                  <Power watts={r.demand} />
                </strong>
              </div>
            </section>
          </div>
        )}
      </main>
      <dialog ref={confirmReset}>
        <h1>Reset simulation?</h1>
        <p>
          This clears the browser’s readings, schedules and reports and starts a new day at 10 AM.
          {lab && ' The SQLite telemetry archive is retained.'}
        </p>
        <div className="row">
          <button onClick={() => confirmReset.current?.close()}>Cancel</button>
          <button className="primary" onClick={reset}>
            Reset everything
          </button>
        </div>
      </dialog>
      <dialog ref={settings}>
        <div className="row">
          <h1>Simulation settings</h1>
          <button className="icon" aria-label="Close" onClick={() => settings.current?.close()}>
            <X />
          </button>
        </div>
        <label>
          Weather
          <div>
            <select
              value={s.sky}
              onChange={(e) => change({ sky: e.target.value as State['sky'] }, 'Weather changed')}
            >
              {Object.entries(skies).map(([name, k]) => (
                <option key={name} value={name}>
                  {name} ({k * 100}% sunlight)
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        </label>
        <label>
          Peak solar output
          <div>
            <select
              value={s.peak}
              onChange={(e) => change({ peak: +e.target.value }, 'Solar capacity changed')}
            >
              {[500, 1000, 1500, 2000, 3000, 5000].map((n) => (
                <option key={n} value={n}>
                  {number(n)} W
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        </label>
        <label>
          Simulation speed
          <div>
            <select value={s.speed} onChange={(e) => change({ speed: +e.target.value })}>
              {[1, 2, 6, 12].map((n) => (
                <option key={n} value={n}>
                  1 minute = {n} hour{n > 1 ? 's' : ''}
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        </label>
        <label>
          Ceiling fan rotation
          <div>
            <select value={Number(fanMotion)} onChange={(e) => setFanMotion(!!+e.target.value)}>
              <option value={1}>On when powered</option>
              <option value={0}>Off</option>
            </select>
            <ChevronDown />
          </div>
        </label>
        <label>
          Energy and airflow effects
          <div>
            <select value={Number(motion)} onChange={(e) => setMotion(!!+e.target.value)}>
              <option value={1}>On</option>
              <option value={0}>Off</option>
            </select>
            <ChevronDown />
          </div>
        </label>
        <p>
          Solar powers the home first. The battery covers shortfalls within its limits. WAPDA takes over when
          both fall short. Configure reserves and priority in Automation.
        </p>
        <button className="done" onClick={() => settings.current?.close()}>
          Done
        </button>
      </dialog>
    </>
  )
}
