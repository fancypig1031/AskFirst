import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CodeXml,
  ChartNoAxesColumn,
  FilePenLine,
  Lightbulb,
  X,
  Zap,
  Layers,
  ScanSearch,
  Box,
  LoaderCircle,
  type LucideIcon,
} from 'lucide-react'
import {
  limits,
  targets,
  translator,
  type Lang,
  type Mode,
  type Question,
  type ResponseInput,
  type Target,
} from './engine'
import { responseText } from './interview'
import { checkConnection, endpoint, presets, type Config } from './models'

export function Sketch() {
  return (
    <svg
      className="sketch"
      viewBox="0 0 222 86"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 57C19 48 64 3 72 27C79 51 12 80 19 48C26 18 70 17 67 37C63 62 32 78 29 56C25 28 41 6 54 14C73 26 42 79 26 63C12 48 54 12 73 35C93 60 40 78 36 48C32 17 75 9 76 39C78 61 43 73 36 60C26 39 54 17 60 23C70 33 43 69 25 57C6 43 46 17 65 24C95 35 40 66 43 34C46 4 80 30 68 53C53 81 16 55 51 40C73 30 69 76 96 60C113 50 129 19 142 28C156 38 120 69 118 47C116 23 167 72 211 15" />
      <path d="M191 21Q202 20 212 14L210 33" />
    </svg>
  )
}

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal">
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

