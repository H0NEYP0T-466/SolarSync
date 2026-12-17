/**
 * Typed client for the SolarSync backend.
 *
 * The dashboard talks to the FastAPI service directly (CORS is opened for the
 * Vite dev origins). Override the base with VITE_API_BASE if the backend runs
 * somewhere else.
 */

export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://127.0.0.1:8000'

export const WS_URL: string = API_BASE.replace(/^http/, 'ws') + '/ws'

export type Sample = {
  solar_w: number
  load_w: number
  grid_w: number
  v_rms: number
  relay_1: boolean
  relay_2: boolean
  ts: number
}

export type Cost = {
  session_pkr: number
  month_pkr: number
  month_units_kwh: number
  session_grid_kwh: number
  session_solar_kwh: number
  solar_offset_pkr: number
  marginal_rate: number
  slab: string
  currency: string
  verified: boolean
}

export type Rules = {
  tripped: boolean
  overload_w: number
  load_w: number
  overload_elapsed_s: number
  appliance_elapsed_s: number
  last_load_w: number
  trip_load_w?: number | null
}

export type Mqtt = {
  connected: boolean
  broker: string | null
  host: string | null
  telemetry_topic: string
  command_topic: string
  messages_in: number
  commands_out: number
  last_message_ts: number | null
  last_error: string | null
  candidates: string[]
}

export type Snapshot = {
  online: boolean
  source: 'solar' | 'grid' | 'mixed' | 'idle'
  last_sample_ts: number | null
  last_sample_at: number | null
  sample: Sample | null
  relays: { '1': boolean; '2': boolean }
  cost: Cost
  rules: Rules
  mqtt: Mqtt
  counters: {
    samples: number
    readings: number
    ws_clients: number
    uptime_s: number
  }
}

export type Alert = {
  ts: number
  severity: 'warning' | 'alert'
  code: string
  message: string
  source: string
}

export type Schedule = {
  id: number
  name: string
  relay: 1 | 2
  start_min: number
  end_min: number
  days: number[]
  enabled: boolean
  created_at: number
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = (await res.json()) as { detail?: string }
      if (body?.detail) detail = body.detail
    } catch {
      /* non-JSON error body */
    }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  state: () => req<Snapshot>('/api/state'),

  history: (limit = 180) =>
    req<{ points: Sample[] }>(`/api/history?limit=${limit}`).then((r) => r.points),

  setRelay: (relay: 1 | 2, state: boolean) =>
    req<{ delivered: boolean; relays: { '1': boolean; '2': boolean } }>('/api/relay', {
      method: 'POST',
      body: JSON.stringify({ relay, state }),
    }),

  schedules: () => req<{ schedules: Schedule[] }>('/api/schedules').then((r) => r.schedules),

  createSchedule: (body: Omit<Schedule, 'id' | 'created_at'>) =>
    req<Schedule>('/api/schedules', { method: 'POST', body: JSON.stringify(body) }),

  updateSchedule: (id: number, body: Partial<Omit<Schedule, 'id' | 'created_at'>>) =>
    req<Schedule>(`/api/schedules/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  deleteSchedule: (id: number) => req<void>(`/api/schedules/${id}`, { method: 'DELETE' }),

  threshold: () =>
    req<{
      overload_w: number
      overload_hold_s: number
      appliance_on_w: number
      appliance_on_hold_s: number
      step_w: number
      alert_cooldown_s: number
    }>('/api/threshold'),

  setThreshold: (overload_w: number) =>
    req<{ overload_w: number }>('/api/threshold', {
      method: 'PUT',
      body: JSON.stringify({ overload_w }),
    }),

  resetRules: () => req<{ tripped: boolean }>('/api/rules/reset', { method: 'POST' }),

  alerts: (limit = 40) => req<{ alerts: Alert[] }>(`/api/alerts?limit=${limit}`).then((r) => r.alerts),

  clearAlerts: () => req<{ removed: number }>('/api/alerts/clear', { method: 'POST' }),
}
