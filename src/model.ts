export const appliances = {
  fridge: { name: 'Refrigerator', watts: 150 },
  fan: { name: 'Ceiling fans', watts: 150 },
  lights: { name: 'Lights', watts: 60 },
  tv: { name: 'Television', watts: 100 },
  iron: { name: 'Electric iron', watts: 1000 },
  ac: { name: 'Air conditioner', watts: 1500 },
}
export type Device = keyof typeof appliances
export const devices = Object.keys(appliances) as Device[]
export const skies = { Sunny: 1, Hazy: 0.65, Cloudy: 0.3 }
export const capacity = 4000 // Wh
export const inverter = 1000 // W in either direction
const efficiency = 0.95
export const priorities = ['Essential', 'Normal', 'Flexible']
export type Rule = { priority: number; enabled: boolean; from: number; to: number }
function rule(priority: number, from: number, to: number): Rule {
  return { priority, enabled: false, from: from * 60, to: to * 60 }
}
export type Reply = {
  mask: number
  load: number
  grid: number
  charge: number
  discharge: number
  source: 'Idle' | 'Blackout' | 'WAPDA' | 'Solar' | 'Battery' | 'Hybrid'
  seq: number
  ms: number
  tx: string
  rx: string
  pid: number
}
const initial = {
  // undefined = standalone browser model, null = no controller authority.
  board: undefined as Reply | null | undefined,
  minute: 600,
  on: { fridge: true, fan: true, lights: true, tv: true, iron: false, ac: false },
  extra: 0,
  sky: 'Sunny' as keyof typeof skies,
  peak: 2000,
  speed: 1,
  running: true,
  grid: true,
  sensor: true,
  battery: true,
  energy: 2400,
  reserve: 20,
  limit: 3500,
  tariff: 40,
  rules: {
    fridge: rule(0, 0, 23),
    fan: rule(1, 9, 22),
    lights: rule(0, 18, 6),
    tv: rule(2, 19, 22),
    iron: rule(2, 11, 13),
    ac: rule(2, 11, 15),
  },
}
export type State = typeof initial
export function clock(minute: number) {
  const h = Math.floor(minute / 60) % 24
  return [`${h % 12 || 12}:${String(Math.floor(minute) % 60).padStart(2, '0')}`, h < 12 ? 'AM' : 'PM']
}
export function sensors(s: State) {
  const time = Math.floor(s.minute) % 1440
  const hour = time / 60
  const daylight = hour > 6 && hour < 18 ? Math.sin(((hour - 6) * Math.PI) / 12) : 0
  const intensity = daylight * skies[s.sky]
  const solar = s.sensor ? Math.round(s.peak * intensity) : 0
  const request = { ...s.on }
  const loads = devices.map((id) => {
    const { from, to, enabled } = s.rules[id]
    if (enabled) request[id] = from < to ? time >= from && time < to : time >= from || time < to
    return request[id] ? appliances[id].watts : 0
  })
  loads.push(s.extra)
  const frame = {
    minute: time,
    solar,
    energy: Math.round(s.energy * 1000),
    reserve: s.reserve,
    grid: s.grid,
    sensor: s.sensor,
    battery: s.battery,
    limit: s.limit,
    loads,
    priorities: devices.map((id) => s.rules[id].priority),
  }
  return {
    hour,
    daylight,
    intensity,
    solar,
    soc: (100 * s.energy) / capacity,
    request,
    demand: loads.reduce((sum, n) => sum + n, 0),
    frame,
  }
}
export function measure(s: State) {
  const { frame, ...base } = sensors(s)
  const { solar, request, demand } = base
  const powered = { ...request }
  const shed: string[] = []
  if (s.board !== undefined) {
    const reply = s.board
    const { mask, load, grid, discharge, charge, source } = reply ?? {
      mask: 0,
      load: 0,
      grid: 0,
      discharge: 0,
      charge: 0,
      source: 'Offline',
    }
    devices.forEach((id, i) => {
      powered[id] = !!(mask & (1 << i))
      if (request[id] && !powered[id]) shed.push(appliances[id].name)
    })
    if (s.extra && !(mask & 64)) shed.push('Custom load')
    return { ...base, powered, shed, load, grid, charge, discharge, source, direct: load - grid - discharge }
  }
  // Reference model for the portable demo and projections only.
  const reserve = capacity * s.reserve * 10
  const available =
    s.battery && s.sensor
      ? Math.min(inverter, Math.max(0, Math.floor(((frame.energy - reserve) * 57) / 1000)))
      : 0
  const budget = Math.min(s.limit, s.grid ? Infinity : solar + available)
  let load = 0
  for (const id of [...devices].sort((a, b) => s.rules[a].priority - s.rules[b].priority)) {
    const { name, watts } = appliances[id]
    powered[id] = request[id] && load + watts <= budget
    if (powered[id]) load += watts
    else if (request[id]) shed.push(name)
  }
  if (load + s.extra <= budget) load += s.extra
  else shed.push('Custom load')
  const grid = load > solar + available ? load : 0
  const discharge = grid ? 0 : Math.max(0, load - solar)
  const charge = s.battery
    ? Math.max(0, Math.min(inverter, solar - load, Math.floor(((capacity * 1000 - frame.energy) * 60) / 950)))
    : 0
  const direct = load - grid - discharge
  const source = !load
    ? demand
      ? 'Blackout'
      : 'Idle'
    : grid
      ? 'WAPDA'
      : !discharge
        ? 'Solar'
        : direct
          ? 'Hybrid'
          : 'Battery'
  return { ...base, source, grid, discharge, charge, direct, powered, shed, load }
}
export type Reading = ReturnType<typeof measure>
export function explanation(s: State, r: Reading) {
  if (s.board === null) return 'Controller offline. Relays open. Go to Hardware to reconnect.'
  if (!s.sensor)
    return s.grid
      ? 'Sensor fault. Local generation isolated, WAPDA available.'
      : 'Sensor fault during outage. All loads disconnected.'
  if (r.shed.length) return `${s.grid ? 'Load limit' : 'Grid outage'} · ${r.shed.join(', ')} suspended`
  if (r.grid) return 'Local supply is insufficient. WAPDA covers the full load.'
  if (r.discharge)
    return `${r.direct ? 'Solar supplies ' + r.direct + ' W. ' : ''}Battery supplies ${r.discharge} W.`
  if (r.charge) return `Charging the battery with ${r.charge} W of surplus solar power.`
  return r.load ? 'Solar covers the full load.' : 'All appliances are off.'
}

