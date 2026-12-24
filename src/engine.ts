export type Lang = 'en' | 'zh'
export type Mode = 'quick' | 'standard' | 'deep'
export const limits = { quick: 1, standard: 3, deep: 6 }
export const targets = ['Universal', 'GPT', 'Claude', 'Gemini', 'Llama'] as const
export type Target = (typeof targets)[number]
export type Question = {
  id: string
  text: string
  why: string
  kind: 'single' | 'multi' | 'text'
  options: string[]
  gain: number
  impact: number
}
export type ResponseInput = { selected: string[]; custom: string }
export type Answer = { question: Question; value: string; input?: ResponseInput }
export type Brief = {
  raw: string
  answers: Answer[]
  mode: Mode
  lang: Lang
}
export type Analysis = {
  type: string
  goal: string
  constraints: string[]
  instructions: string
  format: string
  questions: Question[]
}

export const translator = (lang: Lang) => (en: string, zh: string) => (lang === 'en' ? en : zh)
export function detectLanguage(raw: string, fallback: Lang): Lang {
  if (/[\u4e00-\u9fff]/.test(raw)) return 'zh'
  return /[a-z]{3}/i.test(raw) ? 'en' : fallback
}

const normalize = (s: string) => s.toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '')
export function nextQuestion(brief: Brief, questions: Question[]) {
  if (brief.answers.length >= limits[brief.mode]) return
  const used = new Set(
    brief.answers.flatMap(({ question }) => [normalize(question.id), normalize(question.text)]),
  )
  return questions
    .filter((q) => q.impact * q.gain >= 6 && !used.has(normalize(q.id)) && !used.has(normalize(q.text)))
    .sort((a, b) => b.impact * b.gain - a.impact * a.gain)[0]
}

export function renderPrompt(brief: Brief, analysis: Analysis, target: Target) {
  const t = translator(brief.lang)
  const answers = brief.answers.filter((a) => a.value).map((a) => '- ' + a.question.text + ' ' + a.value)
  const sections = [
    ['task', t('Task', '任务'), brief.raw],
    [
      'requirements',
      t('Clarified requirements (take precedence)', '补充要求（优先于初始需求）'),
      answers.join('\n'),
    ],
    ['instructions', t('Instructions', '执行要求'), analysis.instructions],
    ['output', t('Output', '输出形式'), analysis.format],
  ].filter((section) => section[2])
  switch (target) {
    case 'Claude':
      return sections
        .map(
          ([tag, , text]) =>
            '<' +
            tag +
            '>\n' +
            text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
            '\n</' +
            tag +
            '>',
        )
        .join('\n\n')
    case 'GPT':
      return sections.map(([, title, text]) => '## ' + title + '\n' + text).join('\n\n')
    case 'Gemini':
      return [...sections.slice(1), sections[0]]
        .map(([, title, text]) => '**' + title + '**\n' + text)
        .join('\n\n')
    case 'Llama':
      return sections
        .map(([, title, text], i) => i + 1 + '. ' + title.toUpperCase() + '\n' + text)
        .join('\n')
    default:
      return sections.map(([, title, text]) => title + '\n' + text).join('\n\n')
  }
}

