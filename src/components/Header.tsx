import { useEffect, useState } from 'react'
import type { Snapshot } from '../api'
import type { LinkState } from '../useLive'
import { fmtClock } from '../format'

type Props = {
  link: LinkState
  snapshot: Snapshot | null
}

const LINK_COPY: Record<LinkState, { label: string; dot: string }> = {
  connecting: { label: 'Connecting', dot: 'standby' },
  live: { label: 'Live', dot: '' },
  polling: { label: 'Polling', dot: 'warning' },
  offline: { label: 'Offline', dot: 'alert' },
}

export function Header({ link, snapshot }: Props) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const copy = LINK_COPY[link]
  const broker = snapshot?.mqtt.connected ? snapshot.mqtt.broker ?? 'Broker' : 'Broker down'
  const node = snapshot?.online ? 'Node online' : 'Node silent'

  return (
    <header className="hdr">
      <div className="hdr-mark">
        <span className="hdr-glyph" aria-hidden="true" />
        <span className="hdr-title">SolarSync</span>
        <span className="hdr-sub">Source-aware energy management</span>
      </div>

      <div className="hdr-spacer" />

      <span className="chip">
        <span className={`dot ${copy.dot}`} />
        {copy.label}
      </span>

      <span className="chip">
        <span className={`dot ${snapshot?.mqtt.connected ? 'standby' : 'alert'}`} />
        {broker}
      </span>

      <span className="chip">
        <span className={`dot ${snapshot?.online ? '' : 'alert'}`} />
        {node}
      </span>

      <div className="hdr-clock">{fmtClock(now)}</div>
    </header>
  )
}
