import { test } from 'node:test'
import assert from 'node:assert/strict'
import { start, measure, update, forecast, clock, capacity, devices } from '../src/model.ts'
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)
const change = (s, values) => update(s, { change: values, reason: 'test' })
const advance = (s, minutes) => update(s, { advance: minutes })
const heavy = { ...start, on: { ...start.on, ac: true } }

test('one minute per hour, pause and speed', () => {
  assert.deepEqual(clock(update(start, { elapsed: 60000 }).minute), ['11:00', 'AM'])
  assert.equal(update({ ...start, running: false }, { elapsed: 60000 }).elapsed, 0)
  assert.deepEqual(clock(update({ ...start, minute: 1380 }, { elapsed: 60000 }).minute), ['12:00', 'AM'])
  assert.deepEqual(clock(update({ ...start, speed: 2 }, { elapsed: 60000 }).minute), ['12:00', 'PM'])
})

test('weather scales production and solar is zero outside the daylight window', () => {
  for (const minute of [0, 360, 1080, 1439]) {
    const r = measure({ ...start, minute })
    assert.equal(r.solar, 0)
    assert.equal(r.source, 'Battery')
  }
  assert.equal(measure({ ...start, minute: 720 }).solar, 2000)
  assert.equal(measure({ ...start, minute: 720, sky: 'Cloudy' }).solar, 600)
  assert.equal(measure(start).solar, measure({ ...start, minute: 840 }).solar)
})

test('exact equality, one-watt deficit, inverter limit and full WAPDA transfer', () => {
  const noon = { ...start, minute: 720, extra: 1540 }
  assert.equal(measure(noon).source, 'Solar')
  assert.equal(measure({ ...noon, extra: 1541 }).discharge, 1)
  assert.equal(measure({ ...noon, extra: 1541, battery: false }).grid, 2001)
  assert.equal(measure({ ...noon, extra: 2540 }).discharge, 1000)
  assert.equal(measure({ ...noon, extra: 2541 }).grid, 3001)
  const empty = { ...start, on: Object.fromEntries(devices.map((id) => [id, false])) }
  assert.equal(measure(empty).source, 'Idle')
  assert.equal(measure({ ...empty, extra: 50 }).load, 50)
})
test('charge and discharge efficiency, charge cap, minimum reserve', () => {
  near(advance(start, 60).energy, 3350)
  const full = advance(start, 180)
  assert.ok(full.energy <= capacity && full.energy > 3999)
  const night = change(start, { minute: 0 })
  near(advance(night, 60).energy, 2400 - 460 / 0.95)
  const flat = advance(night, 230)
  assert.ok(flat.energy >= 800)
  assert.equal(measure(flat).source, 'WAPDA')
  assert.equal(measure({ ...night, energy: 800 }).grid, 460)
})
test('priorities govern shedding and reconnect after faults', () => {
  const cloudy = change(heavy, { sky: 'Cloudy' })
  assert.equal(measure(cloudy).grid, 1960)
  const outage = change(cloudy, { grid: false })
  assert.deepEqual(measure(outage).shed, ['Air conditioner'])
  assert.equal(measure(outage).load, 460)
  const fault = change(outage, { sensor: false })
  assert.equal(measure(fault).source, 'Blackout')
  assert.equal(measure(fault).load, 0)
  assert.equal(measure(change(fault, { grid: true })).grid, 1960)
  const priority = { ...heavy.rules, ac: { ...heavy.rules.ac, priority: 0 } }
  const limited = measure({ ...heavy, rules: priority, limit: 1750, extra: 500 })
  assert.equal(limited.load, 1710)
  assert.deepEqual(limited.shed, ['Ceiling fans', 'Television', 'Custom load'])
})
test('schedules support overnight and same-day windows, recording both edges', () => {
  const scheduled = change(start, {
    rules: {
      ...start.rules,
      lights: { ...start.rules.lights, enabled: true },
      iron: { ...start.rules.iron, enabled: true },
    },
  })
  assert.equal(measure(scheduled).powered.lights, false)
  assert.equal(measure(advance(scheduled, 60)).powered.iron, true)
  assert.equal(measure(advance(scheduled, 180)).powered.iron, false)
  assert.equal(measure(advance(scheduled, 14 * 60)).powered.lights, true)
  const day = advance(scheduled, 1440)
  assert.equal(day.history.filter((e) => e.reason.startsWith('Schedule')).length, 4)
})
test('forecast equals the integrated day, clock seeks never double count', () => {
  const next = forecast(start)
  assert.equal(start.elapsed, 0)
  assert.equal(start.energy, 2400)
  const day = advance(start, 1440)
  near(day.days[0].load, 11.04)
  assert.deepEqual(day.days[0], next.total)
  assert.ok(next.total.grid > 0 && next.total.grid < next.total.load)
  const seek = change(day, { minute: 0 })
  assert.equal(seek.elapsed, 1440)
  assert.equal(seek.energy, day.energy)
  assert.deepEqual(seek.days, day.days)
  assert.equal(advance(seek, 1).days[1].minutes, 1)
  assert.equal(update(seek, 'reset'), start)
})
test('power balances at every minute across two days with faults and load changes', () => {
  let s = start
  for (let i = 0; i < 2880; i++) {
    s = change(s, { extra: i % 1600, grid: i % 100 < 55, sensor: i % 91 > 3, battery: i % 43 > 6 })
    const r = measure(s)
    assert.equal(r.load, r.grid + r.direct + r.discharge)
    assert.ok(!r.grid || s.grid)
    assert.ok(r.direct + r.charge <= r.solar)
    assert.ok(!r.charge || !r.discharge)
    assert.ok(r.load <= s.limit && r.load <= r.demand)
    s = advance(s, 1)
    assert.ok(s.energy <= capacity && s.energy >= 800)
  }
  assert.equal(s.points.length, 1440)
  assert.equal(s.history.length, 200)
})
test('month estimate carries storage forward instead of refilling it every morning', () => {
  const dark = { ...start, peak: 0 }
  const month = forecast(dark, 30).total
  near(month.load, 11.04 * 30)
  assert.ok(month.discharge > 1.51 && month.discharge <= 1.52 + 1e-8)
  near(month.grid + month.discharge, month.load)
})

test('lab relays and energy accounting follow only controller replies', async () => {
  const { labStep, applyReply, sensors } = await import('../src/model.ts')
  const offline = { ...start, board: null }
  const disconnected = labStep(offline)
  assert.equal(measure(offline).source, 'Offline')
  assert.equal(disconnected.energy, start.energy)
  assert.equal(disconnected.days[0].load, 0)
  assert.equal(sensors(offline).frame.loads[1], 150)
  // Intentionally differ from the browser reference to detect accidental fallback.
  const custom = applyReply(offline, offline, {
    source: 'WAPDA',
    mask: 1,
    grid: 150,
    load: 150,
    charge: 0,
    discharge: 0,
  })
  const r = measure(custom)
  assert.equal(r.source, 'WAPDA')
  assert.equal(r.powered.fridge, true)
  assert.equal(r.powered.fan, false)
  near(labStep(custom).days[0].grid, 150 / 60000)
  assert.equal(measure(custom).load, 150)
})
