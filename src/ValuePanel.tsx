import { FlaskConical, LoaderCircle } from 'lucide-react'
import { translator, type Lang } from './engine'
import type { Session } from './session'
import type { EvaluationStep } from './models'
import { EstimateDetails } from './IntentPanel'
import { Outputs } from './Review'
import { buildProbe, canProbe } from './impact'
import { scoreChange } from './reports'

type Props = {
  s: Session
  lang: Lang
  busy: boolean
  model: string
  step: EvaluationStep
  index: number
  pick: (index: number) => void
  run: () => void
  stop: () => void
}

export function ValuePanel({ s, lang, busy, model, step, index, pick, run, stop }: Props) {
  const t = translator(lang)
  const { question, estimate, value } = s.answers[index]
  const test = s.impacts?.[index]
  const { baseline, full } = buildProbe(s, index)
  const labels = [t('Without answer', '移除回答'), t('With answer', '保留回答')]
  const prompts = [baseline, full]
  return (
    <div className="valuePanel">
      <label>
        {t('Answered question', '已答问题')}
        <select value={index} onChange={(e) => pick(Number(e.target.value))} disabled={busy}>
          {s.answers.map(
            (a, i) =>
              canProbe(s, i) && (
                <option key={i} value={i}>
                  {i + 1}. {a.question.text}
                </option>
              ),
          )}
        </select>
      </label>
      <p>
        {value} ·{' '}
        <small>
          {Array.from(value).length} {t('characters', '字')}
        </small>
      </p>
      <div className="estimate">
        {estimate ? (
          <EstimateDetails q={question} estimate={estimate} lang={lang} />
        ) : (
          t('No estimate was saved for this earlier interview.', '旧版记录未保存提问时的预估分。')
        )}
      </div>
      <h3>{t('What changes if we omit this answer?', '移除这条回答，结果有什么变化？')}</h3>
      <p>
        {t(
          'Compare the original request and current answers with just this Q&A removed on one side. Both outputs are judged against your full intent. Draft edits are excluded.',
          '用原始需求和当前澄清信息生成两份输出，其中一份移除本条问答。两份输出都按完整意图匿名评分，不含草稿编辑。',
        )}
      </p>
      <small>
        {t(
          'One trial can vary. Other answers may still give clues. Changing the interview clears these results.',
          '单次结果会波动，其他回答也可能透露线索。更改澄清内容会清除这些评测。',
        )}
      </small>
      {!test && (
        <details className="metrics">
          <summary>{t('Preview both prompts', '预览两版提示词')}</summary>
          <div className="outputs">
            {prompts.map((p, i) => (
              <section key={i}>
                <b>{labels[i]}</b>
                <pre>{p}</pre>
              </section>
            ))}
          </div>
        </details>
      )}
      <div className="row reviewRun">
        <small>
          {model
            ? t(
                '3 requests to ' + model + '. Charges may apply.',
                '向 ' + model + ' 发起 3 次请求，可能产生费用。',
              )
            : t('Connect a model to compare outputs.', '连接模型后可对比实际输出。')}
        </small>
        <button className="primary" onClick={busy ? stop : run}>
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              {t('Cancel', '取消')}
            </>
          ) : !model ? (
            t('Connect model', '连接模型')
          ) : (
            <>
              <FlaskConical />
              {test ? t('Run again', '重新评测') : t('Test answer', '评测回答')}
            </>
          )}
        </button>
      </div>
      {busy && (
        <div role="status" className="progress">
          {step}/3 · {step === 3 ? t('Scoring both outputs', '匿名评分中') : labels[step - 1]}
        </div>
      )}
      {test && (
        <>
          <div className="reportHeader">
            <b>{scoreChange(test.result, lang)}</b>
            <small>
              {test.result.model} · {new Date(test.created).toLocaleString(lang)}
            </small>
          </div>
          <Outputs result={test.result} {...{ lang, labels, prompts }} />
        </>
      )}
    </div>
  )
}
