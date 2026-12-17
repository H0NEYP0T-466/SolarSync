import "./live.css"
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Schedule } from './api'
import { useLive } from './useLive'
import { Header } from './components/Header'
import { ChartPanel } from './components/ChartPanel'
import { CostPanel } from './components/CostPanel'
import { SourcesPanel } from './components/SourcesPanel'
import { ControlPanel } from './components/ControlPanel'
import { SchedulesPanel } from './components/SchedulesPanel'
import { AlertsPanel } from './components/AlertsPanel'
import { fmtWatts } from './format'

export default function App() {
  const { snapshot, samples, alerts, link, refresh } = useLive()
  const [schedules, setSchedules] = useState<Schedule[]>([])

  const loadSchedules = useCallback(async () => {
    try {
      setSchedules(await api.schedules())
    } catch {
      /* backend not up yet; the panel simply stays empty */
    }
  }, [])

  useEffect(() => {
    void loadSchedules()
    const id = window.setInterval(() => void loadSchedules(), 5000)
    return () => window.clearInterval(id)
  }, [loadSchedules])

  const sample = snapshot?.sample ?? samples[samples.length - 1] ?? null
  const threshold = snapshot?.rules.overload_w ?? 0
  const tripped = snapshot?.rules.tripped ?? false
  const loadW = sample?.load_w ?? 0

  const level: 'normal' | 'warning' | 'alert' = tripped
    ? 'alert'
    : threshold > 0 && loadW > threshold
      ? 'warning'
      : 'normal'

  const banner = useMemo(() => {
    if (tripped) {
      const at = snapshot?.rules.trip_load_w
      const atText = at ? `${fmtWatts(at)} W` : 'the limit'
      return {
        text: `Overload trip latched — relays cut at ${atText}. Clear the trip to restore control.`,
        alert: true,
      }
    }
    if (threshold > 0 && loadW > threshold) {
      return {
        text: `Load ${fmtWatts(loadW)} W exceeds the ${fmtWatts(threshold)} W limit — auto-cutoff armed`,
        alert: false,
      }
    }
    if (snapshot && !snapshot.mqtt.connected) {
      return { text: 'MQTT link down — telemetry and relay commands are not flowing', alert: false }
    }
    if (snapshot && !snapshot.online) {
      return { text: 'Node silent — no telemetry for more than 5 s', alert: false }
    }
    return null
  }, [tripped, loadW, threshold, snapshot])

  const toggleRelay = async (relay: 1 | 2, state: boolean) => {
    await api.setRelay(relay, state)
    await refresh()
  }

  const setThreshold = async (w: number) => {
    await api.setThreshold(w)
    await refresh()
  }

  const resetRules = async () => {
    await api.resetRules()
    await refresh()
  }

  const createSchedule = async (body: Omit<Schedule, 'id' | 'created_at'>) => {
    await api.createSchedule(body)
    await loadSchedules()
  }

  const updateSchedule = async (id: number, body: Partial<Omit<Schedule, 'id' | 'created_at'>>) => {
    await api.updateSchedule(id, body)
    await loadSchedules()
  }

  const deleteSchedule = async (id: number) => {
    await api.deleteSchedule(id)
    await loadSchedules()
  }

  const clearAlerts = async () => {
    await api.clearAlerts()
    await refresh()
  }

  return (
    <div className={`app ${level === 'alert' ? 'state-alert' : level === 'warning' ? 'state-warning' : ''}`}>
      <Header link={link} snapshot={snapshot} />

      {banner && (
        <div className={`banner ${banner.alert ? 'alert' : ''}`}>
          <span className={`dot ${banner.alert ? 'alert' : 'warning'}`} />
          <span className="banner-text">{banner.text}</span>
        </div>
      )}

      <div className="col-left">
        <ChartPanel samples={samples} threshold={threshold} tripped={tripped} />
        <ControlPanel
          relays={snapshot?.relays ?? { '1': false, '2': false }}
          tripped={tripped}
          threshold={threshold}
          onToggle={toggleRelay}
          onSetThreshold={setThreshold}
          onReset={resetRules}
          brokerConnected={snapshot?.mqtt.connected ?? false}
        />
        <SchedulesPanel
          schedules={schedules}
          onCreate={createSchedule}
          onUpdate={updateSchedule}
          onDelete={deleteSchedule}
        />
      </div>

      <div className="col-right">
        <CostPanel cost={snapshot?.cost ?? null} />
        <SourcesPanel sample={sample} source={snapshot?.source} overloadW={threshold} />
        <AlertsPanel alerts={alerts} onClear={clearAlerts} />
      </div>
    </div>
  )
}
