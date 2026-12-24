import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { app } from '../server.mjs'

await mkdir('output/playwright', { recursive: true })
const server = app('')
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    colorScheme: 'light',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(5000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const snap = async (name) => {
    await page.waitForTimeout(1400)
    await page.screenshot({ path: 'output/playwright/' + name + '.png' })
    assert(
      await page.evaluate(
        () => document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth,
      ),
    )
  }
  await page.goto('http://127.0.0.1:' + server.address().port)
  await snap('desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('mobile')
  await click('Toggle theme')
  await click('EN')
  await snap('zh')
  await click('中文')
  await click('Toggle theme')
  await click('Writing')
  await page.reload()
  assert.match(await page.getByLabel('Original prompt').inputValue(), /blog post/)
  await click('Optimize')
  await page.getByText('Beginners', { exact: true }).click()
  await click('Continue')
  await page.getByText('Drive sign-ups', { exact: true }).click()
  await click('Continue')
  await page.getByPlaceholder('Your answer…').fill('Start a free trial')
  await page.reload()
  assert.equal(await page.getByPlaceholder('Your answer…').inputValue(), 'Start a free trial')
  await click('Finish with current prompt')
  await click('Resume questions')
  await click('Continue')
  await page.getByText('Your prompt is ready').waitFor()
  const reviewAnswers = async () => page.locator('.answers summary').click()
  await reviewAnswers()
  await click('Edit answer 2')
  assert.ok(await page.getByLabel('Drive sign-ups').isChecked())
  await page.getByLabel('Explain a topic').check()
  await page.reload()
  assert.ok(await page.getByLabel('Explain a topic').isChecked())
  await snap('revision')
  await click('Update answer')
  await page.getByText('Which tones fit the piece?').waitFor()
  assert.doesNotMatch(await page.locator('.draft pre').innerText(), /free trial/)
  await page.getByLabel('Warm', { exact: true }).check()
  await page.getByLabel('Direct', { exact: true }).check()
  await page.getByPlaceholder('Or write your own answer…').fill('plain, concise')
  await page.reload()
  await click('Continue')
  await reviewAnswers()
  await click('Edit answer 3')
  assert.ok(await page.getByLabel('Warm', { exact: true }).isChecked())
  assert.equal(await page.getByPlaceholder('Or write your own answer…').inputValue(), 'plain, concise')
  await click('Cancel')
  await click('Compare')
  await page.getByLabel('To', { exact: true }).selectOption('4')
  assert.match(await page.locator('dialog pre').innerText(), /free trial/)
  await page.keyboard.press('Escape')
  await click('Edit')
  await page.locator('.editor').fill('My edited prompt')
  await page.reload()
  assert.equal(await page.locator('.editor').inputValue(), 'My edited prompt')
  await click('Save version')
  await click('Copy')
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'My edited prompt')
  await click('Compare')
  await page.locator('ins').first().waitFor()
  await page.keyboard.press('Escape')
  await page.reload()
  await page.getByRole('button', { name: 'Toggle sidebar' }).first().click()
  await click('History')
  await page.getByPlaceholder('Search prompts and answers…').fill('plain, concise')
  await page
    .locator('dialog')
    .getByText(/Write a blog post/)
    .last()
    .click()
  assert.equal(await page.locator('.draft pre').innerText(), 'My edited prompt')
  await click('Universal')
  await click('Claude')
  await page.getByText(/<task>/).waitFor()
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.keyboard.press('Control+k')
  await click('Coding')
  await click('Optimize')
  await snap('workspace')
  await click('Skip')
  await click('Skip')
  await page.getByText('Performance', { exact: true }).click()
  await page.getByText('Tests', { exact: true }).click()
  await click('Continue')
  assert.match(await page.locator('.draft pre').innerText(), /Performance, Tests/)
  await click('New prompt')
  await click('Standard')
  await page.getByRole('button', { name: /^Quick/ }).click()
  await click('Settings')
  await page.locator('select').selectOption('custom')
  await page.getByLabel('Base URL').fill('/v1')
  await page.getByLabel('Model ID').fill('test-model')
  await page.getByLabel('API Key').fill('secret-example')
  const calls = []
  await page.route('**/v1/chat/completions', async (route) => {
    const req = route.request()
    assert.equal(req.headers().authorization, 'Bearer secret-example')
    const { messages } = req.postDataJSON()
    calls.push(messages)
    const system = messages[0].content
    let content = 'Example answer'
    if (system.startsWith('You are AskFirst')) {
      const data = JSON.parse(messages[1].content)
      content = JSON.stringify({
        type: 'Test task',
        goal: 'Test goal',
        constraints: ['test constraint'],
        instructions: 'Test instructions ' + (data.clarifications[0]?.answer || ''),
        format: 'Plain text',
        questions: [
          {
            id: 'focus',
            kind: 'text',
            text: 'What is the focus?',
            why: 'It matters',
            impact: 5,
            gain: 4,
            options: [],
          },
        ],
      })
    } else if (system.startsWith('Blindly')) {
      const grade = { quality: 4, match: 3, reason: 'Sample score' }
      content = JSON.stringify({ A: grade, B: grade })
    }
    await route.fulfill({ json: { choices: [{ message: { content } }], usage: { total_tokens: 25 } } })
  })
  await click('Test connection')
  await page.getByText('Connected successfully.').waitFor()
  await click('Save settings')
  await page.getByLabel('Original prompt').fill('Mocked request')
  await click('Optimize')
  await page.getByPlaceholder('Your answer…').fill('usability')
  await click('Continue')
  await page.getByText('Your prompt is ready').waitFor()
  assert.match(await page.locator('.draft pre').innerText(), /Test instructions usability/)
  await click('Evaluate')
  await click('Run evaluation')
  await page.getByText('Sample score').first().waitFor()
  assert.equal(await page.getByText('Sample score').count(), 2)
  assert.equal(calls.length, 6)
  assert.equal(calls[3][0].content, 'Mocked request')
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage).includes('secret-example'))))
  assert.ok(!(await page.evaluate(() => JSON.stringify(sessionStorage).includes('secret-example'))))
  await page.keyboard.press('Escape')
  await reviewAnswers()
  await click('Edit answer 1')
  await page.getByPlaceholder('Your answer…').fill('new goal')
  await page.route('**/v1/chat/completions', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await click('Update answer')
  await page.getByText(/HTTP 503/).waitFor()
  assert.match(await page.locator('.draft pre').innerText(), /Test instructions usability/)
  await click('Update answer')
  await page.getByText('Your prompt is ready').waitFor()
  assert.match(await page.locator('.draft pre').innerText(), /Test instructions new goal/)
  await click('Evaluate')
  await page.getByText('Current intent and cost', { exact: true }).click()
  assert.match(
    await page.locator('.metrics').last().innerText(),
    /2 answered.*0 skipped.*17 answer characters/,
  )
  assert.match(await page.locator('.metrics').last().innerText(), /Revisions included · 1/)
  assert.equal(await page.getByText('Sample score').count(), 0)
  const saved = page.locator('.saved select')
  await saved.selectOption('0')
  await page.getByText(/This run used earlier answers/).waitFor()
  if (!(await page.locator('.metrics[open]').count())) await page.locator('.metrics summary').click()
  assert.match(await page.locator('.metrics').innerText(), /1 answered/)
  assert.doesNotMatch(await page.locator('.metrics').innerText(), /new goal/)
  await page.keyboard.press('Escape')
  await click('Compare')
  await page.getByLabel('From', { exact: true }).selectOption('2')
  await click('Evaluate pair')
  const before = calls.length
  await click('Run evaluation')
  await page.getByText('Sample score').first().waitFor()
  assert.equal(calls.length, before + 3)
  assert.match(calls[before][0].content, /Test instructions usability/)
  assert.match(calls[before + 1][0].content, /Test instructions new goal/)
  assert.equal(JSON.parse(calls[before + 2][1].content).intent.clarifications[0].answer, 'new goal')
  assert.equal(await saved.locator('option').count(), 2)
  await snap('evaluation')
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('evaluation-mobile')
  assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  const download = page.waitForEvent('download')
  await click('Export Markdown')
  const file = await download
  assert.match(file.suggestedFilename(), /^AskFirst-v2-v3-/)
  const report = await readFile(await file.path(), 'utf8')
  assert.match(report, /Quality and intent scores unchanged/)
  assert.match(report, /Test instructions usability/)
  assert.match(report, /Test instructions new goal/)
  assert.doesNotMatch(report, /secret-example/)
  await page.getByLabel('From', { exact: true }).selectOption('3')
  assert.ok(await button('Run evaluation').isDisabled())
  await saved.selectOption('0')
  await page.route('**/v1/chat/completions', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await click('Run again')
  await page.getByText(/HTTP 503/).waitFor()
  assert.equal(await saved.locator('option').count(), 2)
  assert.equal(await page.getByText('Sample score').count(), 2)
  let release
  const hold = new Promise((resolve) => {
    release = resolve
  })
  await page.route(
    '**/v1/chat/completions',
    async (route) => {
      await hold
      await route.abort().catch(() => {})
    },
    { times: 1 },
  )
  const requestStarted = page.waitForRequest('**/v1/chat/completions')
  await click('Run again')
  await requestStarted
  await page.getByText(/1\/3 · Generating output/).waitFor()
  await click('Cancel')
  release()
  assert.equal(await saved.locator('option').count(), 2)
  assert.equal(await page.getByText('Sample score').count(), 2)
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.reload()
  await click('Evaluate')
  await saved.selectOption('0')
  assert.equal(await page.getByText('Sample score').count(), 2)
  assert.equal(calls.length, before + 3)
  await page.keyboard.press('Escape')
  await click('History')
  await page.getByRole('button', { name: 'Delete prompt?' }).first().click()
  await click('Delete')
  await page.getByLabel('Original prompt').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Desktop, mobile, clarification, history, editing, clipboard, diff, model settings and evaluation passed',
  )
} finally {
  await browser.close()
  server.close()
}
