import type { Brief, Question } from './engine.ts'

export const limits = { quick: 1, standard: 3, deep: 6 }
export const keyOf = (s: string) => s.toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
export function conflictQuestion(q: Question) {
  return (
    !!q.conflict ||
    /^(?:lengthConflict|conflict(?:English only|仅用英文|No dependencies|零依赖|One sentence|一句话))$/i.test(
      q.id,
    )
  )
}

export function resolved(b: Brief, q: Question) {
  const field = conflictQuestion(q) ? keyOf : topic
  return (
    b.answers.some((a) => a.value && field(a.question.id) === field(q.id)) ||
    !!b.decisions?.some((d) => d.choice && field(d.id) === field(q.id))
  )
}

// Only merge narrow field synonyms. Child fields such as audienceAge remain eligible.
export function topic(id: string) {
  const key = keyOf(id)
  if (/^(target)?(audience|readers?|受众|读者|目标受众|目标读者)$/.test(key)) return 'audience'
  if (/^(stack|techstack|technologystack|技术栈)$/.test(key)) return 'stack'
  if (/^(goal|objective|purpose|目标|目的)$/.test(key)) return 'goal'
  if (/^(format|outputformat|输出形式|输出格式)$/.test(key)) return 'format'
  if (/^(tone|toneofvoice|语气)$/.test(key)) return 'tone'
  return key
}

// Dice overlap over content words and adjacent Han characters. No embeddings or extra API calls.
const stopWords = new Set(
  'the a an this that for of to is are be do you your should what which how would please solution response output result'.split(
    ' ',
  ),
)
function terms(text: string) {
  const result = new Set<string>()
  for (const word of text.toLowerCase().match(/\p{Script=Han}+|[a-z0-9]+/gu) ?? []) {
    if (/^[a-z0-9]/.test(word)) {
      if (!stopWords.has(word)) result.add(word)
    } else {
      for (let i = 1; i < word.length; i++) result.add(word.slice(i - 1, i + 1))
    }
  }
  return result
}
function overlap(a: Set<string>, b: Set<string>) {
  if (Math.min(a.size, b.size) < 2) return 0
  let count = 0
  for (const term of a) if (b.has(term)) count++
  return (2 * count) / (a.size + b.size)
}
const round = (x: number) => Math.round(x * 10) / 10
export type Estimate = {
  value: number
  ease: number
  effort: number
  redundancy: number
  threshold: number
}
type Candidate = { question: Question; estimate: Estimate }
export type Plan = {
  candidates: Candidate[]
  reason: 'ask' | 'limit' | 'sufficient' | 'skips' | 'lowValue'
  next?: Question
  extra?: Question
}

export function plan(b: Brief, questions: Question[]): Plan {
  const turns = b.answers.length
  const decisions = b.decisions?.filter((d) => d.choice) ?? []
  const known = new Set([
    ...b.answers.map((a) => topic(a.question.id)),
    ...decisions.map((d) => topic(d.id)),
  ])
  const previous = b.answers.map((a) => ({ key: keyOf(a.question.text), words: terms(a.question.text) }))
  const lastSkipped = turns > 0 && !b.answers.at(-1)?.value
  const threshold =
    { quick: 13, standard: 8, deep: 4 }[b.mode] +
    turns +
    (lastSkipped ? 2 : 0) +
    Math.min(2, decisions.length * 0.5)
  const scored: Candidate[] = []
  for (const question of questions) {
    const conflict = conflictQuestion(question)
    if (
      conflict
        ? resolved(b, question) || b.answers.some((a) => keyOf(a.question.id) === keyOf(question.id))
        : known.has(topic(question.id))
    )
      continue
    const words = terms(question.text)
    const similarity = conflict
      ? 0
      : Math.max(
          0,
          ...previous.map((p) => (p.key === keyOf(question.text) ? 1 : overlap(words, p.words))),
        )
    if (similarity >= 0.85) continue
    const ease =
      question.answerability === undefined
        ? { single: 1, multi: 0.9, text: 0.8 }[question.kind]
        : question.answerability / 5
    const effort = { single: 1, multi: 1.5, text: 2 }[question.kind]
    const redundancy = round(similarity * 8)
    const value = round(Math.max(0, question.gain * question.impact * ease - effort - redundancy))
    scored.push({ question, estimate: { ease, effort, redundancy, value, threshold } })
  }
  scored.sort(
    (a, b) =>
      Number(conflictQuestion(b.question)) - Number(conflictQuestion(a.question)) ||
      b.estimate.value - a.estimate.value,
  )
  const candidates = scored.filter(
    ({ question: q }, i) =>
      !scored
        .slice(0, i)
        .some(
          ({ question: p }) =>
            keyOf(p.id) === keyOf(q.id) ||
            (!conflictQuestion(q) &&
              !conflictQuestion(p) &&
              (topic(p.id) === topic(q.id) || keyOf(p.text) === keyOf(q.text))),
        ),
  )
  const best = candidates[0]
  if (turns >= limits[b.mode]) return { candidates, reason: 'limit' }
  if (!best) return { candidates, reason: 'sufficient' }
  if (!conflictQuestion(best.question)) {
    const extra = best.question
    if (lastSkipped && turns >= 2 && !b.answers.at(-2)?.value)
      return { candidates, reason: 'skips', extra }
    if (best.estimate.value < threshold) return { candidates, reason: 'lowValue', extra }
  }
  return { candidates, reason: 'ask', next: best.question }
}

export function rank(b: Brief, questions: Question[]) {
  const result = plan(b, questions)
  return result.next
    ? result.candidates
        .filter((c) => conflictQuestion(c.question) || c.estimate.value >= c.estimate.threshold)
        .map((c) => c.question)
    : []
}
