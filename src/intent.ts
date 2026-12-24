import type { Analysis, Brief, Lang, Question } from './engine.ts'

export type Attribute = { id: string; label: string; value: string }
export type Suggestion = {
  id: string
  label: string
  value: string
  why: string
  source: 'model' | 'rule' | 'user'
  options?: string[]
}
export type Decision = Suggestion & { choice: string | null }
export type Fact = { label: string; value: string; source: 'request' | 'answer' | 'decision' }

export const keyOf = (s: string) => s.toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
const translate = (lang: Lang) => (en: string, zh: string) => (lang === 'zh' ? zh : en)

export function clarifications(b: Brief) {
  return [
    ...b.answers
      .filter((a) => !b.decisions?.some((d) => d.choice && keyOf(d.id) === keyOf(a.question.id)))
      .map((a) => ({ id: a.question.id, question: a.question.text, answer: a.value || null })),
    ...(b.decisions ?? [])
      .filter((d) => d.choice)
      .map((d) => ({ id: d.id, question: d.label, answer: d.choice })),
  ]
}
export function rubric(b: Brief) {
  return clarifications(b).map((a) => ({ question: a.question, value: a.answer ?? '' }))
}
export function evidence(b: Brief) {
  return [
    b.raw,
    ...b.answers.filter((a) => !a.question.conflict).map((a) => a.value),
    ...(b.decisions ?? []).filter((d) => !d.options).map((d) => d.choice),
  ]
    .filter(Boolean)
    .join('\n')
}

function rules(b: Brief): Question[] {
  const t = translate(b.lang)
  const text = evidence(b)
  const result: Question[] = []
  function conflict(id: string, title: string, why: string, left: string, right: string) {
    result.push({
      id,
      text: title,
      why,
      options: [left, right],
      kind: 'single',
      impact: 5,
      gain: 5,
      conflict: true,
    })
  }
  if (
    /(?:\bonly (?:in )?english\b|\benglish only\b|(?:仅|只)(?:使用|用|限)?英[文语])/i.test(text) &&
    /(?:\bonly (?:in )?chinese\b|\bchinese only\b|(?:仅|只)(?:使用|用|限)?中[文语])/i.test(text)
  )
    conflict(
      'languageConflict',
      t('Which language should the output use?', '最终输出使用哪种语言？'),
      t('Each language is required exclusively.', '两种语言都被要求作为唯一输出语言。'),
      t('English only', '仅用英文'),
      t('Chinese only', '仅用中文'),
    )

  if (
    /no (?:external |third.party )?(?:libraries|dependencies)|zero dependencies|零依赖|(?:不用|禁止|不使用)第三方库/i.test(
      text,
    ) &&
    /(?:^|[\s,，。;；]|必须|并且|并)(?:use |using |with |使用|采用|用|基于)?(?:react|vue|django|pandas)\b/im.test(
      text.replace(
        /(?:no |without |avoid |do not use |不用|不使用|禁止使用)(?:react|vue|django|pandas)/gi,
        '',
      ),
    )
  )
    conflict(
      'dependencyConflict',
      t('Are third-party dependencies allowed?', '允许使用第三方依赖吗？'),
      t('The named framework requires an external dependency.', '指定框架需要引入外部依赖。'),
      t('No dependencies', '零依赖'),
      t('Allow the named framework', '允许指定的框架'),
    )

  if (
    /one sentence|single sentence|一句话/i.test(text) &&
    /multiple paragraphs|detailed report|多段|详细报告/i.test(text)
  )
    conflict(
      'structureConflict',
      t('Which level of detail takes priority?', '输出详略以哪条为准？'),
      t(
        'A one-sentence limit may prevent a detailed report.',
        '一句话的限制可能无法满足详细报告的要求。',
      ),
      t('One sentence', '一句话'),
      t('Detailed report', '详细报告'),
    )

  if (
    /(?:fully|entirely|completely|strictly) offline|offline.only|no network access|完全离线|纯离线|禁止联网|不得联网/i.test(
      text,
    ) &&
    /real.time (?:cloud |cross.device )?sync|(?:实时(?:跨设备|云端?)?同步|云端?实时同步)/i.test(
      text.replace(
        /(?:无需|不用|不需要|禁止)实时(?:跨设备|云端?)?同步|(?:no |without )real.time (?:cloud |cross.device )?sync/gi,
        '',
      ),
    )
  )
    conflict(
      'networkConflict',
      t('Should offline use or real-time sync take priority?', '完全离线和实时同步以哪项为准？'),
      t(
        'Cross-device sync needs connectivity. Offline edits can sync on reconnection.',
        '跨设备实时同步需要网络，离线修改可以在联网后同步。',
      ),
      t('Stay offline with local storage only', '完全离线，仅本地保存'),
      t('Allow the network for live sync', '允许联网实时同步'),
    )

  const bounds = new Map<string, { min?: RegExpMatchArray; max?: RegExpMatchArray }>()
  for (const match of text.matchAll(
    /(at least|minimum of|至少|不少于|at most|no more than|最多|不超过)\s*(\d+(?:,\d{3})*)\s*(words?|characters?|字)/gi,
  )) {
    const unit = match[3].toLowerCase().replace(/s$/, '')
    const range = bounds.get(unit) ?? {}
    const side = /at least|minimum|至少|不少于/i.test(match[1]) ? 'min' : 'max'
    const old = range[side]
    const num = (m: RegExpMatchArray) => Number(m[2].replaceAll(',', ''))
    if (!old || (side === 'min' ? num(match) > num(old) : num(match) < num(old))) range[side] = match
    bounds.set(unit, range)
  }
  for (const [unit, { min, max }] of bounds) {
    if (min && max && Number(min[2].replaceAll(',', '')) > Number(max[2].replaceAll(',', '')))
      conflict(
        unit === 'character' ? 'characterConflict' : 'lengthConflict',
        t('Which length limit should apply?', '以哪条长度限制为准？'),
        t('The minimum exceeds the maximum.', '最小长度超过了最大长度。'),
        min[0],
        max[0],
      )
  }
  return result
}

