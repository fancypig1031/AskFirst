import { createServer } from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import { app } from '../server.mjs'
import { analyze, evaluate, checkConnection } from '../src/models.ts'
import { nextQuestion } from '../src/engine.ts'

async function listen(t, server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}

const brief = { lang: 'en', raw: 'Create an itinerary.', mode: 'standard', answers: [] }
const config = { provider: 'custom', model: 'local-test', key: 'test-key' }
const signal = new AbortController().signal

test('real HTTP round trip through optional fixed gateway, model planning and blind grading', async (t) => {
  const requests = []
  const upstream = await listen(
    t,
    createServer(async (req, res) => {
      let body = ''
      for await (const chunk of req) body += chunk
      const { messages, model } = JSON.parse(body)
      requests.push({ url: req.url, key: req.headers.authorization, model, messages })
      const first = messages[0].content
      let content
      if (first.startsWith('You are AskFirst')) {
        content = JSON.stringify({
          type: 'Travel',
          goal: 'Organize a visit',
          constraints: [],
          instructions: 'Group by district',
          format: 'Timeline',
          questions: [
            {
              id: 'destination',
              text: 'Which city?',
              why: 'Determines available sights',
              gain: 5,
              impact: 5,
              options: [],
              kind: 'text',
            },
          ],
        })
      } else if (first.startsWith('Blindly')) {
        const { A, B } = JSON.parse(messages[1].content)
        const rate = (text) => ({ reason: text, quality: text === 'optimized result' ? 5 : 2, match: 3 })
        content = JSON.stringify({ A: rate(A), B: rate(B) })
      } else content = first === brief.raw ? 'original result' : 'optimized result'
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ choices: [{ message: { content } }], usage: { total_tokens: 30 } }))
    }),
  )
  const base = await listen(t, app(upstream + '/v1'))
  const c = { ...config, base: base + '/v1' }
  const { analysis, tokens } = await analyze(c, brief, signal)
  assert.equal(tokens, 30)
  assert.equal(nextQuestion(brief, analysis.questions).id, 'destination')
  const revised = { ...brief, answers: [{ question: analysis.questions[0], value: 'Kyoto' }] }
  const { analysis: next } = await analyze(c, revised, signal)
  assert.equal(nextQuestion(revised, next.questions), undefined)
  const result = await evaluate(c, revised, 'Plan Kyoto by district', signal, 'en')
  assert.equal(result.original.quality, 2)
  assert.equal(result.optimized.quality, 5)
  assert.equal(result.optimized.tokens, 30)
  assert.equal(result.original.reason, 'original result')
  assert.equal(requests.length, 5)
  assert.ok(
    requests.every(
      (r) => r.key === 'Bearer test-key' && r.url === '/v1/chat/completions' && r.model === c.model,
    ),
  )
  assert.equal(requests[2].messages[0].content, brief.raw)
  assert.equal(requests[3].messages[0].content, 'Plan Kyoto by district')
  const judge = JSON.parse(requests[4].messages[1].content)
  assert.equal(judge.intent.clarifications[0].answer, 'Kyoto')
  assert.deepEqual(Object.keys(judge).sort(), ['A', 'B', 'intent'])
  const denied = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { origin: 'https://example.org', 'content-type': 'application/json' },
  })
  assert.equal(denied.status, 403)
  assert.equal((await fetch(base + '/package.json')).status, 404)
})
test('upstream failure surfaces status and hides private response body', async (t) => {
  const base = await listen(
    t,
    createServer((_, res) => res.writeHead(401).end('private')),
  )
  await assert.rejects(
    checkConnection({ ...config, base }, signal, 'en'),
    (err) => err.message.includes('401') && !err.message.includes('private'),
  )
})
