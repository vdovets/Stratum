/** E6.7/E6.8: quick bookmarks, left timeline and resume context; localStorage only, no network. */
window.__ModuleLoader__.load({
  id: '@stratum/spiral-bookmarks',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    const SLOT = 'conversation.session.header.actions'
    const ID = 'stratum-spiral-bookmarks'
    const ORDER = 50
    const PANEL_ID = 'stratum-spiral-bookmarks-panel'
    const PREFIX = 'stratum-bookmarks:v1:'
    const KEY = (sessionId) => `${PREFIX}${sessionId || 'local'}`
    const LAST = (sessionId) => `stratum-bookmarks-last:v1:${sessionId || 'local'}`
    const AUTO = (sessionId) => `stratum-bookmarks-auto:v1:${sessionId || 'local'}`
    const TYPES = [['checkpoint', '📍'], ['question', '❓'], ['decision', '✅'], ['error', '⚠️']]
    const ICON = Object.fromEntries(TYPES)
    const PLAN_ICON = { pending: '○', in_progress: '◐', completed: '✓' }
    const MESSAGE_SELECTOR = '[data-chat-flow-key]:is([data-chat-flow-kind="user"], [data-chat-flow-kind="steering"], [data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"])), [data-message-id]'
    const S = {
      trigger: { display: 'inline-flex', alignItems: 'center', minHeight: '28px', padding: '3px 6px', border: 0, background: 'transparent', color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' },
      rail: { position: 'fixed', left: '8px', top: '120px', bottom: '20px', width: '24px', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', zIndex: 80 },
      mark: { width: '22px', height: '22px', flex: '0 0 22px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '50%', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'inherit', cursor: 'pointer', fontSize: '11px', padding: 0 },
      panel: { position: 'fixed', top: '56px', right: '16px', zIndex: 120, width: 'min(380px, calc(100vw - 24px))', maxHeight: 'min(72vh, 640px)', overflow: 'auto', display: 'grid', gap: '8px', padding: '12px', borderRadius: 'var(--dsw-radius-md)', border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'var(--dsw-alias-label-primary)', fontSize: '12.5px', lineHeight: '18px' },
      row: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
      input: { width: '100%', boxSizing: 'border-box', minHeight: '30px', padding: '5px 7px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 'var(--dsw-radius-sm)', background: 'transparent', color: 'inherit', font: 'inherit' },
      item: { borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '7px', display: 'grid', gap: '4px' },
      small: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      ctx: { display: 'grid', gap: '2px', padding: '6px 8px', borderLeft: '2px solid var(--dsw-alias-border-l1)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
    }
    function redact(value) {
      return String(value || '')
        .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private-key]')
        .replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]')
        .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[redacted]')
        .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
        .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
        .replace(/\bsk-[A-Za-z0-9_.-]{8,}\b/g, '[redacted]')
        .replace(/\b(?:xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,})\b/g, '[redacted]')
        .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]')
        .replace(/(["']?(?:token|password|passwd|api[_-]?key|secret)["']?\s*[:=]\s*["']?)([^"'\s,;}]+)/gi, '$1[redacted]')
        .replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/g, 'Basic [redacted]')
        .replace(/:\/\/[^/\s:@]+:[^@\s]+@/g, '://[redacted]@')
        .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    }
    function clean(value, max) { return redact(value).trim().slice(0, max) }
    function cleanFiles(value) {
      const seen = new Set()
      const out = []
      for (const part of String(value || '').split(/[\n,;]+/)) {
        const file = clean(part, 160)
        if (!file || seen.has(file)) continue
        seen.add(file)
        out.push(file)
        if (out.length >= 20) break
      }
      return out
    }
    function cleanPlan(todos) {
      if (!Array.isArray(todos)) return []
      const out = []
      for (const item of todos.slice(0, 20)) {
        const content = clean(item && item.content, 160)
        if (!content) continue
        const status = ['pending', 'in_progress', 'completed'].includes(item && item.status) ? item.status : 'pending'
        out.push({ content, status })
      }
      return out
    }
    function normalizeContext(value) {
      const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
      const files = []
      if (Array.isArray(v.files)) {
        const seen = new Set()
        for (const item of v.files.slice(0, 20)) {
          const file = clean(item, 160)
          if (!file || seen.has(file)) continue
          seen.add(file)
          files.push(file)
        }
      }
      return {
        goal: typeof v.goal === 'string' ? clean(v.goal, 200) : '',
        plan: cleanPlan(v.plan),
        files,
        quote: typeof v.quote === 'string' ? clean(v.quote, 400) : '',
      }
    }
    function emptyContext() { return { goal: '', plan: [], files: [], quote: '' } }
    function isLast(v) { return v && typeof v === 'object' && typeof v.messageId === 'string' && typeof v.label === 'string' && typeof v.offset === 'number' && Number.isFinite(v.offset) }
    function isBookmark(v) {
      return v && typeof v === 'object' && typeof v.id === 'string' && typeof v.label === 'string' &&
        typeof v.type === 'string' && TYPES.some(([t]) => t === v.type) && typeof v.createdAt === 'string' &&
        !Number.isNaN(new Date(v.createdAt).getTime()) && typeof v.messageId === 'string' &&
        typeof v.offset === 'number' && Number.isFinite(v.offset)
    }
    function readBookmarks(sessionId) {
      try {
        const raw = window.localStorage.getItem(KEY(sessionId))
        if (!raw) return { bookmarks: [], error: '' }
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return { bookmarks: [], error: 'Повреждённые закладки; не перезаписываю.' }
        const valid = parsed.filter((v) => isBookmark(v) && v.sessionId === sessionId)
        if (valid.length !== parsed.length) return { bookmarks: valid.map((b) => ({ ...b, context: normalizeContext(b.context) })), error: 'Некоторые закладки повреждены; не перезаписываю.' }
        return { bookmarks: valid.map((b) => ({ ...b, context: normalizeContext(b.context) })), error: '' }
      } catch { return { bookmarks: [], error: 'Повреждённые закладки; не перезаписываю.' } }
    }
    function selectionText() {
      try {
        const sel = window.getSelection && window.getSelection()
        return sel ? String(sel.toString() || '').trim() : ''
      } catch { return '' }
    }
    function messageOf(el) {
      try { return el && el.closest ? el.closest(MESSAGE_SELECTOR) : null } catch { return null }
    }
    function messageKeyOf(el) {
      try {
        if (!el) return ''
        return el.getAttribute('data-chat-flow-key') || el.getAttribute('data-chat-node-key') || el.getAttribute('data-message-id') || ''
      } catch { return '' }
    }
    function messageElements() {
      try { return Array.from(document.querySelectorAll(MESSAGE_SELECTOR)) } catch { return [] }
    }
    function findMessage(key) {
      if (!key) return null
      for (const el of messageElements()) if (messageKeyOf(el) === key) return el
      return null
    }
    function messageQuote(el) {
      try {
        if (!el) return ''
        const clone = el.cloneNode(true)
        for (const node of clone.querySelectorAll('button, [aria-hidden="true"], script, style')) node.remove()
        return clone.textContent || ''
      } catch { return el ? String(el.textContent || '') : '' }
    }
    function messageAtCenter() {
      try {
        const all = messageElements()
        const mid = window.innerHeight / 2
        let best = null
        for (const node of all) {
          const r = node.getBoundingClientRect()
          if (r.top <= mid && r.bottom >= mid) return messageKeyOf(node)
          if (!best || Math.abs(r.top - mid) < Math.abs(best.getBoundingClientRect().top - mid)) best = node
        }
        return best ? messageKeyOf(best) : ''
      } catch { return '' }
    }
    function currentMessage() {
      try {
        const sel = window.getSelection && window.getSelection()
        const node = sel && sel.anchorNode
        const el = messageOf(node && (node.nodeType === 1 ? node : node.parentElement))
        if (el) return messageKeyOf(el)
      } catch {}
      return messageAtCenter()
    }
    function lastMessageElement() {
      try {
        const all = messageElements()
        const assistants = all.filter((el) => {
          const kind = el.getAttribute('data-chat-flow-kind')
          return kind === 'assistant-step' || kind === 'assistant'
        })
        return assistants.length ? assistants[assistants.length - 1] : (all.length ? all[all.length - 1] : null)
      } catch { return null }
    }
    function selectRunning(snapshot) { return Boolean(snapshot && snapshot.running) }
    function visitPayload({ messageId, offset, goal, todos, now = new Date().toISOString() }) {
      return {
        bookmarkId: '', messageId: String(messageId || ''), label: 'Последний визит',
        offset: Number(offset) || 0,
        context: { goal: clean(goal && goal.goal ? goal.goal.objective : '', 200), plan: cleanPlan(todos), files: [], quote: '' },
        at: now,
      }
    }
    function openSessionWith(ctx, id) {
      const uiWorkspace = ctx && typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null
      if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
        try { uiWorkspace.openSession(id); return true } catch { return false }
      }
      return false
    }
    let openSessionRef = () => false
    function BookmarkAction(props) {
      const sessionId = String(props.sessionId || '')
      const [open, setOpen] = useState(false)
      const [bookmarks, setBookmarks] = useState([])
      const [label, setLabel] = useState('')
      const [type, setType] = useState('checkpoint')
      const [files, setFiles] = useState('')
      const [quote, setQuote] = useState('')
      const [error, setError] = useState('')
      const [query, setQuery] = useState('')
      const [typeFilter, setTypeFilter] = useState('all')
      const [last, setLast] = useState(null)
      const [view, setView] = useState('bookmarks')
      const [sessions, setSessions] = useState([])
      const [auto, setAuto] = useState(false)
      const goalProjection = typeof props.useProjection === 'function' ? props.useProjection('goal') : null
      const todoProjection = typeof props.useProjection === 'function' ? props.useProjection('todos') : null
      const autoRunning = typeof props.useSession === 'function' ? props.useSession(selectRunning) : undefined
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const buttonRef = useRef(null)
      const prevRunning = useRef(false)
      const projRef = useRef({ goal: null, todos: null })
      projRef.current = { goal: goalProjection, todos: todoProjection }
      const loadSessions = () => {
        try {
          const list = []
          for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i)
            if (!k || !k.startsWith(PREFIX)) continue
            const sid = k.slice(PREFIX.length)
            let n = 0
            try { const arr = JSON.parse(window.localStorage.getItem(k) || '[]'); n = Array.isArray(arr) ? arr.length : 0 } catch {}
            list.push({ id: sid, count: n, current: sid === (sessionId || 'local') })
          }
          setSessions(list.sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || a.id.localeCompare(b.id)))
        } catch { setSessions([]) }
      }
      const load = () => {
        const r = readBookmarks(sessionId)
        setBookmarks(r.bookmarks)
        setError(r.error)
        try { setAuto(window.localStorage.getItem(AUTO(sessionId)) === '1') } catch { setAuto(false) }
        try {
          const raw = window.localStorage.getItem(LAST(sessionId))
          const parsed = raw ? JSON.parse(raw) : null
          setLast(isLast(parsed) ? { ...parsed, context: normalizeContext(parsed.context) } : null)
        } catch { setLast(null) }
      }
      const recordVisit = () => {
        try {
          const raw = window.localStorage.getItem(LAST(sessionId))
          let prev = null
          try { prev = raw ? JSON.parse(raw) : null } catch { prev = null }
          if (prev && isLast(prev) && prev.bookmarkId) return
          const { goal, todos } = projRef.current
          const recent = visitPayload({ messageId: currentMessage() || '', offset: window.scrollY, goal, todos })
          window.localStorage.setItem(LAST(sessionId), JSON.stringify(recent))
          setLast(recent)
        } catch {}
      }
      useEffect(() => { if (open) recordVisit() }, [open, sessionId])
      useEffect(() => { setBookmarks([]); setLabel(''); setFiles(''); setQuote(''); setQuery(''); setTypeFilter('all'); setView('bookmarks'); setSessions([]); setAuto(false); setError(''); setLast(null); prevRunning.current = Boolean(autoRunning); load() }, [sessionId])
      useEffect(() => { if (open) { load(); loadSessions() } }, [open, sessionId, view])
      useEffect(() => {
        const was = prevRunning.current
        prevRunning.current = Boolean(autoRunning)
        if (!auto || !was || autoRunning) return undefined
        let cancelled = false
        const timer = setTimeout(() => {
          if (cancelled) return
          const current = readBookmarks(sessionId)
          if (current.error) { setError(current.error); return }
          if (current.bookmarks.length >= 200) { setError('Лимит: 200 закладок на сессию.'); return }
          const el = lastMessageElement()
          const messageId = messageKeyOf(el)
          if (!messageId || current.bookmarks.some((b) => b.auto === true && b.messageId === messageId)) return
          const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
          const { goal, todos } = projRef.current
          const b = {
            id, sessionId, auto: true,
            label: `Авто-ответ ${current.bookmarks.length + 1}`,
            type: 'checkpoint', messageId,
            offset: window.scrollY || 0,
            createdAt: new Date().toISOString(),
            context: {
              goal: clean(goal && goal.goal ? goal.goal.objective : '', 200),
              plan: cleanPlan(todos),
              files: [],
              quote: clean(messageQuote(el), 400),
            },
          }
          try { const next = [b, ...current.bookmarks]; window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBookmarks(next) } catch { setError('Не удалось сохранить авто-закладку локально.') }
        }, 300)
        return () => { cancelled = true; clearTimeout(timer) }
      }, [autoRunning, auto, sessionId])
      const rememberSelection = () => {
        setQuote(selectionText())
      }
      const add = () => {
        const current = readBookmarks(sessionId)
        if (current.error) { setError(current.error); return }
        const messageId = currentMessage()
        if (!messageId) { setError('Не нашёл сообщение для закладки; выдели текст в сообщении или прокрути к сообщению.'); return }
        if (current.bookmarks.length >= 200) { setError('Лимит: 200 закладок на сессию.'); return }
        const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const b = {
          id, sessionId,
          label: clean(label, 80) || `Закладка ${current.bookmarks.length + 1}`,
          type, messageId,
          offset: window.scrollY || 0,
          createdAt: new Date().toISOString(),
          context: {
            goal: clean(goalProjection && goalProjection.goal ? goalProjection.goal.objective : '', 200),
            plan: cleanPlan(todoProjection),
            files: cleanFiles(files),
            quote: clean(selectionText(), 400),
          },
        }
        try { const next = [b, ...current.bookmarks]; window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBookmarks(next); setLabel(''); setFiles(''); setQuote(''); setError('') } catch { setError('Не удалось сохранить закладку локально.') }
      }
      const jump = (b) => {
        try {
          const id = String(b.messageId || '')
          const el = findMessage(id)
          if (el && el.scrollIntoView) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (el.focus) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }) } }
          else if (typeof b.offset === 'number' && Number.isFinite(b.offset) && typeof window.scrollTo === 'function') window.scrollTo({ top: b.offset, behavior: 'smooth' })
          else { setError('Закладка не найдена: сообщение недоступно.'); return }
          const recent = { bookmarkId: b.id || '', messageId: id, label: b.label || id, offset: b.offset, context: normalizeContext(b.context), at: new Date().toISOString() }
          try { window.localStorage.setItem(LAST(sessionId), JSON.stringify(recent)) } catch {}
          setLast(recent)
        } catch { setError('Не удалось перейти к закладке.') }
      }
      const orderOf = (b) => {
        try { const all = messageElements(); const i = all.findIndex((el) => messageKeyOf(el) === b.messageId); return i < 0 ? Number.MAX_SAFE_INTEGER : i } catch { return Number.MAX_SAFE_INTEGER }
      }
      const step = (dir) => {
        if (!bookmarks.length) return
        const seen = new Set()
        const unique = []
        for (const b of bookmarks) {
          if (!b.messageId || seen.has(b.messageId)) continue
          seen.add(b.messageId)
          unique.push(b)
        }
        const sorted = unique.sort((a, b) => { const oa = orderOf(a); const ob = orderOf(b); return oa === ob ? 0 : (oa < ob ? -1 : 1) })
        if (!sorted.length) return
        const curId = messageAtCenter()
        let curIdx = -1
        try { curIdx = messageElements().findIndex((el) => messageKeyOf(el) === curId) } catch { curIdx = -1 }
        if (curIdx < 0) { jump(dir > 0 ? sorted[0] : sorted[sorted.length - 1]); return }
        const at = sorted.findIndex((b) => orderOf(b) === curIdx)
        const next = at < 0
          ? (dir > 0 ? sorted.find((b) => orderOf(b) > curIdx) : [...sorted].reverse().find((b) => orderOf(b) < curIdx))
          : sorted[at + (dir > 0 ? 1 : -1)]
        if (next) jump(next); else setError(dir > 0 ? 'Это последняя закладка.' : 'Это первая закладка.')
      }
      const remove = (id) => {
        const current = readBookmarks(sessionId)
        if (current.error) { setError(current.error); return }
        const next = current.bookmarks.filter((b) => b.id !== id)
        try {
          window.localStorage.setItem(KEY(sessionId), JSON.stringify(next))
          setBookmarks(next)
          if (last && last.bookmarkId === id) { window.localStorage.removeItem(LAST(sessionId)); setLast(null) }
        } catch { setError('Не удалось удалить закладку.') }
      }
      const rename = (id, value) => {
        const current = readBookmarks(sessionId)
        if (current.error) { setError(current.error); return }
        const next = current.bookmarks.map((b) => b.id === id ? { ...b, label: clean(value, 80) || b.label } : b)
        try { window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBookmarks(next) } catch { setError('Не удалось переименовать.') }
      }
      useEffect(() => {
        if (!open) return undefined
        const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); if (buttonRef.current) buttonRef.current.focus() } }
        document.addEventListener('keydown', onKey)
        if (panelRef.current) panelRef.current.focus()
        return () => document.removeEventListener('keydown', onKey)
      }, [open])
      const toggleAuto = () => {
        const next = !auto
        setAuto(next)
        try { window.localStorage.setItem(AUTO(sessionId), next ? '1' : '0') } catch { setError('Не удалось сохранить настройку авто-закладки.') }
      }
      const resetStore = () => {
        try {
          const current = readBookmarks(sessionId)
          if (current.bookmarks.length) window.localStorage.setItem(KEY(sessionId), JSON.stringify(current.bookmarks))
          else window.localStorage.removeItem(KEY(sessionId))
          window.localStorage.removeItem(LAST(sessionId))
          setBookmarks(current.bookmarks); setLast(null); setError('')
        } catch { setError('Не удалось сбросить локальное хранилище.') }
      }
      const q = query.trim().toLowerCase()
      const filtered = bookmarks.filter((b) => {
        if (typeFilter !== 'all' && b.type !== typeFilter) return false
        if (!q) return true
        const hay = `${b.label} ${b.context.goal} ${b.context.plan.map((p) => p.content).join(' ')} ${b.context.files.join(' ')} ${b.context.quote}`.toLowerCase()
        return hay.includes(q)
      })
      const lastCtx = last && last.context ? last.context : emptyContext()
      return h('span', { ref: rootRef, style: { position: 'relative' } },
        h('button', { ref: buttonRef, type: 'button', style: S.trigger, title: 'Быстрые закладки', 'aria-label': 'Быстрые закладки', 'aria-expanded': open, 'aria-controls': PANEL_ID, onMouseDown: (e) => { e.preventDefault(); rememberSelection() }, onClick: () => { setOpen((v) => !v); setError('') } }, 'Закладки'),
        bookmarks.length ? h('div', { style: S.rail, role: 'navigation', 'aria-label': 'Хроношкала закладок' }, bookmarks.map((b) => h('button', { key: b.id, type: 'button', style: S.mark, title: `${ICON[b.type]} ${b.label}`, 'aria-label': `Перейти к закладке ${b.label}`, onClick: () => jump(b) }, ICON[b.type]))) : null,
        open ? h('div', { ref: panelRef, tabIndex: -1, id: PANEL_ID, style: S.panel, role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Быстрые закладки' },
          h('div', { style: S.row }, h('strong', {}, 'Быстрые закладки'), h('span', { style: S.small }, 'только локально')),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, 'aria-pressed': view === 'bookmarks', onClick: () => setView('bookmarks') }, 'Закладки'), h('button', { type: 'button', style: S.trigger, 'aria-pressed': view === 'sessions', onClick: () => { setView('sessions'); loadSessions() } }, `Сессии (${sessions.length})`)),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, 'aria-pressed': auto, onClick: toggleAuto }, `Авто-закладка после ответа: ${auto ? 'вкл' : 'выкл'}`), h('span', { style: S.small }, auto ? 'одна закладка на новый ответ' : 'по умолчанию выкл')),
          view === 'sessions' ? (sessions.length ? sessions.map((x) => h('div', { key: x.id, style: S.item }, h('div', { style: S.row }, h('strong', {}, x.current ? `${x.id} (эта сессия)` : x.id), h('span', { style: S.small }, `${x.count} закладок`), x.current ? null : h('button', { type: 'button', style: S.trigger, onClick: () => { const open = props.openSession || openSessionRef; if (typeof open === 'function') { const ok = open(x.id); if (ok === false) setError('Не удалось открыть сессию.') } else setError('Открытие сессии недоступно.') } }, 'Открыть')))) : h('div', { style: S.small }, 'Сессий с закладками пока нет.')) : null,
          h('div', { style: S.row }, h('input', { style: S.input, maxLength: 80, placeholder: 'название закладки', 'aria-label': 'Название закладки', value: label, onChange: (e) => setLabel(e.target.value) }), h('select', { style: S.input, 'aria-label': 'Тип закладки', value: type, onChange: (e) => setType(e.target.value) }, TYPES.map(([t, icon]) => h('option', { key: t, value: t }, `${icon} ${t}`)))),
          h('input', { style: S.input, maxLength: 400, placeholder: 'файлы для возврата (через запятую)', 'aria-label': 'Файлы для возврата', value: files, onChange: (e) => setFiles(e.target.value) }),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, onMouseDown: (e) => { e.preventDefault(); rememberSelection() }, onClick: add }, 'Поставить здесь'), h('span', { style: S.small }, quote ? `цитата: ${clean(quote, 60)}` : 'цитата берётся из выделения')),
          view === 'bookmarks' ? h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, onClick: () => step(-1) }, '← Предыдущий'), h('button', { type: 'button', style: S.trigger, onClick: () => step(1) }, 'Следующий →')) : null,
          h('input', { style: S.input, placeholder: 'поиск по названию и контексту', 'aria-label': 'Поиск по закладкам', value: query, onChange: (e) => setQuery(e.target.value) }),
          h('select', { style: S.input, 'aria-label': 'Фильтр по типу', value: typeFilter, onChange: (e) => setTypeFilter(e.target.value) }, h('option', { value: 'all' }, 'все типы'), TYPES.map(([t, icon]) => h('option', { key: t, value: t }, `${icon} ${t}`))),
          last && last.messageId ? h('div', { style: S.item },
            h('button', { type: 'button', style: S.trigger, onClick: () => jump(last) }, `Продолжить отсюда: ${last.label || last.messageId}`),
            h('div', { style: S.small }, 'Контекст возврата (локально)'),
            h('div', { style: S.ctx },
              h('div', {}, `Цель: ${lastCtx.goal || 'нет'}`),
              h('div', {}, `План: ${lastCtx.plan.length ? lastCtx.plan.map((t) => `${PLAN_ICON[t.status] || '○'} ${t.content}`).join(' · ') : 'нет'}`),
              h('div', {}, `Файлы: ${lastCtx.files.length ? lastCtx.files.join(', ') : 'нет'}`),
              h('div', {}, `Цитата: ${lastCtx.quote || 'нет'}`),
            ),
          ) : null,
          error ? h('div', { style: S.small, role: 'alert' }, error) : null,
          error && /поврежд/i.test(error) ? h('button', { type: 'button', style: S.trigger, onClick: resetStore }, 'Сбросить повреждённые закладки') : null,
          filtered.length ? filtered.map((b) => h('div', { key: b.id, style: S.item },
            h('div', { style: S.row }, h('span', {}, `${ICON[b.type]} ${b.label}`), h('span', { style: S.small }, new Date(b.createdAt).toLocaleString('ru-RU'))),
            h('input', { style: S.input, 'aria-label': `Переименовать ${b.label}`, defaultValue: b.label, onBlur: (e) => rename(b.id, e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur() } }),
            b.context.goal || b.context.quote || b.context.files.length || b.context.plan.length ? h('div', { style: S.small }, `Контекст: ${[b.context.goal && 'цель', b.context.plan.length && 'план', b.context.files.length && 'файлы', b.context.quote && 'цитата'].filter(Boolean).join(' · ')}`) : null,
            h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, onClick: () => jump(b) }, 'Перейти'), h('button', { type: 'button', style: S.trigger, 'aria-label': `Удалить закладку ${b.label}`, onClick: () => remove(b.id) }, 'Удалить')),
          )) : h('div', { style: S.small, role: 'status' }, bookmarks.length ? 'Ничего не найдено.' : 'Закладок пока нет.'),
        ) : null,
      )
    }
    return { inject: ['slots'], __test: { redact, isBookmark, normalizeContext, visitPayload, openSessionWith }, apply(ctx) { openSessionRef = (id) => openSessionWith(ctx, id); ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ID, order: ORDER }, BookmarkAction)) } }
  },
})
