import { rubric } from './intent'
import { useState } from 'react'
import { diffWordsWithSpace } from 'diff'
import { ArrowRight, Download, FlaskConical, LoaderCircle } from 'lucide-react'
import { translator, type Lang } from './engine'
import type { EvaluationStep, Evaluation } from './models'
import { interactionCost, type Session, type Version } from './session'
import {
  scoreChange,
  downloadReport,
  pairLabel,
  promptAt,
  samePair,
  savedReports,
  totalTokens,
  versionLabel,
  type Pair,
  type Report,
} from './reports'

type ChoiceProps = { s: Session; lang: Lang; pair: Pair; change: (p: Pair) => void; busy?: boolean }
function VersionPickers({ s, lang, pair, change, busy }: ChoiceProps) {
  const t = translator(lang)
  return (
    <div className="row versions">
      {pair.map((n, i) => (
        <div className="row" key={i}>
          {i === 1 && <ArrowRight />}
          <select
            aria-label={i ? t('To', '对照版本') : t('From', '基准版本')}
            disabled={busy}
            value={n}
            onChange={(e) => {
              const value = Number(e.target.value)
              change(i ? [pair[0], value] : [value, pair[1]])
            }}
          >
            <option value={0}>{versionLabel(0, lang)}</option>
            {s.versions.map((v, index) => (
              <option key={index} value={index + 1}>
                {versionLabel(index + 1, lang)} ·{' '}
                {v.target === 'Universal' ? t('Universal', '通用') : v.target}
                {v.edited ? t(' · Edited', ' · 编辑') : ''}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  )
}

export function Compare({
  s,
  lang,
  restore,
  evaluate,
}: {
  s: Session
  lang: Lang
  restore: (v: Version) => void
  evaluate: (p: Pair) => void
}) {
  const t = translator(lang)
  const [pair, change] = useState<Pair>([0, s.versions.length])
  const [a, b] = pair
  const first = promptAt(s, a),
    second = promptAt(s, b)
  return (
    <>
      <VersionPickers {...{ s, lang, pair, change }} />
      <pre>
        {diffWordsWithSpace(first, second, { timeout: 300, maxEditLength: 3000 })?.map((part, i) =>
          part.added ? (
            <ins key={i}>{part.value}</ins>
          ) : part.removed ? (
            <del key={i}>{part.value}</del>
          ) : (
            part.value
          ),
        ) ?? (
          <>
            <del>{first}</del>
            {'\n'}
            <ins>{second}</ins>
          </>
        )}
      </pre>
      <div className="row compareActions">
        <span>
          <del>{t('Removed', '删除')}</del> <ins>{t('Added', '新增')}</ins>
        </span>
        <button
          className="outline"
          disabled={b === s.versions.length}
          onClick={() => restore(b ? s.versions[b - 1] : { text: s.raw, target: 'Universal' })}
        >
          {t('Restore selected version', '恢复右侧版本')}
        </button>
        <button className="primary" disabled={first === second} onClick={() => evaluate(pair)}>
          <FlaskConical />
          {t('Evaluate pair', '评测这两版')}
        </button>
      </div>
    </>
  )
}

function Cost({ s, report, lang }: { s: Session; report?: Report; lang: Lang }) {
  const t = translator(lang)
  if (report && !report.snapshot)
    return (
      <small>
        {t(
          'Legacy result. Evaluation date, answers and interaction cost unavailable.',
          '旧版结果未记录评测时间、当时的回答和交互成本。',
        )}
      </small>
    )
  const snapshot = report?.snapshot
  const cost = snapshot?.cost ?? interactionCost(s)
  const { calls, tokens } = snapshot ?? s
  const answers = snapshot?.answers ?? rubric(s)
  return (
    <details className="metrics">
      <summary>
        {snapshot
          ? t('Intent and cost at evaluation', '评测时的需求与成本')
          : t('Current intent and cost', '当前需求与成本')}
      </summary>
      <p>
        {cost.answered} {t('answered', '次回答')} · {cost.skipped} {t('skipped', '次跳过')} ·{' '}
        {cost.characters} {t('answer characters', '个回答字符')}
        {!!cost.intentUpdates && (
          <>
            {' '}
            · {cost.intentUpdates} {t('intent updates', '次意图更新')}
          </>
        )}
        {cost.revisions > 0 && (
          <>
            <br />
            {t('Revisions included', '其中改答次数')} · {cost.revisions}
          </>
        )}
      </p>
      <p>
        {calls} {t('refinement calls', '次优化调用')}
        {tokens !== null ? ' · ' + tokens + ' tokens' : ''}
      </p>
      <pre>{s.raw}</pre>
      {answers.map((a, i) => (
        <p key={i}>
          <b>{a.question}</b>
          <br />
          {a.value || t('Skipped', '跳过')}
        </p>
      ))}
    </details>
  )
}

function Results({ s, report, lang }: { s: Session; report: Report; lang: Lang }) {
  const { pair, result } = report
  const t = translator(lang)
  return (
    <>
      <div className="row between reportHeader">
        <div>
          <b>{pairLabel(pair, lang)}</b> · {result.model}
          <small>{scoreChange(result, lang)}</small>
        </div>
        <button className="outline" onClick={() => downloadReport(s, report, lang)}>
          <Download />
          {t('Export Markdown', '导出 Markdown')}
        </button>
      </div>
      <Outputs
        result={result}
        lang={lang}
        labels={pair.map((n) => versionLabel(n, lang))}
        prompts={pair.map((n) => promptAt(s, n))}
      />
    </>
  )
}

export function Outputs({
  result,
  lang,
  labels,
  prompts,
}: {
  result: Evaluation
  lang: Lang
  labels: string[]
  prompts: string[]
}) {
  const { original, optimized } = result
  const total = totalTokens(result)
  const t = translator(lang)
  return (
    <>
      <div className="outputs">
        {[original, optimized].map((r, i) => (
          <section key={i}>
            <h3>{labels[i]}</h3>
            <b>
              {t('Quality', '质量')} {r.quality}/5 · {t('Intent match', '意图匹配')} {r.match}/5
            </b>
            <p>{r.reason}</p>
            <small>
              {r.ms} ms{r.tokens !== null ? ' · ' + r.tokens + ' tokens' : ''}
            </small>
            <details className="sourcePrompt">
              <summary>{t('View prompt', '查看提示词')}</summary>
              <pre>{prompts[i]}</pre>
            </details>
            <pre>{r.content}</pre>
          </section>
        ))}
      </div>
      <small>
        {t('Evaluation total', '评测合计')} {total ?? '—'} tokens · {t('Judge', '评分')}{' '}
        {result.judgeTokens ?? '—'} tokens ·{' '}
        {t('Scores are model estimates.', '评分由模型给出，仅供参考。')}
      </small>
    </>
  )
}

type ReviewProps = ChoiceProps & {
  model: string
  run: () => void
  stop: () => void
  step: EvaluationStep
}
export function Review({ s, lang, pair, change, model, run, busy, stop, step }: ReviewProps) {
  const t = translator(lang)
  const reports = savedReports(s)
  const [selection, pick] = useState<number | null>(null)
  const selected = selection ?? reports.findIndex((r) => samePair(pair, r.pair))
  const report = reports[selected]
  const duplicate = promptAt(s, pair[0]) === promptAt(s, pair[1])
  const past = report?.snapshot?.answers
  const active = rubric(s)
  const changed =
    past &&
    (past.length !== active.length ||
      past.some((a, i) => a.question !== active[i].question || a.value !== active[i].value))
  return (
    <>
      <VersionPickers
        {...{ s, lang, pair, busy }}
        change={(p) => {
          pick(null)
          change(p)
        }}
      />
      <div className="row reviewRun">
        <small>
          {duplicate
            ? t('Choose two different prompts.', '请选择内容不同的两个版本。')
            : model
              ? t(
                  'Three requests to ' +
                    model +
                    ' using the current interview for scoring. Charges may apply.',
                  '使用 ' + model + ' 发起三次请求，按当前澄清结果评分，调用可能产生费用。',
                )
              : t('Connect a model to run a new evaluation.', '连接模型后即可运行新评测。')}
        </small>
        <button className="primary" disabled={!busy && duplicate} onClick={busy ? stop : run}>
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              {t('Cancel', '取消')}
            </>
          ) : !model ? (
            t('Connect model', '连接模型')
          ) : report ? (
            t('Run again', '重新评测')
          ) : (
            t('Run evaluation', '开始评测')
          )}
        </button>
      </div>
      {busy && (
        <div className="progress" role="status">
          {step}/3 ·{' '}
          {step === 3
            ? t('Scoring both outputs', '匿名评分中')
            : t('Generating output for ', '正在生成 ') + versionLabel(pair[step - 1], lang)}
        </div>
      )}
      {reports.length > 0 && (
        <label className="row saved">
          {t('Saved runs', '历史评测')}
          <select
            disabled={busy}
            value={selected}
            onChange={(e) => {
              const index = Number(e.target.value)
              pick(index)
              change(reports[index].pair)
            }}
          >
            {selected === -1 && (
              <option value={-1} disabled>
                {t('No run for this pair', '这两版尚未评测')}
              </option>
            )}
            {reports.map((r, i) => (
              <option value={i} key={i}>
                #{reports.length - i} · {pairLabel(r.pair, lang)} ·{' '}
                {r.snapshot ? new Date(r.snapshot.created).toLocaleString(lang) : t('Legacy', '旧版')} ·{' '}
                {r.result.model}
              </option>
            ))}
          </select>
        </label>
      )}
      {changed && (
        <div className="notice">
          {t(
            'This run used earlier answers. Running again will score both prompts against the current answers.',
            '该报告使用了之前的回答。重新评测将按当前回答为两版输出评分。',
          )}
        </div>
      )}
      {!report && (
        <details className="metrics">
          <summary>{t('Preview both prompts', '预览两版提示词')}</summary>
          <div className="outputs">
            {pair.map((n, i) => (
              <section key={i}>
                <b>{versionLabel(n, lang)}</b>
                <pre>{promptAt(s, n)}</pre>
              </section>
            ))}
          </div>
        </details>
      )}
      <Cost {...{ s, report, lang }} />
      {report && <Results {...{ s, report, lang }} />}
    </>
  )
}
