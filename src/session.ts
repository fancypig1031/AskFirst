import type { Analysis, Brief, Target } from './engine.ts'
import type { Report } from './reports.ts'
import type { Evaluation } from './models.ts'

export type Version = { text: string; target: Target; edited?: boolean; evaluation?: Evaluation }
export type Session = Brief & {
  id: string
  updated: number
  analysis: Analysis
  versions: Version[]
  reports?: Report[]
  finished: boolean
  extraQuestion?: string
  impacts?: Record<number, { created: number; result: Evaluation }>
  cost?: {
    answered: number
    skipped: number
    characters: number
    revisions: number
    intentUpdates?: number
  }
  calls: number
  tokens: number | null
  engine: string
}

// Only committed turns count. Older sessions predate revisions, so each answer represents one turn.
export function interactionCost(
  session: Pick<Session, 'answers' | 'cost'>,
  value?: string,
  revising = false,
) {
  const cost = session.cost ?? {
    answered: session.answers.filter((a) => a.value).length,
    skipped: session.answers.filter((a) => !a.value).length,
    characters: session.answers.reduce((sum, a) => sum + Array.from(a.value).length, 0),
    revisions: 0,
  }
  if (value === undefined) return cost
  return {
    ...cost,
    answered: cost.answered + Number(!!value),
    skipped: cost.skipped + Number(!value),
    characters: cost.characters + Array.from(value).length,
    revisions: cost.revisions + Number(revising),
  }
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