type Choice<T> = { id: T; label: string; icon?: LucideIcon; note?: string }
function Select<T extends string>({
  value,
  options,
  change,
  icon: Icon,
  disabled,
}: {
  value: T
  options: Choice<T>[]
  change: (v: T) => void
  icon?: LucideIcon
  disabled?: boolean
}) {
  const [open, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  const active = options.find((o) => o.id === value)!
  const Glyph = Icon ?? active.icon!
  return (
    <div
      className="select"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') set(false)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false)
      }}
    >
      <button
        type="button"
        className="picker"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        <Glyph />
        {active.label}
        <ChevronDown className="sm" />
      </button>
      {open && (
        <div className="menu">
          {options.map(({ id, label, icon: Symbol, note }) => (
            <button
              type="button"
              key={id}
              onClick={() => {
                change(id)
                set(false)
              }}
            >
              {Symbol && <Symbol />}
              <span>
                {label}
                {note && <small>{note}</small>}
              </span>
              {id === value && <Check className="sm" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function TargetSelect({
  value,
  lang,
  change,
  disabled,
}: {
  value: Target
  lang: Lang
  change: (v: Target) => void
  disabled?: boolean
}) {
  return (
    <Select
      icon={Box}
      value={value}
      disabled={disabled}
      change={change}
      options={targets.map((id) => ({ id, label: id === 'Universal' && lang === 'zh' ? '通用' : id }))}
    />
  )
}

export const examples = (lang: Lang) => {
  const t = translator(lang)
  return [
    {
      icon: FilePenLine,
      label: t('Writing', '文案写作'),
      text: t(
        'Write a blog post about building a remote work culture.',
        '帮我写一篇关于如何建立远程办公企业文化的文章。',
      ),
    },
    {
      icon: CodeXml,
      label: t('Coding', '编程开发'),
      text: t('Build a habit tracker app that works offline.', '开发一个支持离线使用的习惯打卡应用。'),
    },
    {
      icon: Lightbulb,
      label: t('Brainstorming', '头脑风暴'),
      text: t(
        'Brainstorm launch ideas for a sustainable coffee brand.',
        '为一个主打可持续发展的咖啡品牌构思新品发布创意。',
      ),
    },
    {
      icon: ChartNoAxesColumn,
      label: t('Analysis', '数据分析'),
      text: t(
        'Analyze the drop in customer retention last quarter.',
        '分析上季度客户留存率下降的原因。',
      ),
    },
    {
      icon: Layers,
      label: t('Learning', '学习计划'),
      text: t('Create a study plan to learn conversational Japanese.', '制定一个学习日语口语的计划。'),
    },
    {
      icon: ScanSearch,
      label: t('Research', '调研'),
      text: t(
        'Compare solar and wind power for a small island community.',
        '为小型海岛社区比较太阳能和风能方案。',
      ),
    },
  ]
}

export function Home({
  lang,
  raw,
  setRaw,
  mode,
  setMode,
  target,
  setTarget,
  start,
  busy,
  stop,
}: {
  lang: Lang
  raw: string
  setRaw: (v: string) => void
  mode: Mode
  setMode: (v: Mode) => void
  target: Target
  setTarget: (v: Target) => void
  start: () => void
  busy: boolean
  stop: () => void
}) {
  const t = translator(lang)
  const ref = useRef<HTMLTextAreaElement>(null)
  const choices: Choice<Mode>[] = [
    { id: 'quick', icon: Zap, label: t('Quick', '快速'), note: t('Up to 1 question', '最多 1 个问题') },
    {
      id: 'standard',
      icon: Layers,
      label: t('Standard', '标准'),
      note: t('Up to 3 questions', '最多 3 个问题'),
    },
    {
      id: 'deep',
      icon: ScanSearch,
      label: t('Deep', '深度'),
      note: t('Up to 6 questions', '最多 6 个问题'),
    },
  ]
  return (
    <div className="home">
      <div className="intro">
        <Sketch />
        <h1>
          {t('Better questions,', '问得更好，')} <em>{t('better prompts.', '提示词更精准。')}</em>
        </h1>
        <p>
          {t(
            'Start with a rough idea. AskFirst will ask the right questions to refine it.',
            '输入想法，AskFirst 通过提问帮你完善提示词。',
          )}
        </p>
      </div>
      <div className="composer">
        <textarea
          id="prompt"
          ref={ref}
          value={raw}
          disabled={busy}
          aria-label={t('Original prompt', '原始需求')}
          placeholder={t('Describe what you want AI to do…', '描述你想让 AI 完成的任务…')}
          onChange={(e) => setRaw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) start()
          }}
        />
        <div className="row controls">
          <Select value={mode} options={choices} disabled={busy} change={setMode} />
          <i className="divider" />
          <TargetSelect value={target} lang={lang} disabled={busy} change={setTarget} />
          {busy ? (
            <button className="primary" onClick={stop}>
              <LoaderCircle className="spin" />
              {t('Cancel', '取消')}
            </button>
          ) : (
            <button className="primary" onClick={() => (raw.trim() ? start() : ref.current?.focus())}>
              {t('Optimize', '优化')}
              <ArrowRight />
            </button>
          )}
        </div>
      </div>
      <div className="suggest">
        <span>{t('Try an example', '试试示例')}</span>
        {examples(lang)
          .slice(0, 4)
          .map(({ label, text, icon: Icon }) => (
            <button
              disabled={busy}
              className="chip"
              key={label}
              onClick={() => {
                setRaw(text)
                ref.current?.focus()
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
      </div>
    </div>
  )
}

export function Ask({
  lang,
  q,
  count,
  mode,
  submit,
  busy,
  input,
  change,
  previous,
  cancel,
  answerLang,
  explanation,
}: {
  lang: Lang
  answerLang: Lang
  explanation?: ReactNode
  q: Question
  count: number
  mode: Mode
  submit: (skip?: boolean) => void
  busy: boolean
  input: ResponseInput
  change: (input: ResponseInput) => void
  previous?: string
  cancel: () => void
}) {
  const { selected, custom } = input
  const t = translator(lang)
  const multi = q.kind === 'multi'
  const value = responseText(input, answerLang)
  const revising = previous !== undefined
  return (
    <div className="question">
      {revising && (
        <div className="notice">
          {t(
            'Changing this answer recalculates the following questions. Previous drafts stay in Compare.',
            '改答后将重新判断后续问题，旧草稿仍可在版本对比中查看。',
          )}
        </div>
      )}
      <small>
        {t('Question', '问题')} {count + 1} / {limits[mode]} ·{' '}
        {multi
          ? t('Select any', '可多选')
          : q.kind === 'single'
            ? t('Select one', '单选')
            : t('Free response', '自由回答')}
      </small>
      <h2>{q.text}</h2>
      <p>{q.why}</p>
      {explanation}
      {q.kind !== 'text' &&
        q.options.map((option) => (
          <label key={option} className="option">
            <input
              disabled={busy}
              type={multi ? 'checkbox' : 'radio'}
              name="answer"
              checked={selected.includes(option)}
              onChange={(e) => {
                if (!multi) change({ selected: [option], custom: '' })
                else
                  change({
                    selected: e.target.checked
                      ? [...selected, option]
                      : selected.filter((o) => o !== option),
                    custom,
                  })
              }}
            />
            {option}
          </label>
        ))}
      <textarea
        disabled={busy}
        rows={q.kind === 'text' ? 4 : 2}
        placeholder={
          q.kind === 'text'
            ? t('Your answer…', '输入回答…')
            : t('Or write your own answer…', '也可以自己填写…')
        }
        value={custom}
        onChange={(e) => {
          change({ custom: e.target.value, selected: multi ? selected : [] })
        }}
      />
      <div className="row between">
        {revising && (
          <button disabled={busy} onClick={cancel}>
            {t('Cancel', '取消')}
          </button>
        )}
        <button disabled={busy || previous === ''} onClick={() => submit(true)}>
          {t('Skip', '跳过')}
        </button>
        <button
          className="primary"
          disabled={busy || !value || previous === value}
          onClick={() => submit()}
        >
          {revising ? t('Update answer', '更新回答') : t('Continue', '继续')}
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}

export function Settings({
  lang,
  config,
  save,
}: {
  lang: Lang
  config: Config
  save: (c: Config) => void
}) {
  const [c, set] = useState(config)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const t = translator(lang)
  const online = c.provider !== 'offline'
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  function valid() {
    if (!online) return true
    try {
      endpoint(c)
    } catch {
      setNote(
        t(
          'Use an HTTPS URL or local HTTP address. Include /v1.',
          '请输入 HTTPS 或本地 HTTP 地址，包含 /v1。',
        ),
      )
      return false
    }
    if (!c.model.trim() || (c.provider === 'openai' && !c.key.trim())) {
      setNote(t('Enter the model name and required API key.', '请输入模型名称和必要的密钥。'))
      return false
    }
    return true
  }
  async function test() {
    if (!valid()) return
    ctrl.current = new AbortController()
    setBusy(true)
    try {
      await checkConnection(c, ctrl.current.signal, lang)
      setNote(t('Connected successfully.', '连接成功。'))
    } catch (e) {
      setNote((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid()) save(c)
      }}
      onChange={() => setNote('')}
    >
      <fieldset disabled={busy}>
        <label>
          {t('Provider', '服务商')}
          <select
            value={c.provider}
            onChange={(e) => set(presets[e.target.value as Config['provider']])}
          >
            <option value="offline">{t('Offline · Local rules', '离线 · 本地规则')}</option>
            <option value="openai">OpenAI</option>
            <option value="ollama">Ollama</option>
            <option value="custom">{t('OpenAI compatible', 'OpenAI 兼容接口')}</option>
          </select>
        </label>
        {online ? (
          <>
            <label>
              {t('Base URL', '接口地址')}
              <input
                placeholder="https://example.com/v1"
                value={c.base}
                readOnly={c.provider === 'openai'}
                onChange={(e) => set({ ...c, base: e.target.value, key: '' })}
              />
            </label>
            <label>
              {t('Model ID', '模型名称')}
              <input value={c.model} onChange={(e) => set({ ...c, model: e.target.value })} />
            </label>
            <label>
              API Key
              <input
                type="password"
                autoComplete="off"
                placeholder={c.provider === 'openai' ? 'sk-…' : t('Optional', '可选')}
                value={c.key}
                onChange={(e) => set({ ...c, key: e.target.value })}
              />
            </label>
            <p>
              {t(
                'Requests go directly to this endpoint. The key stays in memory until reload. Only use a trusted provider.',
                '请求直接发送到此接口，密钥仅在页面刷新前保留在内存中。请选择可信服务商。',
              )}
            </p>
          </>
        ) : (
          <p>
            {t(
              'Local rules refine prompts without a network connection. Choose a model for AI questions, rewriting and output evaluation.',
              '离线模式使用本地规则优化提示词。选择模型后即可使用 AI 提问、改写和输出评测。',
            )}
          </p>
        )}
        {note && <p role="status">{note}</p>}
        <div className="row between">
          {online && (
            <button type="button" onClick={test}>
              {busy ? <LoaderCircle className="spin" /> : <ArrowUpRight />}
              {t('Test connection', '测试连接')}
            </button>
          )}
          <button className="primary">{t('Save settings', '保存设置')}</button>
        </div>
      </fieldset>
    </form>
  )
}
