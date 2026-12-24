import {
  limits,
  targets,
  type Answer,
  type Brief,
  type Mode,
  type ResponseInput,
  type Target,
} from './engine.ts'
import { plan } from './planner.ts'
import type { Session } from './session.ts'

export function responseInput(answer?: Answer): ResponseInput {
  if (answer?.input) return answer.input
  // Existing sessions store a single string. Do not guess where custom text ends.
  if (answer?.value && answer.question.options.includes(answer.value))
    return { selected: [answer.value], custom: '' }
  return { selected: [], custom: answer?.value ?? '' }
}

export function responseText(input: ResponseInput, lang: Brief['lang']) {
  return [...input.selected, input.custom.trim()].filter(Boolean).join(lang === 'zh' ? '、' : ', ')
}

export function answerAt(brief: Brief, index: number, answer: Answer): Brief {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index > brief.answers.length ||
    index >= limits[brief.mode]
  )
    throw Error('Question index out of range')
  if (index < brief.answers.length && brief.answers[index].question.id !== answer.question.id)
    throw Error('Question changed')
  // Later questions may depend on the old answer. Only the unchanged prefix is reusable.
  return {
    raw: brief.raw,
    lang: brief.lang,
    decisions: brief.decisions?.filter((d) => d.id !== answer.question.id),
    mode: brief.mode,
    answers: [...brief.answers.slice(0, index), answer],
  }
}

export type Correction = { index: number; input: ResponseInput }
export type Workspace = {
  id: string
  version: number
  questionId?: string
  raw: string
  mode: Mode
  target: Target
  editing: string | null
  input: ResponseInput
  correction: Correction | null
}
const key = 'askfirst:workspace'

export function recover(history: Session[]): Partial<Workspace> {
  try {
    const state: Workspace = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!state || !Object.hasOwn(limits, state.mode) || !targets.includes(state.target)) return {}
    if (!state.id) return { raw: state.raw, mode: state.mode, target: state.target }
    const session = history.find((s) => s.id === state.id)
    if (!session) return {}
    if (session.versions.length !== state.version) return { id: state.id }
    if (state.correction && !session.answers[state.correction.index]) state.correction = null
    if (state.input?.custom || state.input?.selected.length) {
      const result = plan(session, session.analysis.questions)
      const next = result.next ?? (session.extraQuestion === result.extra?.id ? result.extra : undefined)
      // Older tabs never bound the draft response to a question. Reconstruct its former ordering.
      const prior =
        state.questionId ??
        result.candidates
          .map((c) => c.question)
          .sort(
            (a, b) =>
              Number(!!b.conflict) - Number(!!a.conflict) || b.gain * b.impact - a.gain * a.impact,
          )[0]?.id
      if (!next || prior !== next.id) state.input = responseInput()
    }
    return state
  } catch {
    return {}
  }
}

export function remember(state: Workspace) {
  try {
    sessionStorage.setItem(key, JSON.stringify(state))
    return true
  } catch {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* Storage is disabled. */
    }
    return false
  }
}
