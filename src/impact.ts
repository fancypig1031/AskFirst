import { translator, type Brief } from './engine.ts'
import { clarifications, superseded } from './intent.ts'

export function canProbe(b: Brief, index: number) {
  const answer = b.answers[index]
  return !!answer?.value.trim() && !superseded(b, answer.question)
}

// Keep the wrapper fixed. A generated draft could repeat the held-out answer in its instructions.
export function buildProbe(b: Brief, index: number) {
  if (!Number.isInteger(index) || !canProbe(b, index)) throw Error('Select an answered question')
  const t = translator(b.lang)
  function variant(answers: Brief['answers']) {
    const lines = clarifications({ ...b, answers })
      .filter((c) => c.answer)
      .map((c) => '- ' + c.question + ' ' + c.answer)
    return [
      t('Task', '任务'),
      b.raw,
      t(
        'Confirmed requirements take precedence over the task above.',
        '以下已确认的要求优先于上述任务。',
      ),
      ...lines,
    ].join('\n')
  }
  const baseline = variant(b.answers.filter((_, i) => i !== index))
  const full = variant(b.answers)
  return { baseline, full }
}
