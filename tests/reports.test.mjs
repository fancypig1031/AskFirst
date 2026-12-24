import test from 'node:test'
import assert from 'node:assert/strict'
import { savedReports, recordReport, markdown, delta, totalTokens, reportLimit } from '../src/reports.ts'
import { evaluate } from '../src/models.ts'
import { createServer } from 'node:http'

const s = {
  raw: 'request',
  answers: [{ question: { text: 'Where?' }, value: 'Oslo' }],
  calls: 1,
  tokens: 22,
  versions: [{ text: 'A' }, { text: 'B' }, { text: 'B' }],
}
const output = { quality: 3, match: 4, ms: 10, tokens: 17, content: 'Example', reason: 'Works' }
const result = { model: 'test', judgeTokens: 10, original: output, optimized: { ...output, quality: 5 } }
test('new runs leave earlier results, prompts, and the saved intent intact', () => {
  const initial = recordReport(s, [1, 2], result)
  const revised = recordReport({ ...initial, answers: [] }, [1, 2], { ...result, model: 'second' })
  assert.equal(savedReports(revised).length, 2)
  assert.equal(revised.reports[0].result.model, 'second')
  assert.equal(revised.reports[1].snapshot.answers[0].value, 'Oslo')
  assert.equal(revised.reports[1].snapshot.cost.answered, 1)
  assert.equal(revised.reports[0].snapshot.cost.answered, 0)
  assert.deepEqual(s.versions, revised.versions)
  assert.equal(initial.reports.length, 1)
  assert.throws(() => recordReport(s, [2, 3], result), /Identical/)
  assert.throws(() => recordReport(s, [0, 4], result), /Invalid/)
})
test('legacy evaluations have no invented snapshot and survive the new run limit', () => {
  let session = { ...s, versions: [{ text: 'A', evaluation: result }] }
  for (let i = 0; i < reportLimit + 2; i++)
    session = recordReport(session, [0, 1], { ...result, model: String(i) })
  const history = savedReports(session)
  assert.equal(history.length, reportLimit + 1)
  assert.equal(history[reportLimit - 1].result.model, '2')
  assert.equal(history.at(-1).snapshot, undefined)
  assert.deepEqual(history.at(-1).pair, [0, 1])
  assert.doesNotMatch(markdown(session, history.at(-1), 'en'), /Oslo/)
})
test('score differences are signed and incomplete usage stays unknown', () => {
  assert.equal(totalTokens(result), 44)
  assert.equal(totalTokens({ ...result, judgeTokens: null }), null)
  assert.equal(delta(3, 4.3), '+1.3')
  assert.equal(delta(4, 2), '-2')
  assert.equal(delta(3, 3), '0')
})
test('Markdown keeps model and user input inside literal blocks, without app credentials', () => {
  const hostile = 'sample\n```\n![img](https://example.com)\n<script>'
  const session = recordReport({ ...s, key: 'private', base: 'hidden-url' }, [0, 1], {
    ...result,
    original: { ...output, content: hostile },
  })
  const content = markdown(session, session.reports[0], 'zh')
  assert.ok(content.includes('````text\n' + hostile + '\n````'))
  assert.match(content, /评分依据/)
  assert.doesNotMatch(content, /private|hidden-url/)
})
test('arbitrary versions receive the same current rubric and correctly mapped scores', async (t) => {
  const stages = [],
    inputs = []
  const server = createServer(async (req, res) => {
    let json = ''
    for await (const data of req) json += data
    const { messages } = JSON.parse(json)
    inputs.push(messages)
    const rank = (answer) => ({ quality: answer === 'B' ? 5 : 2, match: 4, reason: answer })
    let content = messages[0].content
    if (messages.length === 2) {
      const data = JSON.parse(messages[1].content)
      content = JSON.stringify({ A: rank(data.A), B: rank(data.B) })
    }
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const c = {
    base: 'http://127.0.0.1:' + server.address().port,
    model: 'local',
    key: '',
    provider: 'custom',
  }
  const grade = await evaluate(c, s, 'B', new AbortController().signal, 'en', {
    baseline: 'A',
    onStep: (step) => stages.push(step),
  })
  assert.deepEqual(stages, [1, 2, 3])
  assert.deepEqual(
    inputs.slice(0, 2).map((m) => m[0].content),
    ['A', 'B'],
  )
  assert.equal(JSON.parse(inputs[2][1].content).intent.request, 'request')
  assert.equal(grade.original.quality, 2)
  assert.equal(grade.optimized.quality, 5)
})