export function offline(brief: Brief): Analysis {
  const { raw, answers } = brief
  const t = translator(brief.lang)
  const context = [raw, ...answers.map((a) => a.value)].join('\n')
  const has = (pattern: RegExp) => pattern.test(context)
  const code = has(
    /\b(code|debug|app|api|website|script|python|javascript|sql|react|typescript|program|software)\b|程序|代码|应用|网站|网页|开发|脚本|编程|接口|报错/i,
  )
  const data = !code && has(/analy[sz]|data|metrics|research|compare|数据|分析|比较|研究|调研|对比/i)
  const plan =
    !code &&
    !data &&
    has(/\b(plan|strategy|schedule|itinerary|roadmap|trip|learn)\b|规划|计划|学习|策略|行程|旅游|方案/i)
  const writing =
    !code &&
    !data &&
    !plan &&
    has(/writ|email|blog|article|message|copy|post|essay|content|写|文章|邮件|文案|内容|推文/i)
  const type = code
    ? t('Programming', '编程')
    : data
      ? t('Analysis', '分析')
      : plan
        ? t('Planning', '规划')
        : writing
          ? t('Writing', '写作')
          : t('General', '通用')
  const questions: Question[] = []
  function ask(
    id: string,
    text: string,
    why: string,
    options: string[] = [],
    impact = 4,
    gain = 4,
    multi = false,
  ) {
    questions.push({
      id,
      text,
      why,
      options,
      kind: !options.length ? 'text' : multi ? 'multi' : 'single',
      impact,
      gain,
    })
  }

  const conflicts = [
    [
      /\bonly (in )?english\b|仅用英文|只用英语/i,
      /only (in )?chinese|仅用中文|只用中文/i,
      t('English only', '仅用英文'),
      t('Chinese only', '仅用中文'),
    ],
    [
      /no (external |third.party )?(libraries|dependencies)|零依赖|不用第三方库/i,
      /\b(react|vue|django|pandas)\b/i,
      t('No dependencies', '零依赖'),
      t('Use the specified library', '使用指定的库'),
    ],
    [
      /one sentence|single sentence|一句话/i,
      /multiple paragraphs|detailed report|多段|详细报告/i,
      t('One sentence', '一句话'),
      t('Detailed report', '详细报告'),
    ],
  ] as const
  for (const [a, b, x, y] of conflicts) {
    if (a.test(raw) && b.test(raw))
      ask(
        'conflict' + x,
        t('Which requirement takes priority?', '冲突的要求中哪条优先？'),
        x + ' ↔ ' + y,
        [x, y],
        5,
        5,
      )
  }
  const min = raw.match(/(?:at least|minimum of|至少|不少于)\s*(\d+)\s*(words?|characters?|字)/i)
  const max = raw.match(/(?:at most|no more than|最多|不超过)\s*(\d+)\s*(words?|characters?|字)/i)
  if (min && max && Number(min[1]) > Number(max[1]) && min[2] === max[2])
    ask(
      'lengthConflict',
      t('Which length limit should apply?', '以哪条长度限制为准？'),
      t('The minimum exceeds the maximum.', '最小长度超过了最大长度。'),
      [min[0], max[0]],
      5,
      5,
    )

  if (
    code &&
    !has(
      /python|javascript|typescript|node\.?js|\b(go|rust|react|vue|html|java|swift|sql|php|ruby|kotlin)\b|c\+\+|c#/i,
    )
  )
    ask(
      'stack',
      t('Which technology should the solution use?', '希望使用什么技术？'),
      t('The runtime determines the implementation.', '运行环境决定实现方式。'),
      t('Python|TypeScript|React|Choose the best fit', 'Python|TypeScript|React|选择最合适的技术').split(
        '|',
      ),
      5,
      4,
    )
  if (code && has(/error|fix|debug|bug|报错|修复|调试/i) && !has(/traceback|exception|error:/i))
    ask(
      'error',
      t('What fails? Paste a minimal example or error.', '哪里出错了？请提供最小示例或报错信息。'),
      t('A reproducible case helps isolate the cause.', '复现步骤有助于定位问题。'),
      [],
      5,
      5,
    )
  if (data && !has(/\bcsv\b|\bexcel\b|https?:|attached|provided|附件|如下|公开数据|表格中/i))
    ask(
      'sources',
      t('Which sources should the analysis use?', '分析应依据哪些资料？'),
      t('This sets the evidence boundary.', '明确哪些信息可以作为依据。'),
      t(
        'I will supply data|Public sources|Illustrative examples only',
        '我会提供数据|公开资料|仅使用示例',
      ).split('|'),
      5,
      4,
    )
  if (
    plan &&
    !has(/\d+\s*(days?|hours?|weeks?|months?|years?|天|小时|个?月|周|年)|下周|每天|明年|daily|weekly/i)
  )
    ask(
      'time',
      t('How much time is available?', '可用的时间有多少？'),
      t('The schedule needs to fit the available time.', '根据时间安排可行的步骤。'),
      [],
      5,
      4,
    )
  if (
    !code &&
    !has(
      /\b(for (an? |the )?[\w-]+|readers?|audience|students?|beginners?|experts?|customers?|investors?|team)\b|面向|针对|受众|新手|初学|学生|客户|用户|专家|给.{1,10}(写|看|用|的)/i,
    )
  )
    ask(
      'audience',
      t('Who is this for?', '主要面向谁？'),
      t('The audience changes the vocabulary and level of detail.', '受众决定用词和内容深度。'),
      t(
        'Beginners|Industry professionals|Potential customers|My team',
        '入门者|行业专业人士|潜在客户|我的团队',
      ).split('|'),
      4,
      5,
    )
  if (
    !has(
      /so that|in order to|aim to|goal is|increase|promote|convince|目的是|为了|旨在|提高|提升|吸引|说服|促进/i,
    )
  )
    ask(
      'goal',
      code
        ? t('What must the finished solution do?', '最终必须实现哪些功能？')
        : t('What would make the result useful to you?', '你希望最终达到什么效果？'),
      t('A concrete outcome guides what to include.', '明确结果后才能取舍内容。'),
      writing
        ? t(
            'Explain a topic|Persuade readers|Drive sign-ups|Share an update',
            '解释主题|说服读者|促进注册|分享动态',
          ).split('|')
        : [],
      5,
      raw.length < 15 ? 5 : 4,
    )
  if (has(/sign-ups|注册|persuade|说服/i) && !has(/call to action|cta|行动号召/i))
    ask(
      'cta',
      t('What action should readers take next?', '读者下一步应该做什么？'),
      t('The closing needs a specific call to action.', '为结尾提供明确的行动指引。'),
      [],
      5,
      5,
    )
  if (writing && !has(/tone|formal|friendly|casual|语气|正式|亲切|幽默|轻松|专业严谨/i))
    ask(
      'tone',
      t('Which tones fit the piece?', '适合哪些语气？'),
      t('This guides word choice and pacing.', '语气影响措辞和节奏。'),
      t('Professional|Conversational|Warm|Witty|Direct', '专业严谨|轻松自然|亲切|幽默|直接').split('|'),
      4,
      4,
      true,
    )
  if (!has(/\b(include|must|require|focus|avoid)\b|必须|包括|包含|避免|要求|重点/i))
    ask(
      'focus',
      t('What should the response emphasize?', '希望重点涵盖哪些内容？'),
      t('This sets priorities for the response.', '确定输出重点。'),
      (code
        ? t('Tests|Performance|Accessibility|Error handling', '测试|性能|无障碍|异常处理')
        : data
          ? t('Trends|Root causes|Limitations|Recommendations', '趋势|根因|局限性|建议')
          : t(
              'Examples|Actionable steps|Common pitfalls|Key takeaways',
              '示例|行动步骤|常见误区|核心结论',
            )
      ).split('|'),
      4,
      4,
      true,
    )
  if (
    !has(
      /table|json|list|markdown|email|blog|article|report|outline|slides|表格|清单|文章|大纲|报告|邮件|格式/i,
    )
  )
    ask(
      'format',
      t('How should it be structured?', '希望采用哪种输出形式？'),
      t('Choose a format you can use directly.', '选择便于直接使用的形式。'),
      (code
        ? t(
            'Runnable code|Patch with explanation|Implementation guide',
            '可运行代码|补丁及说明|实现指南',
          )
        : t('Bullet points|Table|Step-by-step guide|Short summary', '要点列表|表格|分步指南|简短摘要')
      ).split('|'),
      3,
      4,
    )
  if (questions.length || raw.length < 60)
    ask(
      'limits',
      t('Any other limits or details to preserve?', '还有哪些限制或细节需要保留？'),
      t('Include only details that would change the result.', '只需补充会影响结果的信息。'),
      [],
      2,
      3,
    )
  const instructions = code
    ? t(
        'Define the expected inputs and outputs. Implement the smallest complete solution, handle invalid inputs and explain how to verify it.',
        '明确输入输出，给出完整且精简的实现，处理异常输入并说明验证方法。',
      )
    : data
      ? t(
          'Separate evidence from assumptions. State the method and limitations. If data is missing, identify what is needed instead of inventing results.',
          '区分证据与假设，说明分析方法与局限。缺少数据时明确指出所需资料，禁止编造结果。',
        )
      : plan
        ? t(
            'Sequence milestones by dependency. For each, specify a concrete action, effort estimate and completion criterion. Flag risks and fallback options.',
            '按依赖关系安排里程碑，逐项列出行动、预估投入与完成标准，说明风险及备选方案。',
          )
        : writing
          ? t(
              'Open with the main point, support it with concrete details and end with a clear takeaway. Match the reader’s vocabulary and avoid invented facts.',
              '开篇点明重点，用具体细节支撑观点，结尾给出明确结论。用词贴合读者，避免虚构事实。',
            )
          : t(
              'Address the goal directly. State material assumptions, give concrete details and check all stated constraints before answering.',
              '直接回应目标，列出关键假设并提供具体细节，回答前核对所有已知限制。',
            )
  const format =
    answers.find((a) => a.question.id === 'format')?.value ||
    t(
      'Return the requested deliverable directly. Preserve any specified language, length and format.',
      '直接输出成品，遵守指定的语言、长度与格式。',
    )
  const constraints = raw
    .split(/[,，。；;\n]/)
    .map((s) => s.trim())
    .filter((s) =>
      /\d|\b(must|without|only|for|use|avoid|in|using)\b|必须|仅|不能|不超过|面向|使用|不要/i.test(s),
    )
  return {
    type,
    goal: answers.find((a) => a.question.id === 'goal')?.value || raw,
    constraints,
    instructions,
    format,
    questions,
  }
}
