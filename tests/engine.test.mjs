import test from 'node:test'
import assert from 'node:assert/strict'
import { offline, nextQuestion, renderPrompt, detectLanguage, targets } from '../src/engine.ts'
import { parseAnalysis, endpoint, defaults, evaluate } from '../src/models.ts'
import { append } from '../src/session.ts'

const brief = { raw: 'Write a blog post about coffee.', lang: 'en', mode: 'standard', answers: [] }
const pick = (b) => nextQuestion(b, offline(b).questions)
const answer = (b, value) => ({ ...b, answers: [...b.answers, { question: pick(b), value }] })

test('rank by gain times impact, exclude low value, enforce budget', () => {
  const q = pick(brief)
  const high = { ...q, id: 'high', gain: 5, impact: 5 }
  const low = { ...q, id: 'low', gain: 1, impact: 5 }
  assert.equal(nextQuestion(brief, [q, high]), high)
  assert.equal(nextQuestion(brief, [low]), undefined)
  assert.equal(pick(answer({ ...brief, mode: 'quick' }, '')), undefined)
  for (const [mode, limit] of [
    ['quick', 1],
    ['standard', 3],
    ['deep', 6],
  ]) {
    assert.equal(
      nextQuestion({ ...brief, mode, answers: Array(limit).fill({ question: q, value: 'X' }) }, [
        { ...high, text: 'different' },
      ]),
      undefined,
    )
  }
})
test('new answers change question priority and eliminate repeats', () => {
  const b = answer(brief, 'Beginners')
  assert.equal(pick(b).id, 'goal')
  assert.equal(pick(answer(b, 'Drive sign-ups')).id, 'cta')
  assert.equal(pick(answer(b, 'Explain a topic')).kind, 'multi')
  assert.equal(pick(answer(b, 'Explain a topic in a friendly tone')).id, 'focus')
  assert.equal(
    nextQuestion(b, [{ ...pick(brief), id: 'different', text: 'WHO is this for!' }]),
    undefined,
  )
  assert.equal(nextQuestion(b, [{ ...pick(brief), text: 'Who will read it?' }]), undefined)
})
test('skip does not fabricate a choice and known details are not asked again', () => {
  const b = answer(brief, '')
  assert.notEqual(pick(b).id, pick(brief).id)
  assert.ok(!renderPrompt(b, offline(b), 'GPT').includes('Who is this for'))
  assert.ok(
    !offline({ ...brief, raw: 'Build an app in Python' }).questions.some((q) => q.id === 'stack'),
  )
})
test('recognizes task types and Chinese length conflict', () => {
  assert.equal(detectLanguage('写一封邮件', 'en'), 'zh')
  assert.equal(detectLanguage('write a letter', 'zh'), 'en')
  const b = { ...brief, lang: 'zh', raw: '写一篇文章，至少 900 字，不超过 500 字' }
  assert.equal(pick(b).id, 'lengthConflict')
  assert.deepEqual(pick(b).options, ['至少 900 字', '不超过 500 字'])
  for (const [raw, type] of [
    ['开发网站', '编程'],
    ['数据分析', '分析'],
    ['学习计划', '规划'],
    ['写邮件', '写作'],
  ]) {
    assert.equal(offline({ ...b, raw }).type, type)
  }
})
test('layout changes are distinct, preserve clarifications and escape XML', () => {
  const b = answer(brief, 'A < B')
  const prompts = targets.map((target) => renderPrompt(b, offline(b), target))
  assert.equal(new Set(prompts).size, targets.length)
  assert.match(prompts[2], /<requirements>[\s\S]*A &lt; B/)
  assert.ok(prompts.every((p) => p.includes(brief.raw)))
})
test('validates model JSON and handles reasoning prefixes, fences and short option lists', () => {
  const obj = { ...offline(brief), questions: [{ ...pick(brief), options: ['one'] }] }
  const text = '<think>{}</think>\n' + JSON.stringify(obj)
  assert.equal(parseAnalysis(text, 'en').questions[0].kind, 'text')
  for (const invalid of [
    '{}',
    'not json',
    JSON.stringify({ ...obj, questions: [{ ...pick(brief), impact: 6 }] }),
  ]) {
    assert.throws(() => parseAnalysis(invalid, 'en'), /Unexpected/)
  }
})
test('custom endpoints reject plain remote HTTP, embedded secrets and query strings', () => {
  assert.equal(
    endpoint({ base: 'http://localhost:11434/v1/' }),
    'http://localhost:11434/v1/chat/completions',
  )
  for (const base of [
    'https://user:password@example.com',
    'http://example.com/v1',
    'https://example.com/?key=bad',
    'not a url',
  ]) {
    assert.throws(() => endpoint({ base }))
  }
})
test('offline evaluation cannot produce synthetic scores', async () => {
  await assert.rejects(
    evaluate(defaults, brief, 'prompt', new AbortController().signal, 'en'),
    /Connect/,
  )
})
test('appending an edit leaves all earlier versions intact', () => {
  const old = { versions: [{ text: 'initial' }] }
  assert.equal(append(old, { text: 'next' }).versions.length, 2)
  assert.deepEqual(old.versions, [{ text: 'initial' }])
})
