import test from 'node:test'
import { interactionCost } from '../src/session.ts'

test('revisions retain all prior interaction costs, including skipped answers in older data', () => {
  const saved = { answers: [{ value: '🍵' }, { value: '' }] }
  const cost = interactionCost(saved, '茶', true)
  assert.deepEqual(cost, { answered: 2, skipped: 1, characters: 2, revisions: 1 })
  assert.deepEqual(interactionCost({ answers: [], cost }, '', true), {
    answered: 2,
    skipped: 2,
    characters: 2,
    revisions: 2,
  })
})
import assert from 'node:assert/strict'
import { offline, nextQuestion } from '../src/engine.ts'
import { answerAt, responseInput, responseText, recover, remember } from '../src/interview.ts'

const original = { raw: 'Write a blog post about coffee.', lang: 'en', mode: 'standard', answers: [] }
const pick = (b) => nextQuestion(b, offline(b).questions)
const add = (b, value) => answerAt(b, b.answers.length, { question: pick(b), value })

test('correcting an answer excludes dependent details from the next analysis without touching old data', () => {
  const audience = add(original, 'Beginners')
  const first = add(audience, 'Drive sign-ups')
  const done = add(first, 'Start a free trial')
  const session = { ...done, versions: [{ text: 'old text' }], analysis: offline(done) }
  const revised = answerAt(session, 1, { question: pick(audience), value: 'Explain a topic' })
  assert.equal(pick(revised).id, 'tone')
  assert.equal(revised.answers.length, 2)
  assert.equal(revised.answers[0].value, 'Beginners')
  assert.ok(!JSON.stringify(revised).includes('trial'))
  assert.ok(!('versions' in revised))
  assert.equal(session.answers[2].value, 'Start a free trial')
  assert.throws(() => answerAt(session, 3, session.answers[0]), /out of range/)
  assert.throws(() => answerAt(session, 0, session.answers[1]), /changed/)
})

test('old responses remain editable even when punctuation occurs within an option', () => {
  const question = { ...pick(original), options: ['A, B', 'C'] }
  assert.deepEqual(responseInput({ question, value: 'A, B' }), { selected: ['A, B'], custom: '' })
  assert.equal(responseInput({ question, value: 'A, B, C, extra' }).custom, 'A, B, C, extra')
  const input = { selected: ['A, B', 'C'], custom: 'extra' }
  assert.deepEqual(responseInput({ question, input, value: 'A, B, C, extra' }), input)
  assert.equal(responseText(input, 'zh'), 'A, B、C、extra')
  assert.equal(responseText(responseInput(), 'en'), '')
})

test('temporary work never attaches to deleted or changed versions', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const entries = new Map()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: (k) => entries.get(k), setItem: (k, v) => entries.set(k, v) },
  })
  try {
    const session = { id: 'first', versions: [{}], answers: [] }
    const state = {
      id: 'first',
      version: 1,
      mode: 'quick',
      target: 'GPT',
      raw: '',
      input: responseInput(),
      correction: null,
      editing: 'unsaved',
    }
    assert.ok(remember(state))
    assert.deepEqual(recover([session]), state)
    assert.deepEqual(recover([]), {})
    const current = { ...session, ...original, analysis: offline(original) }
    const pending = { ...state, input: { selected: [], custom: 'Unsent text' } }
    remember({ ...pending, questionId: 'different' })
    assert.deepEqual(recover([current]).input, responseInput())
    remember({ ...pending, questionId: pick(current).id })
    assert.deepEqual(recover([current]).input, pending.input)
    remember(pending)
    assert.deepEqual(recover([current]).input, pending.input)
    remember(state)
    assert.deepEqual(recover([{ ...session, versions: [{}, {}] }]), { id: 'first' })
    entries.set('askfirst:workspace', 'bad json')
    assert.deepEqual(recover([session]), {})
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete globalThis.sessionStorage
  }
})