export function parseSuggestions(raw: unknown): Suggestion[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 5).flatMap((item) => {
    if (
      !item ||
      !['id', 'label', 'value', 'why'].every((k) => typeof item[k] === 'string' && item[k].trim())
    )
      return []
    return [
      {
        id: item.id.trim(),
        label: item.label.trim(),
        value: item.value.trim(),
        why: item.why.trim(),
        source: 'model' as const,
      },
    ]
  })
}

export function conflictQuestion(q: Question) {
  return (
    !!q.conflict ||
    /^(?:lengthConflict|conflict(?:English only|仅用英文|No dependencies|零依赖|One sentence|一句话))$/i.test(
      q.id,
    )
  )
}

export function resolved(b: Brief, q: Question) {
  return (
    !!b.answers.some((a) => a.value && keyOf(a.question.id) === keyOf(q.id)) ||
    !!b.decisions?.some((d) => d.choice && keyOf(d.id) === keyOf(q.id))
  )
}

export const questionThreshold = 6
export function rank(b: Brief, questions: Question[]) {
  const used = new Set(b.answers.flatMap((a) => [keyOf(a.question.id), keyOf(a.question.text)]))
  const open = questions.filter(
    (q) =>
      !resolved(b, q) &&
      !used.has(keyOf(q.id)) &&
      (conflictQuestion(q) || !used.has(keyOf(q.text))) &&
      (conflictQuestion(q) || q.impact * q.gain >= questionThreshold),
  )
  return open.sort(
    (a, b) =>
      Number(conflictQuestion(b)) - Number(conflictQuestion(a)) || b.impact * b.gain - a.impact * a.gain,
  )
}

