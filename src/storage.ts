import { start, type Session } from './model'

// A single transaction keeps readings, energy counters and relay events consistent.
let database: IDBDatabase | undefined
export async function restore(): Promise<Session> {
  try {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(import.meta.env.MODE === 'lab' ? 'solarsync-qemu' : 'solarsync-lab', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('simulation')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject()
    })
    return await new Promise<Session>((resolve, reject) => {
      const req = database!.transaction('simulation').objectStore('simulation').get('v1')
      req.onsuccess = () => resolve(req.result ?? start)
      req.onerror = () => reject(req.error)
    })
  } catch {
    database = undefined
    return start
  }
}
export function save(s: Session, failed: () => void) {
  try {
    if (!database) return failed()
    const tx = database.transaction('simulation', 'readwrite')
    tx.onabort = failed
    tx.objectStore('simulation').put(s, 'v1')
  } catch {
    failed()
  }
}
