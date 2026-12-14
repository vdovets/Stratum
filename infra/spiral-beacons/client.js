/** E6.7 first slice: quick beacons + left timeline; localStorage only, no network. */
window.__ModuleLoader__.load({
  id: '@stratum/spiral-beacons',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    const SLOT = 'conversation.session.header.actions'
    const ID = 'stratum-spiral-beacons'
    const ORDER = 50
    const PANEL_ID = 'stratum-spiral-beacons-panel'
    const KEY = (sessionId) => `stratum-beacons:v1:${sessionId || 'local'}`
    const LAST = (sessionId) => `stratum-beacons-last:v1:${sessionId || 'local'}`
    const TYPES = [['checkpoint', '📍'], ['question', '❓'], ['decision', '✅'], ['error', '⚠️']]
    const ICON = Object.fromEntries(TYPES)
    const S = {
      trigger: { display: 'inline-flex', alignItems: 'center', minHeight: '28px', padding: '3px 6px', border: 0, background: 'transparent', color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' },
      rail: { position: 'fixed', left: '8px', top: '120px', bottom: '20px', width: '24px', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', zIndex: 80 },
      mark: { width: '22px', height: '22px', flex: '0 0 22px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '50%', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'inherit', cursor: 'pointer', fontSize: '11px', padding: 0 },
      panel: { position: 'fixed', top: '56px', right: '16px', zIndex: 120, width: 'min(380px, calc(100vw - 24px))', maxHeight: 'min(72vh, 640px)', overflow: 'auto', display: 'grid', gap: '8px', padding: '12px', borderRadius: 'var(--dsw-radius-md)', border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'var(--dsw-alias-label-primary)', fontSize: '12.5px', lineHeight: '18px' },
      row: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' },
      input: { width: '100%', boxSizing: 'border-box', minHeight: '30px', padding: '5px 7px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 'var(--dsw-radius-sm)', background: 'transparent', color: 'inherit', font: 'inherit' },
      item: { borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '7px', display: 'grid', gap: '4px' },
      small: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
    }
    function isLast(v) { return v && typeof v === 'object' && typeof v.messageId === 'string' && typeof v.label === 'string' && typeof v.offset === 'number' && Number.isFinite(v.offset) }
    function isBeacon(v) {
      return v && typeof v === 'object' && typeof v.id === 'string' && typeof v.label === 'string' &&
        typeof v.type === 'string' && TYPES.some(([t]) => t === v.type) && typeof v.createdAt === 'string' &&
        !Number.isNaN(new Date(v.createdAt).getTime()) && typeof v.messageId === 'string' &&
        typeof v.offset === 'number' && Number.isFinite(v.offset)
    }
    function readBeacons(sessionId) {
      try {
        const raw = window.localStorage.getItem(KEY(sessionId))
        if (!raw) return { beacons: [], error: '' }
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return { beacons: [], error: 'Повреждённые маяки; не перезаписываю.' }
        const valid = parsed.filter((v) => isBeacon(v) && v.sessionId === sessionId)
        if (valid.length !== parsed.length) return { beacons: valid, error: 'Некоторые маяки повреждены; не перезаписываю.' }
        return { beacons: valid, error: '' }
      } catch { return { beacons: [], error: 'Повреждённые маяки; не перезаписываю.' } }
    }
    function currentMessage() {
      try {
        const sel = window.getSelection && window.getSelection()
        const node = sel && sel.anchorNode
        const el = node && (node.nodeType === 1 ? node : node.parentElement)
        const fromSel = el && el.closest && el.closest('[data-message-id]')
        if (fromSel) return fromSel.getAttribute('data-message-id') || ''
        const all = Array.from(document.querySelectorAll('[data-message-id]'))
        const mid = window.innerHeight / 2
        let best = null
        for (const node2 of all) {
          const r = node2.getBoundingClientRect()
          if (r.top <= mid && r.bottom >= mid) return node2.getAttribute('data-message-id') || ''
          if (!best || Math.abs(r.top - mid) < Math.abs(best.getBoundingClientRect().top - mid)) best = node2
        }
        return best ? (best.getAttribute('data-message-id') || '') : ''
      } catch { return '' }
    }
    function BeaconAction(props) {
      const sessionId = String(props.sessionId || '')
      const [open, setOpen] = useState(false)
      const [beacons, setBeacons] = useState([])
      const [label, setLabel] = useState('')
      const [type, setType] = useState('checkpoint')
      const [error, setError] = useState('')
      const [query, setQuery] = useState('')
      const [typeFilter, setTypeFilter] = useState('all')
      const [last, setLast] = useState(null)
      const [view, setView] = useState('beacons')
      const [sessions, setSessions] = useState([])
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const buttonRef = useRef(null)
      const loadSessions = () => { try { const prefix = 'stratum-beacons:v1:'; const list = []; for (let i = 0; i < window.localStorage.length; i++) { const k = window.localStorage.key(i); if (!k || !k.startsWith(prefix)) continue; const sid = k.slice(prefix.length); let n = 0; try { const arr = JSON.parse(window.localStorage.getItem(k) || '[]'); n = Array.isArray(arr) ? arr.length : 0 } catch {} list.push({ id: sid, count: n, current: sid === (sessionId || 'local') }) } setSessions(list.sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || a.id.localeCompare(b.id))) } catch { setSessions([]) } }
      const load = () => { const r = readBeacons(sessionId); setBeacons(r.beacons); setError(r.error); try { const raw = window.localStorage.getItem(LAST(sessionId)); const parsed = raw ? JSON.parse(raw) : null; setLast(isLast(parsed) ? parsed : null) } catch { setLast(null) } }
      useEffect(() => { setBeacons([]); setLabel(''); setError(''); setLast(null); load() }, [sessionId])
      useEffect(() => { if (open) { load(); loadSessions() } }, [open, sessionId, view])
      const add = () => {
        const current = readBeacons(sessionId)
        if (current.error) { setError(current.error); return }
        const messageId = currentMessage()
        if (!messageId) { setError('Не нашёл сообщение для маяка; выдели текст в сообщении или прокрути к сообщению.'); return }
        if (current.beacons.length >= 200) { setError('Лимит: 200 маяков на сессию.'); return }
        const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const b = { id, sessionId, label: (label.trim() || `Маяк ${current.beacons.length + 1}`).slice(0, 80), type, messageId, offset: window.scrollY || 0, createdAt: new Date().toISOString() }
        try { const next = [b, ...current.beacons]; window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBeacons(next); setLabel(''); setError('') } catch { setError('Не удалось сохранить маяк локально.') }
      }
      const jump = (b) => {
        try {
          const id = String(b.messageId || '')
          const esc = id ? ((typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : id.replace(/[\"\\]/g, '\\$&')) : ''
          const el = id ? document.querySelector(`[data-message-id="${esc}"]`) : null
          if (el && el.scrollIntoView) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (el.focus) { el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }) } }
          else if (typeof b.offset === 'number' && Number.isFinite(b.offset) && typeof window.scrollTo === 'function') window.scrollTo({ top: b.offset, behavior: 'smooth' })
          else { setError('Маяк не найден: сообщение недоступно.'); return }
          const recent = { messageId: id, label: b.label || id, offset: b.offset, at: new Date().toISOString() }
          try { window.localStorage.setItem(LAST(sessionId), JSON.stringify(recent)) } catch {}
          setLast(recent)
        } catch { setError('Не удалось перейти к маяку.') }
      }
      const orderOf = (b) => {
        try { const all = Array.from(document.querySelectorAll('[data-message-id]')); const i = all.findIndex((el) => el.getAttribute('data-message-id') === b.messageId); return i < 0 ? Number.POSITIVE_INFINITY : i } catch { return Number.POSITIVE_INFINITY }
      }
      const step = (dir) => {
        if (!beacons.length) return
        const sorted = [...beacons].filter((b) => b.messageId).sort((a, b) => orderOf(a) - orderOf(b))
        if (!sorted.length) return
        const cur = sorted.findIndex((b) => b.messageId === currentMessage())
        if (cur < 0) { jump(dir > 0 ? sorted[0] : sorted[sorted.length - 1]); return }
        const next = sorted[cur + (dir > 0 ? 1 : -1)]
        if (next) jump(next); else setError(dir > 0 ? 'Это последний маяк.' : 'Это первый маяк.')
      }
      const remove = (id) => {
        const current = readBeacons(sessionId)
        if (current.error) { setError(current.error); return }
        const next = current.beacons.filter((b) => b.id !== id)
        try { window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBeacons(next) } catch { setError('Не удалось удалить маяк.') }
      }
      const rename = (id, value) => {
        const current = readBeacons(sessionId)
        if (current.error) { setError(current.error); return }
        const next = current.beacons.map((b) => b.id === id ? { ...b, label: value.trim() || b.label } : b)
        try { window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setBeacons(next) } catch { setError('Не удалось переименовать.') }
      }
      useEffect(() => {
        if (!open) return undefined
        const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); if (buttonRef.current) buttonRef.current.focus() } }
        document.addEventListener('keydown', onKey)
        if (panelRef.current) panelRef.current.focus()
        return () => document.removeEventListener('keydown', onKey)
      }, [open])
      const resetStore = () => { try { window.localStorage.removeItem(KEY(sessionId)); window.localStorage.removeItem(LAST(sessionId)); setBeacons([]); setLast(null); setError('') } catch { setError('Не удалось сбросить локальное хранилище.') } }
      const filtered = beacons.filter((b) => (typeFilter === 'all' || b.type === typeFilter) && (!query.trim() || String(b.label || '').toLowerCase().includes(query.trim().toLowerCase())))
      return h('span', { ref: rootRef, style: { position: 'relative' } },
        h('button', { ref: buttonRef, type: 'button', style: S.trigger, title: 'Быстрые маяки', 'aria-label': 'Быстрые маяки', 'aria-expanded': open, 'aria-controls': PANEL_ID, onClick: () => { setOpen((v) => !v); setError('') } }, 'Маяки'),
        beacons.length ? h('div', { style: S.rail, role: 'navigation', 'aria-label': 'Хроношкала маяков' }, beacons.map((b) => h('button', { key: b.id, type: 'button', style: S.mark, title: `${ICON[b.type]} ${b.label}`, 'aria-label': `Перейти к маяку ${b.label}`, onClick: () => jump(b) }, ICON[b.type]))) : null,
        open ? h('div', { ref: panelRef, tabIndex: -1, id: PANEL_ID, style: S.panel, role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Быстрые маяки' },
          h('div', { style: S.row }, h('strong', {}, 'Быстрые маяки'), h('span', { style: S.small }, 'только локально')),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, 'aria-pressed': view === 'beacons', onClick: () => setView('beacons') }, 'Маяки'), h('button', { type: 'button', style: S.trigger, 'aria-pressed': view === 'sessions', onClick: () => { setView('sessions'); loadSessions() } }, `Сессии (${sessions.length})`)),
          view === 'sessions' ? (sessions.length ? sessions.map((x) => h('div', { key: x.id, style: S.item }, h('div', { style: S.row }, h('strong', {}, x.current ? `${x.id} (эта сессия)` : x.id), h('span', { style: S.small }, `${x.count} маяков`)))) : h('div', { style: S.small }, 'Сессий с маяками пока нет.')) : null,
          h('div', { style: S.row }, h('input', { style: S.input, maxLength: 80, placeholder: 'название маяка', 'aria-label': 'Название маяка', value: label, onChange: (e) => setLabel(e.target.value) }), h('select', { style: S.input, 'aria-label': 'Тип маяка', value: type, onChange: (e) => setType(e.target.value) }, TYPES.map(([t, icon]) => h('option', { key: t, value: t }, `${icon} ${t}`))), h('button', { type: 'button', style: S.trigger, onClick: add }, 'Поставить здесь')),
          view === 'beacons' ? h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, onClick: () => step(-1) }, '← Предыдущий'), h('button', { type: 'button', style: S.trigger, onClick: () => step(1) }, 'Следующий →')) : null,
          h('input', { style: S.input, placeholder: 'поиск по названию', 'aria-label': 'Поиск по маякам', value: query, onChange: (e) => setQuery(e.target.value) }),
          h('select', { style: S.input, 'aria-label': 'Фильтр по типу', value: typeFilter, onChange: (e) => setTypeFilter(e.target.value) }, h('option', { value: 'all' }, 'все типы'), TYPES.map(([t, icon]) => h('option', { key: t, value: t }, `${icon} ${t}`))),
          last && last.messageId ? h('button', { type: 'button', style: S.trigger, onClick: () => jump(last) }, `Продолжить отсюда: ${last.label || last.messageId}`) : null,
          error ? h('div', { style: S.small, role: 'alert' }, error) : null,
          error && /поврежд/i.test(error) ? h('button', { type: 'button', style: S.trigger, onClick: resetStore }, 'Сбросить повреждённые маяки') : null,
          beacons.filter((b) => (typeFilter === 'all' || b.type === typeFilter) && (!query.trim() || b.label.toLowerCase().includes(query.trim().toLowerCase()))).length ? beacons.filter((b) => (typeFilter === 'all' || b.type === typeFilter) && (!query.trim() || b.label.toLowerCase().includes(query.trim().toLowerCase()))).map((b) => h('div', { key: b.id, style: S.item },
            h('div', { style: S.row }, h('span', {}, `${ICON[b.type]} ${b.label}`), h('span', { style: S.small }, new Date(b.createdAt).toLocaleString('ru-RU'))),
            h('input', { style: S.input, 'aria-label': `Переименовать ${b.label}`, defaultValue: b.label, onBlur: (e) => rename(b.id, e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur() } }),
            h('div', { style: S.row }, h('button', { type: 'button', style: S.trigger, onClick: () => jump(b) }, 'Перейти'), h('button', { type: 'button', style: S.trigger, 'aria-label': `Удалить маяк ${b.label}`, onClick: () => remove(b.id) }, 'Удалить')),
          )) : h('div', { style: S.small, role: 'status' }, beacons.length ? 'Ничего не найдено.' : 'Маяков пока нет.'),
        ) : null,
      )
    }
    return { inject: ['slots'], apply(ctx) { ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ID, order: ORDER }, BeaconAction)) } }
  },
})
