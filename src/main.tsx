import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Menu,
  Settings2,
  History,
  PanelLeft,
  Plus,
  Moon,
  Sun,
  Languages,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  CircleHelp,
  Trash2,
  Check,
  Pencil,
  Copy,
  GitCompare,
  FlaskConical,
  Cpu,
  ArrowUpRight,
  LoaderCircle,
  X,
  ShieldCheck,
  MessageSquare,
  ArrowLeft,
  Search,
} from 'lucide-react'
import {
  detectLanguage,
  nextQuestion,
  offline,
  renderPrompt,
  translator,
  type Brief,
  type Lang,
  type Mode,
  type Target,
} from './engine'
import { recordReport, promptAt, type Pair } from './reports'
import { analyze, evaluate, defaults, type Config, type EvaluationStep } from './models'
import { answerAt, recover, remember, responseInput, responseText, type Correction } from './interview'
import { interactionCost, append, read, persist, type Session } from './session'
import { Home, Settings, Ask, Modal, examples, TargetSelect } from './ui'
import { IntentSummary, IntentPanel, StopReason, WhyQuestion } from './IntentPanel'
import type { Decision } from './intent'
import { Compare, Review } from './Review'
import { plan } from './planner'
import { ValuePanel } from './ValuePanel'
import { buildProbe, canProbe } from './impact'
import '@fontsource-variable/inter'
import './style.css'

type Panel =
  | 'value'
  | 'intent'
  | 'history'
  | 'examples'
  | 'help'
  | 'settings'
  | 'compare'
  | 'evaluate'
  | 'delete'
