import { useState } from 'react'
import { diffWordsWithSpace } from 'diff'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { translator, type Lang } from './engine'
import { interactionCost, type Session, type Version } from './session'

export function Compare({
  s,
  lang,
  restore,
}: {
  s: Session
  lang: Lang
  restore: (v: Version) => void
}) {
  const t = translator(lang)
  const versions: Version[] = [{ text: s.raw, target: 'Universal' }, ...s.versions]
  const [a, left] = useState(0)
  const [b, right] = useState(versions.length - 1)
  const picker = (n: number, set: (n: number) => void) => (
    <select
      value={n}
      aria-label={set === left ? 'From' : 'To'}
      onChange={(e) => set(Number(e.target.value))}
    >
      {versions.map((v, i) => (
        <option key={i} value={i}>
          {i
            ? 'V' + i + ' · ' + v.target + (v.edited ? t(' · Edited', ' · 编辑') : '')
            : t('Original', '原始需求')}
        </option>
      ))}
    </select>
  )
  return (
    <>
      <div className="row">
        {picker(a, left)}
        <ArrowRight />
        {picker(b, right)}
      </div>
      <pre>
        {diffWordsWithSpace(versions[a].text, versions[b].text, {
          timeout: 300,
          maxEditLength: 3000,
        })?.map((part, i) =>
          part.added ? (
            <ins key={i}>{part.value}</ins>
          ) : part.removed ? (
            <del key={i}>{part.value}</del>
          ) : (
            part.value
          ),
        ) ?? (
          <>
            <del>{versions[a].text}</del>
            {'\n'}
            <ins>{versions[b].text}</ins>
          </>
        )}
      </pre>
      <div className="row between">
        <span>
          <del>{t('Removed', '删除')}</del> <ins>{t('Added', '新增')}</ins>
        </span>
        <button
          className="outline"
          disabled={b === versions.length - 1}
          onClick={() => restore(versions[b])}
        >
          {t('Restore selected version', '恢复右侧版本')}
        </button>
      </div>
    </>
  )
}
export function Review({
  s,
  lang,
  model,
  run,
  busy,
  stop,
}: {
  s: Session
  lang: Lang
  model: string
  run: () => void
  busy: boolean
  stop: () => void
}) {
  const t = translator(lang)
  const latest = s.versions.at(-1)!
  const result = latest.evaluation
  const cost = interactionCost(s)
  return (
    <>
      <div className="metrics">
        <b>{t('Interaction cost vs. original', '相比原始需求的交互成本')}</b>
        <p>
          {cost.answered} {t('answered', '次回答')} · {cost.skipped} {t('skipped', '次跳过')} ·{' '}
          {cost.characters} {t('answer characters', '个回答字符')}
          {cost.revisions > 0 && (
            <>
              <br />
              {t('Revisions included', '其中改答次数')} · {cost.revisions}
            </>
          )}
        </p>
        <p>
          {s.calls} {t('refinement calls', '次优化调用')}{' '}
          {s.tokens !== null ? '· ' + s.tokens + ' tokens' : ''}
        </p>
      </div>
      <p>
        {t(
          'Three requests run the original, run this version and score both in randomized order. Model judgments can be biased. Usage may incur charges.',
          '共三次请求，分别执行原始需求、当前版本，再以随机顺序进行匿名评分。模型评分可能有偏差，调用可能产生费用。',
        )}
      </p>
      <div className="row between">
        <small>{model || t('No model connected', '尚未连接模型')}</small>
        <button className="primary" onClick={busy ? stop : run}>
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              {t('Cancel', '取消')}
            </>
          ) : !model ? (
            t('Connect model', '连接模型')
          ) : result ? (
            t('Run again', '重新评测')
          ) : (
            t('Run evaluation', '开始评测')
          )}
        </button>
      </div>
      {result && (
        <>
          <small>
            {t('Scored by', '评分模型')} {result.model}
            {result.judgeTokens !== null ? ' · ' + result.judgeTokens + ' tokens' : ''}
          </small>
          <div className="outputs">
            {[result.original, result.optimized].map((r, i) => (
              <section key={i}>
                <h3>{i ? t('Optimized', '优化后') : t('Original', '原始')}</h3>
                <b>
                  {t('Quality', '质量')} {r.quality}/5 · {t('Intent match', '意图匹配')} {r.match}/5
                </b>
                <p>{r.reason}</p>
                <small>
                  {r.ms} ms {r.tokens !== null ? '· ' + r.tokens + ' tokens' : ''}
                </small>
                <pre>{r.content}</pre>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}