export function parseAttributes(raw: unknown): Attribute[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 10).flatMap((x) => {
    if (!x || !['id', 'label', 'value'].every((k) => typeof x[k] === 'string' && x[k].trim())) return []
    return [{ id: x.id.trim(), label: x.label.trim(), value: x.value.trim() }]
  })
}

// Store only verbatim evidence, never promote a model paraphrase to a confirmed fact.
function attributes(b: Brief, analysis: Analysis) {
  const t = translate(b.lang)
  const fields: Attribute[] = []
  function add(item: Attribute) {
    if (
      !b.raw.includes(item.value) ||
      !keyOf(item.id) ||
      fields.some((f) => keyOf(f.id) === keyOf(item.id) || f.value === item.value)
    )
      return
    fields.push(item)
  }
  for (const field of analysis.fields ?? []) add(field)
  const matches: [string, string, RegExp][] = [
    [
      'audience',
      t('Audience', '受众'),
      /(?:面向|针对|受众为|适合)[^，,。；;\n]{1,18}|\b(?:beginners|students|professionals|investors|customers)\b|个人自用|初学者|小学生|中学生|大学生/i,
    ],
    [
      'platform',
      t('Platform', '运行平台'),
      /\b(?:web|android|iOS|windows|macOS|linux)\b|浏览器|小程序|网页端/i,
    ],
    [
      'format',
      t('Output format', '输出形式'),
      /\b(?:json|markdown|csv|table|email|blog post)\b|表格|清单|邮件|大纲/i,
    ],
    ['time', t('Time frame', '时间范围'), /\d+\s*(?:days?|weeks?|months?|hours?|天|周|个月|小时)/i],
    [
      'budget',
      t('Budget', '预算'),
      /(?:预算|budget)\s*(?:为|不超过|of|under)?\s*[$¥￥]?\d[\d,]*(?:元|美元)?/i,
    ],
  ]
  for (const [id, label, pattern] of matches) {
    const value = b.raw.match(pattern)?.[0]
    if (value) add({ id, label, value })
  }
  return fields
}

// Both the local planner and connected models pass through this evidence check.
export function integrate(b: Brief, a: Analysis): Analysis {
  const text = evidence(b)
  const fields = attributes(b, a)
  const questions = rules(b)
  const skipped = b.answers
    .filter((x) => !x.value && conflictQuestion(x.question))
    .map((x) => x.question)
  for (const q of [...skipped, ...a.questions]) {
    if (!q.conflict && fields.some((f) => keyOf(f.id) === keyOf(q.id))) continue
    if (
      questions.some(
        (p) =>
          keyOf(p.id) === keyOf(q.id) ||
          (!p.conflict && !q.conflict && keyOf(p.text) === keyOf(q.text)) ||
          (p.conflict && q.conflict && p.options.every((x) => q.options.includes(x))),
      )
    )
      continue
    if (q.conflict && (q.options.length !== 2 || !q.options.every((x) => text.includes(x)))) continue
    questions.push(q.conflict ? { ...q, kind: 'single' } : q)
  }
  const seen = new Set([
    ...fields.map((f) => keyOf(f.id)),
    ...b.answers.map((a) => keyOf(a.question.id)),
    ...(b.decisions ?? []).map((d) => keyOf(d.id)),
    ...questions.filter((q) => q.conflict).map((q) => keyOf(q.id)),
  ])
  const suggestions = (a.suggestions ?? []).filter((x) => {
    const key = keyOf(x.id)
    if (
      !key ||
      seen.has(key) ||
      text.includes(x.value) ||
      b.decisions?.some((d) => keyOf(d.value) === keyOf(x.value))
    )
      return false
    seen.add(key)
    return true
  })
  const blocked = [...(a.suggestions ?? []), ...(b.decisions ?? [])].filter(
    (d) => d.value && !text.includes(d.value),
  )
  const containsDefault = (line: string) =>
    blocked.some((d) => line.toLowerCase().includes(d.value.toLowerCase()))
  const t = translate(b.lang)
  return {
    ...a,
    goal: b.decisions?.find((d) => d.id === 'goal')?.choice || a.goal,
    fields,
    questions,
    suggestions,
    instructions: containsDefault(a.instructions)
      ? t(
          'Follow the confirmed requirements and explain any material uncertainties.',
          '遵循已确认的要求，说明关键不确定性。',
        )
      : a.instructions,
    format: containsDefault(a.format)
      ? t('Follow the requested output format.', '遵循已明确的输出格式。')
      : a.format,
  }
}

