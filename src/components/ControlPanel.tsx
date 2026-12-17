import { useEffect, useState } from 'react'

type Props = {
  relays: { '1': boolean; '2': boolean }
  tripped: boolean
  threshold: number
  onToggle: (relay: 1 | 2, state: boolean) => Promise<void>
  onSetThreshold: (w: number) => Promise<void>
  onReset: () => Promise<void>
  brokerConnected: boolean
}

const RELAY_LABEL: Record<1 | 2, string> = { 1: 'Relay 1', 2: 'Relay 2' }
const RELAY_ROLE: Record<1 | 2, string> = { 1: 'Heavy load', 2: 'Secondary' }

export function ControlPanel({
  relays,
  tripped,
  threshold,
  onToggle,
  onSetThreshold,
  onReset,
  brokerConnected,
}: Props) {
  const [draft, setDraft] = useState(String(Math.round(threshold)))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    setDraft(String(Math.round(threshold)))
  }, [threshold])

  const toggle = async (relay: 1 | 2) => {
    setBusy(true)
    setErr(null)
    try {
      await onToggle(relay, !relays[String(relay) as '1' | '2'])
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const applyThreshold = async () => {
    const w = Number(draft)
    if (!Number.isFinite(w) || w <= 0) {
      setErr('Threshold must be a positive watt value')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await onSetThreshold(w)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Load control</span>
        <span className="panel-note">{brokerConnected ? 'Command path ready' : 'Command path down'}</span>
      </div>

      <div className="relay-grid">
        {([1, 2] as const).map((r) => {
          const on = relays[String(r) as '1' | '2']
          return (
            <button
              key={r}
              type="button"
              className={`relay ${on ? 'on' : ''}`}
              onClick={() => void toggle(r)}
              disabled={busy}
              aria-pressed={on}
            >
              <span className="relay-body">
                <span className="relay-name">{RELAY_LABEL[r]}</span>
                <span className="relay-state">
                  {RELAY_ROLE[r]} · {on ? 'on' : 'off'}
                </span>
              </span>
              <span className="switch" aria-hidden="true" />
            </button>
          )
        })}
      </div>

      <div
        className="field-row"
        style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}
      >
        <div className="field grow">
          <label className="micro" htmlFor="threshold">
            Overload threshold (W)
          </label>
          <input
            id="threshold"
            type="number"
            min={1}
            step={50}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void applyThreshold()
            }}
          />
        </div>
        <button type="button" className="btn" onClick={() => void applyThreshold()} disabled={busy}>
          Set limit
        </button>
        {tripped && (
          <button type="button" className="btn warn" onClick={() => void onReset()} disabled={busy}>
            Clear trip
          </button>
        )}
      </div>

      {tripped && (
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <span className="dot alert" />
          <span className="micro" style={{ color: 'var(--danger)' }}>
            Overload latched — relays held off until cleared
          </span>
        </div>
      )}

      {err && (
        <div className="micro" style={{ color: 'var(--danger)', marginTop: 10 }}>
          {err}
        </div>
      )}
    </section>
  )
}
