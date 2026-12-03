import { createHash } from 'node:crypto'
import { getCache } from '@vercel/functions'

interface Entry<T> {
  expiresAt: number
  value: T
}

const memory = new Map<string, Entry<unknown>>()
const shared = getCache({
  namespace: 'firstpeng-forecast-v1',
  keyHashFunction: (key) => createHash('sha256').update(key).digest('hex'),
})

async function bounded<T>(operation: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([operation, new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), 700)
    })])
  } finally {
    clearTimeout(timer)
  }
}

export async function getSharedValue<T>(key: string): Promise<T | undefined> {
  let entry: Entry<T> | undefined
  if (process.env.VERCEL === '1') {
    try {
      entry = (await bounded(shared.get(key))) as Entry<T> | undefined
    } catch { /* A warm function can still serve its own cached observations. */ }
  }
  entry ??= memory.get(key) as Entry<T> | undefined
  if (entry && entry.expiresAt > Date.now()) return entry.value
  if (entry) memory.delete(key)
  return undefined
}

export async function setSharedValue<T>(key: string, value: T, ttlSeconds: number) {
  const entry = { value, expiresAt: Date.now() + ttlSeconds * 1000 }
  memory.delete(key)
  memory.set(key, entry)
  if (memory.size > 512) memory.delete(memory.keys().next().value!)
  if (process.env.VERCEL === '1') {
    try {
      await bounded(shared.set(key, entry, { ttl: ttlSeconds, name: 'firstpeng-forecast' }))
    } catch { /* Cache maintenance must not stop an otherwise valid forecast. */ }
  }
}
