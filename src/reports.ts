import { rubric } from './intent.ts'
import { translator, type Lang } from './engine.ts'
import type { Evaluation } from './models.ts'
import { interactionCost, type Session } from './session.ts'

// Version 0 always refers to the original request. Stored versions are append-only.
export type Pair = [number, number]
export type Report = {
  pair: Pair
  result: Evaluation
  snapshot?: {
    created: number
    answers: { question: string; value: string }[]
    cost: ReturnType<typeof interactionCost>
    calls: number
    tokens: number | null
  }
}
export const reportLimit = 10

export function promptAt(s: Session, index: number) {
  if (!Number.isInteger(index) || index < 0 || index > s.versions.length) throw Error('Invalid version')
  return index === 0 ? s.raw : s.versions[index - 1].text
}

export function versionLabel(index: number, lang: Lang) {
  return index === 0 ? translator(lang)('Original', '原始需求') : 'V' + index
}

export function pairLabel(pair: Pair, lang: Lang) {
  return pair.map((n) => versionLabel(n, lang)).join(' → ')
}

export function samePair(a: Pair, b: Pair) {
  return a[0] === b[0] && a[1] === b[1]
}

export function savedReports(s: Session): Report[] {
  // v0.1 and v0.2 saved one result per version, without its date or interview context.
  const legacy: Report[] = []
  s.versions.forEach(({ evaluation }, i) => {
    if (evaluation) legacy.unshift({ pair: [0, i + 1], result: evaluation })
  })
  return [...(s.reports ?? []), ...legacy]
}

export function recordReport(s: Session, pair: Pair, result: Evaluation): Session {
  if (promptAt(s, pair[0]) === promptAt(s, pair[1])) throw Error('Identical prompts')
  const created = Date.now()
  const report: Report = {
    pair: [...pair],
    result,
    snapshot: {
      created,
      answers: rubric(s),
      cost: interactionCost(s),
      calls: s.calls,
      tokens: s.tokens,
    },
  }
  return { ...s, updated: created, reports: [report, ...(s.reports ?? [])].slice(0, reportLimit) }
}

export function totalTokens(result: Evaluation) {
  const { original, optimized, judgeTokens } = result
  if (original.tokens === null || optimized.tokens === null || judgeTokens === null) return null
  return original.tokens + optimized.tokens + judgeTokens
}

export function delta(first: number, second: number) {
  const diff = Math.round((second - first) * 100) / 100
  return (diff > 0 ? '+' : '') + diff
}

export function scoreChange(result: Evaluation, lang: Lang) {
  const t = translator(lang)
  const { original, optimized } = result
  const quality = delta(original.quality, optimized.quality)
  const match = delta(original.match, optimized.match)
  if (quality === '0' && match === '0')
    return t('Quality and intent scores unchanged', '质量和意图匹配得分均无变化')
  return (
    t('Score change · Quality ', '得分变化 · 质量 ') +
    quality +
    t(' · Intent match ', ' · 意图匹配 ') +
    match
  )
}

// Pass through model output as literal text even when it contains code fences or HTML.
function literal(value: string) {
  const longest = value.match(/`+/g)?.reduce((n, match) => Math.max(n, match.length), 2) ?? 2
  const fence = '`'.repeat(longest + 1)
  return [fence + 'text', value, fence].join('\n')
}

export function markdown(s: Session, report: Report, lang: Lang) {
  const { result, pair, snapshot } = report
  const t = translator(lang)
  const lines = ['# AskFirst · ' + pairLabel(pair, lang), t('Model', '评测模型'), literal(result.model)]
  if (snapshot) {
    const { cost, answers, created, calls, tokens } = snapshot
    lines.push(
      new Date(created).toISOString(),
      '## ' + t('Interaction cost', '交互成本'),
      cost.answered +
        ' ' +
        t('answered', '次回答') +
        ' · ' +
        cost.skipped +
        ' ' +
        t('skipped', '次跳过') +
        ' · ' +
        cost.revisions +
        ' ' +
        t('revisions', '次改答') +
        ' · ' +
        cost.characters +
        ' ' +
        t('answer characters', '个回答字符') +
        (cost.intentUpdates ? ' · ' + cost.intentUpdates + ' ' + t('intent updates', '次意图更新') : ''),
      calls +
        ' ' +
        t('refinement calls', '次优化调用') +
        (tokens === null ? '' : ' · ' + tokens + ' tokens'),
      '## ' + t('Intent used for scoring', '评分依据'),
      literal(s.raw),
    )
    for (const a of answers) lines.push(literal(a.question + '\n' + (a.value || t('Skipped', '跳过'))))
  } else
    lines.push(
      t(
        'Legacy result. The original evaluation context was not recorded.',
        '旧版结果未记录评测时的上下文。',
      ),
    )
  lines.push(
    '## ' + t('Comparison', '对比结果'),
    scoreChange(result, lang),
    '## ' + t('Evaluation usage', '评测用量'),
    t('Total', '合计') +
      ' ' +
      (totalTokens(result) ?? '—') +
      ' tokens · ' +
      t('Judge', '评分') +
      ' ' +
      (result.judgeTokens ?? '—') +
      ' tokens',
  )
  for (const [i, r] of [result.original, result.optimized].entries()) {
    lines.push(
      '## ' + versionLabel(pair[i], lang),
      t('Quality', '质量') +
        ' ' +
        r.quality +
        '/5 · ' +
        t('Intent match', '意图匹配') +
        ' ' +
        r.match +
        '/5',
      literal(r.reason),
      r.ms + ' ms · ' + (r.tokens ?? '—') + ' tokens',
      '### ' + t('Prompt', '提示词'),
      literal(promptAt(s, pair[i])),
      '### ' + t('Output', '实际输出'),
      literal(r.content),
    )
  }
  return lines.join('\n\n') + '\n'
}

export function downloadReport(s: Session, report: Report, lang: Lang) {
  const url = URL.createObjectURL(
    new Blob([markdown(s, report, lang)], { type: 'text/markdown;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download =
    'AskFirst-' +
    report.pair.map((n) => 'v' + n).join('-') +
    '-' +
    (report.snapshot?.created ?? 'legacy') +
    '.md'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
