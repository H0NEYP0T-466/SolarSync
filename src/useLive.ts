/**
 * Live data hook.
 *
 * Primary transport is the WebSocket: one snapshot on connect, then a `tick`
 * per telemetry packet. If the socket cannot be established or drops, the hook
 * degrades to REST polling at 1 Hz and keeps retrying the socket in the
 * background -- the dashboard never goes blank because a socket died.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { API_BASE, WS_URL, api, type Alert, type Sample, type Snapshot } from './api'

export type LinkState = 'connecting' | 'live' | 'polling' | 'offline'

const MAX_SAMPLES = 240
const MAX_ALERTS = 80

function mergeAlerts(prev: Alert[], incoming: Alert[]): Alert[] {
  if (incoming.length === 0) return prev
  const seen = new Set(prev.map((a) => `${a.ts}:${a.code}`))
  const fresh = incoming.filter((a) => !seen.has(`${a.ts}:${a.code}`))
  if (fresh.length === 0) return prev
  return [...fresh, ...prev].slice(0, MAX_ALERTS)
}

function appendSample(prev: Sample[], next: Sample): Sample[] {
  if (prev.length > 0 && prev[prev.length - 1].ts >= next.ts) return prev
  const merged = [...prev, next]
  return merged.length > MAX_SAMPLES ? merged.slice(merged.length - MAX_SAMPLES) : merged
}

export function useLive() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [samples, setSamples] = useState<Sample[]>([])
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [link, setLink] = useState<LinkState>('connecting')
  const [lastError, setLastError] = useState<string | null>(null)

  const socketRef = useRef<WebSocket | null>(null)

  const refresh = useCallback(async () => {
    try {
      const st = await api.state()
      setSnapshot(st)
      if (st.sample) setSamples((prev) => appendSample(prev, st.sample as Sample))
      setLastError(null)
    } catch (err) {
      setLastError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    let disposed = false
    let pollTimer: number | undefined
    let reconnectTimer: number | undefined
    let attempt = 0

    const stopPolling = () => {
      if (pollTimer !== undefined) {
        window.clearInterval(pollTimer)
        pollTimer = undefined
      }
    }

    const startPolling = () => {
      if (pollTimer !== undefined || disposed) return
      setLink('polling')
      void refresh()
      pollTimer = window.setInterval(() => {
        void refresh()
      }, 1000)
    }

    const handle = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return
      const msg = raw as Record<string, unknown>
      switch (msg.type) {
        case 'snapshot': {
          setSnapshot(msg.state as Snapshot)
          const history = (msg.history as Sample[] | undefined) ?? []
          setSamples(history.slice(-MAX_SAMPLES))
          setAlerts(((msg.alerts as Alert[] | undefined) ?? []).slice(0, MAX_ALERTS))
          break
        }
        case 'tick': {
          setSnapshot(msg.state as Snapshot)
          if (msg.sample) setSamples((prev) => appendSample(prev, msg.sample as Sample))
          if (Array.isArray(msg.alerts)) setAlerts((prev) => mergeAlerts(prev, msg.alerts as Alert[]))
          break
        }
        case 'relay': {
          const relays = msg.relays as { '1': boolean; '2': boolean } | undefined
          if (relays) setSnapshot((prev) => (prev ? { ...prev, relays } : prev))
          break
        }
        case 'rules':
        case 'threshold': {
          const rules = msg.rules as Snapshot['rules'] | undefined
          if (rules) setSnapshot((prev) => (prev ? { ...prev, rules } : prev))
          break
        }
        case 'alerts': {
          setAlerts([])
          break
        }
        default:
          break
      }
    }

    const connect = () => {
      if (disposed) return
      let ws: WebSocket
      try {
        ws = new WebSocket(WS_URL)
      } catch {
        startPolling()
        return
      }
      socketRef.current = ws

      ws.onopen = () => {
        if (disposed) {
          ws.close()
          return
        }
        attempt = 0
        stopPolling()
        setLink('live')
        setLastError(null)
      }

      ws.onmessage = (ev) => {
        try {
          handle(JSON.parse(ev.data as string))
        } catch {
          /* ignore malformed frame */
        }
      }

      ws.onerror = () => {
        /* onclose always follows; nothing to do here */
      }

      ws.onclose = () => {
        socketRef.current = null
        if (disposed) return
        startPolling()
        setLink((prev) => (prev === 'live' ? 'polling' : prev))
        const delay = Math.min(10_000, 500 * 2 ** attempt)
        attempt += 1
        reconnectTimer = window.setTimeout(connect, delay)
      }
    }

    // Probe REST once immediately so the panel is never blank while the socket
    // handshake is in flight.
    void refresh()
    connect()

    return () => {
      disposed = true
      stopPolling()
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      const ws = socketRef.current
      socketRef.current = null
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close()
      }
    }
  }, [refresh])

  return { snapshot, samples, alerts, link, lastError, refresh, apiBase: API_BASE }
}
