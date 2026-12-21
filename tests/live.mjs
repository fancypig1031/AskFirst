import assert from 'node:assert/strict'
import { analyze, evaluate } from '../src/models.ts'
import { renderPrompt, nextQuestion } from '../src/engine.ts'

const { MODEL_BASE_URL: base, MODEL_ID: model, MODEL_API_KEY: key = '' } = process.env
if (!base || !model) throw Error('Set MODEL_BASE_URL and MODEL_ID for this opt-in test.')
const config = { provider: 'custom', base, model, key }
const brief = {
  raw: 'Write an invitation to a neighborhood book swap.',
  mode: 'quick',
  answers: [],
  lang: 'en',
}
const signal = new AbortController().signal
let { analysis } = await analyze(config, brief, signal)
const question = nextQuestion(brief, analysis.questions)
if (question) {
  brief.answers.push({
    question,
    value: 'Use a friendly tone for local families. Include placeholders for unknown details.',
  })
  analysis = (await analyze(config, brief, signal)).analysis
}
const draft = renderPrompt(brief, analysis, 'Universal')
const result = await evaluate(config, brief, draft, signal, 'en')
assert.ok(result.optimized.content && result.original.content)
console.log(JSON.stringify({ draft, result }, null, 2))
