/**
 * Client half of @stratum/spiral-notes: capture selection into a local note.
 * No fetch, no server, no external API. localStorage is the whole store.
 */
window.__ModuleLoader__.load({
  id: '@stratum/spiral-notes',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    const SLOT = 'conversation.session.header.actions'
    const ID = 'stratum-spiral-notes'
    const ORDER = 40
    const PANEL_ID = 'stratum-spiral-notes-panel'
    const KEY = (sessionId) => `stratum-notes:v1:${sessionId || 'local'}`
    const S = {
      trigger: { display: 'inline-flex', alignItems: 'center', minHeight: '28px', padding: '3px 6px', border: 0, background: 'transparent', color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px', cursor: 'pointer', fontFamily: 'inherit' },
      panel: { position: 'fixed', top: '56px', right: '16px', zIndex: 120, width: 'min(420px, calc(100vw - 24px))', maxHeight: 'min(72vh, 640px)', overflow: 'auto', display: 'grid', gap: '10px', padding: '12px', borderRadius: 'var(--dsw-radius-md)', border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'var(--dsw-alias-label-primary)', fontSize: '12.5px', lineHeight: '18px' },
      head: { display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline' },
      title: { fontWeight: 600, fontSize: '13px' },
      meta: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      quote: { margin: 0, padding: '6px 8px', borderLeft: '2px solid var(--dsw-alias-border-l1)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
      input: { width: '100%', boxSizing: 'border-box', minHeight: '32px', padding: '6px 8px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 'var(--dsw-radius-sm)', background: 'transparent', color: 'inherit', font: 'inherit' },
      row: { display: 'flex', gap: '6px', flexWrap: 'wrap' },
      note: { borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: '8px', display: 'grid', gap: '4px' },
      small: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
    }
    function redact(value) {
      return String(value || '')
        .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private-key]')
        .replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]')
        .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[redacted]')
        .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
        .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
        .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]')
        .replace(/\b(token|password|passwd|api[_-]?key|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
        .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    }
    function isNote(value) {
      return value && typeof value === 'object' && typeof value.id === 'string' && typeof value.createdAt === 'string' && !Number.isNaN(new Date(value.createdAt).getTime()) && typeof value.quote === 'string' && typeof value.comment === 'string' && typeof value.tag === 'string' && typeof value.anchor === 'string'
    }
    function readNotes(sessionId) {
      try {
        const raw = window.localStorage.getItem(KEY(sessionId))
        if (!raw) return { notes: [], error: '' }
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return { notes: [], error: 'Повреждённые заметки; не перезаписываю.' }
        const valid = parsed.filter(isNote)
        if (valid.length !== parsed.length) return { notes: valid, error: 'Некоторые заметки повреждены; не перезаписываю.' }
        return { notes: valid, error: '' }
      } catch {
        return { notes: [], error: 'Повреждённые заметки; не перезаписываю.' }
      }
    }
    function anchorOf(root) {
      try {
        const sel = window.getSelection && window.getSelection()
        if (!sel || !sel.rangeCount) return ''
        const node = sel.anchorNode || sel.getRangeAt(0).commonAncestorContainer
        const el = node && (node.nodeType === 1 ? node : node.parentElement)
        if (root && el && root.contains(el)) return ''
        const range = sel.getRangeAt(0)
        const a = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement
        const b = range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement
        const hostA = a && a.closest && a.closest('[data-message-id]')
        const hostB = b && b.closest && b.closest('[data-message-id]')
        if (hostA && hostB && hostA !== hostB) return ''
        return hostA ? (hostA.getAttribute('data-message-id') || '') : ''
      } catch { return '' }
    }
    function NotesAction(props) {
      const sessionId = String(props.sessionId || '')
      const [open, setOpen] = useState(false)
      const [selected, setSelected] = useState('')
      const [anchor, setAnchor] = useState('')
      const [comment, setComment] = useState('')
      const [tag, setTag] = useState('')
      const [notes, setNotes] = useState([])
      const [error, setError] = useState('')
      const [storeError, setStoreError] = useState('')
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const triggerRef = useRef(null)
      const load = () => {
        const result = readNotes(sessionId)
        setNotes(result.notes)
        setStoreError(result.error)
      }
      useEffect(() => {
        setNotes([])
        setSelected('')
        setAnchor('')
        setComment('')
        setTag('')
        setError('')
        setStoreError('')
      }, [sessionId])
      useEffect(() => {
        if (open) load()
      }, [open, sessionId])
      const rememberSelection = () => {
        try {
          const sel = window.getSelection && window.getSelection()
          const text = sel ? String(sel.toString() || '').trim() : ''
          if (text) { setSelected(text); setAnchor(anchorOf(rootRef.current)) } else { setSelected(''); setAnchor('') }
        } catch {}
      }
      const save = () => {
        const quote = redact(selected).trim()
        const body = redact(comment).trim()
        if (!quote && !body) { setError('Выдели текст или напиши заметку.'); return }
        const current = readNotes(sessionId)
        if (current.error) { setError(current.error); setStoreError(current.error); return }
        const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        const note = { id, sessionId, quote, comment: body, tag: redact(tag).trim(), anchor, createdAt: new Date().toISOString() }
        try {
          const next = [note, ...current.notes]
          window.localStorage.setItem(KEY(sessionId), JSON.stringify(next))
          setNotes(next); setComment(''); setTag(''); setSelected(''); setAnchor(''); setError(''); setStoreError('')
        } catch { setError('Не удалось сохранить локально (хранилище недоступно или заполнено).') }
      }
      const remove = (id) => {
        const current = readNotes(sessionId)
        if (current.error) { setError(current.error); setStoreError(current.error); return }
        const next = current.notes.filter((n) => n.id !== id)
        try { window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setNotes(next); setError('') } catch { setError('Не удалось удалить.') }
      }
      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') { setOpen(false); if (triggerRef.current) triggerRef.current.focus() } }
        document.addEventListener('keydown', onKey)
        if (panelRef.current) panelRef.current.focus()
        return () => document.removeEventListener('keydown', onKey)
      }, [open])
      const resetStore = () => {
        try { window.localStorage.removeItem(KEY(sessionId)); setNotes([]); setStoreError(''); setError('') } catch { setError('Не удалось сбросить локальное хранилище.') }
      }
      return h('span', { ref: rootRef, style: { position: 'relative' } },
        h('button', { ref: triggerRef, type: 'button', style: S.trigger, title: 'Заметки сессии (локально)', 'aria-label': 'Заметки сессии', 'aria-expanded': open, 'aria-controls': PANEL_ID, onMouseDown: (e) => { e.preventDefault(); rememberSelection() }, onClick: (e) => { if (e.detail === 0 || !selected) rememberSelection(); setOpen((v) => !v); setError('') } }, 'Заметки'),
        open ? h('div', { ref: panelRef, tabIndex: -1, id: PANEL_ID, style: S.panel, role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Заметки сессии' },
          h('div', { style: S.head }, h('span', { style: S.title }, 'Заметки сессии'), h('span', { style: S.meta }, 'только локально')),
          selected ? h('blockquote', { style: S.quote }, redact(selected)) : h('div', { style: S.small }, 'Выдели текст в сообщении и нажми «Заметки» ещё раз — цитата подхватится.'),
          h('textarea', { style: S.input, rows: 2, placeholder: 'Комментарий', 'aria-label': 'Комментарий', value: comment, onChange: (e) => setComment(e.target.value) }),
          h('input', { style: S.input, placeholder: 'тег', 'aria-label': 'Тег', value: tag, onChange: (e) => setTag(e.target.value) }),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.input, onClick: save }, 'Сохранить'), h('button', { type: 'button', style: S.input, onClick: () => { setSelected(''); setComment(''); setTag(''); setError('') } }, 'Очистить')),
          storeError || error ? h('div', { style: S.small, role: 'alert' }, storeError || error) : null,
          storeError ? h('button', { type: 'button', style: S.input, onClick: resetStore }, 'Сбросить повреждённые заметки') : null,
          h('div', { style: S.small }, 'Часть шаблонов секретов редактируется перед сохранением; наружу ничего не уходит.'),
          notes.length ? notes.map((n) => h('div', { key: n.id, style: S.note },
            n.quote ? h('div', { style: S.quote }, n.quote) : null,
            n.comment ? h('div', {}, n.comment) : null,
            h('div', { style: S.small }, [n.tag, n.anchor, new Date(n.createdAt).toLocaleString('ru-RU')].filter(Boolean).join(' · ')),
            h('button', { type: 'button', style: S.trigger, 'aria-label': `Удалить заметку ${n.quote ? n.quote.slice(0, 24) : n.id}`, onClick: () => remove(n.id) }, 'Удалить'),
          )) : h('div', { style: S.small }, 'Заметок пока нет.'),
        ) : null,
      )
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ID, order: ORDER }, NotesAction))
      },
    }
  },
})
