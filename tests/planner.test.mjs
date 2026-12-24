import test from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../src/planner.ts'
import { buildProbe } from '../src/impact.ts'
import { offline, nextQuestion } from '../src/engine.ts'
import { integrate, intentMap } from '../src/intent.ts'
import { parseAnalysis } from '../src/models.ts'
import { answerAt } from '../src/interview.ts'

const brief = { raw: 'Analyze the market', lang: 'en', mode: 'standard', answers: [] }
const question = {
  id: 'audit',
  text: 'Which audit period?',
  why: 'Align data',
  kind: 'single',
  options: ['Q1', 'Q2'],
  gain: 4,
  impact: 4,
}
const reply = (b, q, value) => answerAt(b, b.answers.length, { question: q, value })
const pick = (b) => nextQuestion(b, offline(b).questions)

test('ease and interaction effort can reverse gain × impact ordering without mutating candidates', () => {
  const difficult = {
    ...question,
    id: 'cost',
    text: 'Estimate the cost',
    gain: 5,
    impact: 5,
    kind: 'text',
    options: [],
    answerability: 2,
  }
  const batch = Object.freeze([difficult, question])
  const result = plan(brief, batch)
  assert.equal(result.next, question)
  assert.deepEqual(
    result.candidates.map((c) => c.estimate.value),
    [15, 8],
  )
  assert.equal(plan(brief, [{ ...difficult, answerability: 5 }, question]).next.id, 'cost')
  const old = { ...offline(brief), questions: [question] }
  assert.equal(parseAnalysis(JSON.stringify(old), 'en').questions[0].answerability, undefined)
  const model = (n) =>
    parseAnalysis(JSON.stringify({ ...old, questions: [{ ...question, answerability: n }] }), 'en')
  assert.equal(model(3).questions[0].answerability, 3)
  assert.throws(() => model(6))
})

test('threshold is mode-specific, inclusive and sensitive to effort already spent', () => {
  const borderline = { ...question, gain: 3, impact: 3 }
  assert.equal(plan(brief, [borderline]).next, borderline)
  assert.equal(plan({ ...brief, mode: 'quick' }, [borderline]).reason, 'lowValue')
  const decided = { ...brief, decisions: [{ id: 'format', choice: 'Markdown' }] }
  assert.equal(plan(decided, [borderline]).reason, 'lowValue')
  const b = reply(brief, { ...question, id: 'reader', text: 'Who will read this?' }, '')
  const decision = plan(b, [borderline])
  assert.equal(decision.candidates[0].estimate.threshold, 11)
  assert.equal(decision.next, undefined)
  assert.equal(decision.extra, borderline)
  assert.equal(plan({ ...b, mode: 'deep' }, [borderline]).next, borderline)
  assert.equal(plan(b, []).reason, 'sufficient')
})

test('two skips pause ordinary questions while conflicts still respect the hard limit', () => {
  const b = reply(
    reply(brief, { ...question, id: 'reader', text: 'For whom?' }, ''),
    { ...question, id: 'format', text: 'Layout?' },
    '',
  )
  assert.equal(plan(b, [question]).reason, 'skips')
  assert.equal(plan(b, [question]).extra, question)
  const conflict = { ...question, id: 'conflict', conflict: true, impact: 1, gain: 1 }
  assert.equal(plan(b, [question, conflict]).next, conflict)
  const capped = plan(reply(b, question, 'Q2'), [conflict])
  assert.equal(capped.reason, 'limit')
  assert.equal(capped.extra, undefined)
  assert.equal(capped.next, undefined)
})

test('English and Chinese field aliases, near duplicates and partial overlap are handled separately', () => {
  const b = reply(
    brief,
    { ...question, id: 'target_audience', text: 'Which markets and countries?' },
    'Product teams',
  )
  for (const [id, text] of [
    ['reader', 'Who benefits?'],
    ['受众', '写给谁？'],
    ['region', 'What markets and countries?'],
  ]) {
    assert.equal(plan(b, [{ ...question, id, text }]).reason, 'sufficient')
  }
  const followUp = { ...question, id: 'regions', text: 'Which markets and sectors?' }
  assert.ok(plan(b, [followUp]).candidates[0].estimate.redundancy > 0)
  assert.equal(plan(b, [followUp, question]).next, question)
  const zh = reply(brief, { ...question, text: '主要面向哪些读者？' }, '')
  assert.equal(
    plan(zh, [{ ...question, id: 'other', text: '主要面向哪些读者呢？' }]).reason,
    'sufficient',
  )
  const a = integrate(
    { ...brief, raw: 'For beginners' },
    { ...offline(brief), questions: [{ ...question, id: 'targetAudience' }] },
  )
  assert.equal(a.questions.length, 0)
  assert.equal(intentMap(b, { ...a, questions: [{ ...question, id: 'readers' }] }).unknown.length, 0)
})

test('the source choice creates a new research question only when the time window is missing', () => {
  assert.equal(pick(brief).id, 'sources')
  const pub = reply(brief, pick(brief), 'Public sources')
  assert.equal(pick(pub).id, 'period')
  assert.notEqual(pick({ ...pub, raw: 'Analyze the market in 2025' }).id, 'period')
  assert.notEqual(pick(reply(brief, pick(brief), 'I will supply data')).id, 'period')
})

test('a probe removes only the chosen Q&A and cannot reuse the generated draft or dismissed assumptions', () => {
  const b = reply(
    reply(brief, question, 'Q2'),
    { ...question, id: 'speed', text: 'Delivery?' },
    'Tomorrow',
  )
  b.decisions = [
    { id: 'tone', label: 'Tone', choice: 'Formal' },
    { id: 'extra', label: 'Other', value: 'Secret', choice: null },
  ]
  b.analysis = { instructions: 'Leaked Q2' }
  const { baseline, full } = buildProbe(b, 0)
  assert.doesNotMatch(baseline, /Q2|audit|Leaked|Secret/)
  assert.match(baseline, /Tomorrow/)
  assert.match(baseline, /Formal/)
  assert.equal(full.replace('- Which audit period? Q2\n', ''), baseline)
  assert.throws(() => buildProbe(b, 2))
  assert.throws(() => buildProbe(reply(brief, question, ''), 0))
})
