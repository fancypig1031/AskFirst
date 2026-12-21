import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef } from 'react'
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
  CheckCheck,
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
import { analyze, evaluate, defaults, type Config } from './models'
import { append, read, persist, type Session } from './session'
import { Home, Settings, Ask, Modal, examples, TargetSelect } from './ui'
import { Compare, Review } from './Review'
import '@fontsource-variable/inter'
import './style.css'

type Panel = 'history' | 'examples' | 'help' | 'settings' | 'compare' | 'evaluate' | 'delete'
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
  const [id, select] = useState('')
  const [raw, write] = useState('')
  const [mode, setMode] = useState<Mode>('standard')
  const [target, setTarget] = useState<Target>('Universal')
  const [pending, loading] = useState<'analysis' | 'evaluation' | null>(null)
  const [editing, edit] = useState<string | null>(null)
  const [copied, copy] = useState(false)
  const [error, warn] = useState('')
  const [full, storageError] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const t = translator(lang)
  const s = history.find((item) => item.id === id)
  const current = s?.versions.at(-1)
  const q = s && !s.finished ? nextQuestion(s, s.analysis.questions) : undefined
  const online = config.provider !== 'offline'
  const model = online ? config.model : t('Offline mode', '离线模式')
  const busy = !!pending
  const title = {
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
        editing === null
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
    if (pending === 'evaluation') stop()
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
  function refine(value?: string) {
    if (!raw.trim() && !s) return
    const brief: Brief =
      s && q
        ? {
            raw: s.raw,
            lang: s.lang,
            mode: s.mode,
            answers: [...s.answers, { question: q, value: value ?? '' }],
          }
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
          analysis,
          calls: (s?.calls ?? 0) + Number(online),
          tokens: total,
          engine: online ? model : '',
          finished: !nextQuestion(brief, analysis.questions),
        },
        { text: renderPrompt(brief, analysis, selected), target: selected },
      )
      return () => {
        save(item)
        write('')
      }
    })
  }
  function run() {
    if (!s || !current) return
    if (!online) {
      modal('settings')
      return
    }
    void request('evaluation', async (signal) => {
      const result = await evaluate(config, s, current.text, signal, lang)
      return () =>
        save({ ...s, versions: [...s.versions.slice(0, -1), { ...current, evaluation: result }] })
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
  const alert = error && (
    <div className="error" role="alert">
      {error}
      <button className="icon" onClick={() => warn('')}>
        <X />
      </button>
    </div>
  )
  const blocked = busy || editing !== null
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
        {s && current && (
          <div className="workspace">
            <button className="back" disabled={blocked} onClick={() => home(s.raw)}>
              <ArrowLeft />
              {t('Edit original', '修改原始需求')}
            </button>
            <div className="workgrid">
              <section>
                <details className="brief">
                  <summary>
                    <ChevronRight />
                    {s.analysis.type} · {t('Task analysis', '任务分析')}
                  </summary>
                  <b>{t('Goal', '目标')}</b>
                  <p>{s.analysis.goal}</p>
                  {!!s.analysis.constraints.length && (
                    <>
                      <b>{t('Constraints', '约束')}</b>
                      <p>{s.analysis.constraints.join(' · ')}</p>
                    </>
                  )}
                  <b>{t('Original', '原始需求')}</b>
                  <p>{s.raw}</p>
                  {s.answers.map(({ question, value }, i) => (
                    <div key={i}>
                      <b>{question.text}</b>
                      <p>{value || t('Skipped', '跳过')}</p>
                    </div>
                  ))}
                </details>
                {q ? (
                  <>
                    <Ask
                      key={s.id + q.id}
                      {...{ q, lang, busy: blocked, mode: s.mode, count: s.answers.length }}
                      submit={refine}
                    />
                    {pending === 'analysis' ? (
                      <button onClick={stop}>
                        <LoaderCircle className="spin" />
                        {t('Updating… Cancel', '正在更新… 取消')}
                      </button>
                    ) : (
                      <button
                        className="finish"
                        disabled={blocked}
                        onClick={() => save({ ...s, finished: true })}
                      >
                        {t('Finish with current prompt', '使用当前提示词结束')}
                        <ArrowUpRight />
                      </button>
                    )}
                  </>
                ) : (
                  <div className="done">
                    <CheckCheck />
                    <h2>{t('Your prompt is ready', '提示词已生成')}</h2>
                    <p>
                      {t(
                        'Review the draft, compare versions or test both prompts with a model.',
                        '可编辑成品、对比版本，或用模型评测优化前后的输出。',
                      )}
                    </p>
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
                      <button disabled={busy} onClick={() => modal('compare')}>
                        <GitCompare />
                        {t('Compare', '对比')}
                      </button>
                      <button disabled={busy} onClick={() => modal('evaluate')}>
                        <FlaskConical />
                        {t('Evaluate', '评测')}
                      </button>
                      <button disabled={busy} onClick={() => edit(current.text)}>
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
          wide={panel === 'compare' || panel === 'evaluate'}
        >
          {alert}
          {panel === 'settings' && (
            <Settings
              lang={lang}
              config={config}
              save={(c) => {
                configure(c)
                persist('config', { ...c, key: '' })
                close()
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
                  placeholder={t('Search prompts…', '搜索提示词…')}
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              {!history.some((item) => item.raw.toLowerCase().includes(query.toLowerCase())) && (
                <p>{t('No prompts found.', '没有找到提示词。')}</p>
              )}
              {history
                .filter((item) => item.raw.toLowerCase().includes(query.toLowerCase()))
                .map((item) => (
                  <div className="row" key={item.id}>
                    <button className="item" onClick={() => navigate(item.id)}>
                      <span>
                        {item.raw.slice(0, 100)}
                        <small>
                          {new Date(item.updated).toLocaleString(lang)} · V{item.versions.length}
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
              s={s}
              lang={lang}
              restore={(v) => {
                save(append(s, { ...v, edited: true, evaluation: undefined }))
                close()
              }}
            />
          )}
          {panel === 'evaluate' && s && (
            <Review s={s} lang={lang} model={online ? model : ''} busy={busy} run={run} stop={stop} />
          )}
        </Modal>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
