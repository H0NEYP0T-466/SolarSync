import { useState } from 'react'
import type { Schedule } from '../api'
import { DAY_LABELS, inputToMinutes, minutesToInput } from '../format'

type Props = {
  schedules: Schedule[]
  onCreate: (body: Omit<Schedule, 'id' | 'created_at'>) => Promise<void>
  onUpdate: (id: number, body: Partial<Omit<Schedule, 'id' | 'created_at'>>) => Promise<void>
  onDelete: (id: number) => Promise<void>
}

const DEFAULT_DAYS = [0, 1, 2, 3, 4, 5, 6]

export function SchedulesPanel({ schedules, onCreate, onUpdate, onDelete }: Props) {
  const [name, setName] = useState('')
  const [relay, setRelay] = useState<1 | 2>(1)
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('15:00')
  const [days, setDays] = useState<number[]>(DEFAULT_DAYS)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const toggleDay = (d: number) =>
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()))

  const submit = async () => {
    setErr(null)
    if (!name.trim()) {
      setErr('Name required')
      return
    }
    if (inputToMinutes(start) === inputToMinutes(end)) {
      setErr('Start and end must differ')
      return
    }
    if (days.length === 0) {
      setErr('Select at least one day')
      return
    }
    setBusy(true)
    try {
      await onCreate({
        name: name.trim(),
        relay,
        start_min: inputToMinutes(start),
        end_min: inputToMinutes(end),
        days,
        enabled: true,
      })
      setName('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const patch = async (id: number, body: Partial<Omit<Schedule, 'id' | 'created_at'>>) => {
    setErr(null)
    try {
      await onUpdate(id, body)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  const remove = async (id: number) => {
    setErr(null)
    try {
      await onDelete(id)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Schedules</span>
        <span className="panel-note">{schedules.length} defined</span>
      </div>

      {schedules.length === 0 ? (
        <div className="empty">No schedules — relays follow manual control only</div>
      ) : (
        <table className="sched-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Relay</th>
              <th>From</th>
              <th>To</th>
              <th>Days</th>
              <th>Active</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {schedules.map((s) => (
              <tr key={s.id}>
                <td style={{ maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.name}
                </td>
                <td>{s.relay}</td>
                <td>
                  <input
                    type="time"
                    value={minutesToInput(s.start_min)}
                    onChange={(e) => void patch(s.id, { start_min: inputToMinutes(e.target.value) })}
                    style={{ padding: '5px 8px', fontSize: 12, minWidth: 96 }}
                  />
                </td>
                <td>
                  <input
                    type="time"
                    value={minutesToInput(s.end_min)}
                    onChange={(e) => void patch(s.id, { end_min: inputToMinutes(e.target.value) })}
                    style={{ padding: '5px 8px', fontSize: 12, minWidth: 96 }}
                  />
                </td>
                <td>
                  <div className="days">
                    {DAY_LABELS.map((label, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className={`day ${s.days.includes(idx) ? 'on' : ''}`}
                        style={{ width: 20, height: 20, fontSize: 9 }}
                        onClick={() => {
                          const next = s.days.includes(idx)
                            ? s.days.filter((x) => x !== idx)
                            : [...s.days, idx].sort()
                          void patch(s.id, { days: next })
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    className={`btn btn-sm ${s.enabled ? 'on' : ''}`}
                    onClick={() => void patch(s.id, { enabled: !s.enabled })}
                    aria-pressed={s.enabled}
                  >
                    {s.enabled ? 'On' : 'Off'}
                  </button>
                </td>
                <td>
                  <button type="button" className="btn btn-sm ghost" onClick={() => void remove(s.id)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div
        className="field-row"
        style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}
      >
        <div className="field" style={{ flex: '1 1 150px' }}>
          <label className="micro" htmlFor="sched-name">
            Name
          </label>
          <input
            id="sched-name"
            type="text"
            value={name}
            placeholder="Water motor"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
          />
        </div>
        <div className="field" style={{ flex: '0 0 76px' }}>
          <label className="micro" htmlFor="sched-relay">
            Relay
          </label>
          <select
            id="sched-relay"
            value={relay}
            onChange={(e) => setRelay(Number(e.target.value) as 1 | 2)}
          >
            <option value={1}>1</option>
            <option value={2}>2</option>
          </select>
        </div>
        <div className="field" style={{ flex: '0 0 116px' }}>
          <label className="micro" htmlFor="sched-start">
            From
          </label>
          <input
            id="sched-start"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
        <div className="field" style={{ flex: '0 0 116px' }}>
          <label className="micro" htmlFor="sched-end">
            To
          </label>
          <input id="sched-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <div className="field">
          <span className="micro">Days</span>
          <div className="days">
            {DAY_LABELS.map((label, idx) => (
              <button
                key={idx}
                type="button"
                className={`day ${days.includes(idx) ? 'on' : ''}`}
                onClick={() => toggleDay(idx)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className="btn primary" onClick={() => void submit()} disabled={busy}>
          Add schedule
        </button>
      </div>

      {err && (
        <div className="micro" style={{ color: 'var(--danger)', marginTop: 10 }}>
          {err}
        </div>
      )}
    </section>
  )
}