export function localSuggestions(b: Brief, questions: Question[], kind: string): Suggestion[] {
  const t = translate(b.lang)
  const options: Suggestion[] = []
  function suggest(id: string, label: string, value: string, why: string) {
    options.push({ id, label, value, why, source: 'rule' })
  }
  if (questions.some((q) => q.id === 'tone'))
    suggest(
      'tone',
      t('Tone', '语气'),
      t('Clear and conversational', '清晰自然，贴近日常表达'),
      t('A conversational tone keeps general writing accessible.', '日常表达能降低一般读者的阅读门槛。'),
    )
  if (questions.some((q) => q.id === 'format')) {
    const code = kind === 'Programming' || kind === '编程'
    const data = kind === 'Analysis' || kind === '分析'
    suggest(
      'format',
      t('Output format', '输出形式'),
      code
        ? t('Runnable example with setup steps', '可运行的示例和启动步骤')
        : data
          ? t('Summary followed by an evidence table', '先概述结论，再附证据表')
          : t('Short sections with headings', '按小标题分段呈现'),
      code
        ? t('Setup steps make the solution easier to verify.', '启动步骤便于复现和验证。')
        : t('A clear structure helps readers scan the result.', '清晰的层次有助于快速浏览。'),
    )
  }
  if ((kind === 'Programming' || kind === '编程') && !/test|测试|验证/i.test(evidence(b)))
    suggest(
      'verification',
      t('Verification', '验证方式'),
      t('Include one normal and one edge-case test', '附一个常规测试和一个边界测试'),
      t('Two concrete cases make behavior easier to check.', '用具体用例检查正常与异常行为。'),
    )
  if (questions.some((q) => q.id === 'focus') && !options.length)
    suggest(
      'focus',
      t('Emphasis', '内容重点'),
      t('Include a concrete example', '附一个具体示例'),
      t('An example makes abstract advice easier to apply.', '示例有助于把抽象建议转化为行动。'),
    )
  return options
}

export function intentMap(b: Brief, a: Analysis) {
  const t = translate(b.lang)
  const confirmed: Fact[] = [
    { label: t('Original request', '原始需求'), value: b.raw, source: 'request' },
  ]
  for (const field of a.fields ?? [])
    confirmed.push({ label: field.label, value: field.value, source: 'request' })
  for (const value of new Set(a.constraints)) {
    if (value !== b.raw && b.raw.includes(value) && !confirmed.some((f) => f.value === value))
      confirmed.push({ label: t('Constraint', '约束'), value, source: 'request' })
  }
  for (const { question, value } of b.answers)
    if (value) confirmed.push({ label: question.text, value, source: 'answer' })
  for (const d of b.decisions ?? [])
    if (d.choice) confirmed.push({ label: d.label, value: d.choice, source: 'decision' })
  const conflicts = a.questions.filter((q) => conflictQuestion(q) && !resolved(b, q))
  const unknown = a.questions.filter((q) => !conflictQuestion(q) && !resolved(b, q))
  for (const { question, value } of b.answers)
    if (
      !value &&
      !resolved(b, question) &&
      !conflictQuestion(question) &&
      !unknown.some((q) => q.id === question.id)
    )
      unknown.push(question)
  const inferred = a.suggestions ?? []
  return {
    task: a.type,
    goal: a.goal,
    confirmed,
    inferred,
    unknown: unknown.filter((q) => !inferred.some((x) => keyOf(x.id) === keyOf(q.id))),
    conflicts,
  }
}