function App() {
  const [lang, language] = useState<Lang>(() =>
    read('lang', navigator.language.startsWith('zh') ? 'zh' : 'en'),
  )
  const [dark, theme] = useState(() => read('dark', matchMedia('(prefers-color-scheme: dark)').matches))
  const [collapsed, collapse] = useState(false)
  const [drawer, show] = useState(false)
  const [panel, open] = useState<Panel | null>(null)
  const [query, search] = useState('')
  const [deleting, remove] = useState('')
  const [config, configure] = useState<Config>(() => read('config', defaults))
  const [history, store] = useState<Session[]>(() => read('history', []))
  const [resume] = useState(() => recover(history))
  const [id, select] = useState(resume.id ?? '')
  const [raw, write] = useState(resume.raw ?? '')
  const [mode, setMode] = useState<Mode>(resume.mode ?? 'standard')
  const [target, setTarget] = useState<Target>(resume.target ?? 'Universal')
  const [input, change] = useState(resume.input ?? responseInput())
  const [correction, revise] = useState<Correction | null>(resume.correction ?? null)
  const [tabError, tabFailed] = useState(false)
  const [pending, loading] = useState<'analysis' | 'evaluation' | null>(null)
  const [editing, edit] = useState<string | null>(resume.editing ?? null)
  const [pair, choosePair] = useState<Pair>([0, 1])
  const [step, progress] = useState<EvaluationStep>(1)
  const [returnToReview, setReturnToReview] = useState<'value' | 'evaluate' | null>(null)
  const [valueIndex, pickValue] = useState(0)
  const [copied, copy] = useState(false)
  const [error, warn] = useState('')
  const [full, storageError] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const t = translator(lang)
  const s = history.find((item) => item.id === id)
  const current = s?.versions.at(-1)
  const recommendation = useMemo(() => s && plan(s, s.analysis.questions), [s])
  const next =
    recommendation?.next ??
    (s?.extraQuestion === recommendation?.extra?.id ? recommendation?.extra : undefined)
  const previous = correction ? s?.answers[correction.index] : undefined
  const q = previous?.question ?? (s?.finished ? undefined : next)
  const version = s?.versions.length ?? 0
  useEffect(() => {
    tabFailed(
      !remember({ id, version, raw, mode, target, editing, input, correction, questionId: next?.id }),
    )
  }, [id, version, raw, mode, target, editing, input, correction, next?.id])
  const online = config.provider !== 'offline'
  const model = online ? config.model : t('Offline mode', '离线模式')
  const busy = !!pending
  const title = {
    value: t('Question value', '问题价值'),
    intent: t('Intent map', '需求意图'),
    settings: t('Model settings', '模型设置'),
    history: t('History', '历史记录'),
    examples: t('Examples', '示例库'),
    help: t('Help & shortcuts', '帮助与快捷键'),
    compare: t('Compare versions', '版本对比'),
    evaluate: t('Evaluate outputs', '输出评测'),
    delete: t('Delete prompt?', '删除记录？'),
  }
  useEffect(() => {
    document.documentElement.lang = lang
    persist('lang', lang)
  }, [lang])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    persist('dark', dark)
  }, [dark])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !panel &&
        !busy &&
        editing === null &&
        !correction
      ) {
        e.preventDefault()
        home()
      }
      if (e.key === 'Escape') show(false)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })
  function stop() {
    controller.current?.abort()
    controller.current = null
    loading(null)
  }
  function close() {
    if (pending === 'evaluation' || panel === 'intent') stop()
    setReturnToReview(null)
    open(null)
    warn('')
    search('')
  }
  function modal(name: Panel) {
    open(name)
    show(false)
    warn('')
  }
  function navigate(next = '') {
    stop()
    close()
    select(next)
    change(responseInput())
    revise(null)
    write('')
    show(false)
    edit(null)
    copy(false)
    document.querySelector('main')?.scrollTo(0, 0)
  }
  function home(text = '') {
    navigate()
    write(text)
    requestAnimationFrame(() => document.getElementById('prompt')?.focus())
  }
  function saveAll(list: Session[]) {
    storageError(!persist('history', list))
    store(list)
  }
  function save(item: Session) {
    saveAll([item, ...history.filter((v) => v.id !== item.id)].slice(0, 50))
    select(item.id)
    copy(false)
  }
  async function request(
    kind: NonNullable<typeof pending>,
    job: (signal: AbortSignal) => Promise<() => void>,
  ) {
    if (controller.current) return
    if (config.provider === 'openai' && !config.key) {
      modal('settings')
      warn(t('Re-enter your API key after reloading.', '刷新后请重新输入 API 密钥。'))
      return
    }
    const ctrl = new AbortController()
    controller.current = ctrl
    loading(kind)
    warn('')
    try {
      const commit = await job(ctrl.signal)
      if (!ctrl.signal.aborted) commit()
    } catch (err) {
      if (!ctrl.signal.aborted) warn((err as Error).message)
    } finally {
      if (controller.current === ctrl) {
        controller.current = null
        loading(null)
      }
    }
  }
  function refine(skip = false, decisions?: Decision[]) {
    if (s ? !q && !decisions : !raw.trim()) return
    const form = skip ? responseInput() : (correction?.input ?? input)
    const brief: Brief =
      decisions && s
        ? { raw: s.raw, lang: s.lang, mode: s.mode, answers: s.answers, decisions }
        : s && q
          ? answerAt(s, correction?.index ?? s.answers.length, {
              question: q,
              estimate: previous ? previous.estimate : recommendation?.candidates[0]?.estimate,
              value: responseText(form, s.lang),
              input: form,
            })
          : { raw: raw.trim(), lang: detectLanguage(raw, lang), mode, answers: [] }
    const selected = current?.target ?? target
    void request('analysis', async (signal) => {
      const { analysis, tokens } = online
        ? await analyze(config, brief, signal)
        : { analysis: offline(brief), tokens: 0 }
      const total = s?.tokens === null || tokens === null ? null : (s?.tokens ?? 0) + tokens
      const item = append(
        {
          ...brief,
          id: s?.id ?? crypto.getRandomValues(new Uint32Array(4)).join('-'),
          updated: Date.now(),
          versions: s?.versions ?? [],
          reports: s?.reports,
          analysis,
          cost: s
            ? decisions
              ? { ...interactionCost(s), intentUpdates: (s.cost?.intentUpdates ?? 0) + 1 }
              : interactionCost(s, brief.answers.at(-1)?.value, !!correction)
            : undefined,
          calls: (s?.calls ?? 0) + Number(online),
          tokens: total,
          engine: online ? model : '',
          finished: !!(decisions && s?.finished && next) || !nextQuestion(brief, analysis.questions),
        },
        { text: renderPrompt(brief, analysis, selected), target: selected },
      )
      return () => {
        save(item)
        if (decisions) open(null)
        revise(null)
        if (!decisions || nextQuestion(brief, analysis.questions)?.id !== q?.id) change(responseInput())
        write('')
        document.querySelector('main')?.scrollTo(0, 0)
      }
    })
  }
  function showReview(selected: Pair) {
    choosePair(selected)
    modal('evaluate')
  }
  function run(index?: number) {
    if (!s) return
    if (!online || (config.provider === 'openai' && !config.key)) {
      setReturnToReview(index === undefined ? 'evaluate' : 'value')
      modal('settings')
      if (online) warn(t('Re-enter your API key after reloading.', '刷新后请重新输入 API 密钥。'))
      return
    }
    const probe = index === undefined ? null : buildProbe(s, index)
    const first = probe?.baseline ?? promptAt(s, pair[0])
    const second = probe?.full ?? promptAt(s, pair[1])
    if (first === second) return
    void request('evaluation', async (signal) => {
      const result = await evaluate(config, s, second, signal, lang, {
        baseline: first,
        onStep: progress,
      })
      return () =>
        save(
          index === undefined
            ? recordReport(s, pair, result)
            : { ...s, impacts: { ...s.impacts, [index]: { created: Date.now(), result } } },
        )
    })
  }
  async function clipboard(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      copy(true)
      setTimeout(() => copy(false), 1800)
    } catch {
      warn(
        t(
          'Clipboard unavailable. Select the prompt and copy manually.',
          '无法访问剪贴板，请手动选中提示词并复制。',
        ),
      )
    }
  }
  const results =
    panel === 'history'
      ? history.filter((item) =>
          [
            item.raw,
            item.analysis.type,
            ...item.answers.map((a) => a.value),
            item.versions.at(-1)?.text ?? '',
          ].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())),
        )
      : []
  const alert = error && (
    <div className="error" role="alert">
      {error}
      <button className="icon" onClick={() => warn('')}>
        <X />
      </button>
    </div>
  )
  const blocked = busy || editing !== null || !!correction
  const newLabel = t('New prompt', '新建提示词')
  const toggle = t('Toggle sidebar', '切换侧边栏')
  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (drawer ? ' drawer' : '')}>
      {drawer && <button aria-label={toggle} className="scrim" onClick={() => show(false)} />}
      <aside>
        <div className="brand">
          <img src="/mark.svg" alt="" />
          AskFirst
          <button
            className="icon"
            aria-label={toggle}
            onClick={() => (matchMedia('(max-width: 760px)').matches ? show(false) : collapse(true))}
          >
            <PanelLeft />
          </button>
        </div>
        <nav>
          <button
            className="primary new"
            disabled={blocked}
            aria-label={newLabel}
            onClick={() => home()}
          >
            <Plus />
            {newLabel}
            <kbd>Ctrl K</kbd>
          </button>
          <button disabled={blocked} onClick={() => modal('history')}>
            <History />
            {title.history}
          </button>
          <button disabled={blocked} onClick={() => modal('examples')}>
            <LayoutGrid />
            {title.examples}
          </button>
        </nav>
        <section className="recents">
          <h4>{t('Recent', '最近使用')}</h4>
          {!history.length && <small>{t('No prompts yet', '暂无记录')}</small>}
          {history.slice(0, 12).map((item) => (
            <button
              className={item === s ? 'active' : ''}
              disabled={blocked}
              key={item.id}
              onClick={() => navigate(item.id)}
            >
              <MessageSquare />
              <span>{item.raw}</span>
            </button>
          ))}
        </section>
        <nav className="bottom">
          <button disabled={busy} onClick={() => modal('settings')}>
            <Settings2 />
            {t('Settings', '设置')}
          </button>
          <button onClick={() => modal('help')} disabled={busy}>
            <CircleHelp />
            {title.help}
          </button>
        </nav>
      </aside>
      <main>
        <header>
          <button className="icon mobile" aria-label={toggle} onClick={() => show(true)}>
            <Menu />
          </button>
          {collapsed && (
            <button className="icon desktop" aria-label={toggle} onClick={() => collapse(false)}>
              <PanelLeft />
            </button>
          )}
          <button
            className="engine"
            disabled={busy}
            title={title.settings}
            onClick={() => modal('settings')}
          >
            <Cpu />
            <span>{model}</span>
            <ChevronDown className="sm" />
          </button>
          <div className="spacer" />
          <button
            title={t('Switch to Chinese', '切换为英文')}
            onClick={() => language(lang === 'en' ? 'zh' : 'en')}
          >
            <Languages />
            {lang === 'en' ? 'EN' : '中文'}
          </button>
          <i className="divider" />
          <button
            className="icon"
            aria-label={t('Toggle theme', '切换主题')}
            onClick={() => theme(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        {tabError && (
          <p role="alert">
            {t(
              'This tab cannot save unfinished work for reload.',
              '当前标签页无法在刷新时恢复未提交的内容。',
            )}
          </p>
        )}
        {full && (
          <p role="alert">
            {t(
              'Storage unavailable or full. Changes are only in memory. Delete old history to retry.',
              '存储不可用或已满，更改仅保留在内存中。请删除旧记录后重试。',
            )}
          </p>
        )}
        {!panel && alert}
        {!s && (
          <>
            <Home
              {...{ lang, raw, mode, setMode, target, setTarget, busy, stop }}
              setRaw={write}
              start={() => refine()}
            />
            <footer>
              <ShieldCheck />
              {online
                ? t(
                    'History stays in this browser. Requests go to your selected provider.',
                    '历史记录保存在浏览器中，请求发送至所选服务商。',
                  )
                : t(
                    'Offline mode · Your prompts stay on this device',
                    '离线模式 · 提示词仅保存在此设备上',
                  )}
            </footer>
          </>
        )}
        {s && current && recommendation && (
          <div className="workspace">
            <button
              className="back"
              disabled={blocked}
              onClick={() => {
                setTarget(current.target)
                setMode(s.mode)
                home(s.raw)
              }}
            >
              <ArrowLeft />
              {t('Edit original', '修改原始需求')}
            </button>
            <div className="workgrid">
              <section>
                <IntentSummary s={s} lang={lang} disabled={blocked} open={() => modal('intent')} />
                {!!s.answers.length && !correction && (
                  <div className="brief answerTools">
                    {s.answers.some((_, i) => canProbe(s, i)) && (
                      <button
                        className="valueButton"
                        disabled={blocked}
                        onClick={() => {
                          pickValue(s.answers.findIndex((_, i) => canProbe(s, i)))
                          modal('value')
                        }}
                      >
                        <FlaskConical />
                        {t('Question value', '问题价值')}
                      </button>
                    )}
                    <details className="answers">
                      <summary>
                        <ChevronRight />
                        {t('Review answers', '查看与修改回答')} ({s.answers.length})
                      </summary>
                      {s.answers.map(({ question, value }, i) => (
                        <button
                          className="answer"
                          key={i}
                          disabled={blocked}
                          aria-label={t('Edit answer ', '修改回答 ') + (i + 1)}
                          onClick={() => {
                            revise({ index: i, input: responseInput(s.answers[i]) })
                            warn('')
                          }}
                        >
                          <span>
                            {question.text}
                            <small>{value || t('Skipped', '已跳过')}</small>
                          </span>
                          <Pencil />
                        </button>
                      ))}
                    </details>
                  </div>
                )}
                {q ? (
                  <>
                    <Ask
                      key={s.id + q.id}
                      {...{
                        q,
                        lang,
                        busy: busy || editing !== null,
                        mode: s.mode,
                        count: correction?.index ?? s.answers.length,
                      }}
                      answerLang={s.lang}
                      input={correction?.input ?? input}
                      change={(nextInput) =>
                        correction ? revise({ ...correction, input: nextInput }) : change(nextInput)
                      }
                      previous={previous?.value}
                      cancel={() => {
                        revise(null)
                        warn('')
                      }}
                      explanation={!correction && <WhyQuestion {...{ recommendation, lang, q }} />}
                      submit={refine}
                    />
                    {pending === 'analysis' ? (
                      <button onClick={stop}>
                        <LoaderCircle className="spin" />
                        {t('Updating… Cancel', '正在更新… 取消')}
                      </button>
                    ) : (
                      !correction && (
                        <button
                          className="finish"
                          disabled={blocked}
                          onClick={() => save({ ...s, finished: true })}
                        >
                          {t('Finish with current prompt', '使用当前提示词结束')}
                          <ArrowUpRight />
                        </button>
                      )
                    )}
                  </>
                ) : (
                  <div>
                    <StopReason {...{ s, lang, recommendation }} />
                    {!next && recommendation?.extra && (
                      <button
                        className="outline resume"
                        disabled={blocked}
                        onClick={() =>
                          save({ ...s, finished: false, extraQuestion: recommendation.extra?.id })
                        }
                      >
                        {t('Ask one more', '再问一个')}
                        <ArrowUpRight />
                      </button>
                    )}
                    {next && (
                      <button
                        className="outline resume"
                        disabled={blocked}
                        onClick={() => save({ ...s, finished: false })}
                      >
                        {t('Resume questions', '继续澄清')}
                        <ArrowUpRight />
                      </button>
                    )}
                  </div>
                )}
              </section>
              <section className="draft">
                <div className="row between">
                  <h3>
                    {t('Optimized prompt', '优化后的提示词')} <small>V{s.versions.length}</small>
                  </h3>
                  <TargetSelect
                    lang={lang}
                    disabled={blocked}
                    value={current.target}
                    change={(v) => {
                      if (v !== current.target)
                        save(append(s, { target: v, text: renderPrompt(s, s.analysis, v) }))
                    }}
                  />
                </div>
                <small>
                  {s.engine || t('Local rules', '本地规则')} ·{' '}
                  {t(
                    'Changing target or answering creates a new draft.',
                    '切换目标或回答问题会生成新草稿。',
                  )}
                </small>
                {editing !== null ? (
                  <textarea
                    className="editor"
                    autoFocus
                    value={editing}
                    onChange={(e) => edit(e.target.value)}
                  />
                ) : (
                  <pre>{current.text}</pre>
                )}
                <div className="actions row">
                  {editing !== null ? (
                    <>
                      <button onClick={() => edit(null)}>{t('Cancel', '取消')}</button>
                      <button
                        className="primary"
                        disabled={!editing.trim()}
                        onClick={() => {
                          if (editing !== current.text)
                            save(append(s, { target: current.target, text: editing, edited: true }))
                          edit(null)
                        }}
                      >
                        <Check />
                        {t('Save version', '保存版本')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button disabled={blocked} onClick={() => modal('compare')}>
                        <GitCompare />
                        {t('Compare', '对比')}
                      </button>
                      <button disabled={blocked} onClick={() => showReview([0, s.versions.length])}>
                        <FlaskConical />
                        {t('Evaluate', '评测')}
                      </button>
                      <button disabled={blocked} onClick={() => edit(current.text)}>
                        <Pencil />
                        {t('Edit', '编辑')}
                      </button>
                      <button className="primary" onClick={() => clipboard(current.text)}>
                        {copied ? <Check /> : <Copy />}
                        {copied ? t('Copied', '已复制') : t('Copy', '复制')}
                      </button>
                    </>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
      {panel && (
        <Modal
          key={panel}
          title={title[panel]}
          close={close}
          wide={panel === 'value' || panel === 'compare' || panel === 'evaluate'}
        >
          {alert}
          {panel === 'intent' && s && (
            <IntentPanel {...{ s, lang, busy, stop, online }} apply={(items) => refine(false, items)} />
          )}
          {panel === 'settings' && (
            <Settings
              lang={lang}
              config={config}
              save={(c) => {
                configure(c)
                persist('config', { ...c, key: '' })
                close()
                if (returnToReview) modal(returnToReview)
              }}
            />
          )}
          {panel === 'examples' &&
            examples(lang).map(({ icon: Icon, label, text }) => (
              <button className="item" key={label} onClick={() => home(text)}>
                <Icon />
                <span>
                  {label}
                  <small>{text}</small>
                </span>
              </button>
            ))}
          {panel === 'help' && (
            <>
              <p>
                {t(
                  'Start with a task. Choose Quick, Standard or Deep for up to 1, 3 or 6 questions. Skip unknowns or finish early.',
                  '输入任务，快速、标准和深度模式最多分别提问 1、3、6 次，可跳过问题或提前结束。',
                )}
              </p>
              <p>
                {t(
                  'The top-left selector sets the engine. The selector inside the prompt box changes the output style for a target model.',
                  '左上角选择实际工作模型，输入框中的目标模型用于调整提示词结构。',
                )}
              </p>
              <p>
                {t(
                  'History keeps the last 50 sessions in this browser. Avoid sensitive data on shared devices.',
                  '浏览器保留最近 50 条历史记录。请勿在共享设备上输入敏感信息。',
                )}
              </p>
              <div className="row between">
                {newLabel}
                <kbd>Ctrl / ⌘ K</kbd>
              </div>
              <div className="row between">
                {t('Optimize', '优化')}
                <kbd>Ctrl / ⌘ Enter</kbd>
              </div>
            </>
          )}
          {panel === 'history' && (
            <>
              <label className="row">
                <Search />
                <input
                  placeholder={t('Search prompts and answers…', '搜索提示词与回答…')}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              {!results.length && <p>{t('No prompts found.', '没有找到提示词。')}</p>}
              {results.map((item) => (
                <div className="row" key={item.id}>
                  <button className="item" onClick={() => navigate(item.id)}>
                    <span>
                      {item.raw.slice(0, 100)}
                      <small>
                        {new Date(item.updated).toLocaleString(lang)} · V{item.versions.length} ·{' '}
                        {item.finished ? t('Ready', '已完成') : t('In progress', '进行中')}
                      </small>
                    </span>
                  </button>
                  <button
                    className="icon"
                    aria-label={title.delete}
                    onClick={() => {
                      remove(item.id)
                      modal('delete')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </>
          )}
          {panel === 'delete' && (
            <>
              <p>
                {t(
                  'All versions and results for this prompt will be removed.',
                  '该提示词的所有版本和评测结果将被删除。',
                )}
              </p>
              <div className="row between">
                <button onClick={close}>{t('Cancel', '取消')}</button>
                <button
                  className="primary"
                  onClick={() => {
                    saveAll(history.filter((item) => item.id !== deleting))
                    if (id === deleting) home()
                    else close()
                  }}
                >
                  {t('Delete', '删除')}
                </button>
              </div>
            </>
          )}
          {panel === 'compare' && s && (
            <Compare
              evaluate={showReview}
              s={s}
              lang={lang}
              restore={(v) => {
                save(append(s, { ...v, edited: true, evaluation: undefined }))
                close()
              }}
            />
          )}
          {panel === 'value' && s && (
            <ValuePanel
              {...{ s, lang, busy, stop, step }}
              model={online ? model : ''}
              index={valueIndex}
              pick={(i) => {
                pickValue(i)
                warn('')
              }}
              run={() => run(valueIndex)}
            />
          )}
          {(panel === 'evaluate' || panel === 'value') && full && (
            <div className="notice" role="alert">
              {t(
                'Browser storage unavailable. Export new results before reloading.',
                '浏览器存储不可用，刷新前请导出新报告。',
              )}
            </div>
          )}
          {panel === 'evaluate' && s && (
            <Review
              key={s.reports?.[0]?.snapshot?.created ?? 0}
              {...{ s, lang, busy, stop, step, pair }}
              run={() => run()}
              change={(p) => {
                choosePair(p)
                warn('')
              }}
              model={online ? model : ''}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
