import { useEffect, useRef, useState } from 'react'
import { applyReply, labStep, sensors, start, update, type Action, type Session, type Reply } from './model'

export const lab = import.meta.env.MODE === 'lab'
export type Command = 'stop' | 'boot'
type Input = Action | Command | 'cancel'
type Answer = Reply | { error: string } | { booted: true }

function initial(s: Session): Session {
  return lab ? { ...s, board: null, history: s === start ? [] : s.history } : { ...s, board: undefined }
}

// Only one outstanding UART transaction. A response can never be paired with a later sensor frame.
function connect(
  saved: Session,
  render: (s: Session) => void,
  status: (text: string) => void,
  progress: (n: number) => void,
) {
  let state = initial(saved)
  let socket: WebSocket | undefined
  let disposed = false,
    busy = false,
    remaining = 0
  let last = performance.now(),
    heartbeat = 0,
    credit = 0
  const queue: Input[] = []
  function open() {
    if (disposed) return
    const ws = (socket = new WebSocket('ws://' + location.host + '/controller/ws'))
    ws.onopen = () => {
      heartbeat = -Infinity
      void pump()
    }
    ws.onclose = () => {
      if (disposed) return
      status('FastAPI disconnected · retrying')
      if (!busy && state.board) {
        state = applyReply(state, state, null)
        render(state)
      }
      window.setTimeout(open, 1000)
    }
  }
  function exchange(data: unknown): Promise<Answer> {
    const ws = socket
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.resolve({ error: 'Waiting for FastAPI' })
    return new Promise((resolve) => {
      function finish(response: Answer) {
        window.clearTimeout(timer)
        ws!.onmessage = null
        ws!.removeEventListener('close', lost)
        resolve(response)
      }
      function lost() {
        finish({ error: 'Connection interrupted' })
      }
      const timer = window.setTimeout(() => {
        lost()
        ws.close()
      }, 3000)
      ws.addEventListener('close', lost)
      ws.onmessage = (e) => finish(JSON.parse(e.data))
      ws.send(JSON.stringify(data))
    })
  }
  async function pump() {
    if (disposed || busy) return
    const now = performance.now()
    if (state.running && !remaining) credit += ((now - last) * state.speed) / 1000
    last = now
    const input = queue.shift()
    if (!input && !remaining && credit < 1 && now - heartbeat < 1000) return
    busy = true
    let next = state
    let reason: string | undefined
    let answer: Answer | undefined
    if (input === 'boot' || input === 'stop') {
      answer = await exchange(input)
      if ('booted' in answer) answer = undefined
    } else if (input === 'reset') {
      next = initial(start)
      credit = remaining = 0
      progress(0)
      reason = 'Simulation reset'
    } else if (input && input !== 'cancel' && 'change' in input) {
      next = { ...state, ...input.change }
      if (!('running' in input.change || 'speed' in input.change || 'tariff' in input.change))
        reason = input.reason
      if (!next.running) credit = 0
    } else {
      if (input && input !== 'cancel' && 'advance' in input) remaining = input.advance
      if (remaining || credit >= 1) {
        next = labStep(state)
        if (remaining) remaining--
        else credit--
      }
    }
    if (!answer) answer = await exchange(sensors(next).frame)
    if (disposed) return
    const board = 'source' in answer ? answer : null
    status('error' in answer ? answer.error : 'Connected')
    if (!board) remaining = 0
    state = applyReply(input === 'reset' ? next : state, next, board, reason)
    heartbeat = performance.now()
    if (remaining % 60 === 0 || input) {
      render(state)
      progress(remaining)
    }
    busy = false
    if (queue.length || remaining || credit >= 1) void pump()
  }
  open()
  const timer = window.setInterval(() => void pump(), 50)
  return {
    send(action: Input) {
      if (action === 'cancel') {
        remaining = 0
        progress(0)
        render(state)
        return
      }
      queue.push(action)
      void pump()
    },
    close() {
      disposed = true
      window.clearInterval(timer)
      socket?.close()
    },
  }
}

export function useSimulation(saved: Session) {
  const [s, set] = useState(() => initial(saved))
  const [status, setStatus] = useState('Connecting')
  const [remaining, progress] = useState(0)
  const channel = useRef<ReturnType<typeof connect> | null>(null)
  useEffect(() => {
    if (!lab) return
    const connection = connect(saved, set, setStatus, progress)
    channel.current = connection
    return () => connection.close()
  }, [saved])
  function dispatch(action: Input) {
    if (lab) channel.current?.send(action)
    else if (action !== 'stop' && action !== 'boot' && action !== 'cancel')
      set((prev) => update(prev, action))
  }
  useEffect(() => {
    if (lab || !s.running) return
    let last = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      if ((now - last) * s.speed >= 1000) {
        const elapsed = now - last
        set((prev) => update(prev, { elapsed }))
        last = now
      }
    }, 100)
    return () => clearInterval(timer)
  }, [s.running, s.speed])
  return { s, dispatch, status, remaining }
}
