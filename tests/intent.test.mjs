import { test } from 'node:test'
import assert from 'node:assert/strict'
import { offline, renderPrompt, nextQuestion, targets } from '../src/engine.ts'
import { intentMap, clarifications, integrate, rank } from '../src/intent.ts'
import { parseAnalysis } from '../src/models.ts'
import { answerAt } from '../src/interview.ts'
import { recordReport } from '../src/reports.ts'

const brief = {
  raw: 'Write a blog post about coffee for beginners.',
  lang: 'en',
  answers: [],
  mode: 'standard',
}
const analyze = (b) => intentMap(b, offline(b))
const tone = analyze(brief).inferred.find((x) => x.id === 'tone')
const withTone = (choice) => ({ ...brief, decisions: [{ ...tone, choice }] })

test('structured intent separates quotes, confirmed answers, defaults, unknowns and conflicts', () => {
  const map = analyze(brief)
  assert.equal(map.task, 'Writing')
  assert.ok(map.confirmed.some((x) => x.value === 'beginners' && x.source === 'request'))
  assert.ok(map.unknown.some((q) => q.id === 'goal'))
  assert.ok(!map.unknown.some((q) => q.id === 'tone'))
  assert.equal(tone.source, 'rule')
  assert.deepEqual(map.conflicts, [])
  const data = analyze({ ...brief, raw: '面向大学生开发一个 Web 应用，预算不超过500元', lang: 'zh' })
  assert.ok(data.confirmed.some((f) => f.label === '运行平台' && f.value === 'Web'))
  assert.ok(data.confirmed.some((f) => f.label === '预算' && f.value.includes('500元')))
})
test('defaults are opt-in, customizable, reversible and never count as interview turns', () => {
  for (const target of targets) {
    assert.ok(!renderPrompt(brief, offline(brief), target).includes(tone.value))
    const custom = withTone('Like a sports commentator')
    assert.match(renderPrompt(custom, offline(custom), target), /Like a sports commentator/)
    assert.ok(!renderPrompt(custom, offline(custom), target).includes(tone.value))
  }
  const accepted = withTone(tone.value)
  assert.equal(accepted.answers.length, 0)
  assert.ok(!rank(accepted, offline(accepted).questions).some((q) => q.id === 'tone'))
  assert.deepEqual(clarifications(accepted), [{ id: 'tone', question: 'Tone', answer: tone.value }])
  const rejected = withTone(null)
  assert.deepEqual(clarifications(rejected), [])
  assert.ok(!analyze(rejected).inferred.some((s) => s.id === 'tone'))
  assert.ok(!renderPrompt(rejected, offline(rejected), 'GPT').includes(tone.value))
  assert.ok(analyze({ ...rejected, decisions: [] }).inferred.some((x) => x.id === 'tone'))
})
test('conflicts outrank ambiguity and survive skip, quick mode and explicit resolution', () => {
  const b = { ...brief, mode: 'quick', lang: 'zh', raw: '开发一个完全离线的 Web 应用，要求实时云同步。' }
  const first = nextQuestion(b, offline(b).questions)
  assert.equal(first.id, 'networkConflict')
  const skipped = answerAt(b, 0, { question: first, value: '' })
  assert.equal(nextQuestion(skipped, offline(skipped).questions), undefined)
  assert.equal(analyze(skipped).conflicts.length, 1)
  assert.match(renderPrompt(skipped, offline(skipped), 'GPT'), /未解决的冲突/)
  const decision = {
    id: first.id,
    label: first.text,
    options: first.options,
    choice: first.options[0],
    source: 'rule',
    why: first.why,
    value: '',
  }
  const solved = { ...skipped, decisions: [decision] }
  assert.equal(analyze(solved).conflicts.length, 0)
  assert.equal(clarifications(solved).length, 1)
  const prompt = renderPrompt(solved, offline(solved), 'GPT')
  assert.match(prompt, /完全离线，仅本地保存/)
  assert.doesNotMatch(prompt, /未解决的冲突/)
  assert.equal(answerAt(solved, 0, { question: first, value: first.options[1] }).decisions.length, 0)
})
test('multiple independent conflicts stay actionable, including after an answer', () => {
  const b = { ...brief, raw: 'English only. Chinese only. At least 1,200 words, at most 500 words.' }
  assert.deepEqual(
    analyze(b).conflicts.map((q) => q.id),
    ['languageConflict', 'lengthConflict'],
  )
  const first = nextQuestion(b, offline(b).questions)
  const revised = answerAt(b, 0, { question: first, value: first.options[0] })
  assert.equal(nextQuestion(revised, offline(revised).questions).id, 'lengthConflict')
  assert.equal(analyze(revised).conflicts.length, 1)
  assert.equal(
    analyze({ ...brief, raw: 'At least 100 words and at most 90 characters.' }).conflicts.length,
    0,
  )
  assert.equal(
    analyze({ ...brief, raw: 'Fully offline, without real-time cloud sync.' }).conflicts.length,
    0,
  )
  assert.equal(analyze({ ...brief, raw: 'Use React, no dependencies.' }).conflicts.length, 1)
  const code = { ...brief, raw: 'Build an app with zero dependencies.' }
  const stack = nextQuestion(code, offline(code).questions)
  const withReact = answerAt(code, 0, { question: stack, value: 'React' })
  assert.equal(analyze(withReact).conflicts[0].id, 'dependencyConflict')
})
test('model defaults require evidence for facts and cannot leak verbatim into instructions', () => {
  const data = {
    ...offline(brief),
    fields: [{ id: 'platform', label: 'Platform', value: 'Android' }, null],
    constraints: ['budget $800'],
    assumptions: [tone, { id: 'blank' }, null, tone],
    instructions: 'Use ' + tone.value,
    format: tone.value,
  }
  const parsed = parseAnalysis(JSON.stringify(data), 'en')
  const a = integrate(brief, parsed)
  assert.equal(a.suggestions.length, 1)
  assert.equal(a.suggestions[0].source, 'model')
  assert.ok(
    !intentMap(brief, a).confirmed.some((f) => f.value.includes('Android') || f.value.includes('$800')),
  )
  assert.ok(!renderPrompt(brief, a, 'Universal').includes(tone.value))
  assert.deepEqual(integrate(withTone(null), parsed).suggestions, [])
})
test('only grounded model conflicts outrank ordinary questions and persist across skips', () => {
  const b = { ...brief, raw: 'Publish immediately and wait for approval.' }
  const q = {
    id: 'timing',
    conflict: true,
    text: 'When?',
    options: ['Publish immediately', 'wait for approval'],
    kind: 'single',
    impact: 1,
    gain: 1,
    why: 'Incompatible deadlines',
  }
  const bad = { ...q, id: 'fiction', options: ['next month', 'yesterday'] }
  const a = integrate(b, { ...offline(b), questions: [...offline(b).questions, bad, q] })
  assert.equal(nextQuestion(b, a.questions).id, 'timing')
  assert.equal(intentMap(b, a).conflicts.length, 1)
  const skipped = answerAt(b, 0, { question: q, value: '' })
  assert.equal(intentMap(skipped, integrate(skipped, { ...a, questions: [] })).conflicts.length, 1)
})
test('intent decisions survive ordinary answers and evaluation snapshots', () => {
  const b = withTone('Plain language')
  const answered = answerAt(b, 0, {
    question: nextQuestion(b, offline(b).questions),
    value: 'Explain a topic',
  })
  const session = { ...answered, versions: [{ text: 'v1' }], calls: 1, tokens: null }
  const saved = recordReport(session, [0, 1], {})
  assert.deepEqual(saved.reports[0].snapshot.answers.at(-1), {
    question: 'Tone',
    value: 'Plain language',
  })
  assert.equal(saved.reports[0].snapshot.cost.answered, 1)
})
