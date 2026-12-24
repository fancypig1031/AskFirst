import { useState } from 'react'
import {
  Check,
  ChevronRight,
  CircleHelp,
  ListChecks,
  LoaderCircle,
  Pencil,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react'
import { limits, translator, type Lang, type Question } from './engine'
import {
  conflictQuestion,
  intentMap,
  rank,
  questionThreshold,
  type Decision,
  type Suggestion,
} from './intent'
import type { Session } from './session'

type Props = { s: Session; lang: Lang }

export function IntentSummary({
  s,
  lang,
  open,
  disabled,
}: Props & { open: () => void; disabled: boolean }) {
  const t = translator(lang)
  const { confirmed, inferred, conflicts, unknown } = intentMap(s, s.analysis)
  return (
    <button type="button" className="intent-open" onClick={open} disabled={disabled}>
      {conflicts.length ? <TriangleAlert /> : <ListChecks />}
      <span>
        <b>
          {t('Intent map', '需求意图')} · {s.analysis.type}
        </b>
        <small>
          {confirmed.length} {t('confirmed', '已确认')} · {inferred.length} {t('suggested', '待确认')} ·{' '}
          {unknown.length} {t('unknown', '待明确')}
        </small>
        {conflicts.length > 0 && (
          <strong>
            {conflicts.length} {t('unresolved', '项冲突未解决')} · {conflicts[0].options.join(' ↔ ')}
          </strong>
        )}
      </span>
      <ChevronRight />
    </button>
  )
}

export function WhyQuestion({ s, lang, q }: Props & { q: Question }) {
  const t = translator(lang)
  const ordered = rank(s, s.analysis.questions)
  const alternative = ordered[1]
  const explanation = conflictQuestion(q)
    ? t(
        'Conflicts take priority because choosing one requirement can change the entire task.',
        '两项要求可能无法同时满足，优先确认可避免按错误前提继续。',
      )
    : !alternative
      ? t('This is the only remaining question above the threshold.', '这是唯一达到提问门槛的未答问题。')
      : q.impact * q.gain === alternative.impact * alternative.gain
        ? t(
            'Several questions tied. The planner’s order broke the tie.',
            '多个问题的优先级相同，按分析时的顺序选择。',
          )
        : t(
            'This has the highest priority among unanswered questions.',
            '这个问题在未回答的问题中优先级最高。',
          )
  return (
    <details className="why">
      <summary>
        <CircleHelp />
        {t('Why this question?', '为什么先问这个？')}
      </summary>
      <div>
        <b>
          {t('Information gain', '信息增益')} {q.gain}/5 × {t('Impact', '任务影响')} {q.impact}/5
        </b>
        <p>{explanation}</p>
        <small>
          {q.source === 'model' ? t('Model estimate', '模型估计') : t('Rule estimate', '规则估计')} ·{' '}
          {t('Priority', '优先级')} {Number((q.gain * q.impact).toFixed(2))}/25 ·{' '}
          {t('Threshold', '提问门槛')} {questionThreshold}
        </small>
        {alternative && (
          <p>
            {t('Next candidate', '另一候选问题')} · {alternative.text} (
            {Number((alternative.impact * alternative.gain).toFixed(2))}/25)
          </p>
        )}
      </div>
    </details>
  )
}

export function StopReason({ s, lang }: Props) {
  const t = translator(lang)
  const open = intentMap(s, s.analysis).conflicts
  const more = rank(s, s.analysis.questions).length
  return (
    <div className="done">
      {open.length ? <TriangleAlert /> : <Check />}
      <h2>
        {open.length
          ? t('Review conflicting requirements', '仍有冲突需要确认')
          : t('Your prompt is ready', '提示词已生成')}
      </h2>
      <p>
        {s.answers.length >= limits[s.mode]
          ? t('Question limit reached for this mode.', '已达到本模式的提问上限。')
          : more
            ? t('You finished the interview early.', '你选择了提前结束澄清。')
            : t(
                'No further question meets the priority threshold.',
                '没有其他未答问题达到提问门槛。',
              )}{' '}
        {open.length
          ? t('Use the intent map to resolve outstanding conflicts.', '可在需求意图中处理剩余冲突。')
          : t('You can still review assumptions in the intent map.', '仍可通过需求意图查看和调整假设。')}
      </p>
    </div>
  )
}

function SuggestionRow({
  item,
  decision,
  lang,
  update,
  trackEditor,
}: {
  trackEditor: (editing: boolean) => void
  item: Suggestion
  decision?: Decision
  lang: Lang
  update: (choice: string | null | undefined) => void
}) {
  const t = translator(lang)
  const [editing, setEditing] = useState(false)
  function edit(active: boolean) {
    setEditing(active)
    trackEditor(active)
  }
  const [value, write] = useState(decision?.choice ?? item.value)
  const active = decision?.choice
  const origin = item.source === 'rule' ? t('Local rule', '本地规则') : t('Model inference', '模型推断')
  const status = active === null ? t('Dismissed', '已拒绝') : active ? t('Confirmed', '已确认') : origin
  return (
    <article className="proposal">
      <div className="row between">
        <b>{item.label}</b>
        <small>{status}</small>
      </div>
      {item.options ? (
        <div className="choices">
          {item.options.map((v) => (
            <button
              key={v}
              aria-pressed={active === v}
              onClick={() => {
                update(v)
                edit(false)
              }}
            >
              {active === v && <Check />}
              {v}
            </button>
          ))}
        </div>
      ) : (
        <div className="suggested">{item.value}</div>
      )}
      {active && active !== item.value && !item.options?.includes(active) && (
        <div className="chosen">
          <Check />
          {active}
        </div>
      )}
      <p>
        {decision ? origin + ' · ' : ''}
        {item.why}
      </p>
      {editing ? (
        <div className="customDecision">
          <textarea
            rows={2}
            autoFocus
            aria-label={t('Custom requirement', '自定义要求')}
            value={value}
            onChange={(e) => write(e.target.value)}
          />
          <div className="row">
            <button onClick={() => edit(false)}>{t('Cancel edit', '取消修改')}</button>
            <button
              className="outline"
              disabled={!value.trim()}
              onClick={() => {
                update(value.trim())
                edit(false)
              }}
            >
              {t('Use this value', '使用此内容')}
            </button>
          </div>
        </div>
      ) : (
        <div className="row decisionActions">
          {!item.options && active !== item.value && (
            <button onClick={() => update(item.value)}>
              <Check />
              {t('Accept', '采纳')}
            </button>
          )}
          <button
            onClick={() => {
              write(active ?? item.value)
              edit(true)
            }}
          >
            <Pencil />
            {t('Customize', '自定义')}
          </button>
          {!item.options && active !== null && (
            <button onClick={() => update(null)}>
              <X />
              {t('Dismiss', '拒绝')}
            </button>
          )}
          {decision && (
            <button onClick={() => update(undefined)}>
              <Undo2 />
              {t('Reset', '重置')}
            </button>
          )}
        </div>
      )}
    </article>
  )
}

export function IntentPanel({
  s,
  lang,
  apply,
  stop,
  busy,
  online,
}: Props & { apply: (items: Decision[]) => void; stop: () => void; busy: boolean; online: boolean }) {
  const t = translator(lang)
  const [draft, set] = useState<Decision[]>(s.decisions ?? [])
  const [editors, setEditors] = useState<string[]>([])
  const { confirmed, inferred, unknown, conflicts } = intentMap(s, s.analysis)
  const conflictItems: Suggestion[] = conflicts.map((q) => ({
    id: q.id,
    label: q.text,
    options: q.options,
    value: '',
    why: q.why,
    source: q.source ?? 'rule',
  }))

  const manual = (s.decisions ?? []).filter((d) => d.source === 'user')
  const openQuestions = unknown.filter((q) => !s.decisions?.some((d) => d.id === q.id))
  const pending = inferred.filter((a) => !draft.some((d) => d.id === a.id))
  function row(item: Suggestion) {
    return (
      <SuggestionRow
        key={item.id}
        {...{ item, lang }}
        trackEditor={(active) =>
          setEditors((old) => (active ? [...old, item.id] : old.filter((id) => id !== item.id)))
        }
        decision={draft.find((d) => d.id === item.id)}
        update={(choice) => {
          const rest = draft.filter((d) => d.id !== item.id)
          set(choice === undefined ? rest : [...rest, { ...item, choice }])
        }}
      />
    )
  }
  function fill(id: string, label: string, why: string) {
    const value = draft.find((d) => d.id === id)?.choice ?? ''
    return (
      <details key={id} className="manual-field">
        <summary>
          <ChevronRight />
          {label}
          {value.trim() && <Check />}
        </summary>
        <small>
          {s.answers.some((a) => a.question.id === id) ? t('Skipped', '已跳过') + ' · ' : ''}
          {why}
        </small>
        <textarea
          rows={2}
          value={value}
          aria-label={label}
          placeholder={t('Enter a requirement…', '直接填写要求…')}
          onChange={(e) => {
            const choice = e.target.value
            const rest = draft.filter((d) => d.id !== id)
            set(choice ? [...rest, { id, label, why, value: '', choice, source: 'user' }] : rest)
          }}
        />
        {value && (
          <button onClick={() => set(draft.filter((d) => d.id !== id))}>
            <Undo2 />
            {t('Clear', '清除')}
          </button>
        )}
      </details>
    )
  }
  const changed = JSON.stringify(draft) !== JSON.stringify(s.decisions ?? [])
  return (
    <>
      <fieldset disabled={busy} className="intent-body">
        <div className="intent-goal">
          <small>
            {s.analysis.type} · {t('Interpreted goal', '目标解读')}
          </small>
          <p>{s.analysis.goal}</p>
        </div>
        {conflicts.length > 0 && (
          <section>
            <h3>
              <TriangleAlert />
              {t('Conflicts', '潜在冲突')} · {conflicts.length}
            </h3>
            {conflictItems.map(row)}
          </section>
        )}
        <section>
          <div className="row between">
            <h3>{t('Assumptions', '推断与假设')}</h3>
            {pending.length > 1 && editors.length === 0 && (
              <button
                className="outline"
                onClick={() => set([...draft, ...pending.map((a) => ({ ...a, choice: a.value }))])}
              >
                {t('Accept all', '全部采纳')}
              </button>
            )}
          </div>
          <p>
            {t(
              'Only accepted or customized suggestions become requirements.',
              '只有采纳或自定义的建议才会作为要求写入提示词。',
            )}
          </p>
          {!inferred.length && !s.decisions?.some((d) => d.source !== 'user' && !d.options) && (
            <small>{t('No optional defaults proposed.', '暂无建议的默认值。')}</small>
          )}
          {inferred.map(row)}
          {s.decisions?.filter((d) => d.source !== 'user' && !d.options).map(row)}
        </section>
        {(manual.length > 0 || s.decisions?.some((d) => d.options)) && (
          <section>
            <h3>{t('Your decisions', '已做的决定')}</h3>
            {s.decisions?.filter((d) => d.options).map(row)}
            {manual.map((d) => fill(d.id, d.label, d.why))}
          </section>
        )}
        <section>
          <h3>
            {t('Confirmed', '已确认')} · {confirmed.length}
          </h3>
          {confirmed.map((fact, i) => (
            <div className="fact" key={i}>
              <small>
                {fact.source === 'request'
                  ? t('Request', '原文')
                  : fact.source === 'answer'
                    ? t('Answer', '回答')
                    : t('Decision', '用户确认')}{' '}
                · {fact.label}
              </small>
              <div>{fact.value}</div>
            </div>
          ))}
        </section>
        <section>
          <h3>
            {t('Unknowns', '待明确')} · {unknown.length}
          </h3>
          {openQuestions.length > 0 && (
            <p>
              {t(
                'Fill in anything you already know. Leave other fields blank.',
                '已知的要求可直接填写，其余留空即可。',
              )}
            </p>
          )}
          {openQuestions.map((q) => fill(q.id, q.text, q.why))}
          {unknown.length > openQuestions.length && (
            <small>
              {t('Dismissed defaults can be customized above.', '已拒绝的建议可在上方自定义。')}
            </small>
          )}
        </section>
      </fieldset>
      <div className="intent-footer row">
        <small>
          {editors.length
            ? t('Finish or cancel the open edit first.', '请先保存或取消正在修改的内容。')
            : online
              ? t(
                  'Applying changes makes one model request and saves a new draft.',
                  '应用更改会调用模型一次，并保存新草稿。',
                )
              : t(
                  'Changes save a new local draft without using a question.',
                  '应用后保留旧版本，不占用提问次数。',
                )}
        </small>
        {busy ? (
          <button onClick={stop}>
            <LoaderCircle className="spin" />
            {t('Cancel', '取消')}
          </button>
        ) : (
          <button
            className="primary"
            disabled={
              !changed || editors.length > 0 || draft.some((d) => d.choice !== null && !d.choice.trim())
            }
            onClick={() => apply(draft.map((d) => ({ ...d, choice: d.choice?.trim() ?? null })))}
          >
            {t('Apply changes', '应用更改')}
          </button>
        )}
      </div>
    </>
  )
}
