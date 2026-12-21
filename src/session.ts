import type { Analysis, Brief, Target } from './engine.ts'
import type { Evaluation } from './models.ts'

export type Version = { text: string; target: Target; edited?: boolean; evaluation?: Evaluation }
export type Session = Brief & {
  id: string
  updated: number
  analysis: Analysis
  versions: Version[]
  finished: boolean
  calls: number
  tokens: number | null
  engine: string
}

export function append(session: Session, version: Version): Session {
  return { ...session, updated: Date.now(), versions: [...session.versions, version] }
}
export function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem('askfirst:' + key)
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}
export function persist(key: string, value: unknown) {
  try {
    localStorage.setItem('askfirst:' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
