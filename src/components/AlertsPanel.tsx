import type { Alert } from '../api'
import { fmtDayTime } from '../format'

type Props = {
  alerts: Alert[]
  onClear: () => Promise<void>
}

function codeLabel(code: string): string {
  const words = code.replaceAll('_', ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function AlertsPanel({ alerts, onClear }: Props) {
  return (
    <section className="panel">
      <div className="panel-head">
        <span className="lbl">Alerts</span>
        <span className="panel-note">{alerts.length} entries</span>
        {alerts.length > 0 && (
          <button type="button" className="btn btn-sm ghost" onClick={() => void onClear()}>
            Clear
          </button>
        )}
      </div>

      {alerts.length === 0 ? (
        <div className="empty">No active alerts — system nominal</div>
      ) : (
        <div className="alerts">
          {alerts.map((a) => (
            <div key={`${a.ts}-${a.code}`} className={`alert-row ${a.severity}`}>
              <span className={`dot ${a.severity === 'alert' ? 'alert' : 'warning'}`} />
              <div className="alert-body">
                <span className="alert-code">{codeLabel(a.code)}</span>
                <span className="alert-msg">{a.message}</span>
              </div>
              <span className="alert-ts">{fmtDayTime(a.ts)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