export type Point = { minute: number; solar: number; load: number; demand: number; grid: number; soc: number }
export type Event = Point & { source: string; reason: string; shed: string[] }
export type Totals = {
  minutes: number
  solar: number
  load: number
  grid: number
  unmet: number
  charge: number
  discharge: number
}
function totals(): Totals {
  return { minutes: 0, solar: 0, load: 0, grid: 0, unmet: 0, charge: 0, discharge: 0 }
}
function point(s: State, r: Reading): Point {
  return {
    minute: Math.floor(s.minute) % 1440,
    solar: r.solar,
    load: r.load,
    demand: r.demand,
    grid: r.grid,
    soc: r.soc,
  }
}
function entry(s: State, r: Reading, reason: string): Event {
  return { ...point(s, r), source: r.source, reason, shed: r.shed }
}
export const start = {
  ...initial,
  elapsed: 0,
  points: [] as Point[],
  days: [totals()],
  history: [entry(initial, measure(initial), 'Simulation started')],
}
export type Session = typeof start
export type Change = (values: Partial<State>, reason?: string) => void
export type Action =
  { change: Partial<State>; reason: string } | { elapsed: number } | { advance: number } | 'reset'
function integrate(t: Totals, r: Reading) {
  t.minutes++
  for (const key of ['solar', 'load', 'grid', 'charge', 'discharge'] as const) t[key] += r[key] / 60000
  t.unmet += (r.demand - r.load) / 60000
}
function advance(s: State, r: Reading) {
  s.energy = Math.min(
    capacity,
    Math.max(0, s.energy + (r.charge * efficiency - r.discharge / efficiency) / 60),
  )
  s.minute++
}
function logTransition(next: Session, before: Reading, after: Reading, reason?: string) {
  const changed = devices.filter((id) => before.request[id] !== after.request[id])
  const changedSupply = before.source !== after.source || before.shed.join() !== after.shed.join()
  if (!reason && !changedSupply && !changed.length) return
  const trigger =
    reason ||
    (changed.length
      ? 'Schedule · ' +
        changed.map((id) => appliances[id].name + (after.request[id] ? ' on' : ' off')).join(', ')
      : before.discharge && !after.discharge && after.soc <= next.reserve + 1
        ? 'Battery reserve'
        : 'Supply changed')
  next.history = [entry(next, after, trigger), ...next.history.slice(0, 199)]
}
// Record a minute only with the relay state that was actually applied.
export function recordMinute(next: Session, reading: Reading) {
  let day = next.days[next.days.length - 1]
  if (day.minutes === 1440) {
    day = totals()
    next.days.push(day)
    if (next.days.length > 30) next.days.shift()
  }
  next.points.push(point(next, reading))
  if (next.points.length > 1440) next.points.shift()
  integrate(day, reading)
  advance(next, reading)
  next.elapsed++
}

export function labStep(prev: Session): Session {
  const days = prev.days.slice()
  days[days.length - 1] = { ...days[days.length - 1] }
  const next = { ...prev, days, points: prev.points.slice() }
  recordMinute(next, measure(prev))
  return next
}
export function applyReply(prev: Session, next: Session, board: Reply | null, reason?: string) {
  const result = { ...next, board }
  const transition =
    board && !prev.board ? 'ESP32 connected' : !board && prev.board ? 'ESP32 disconnected' : undefined
  logTransition(result, measure(prev), measure(result), transition ?? reason)
  return result
}
export function update(prev: Session, action: Action): Session {
  if (action === 'reset') return start
  let reading = measure(prev)
  if ('change' in action) {
    const next = { ...prev, ...action.change }
    const result = measure(next)
    if (!('running' in action.change || 'speed' in action.change || 'tariff' in action.change))
      logTransition(next, reading, result, action.reason)
    return next
  }
  if ('elapsed' in action && !prev.running) return prev
  const minutes = 'advance' in action ? action.advance : (action.elapsed * prev.speed) / 1000
  const end = prev.minute + minutes
  const steps = Math.floor(end) - Math.floor(prev.minute)
  if (!steps) return { ...prev, minute: end }
  const days = prev.days.slice()
  days[days.length - 1] = { ...days[days.length - 1] }
  const next = { ...prev, days, points: prev.points.slice() }
  for (let i = 0; i < steps; i++) {
    recordMinute(next, reading)
    const after = measure(next)
    logTransition(next, reading, after)
    reading = after
  }
  next.minute = end
  return next
}
// Replay the same control strategy without changing the live battery or history.
export function forecast(state: State, days = 1) {
  const s = { ...state, board: undefined }
  const data: Point[] = []
  const total = totals()
  for (let i = 0; i <= 1440 * days; i++) {
    const r = measure(s)
    if (days === 1 && i % 15 === 0) data.push(point(s, r))
    if (i === 1440 * days) break
    integrate(total, r)
    advance(s, r)
  }
  return { data, total }
}
