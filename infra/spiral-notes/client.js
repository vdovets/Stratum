/**
 * Client half of @stratum/spiral-notes: capture selection into a local note.
 * No fetch, no server, no external API. localStorage is the whole store.
 */
window.__ModuleLoader__.load({
  id: '@stratum/spiral-notes',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    const SLOT = 'conversation.session.header.actions'
    const ID = 'stratum-spiral-notes'
    const ORDER = 40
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
        .replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [redacted]')
        .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
        .replace(/\b(token|password|passwd|api[_-]?key|secret)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]')
        .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    }
    function anchorOf() {
      try {
        const sel = window.getSelection && window.getSelection()
        const node = sel && sel.anchorNode
        const el = node && (node.nodeType === 1 ? node : node.parentElement)
        const host = el && el.closest && el.closest('[data-message-id], [data-message], [data-testid="message"]')
        return (host && (host.getAttribute('data-message-id') || host.getAttribute('data-message') || host.getAttribute('data-testid'))) || (sel ? `selection:${sel.anchorOffset}` : '')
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
      const rootRef = useRef(null)
      const load = () => {
        try {
          const raw = window.localStorage.getItem(KEY(sessionId))
          const list = raw ? JSON.parse(raw) : []
          setNotes(Array.isArray(list) ? list : [])
        } catch { setError('Локальное хранилище недоступно; заметка не сохранена.') }
      }
      useEffect(() => { if (open) load() }, [open, sessionId])
      const rememberSelection = () => {
        try {
          const sel = window.getSelection && window.getSelection()
          const text = sel ? String(sel.toString() || '').trim() : ''
          if (text) { setSelected(text); setAnchor(anchorOf()) }
        } catch {}
      }
      const save = () => {
        const quote = redact(selected).trim()
        const body = redact(comment).trim()
        if (!quote && !body) { setError('Выдели текст или напиши заметку.'); return }
        const note = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, sessionId, quote, comment: body, tag: redact(tag).trim(), anchor, createdAt: new Date().toISOString() }
        try {
          const next = [note, ...notes]
          window.localStorage.setItem(KEY(sessionId), JSON.stringify(next))
          setNotes(next); setComment(''); setTag(''); setSelected(''); setAnchor(''); setError('')
        } catch { setError('Не удалось сохранить локально.') }
      }
      const remove = (id) => {
        const next = notes.filter((n) => n.id !== id)
        try { window.localStorage.setItem(KEY(sessionId), JSON.stringify(next)); setNotes(next) } catch { setError('Не удалось удалить.') }
      }
      return h('span', { ref: rootRef, style: { position: 'relative' } },
        h('button', { type: 'button', style: S.trigger, title: 'Заметки сессии (локально)', 'aria-label': 'Заметки сессии', onMouseDown: (e) => { e.preventDefault(); rememberSelection() }, onClick: () => { setOpen((v) => !v); setError('') } }, 'Заметки'),
        open ? h('div', { style: S.panel, role: 'dialog', 'aria-label': 'Заметки сессии' },
          h('div', { style: S.head }, h('span', { style: S.title }, 'Заметки сессии'), h('span', { style: S.meta }, 'только локально')),
          selected ? h('blockquote', { style: S.quote }, redact(selected)) : h('div', { style: S.small }, 'Выдели текст в сообщении и нажми «Заметки» ещё раз — цитата подхватится.'),
          h('textarea', { style: S.input, rows: 2, placeholder: 'Комментарий', value: comment, onChange: (e) => setComment(e.target.value) }),
          h('input', { style: S.input, placeholder: 'тег', value: tag, onChange: (e) => setTag(e.target.value) }),
          h('div', { style: S.row }, h('button', { type: 'button', style: S.input, onClick: save }, 'Сохранить'), h('button', { type: 'button', style: S.input, onClick: () => { setSelected(''); setComment(''); setTag(''); setError('') } }, 'Очистить')),
          error ? h('div', { style: S.small, role: 'alert' }, error) : null,
          h('div', { style: S.small }, 'Секреты редактируются перед сохранением; наружу ничего не уходит.'),
          notes.length ? notes.map((n) => h('div', { key: n.id, style: S.note },
            n.quote ? h('div', { style: S.quote }, n.quote) : null,
            n.comment ? h('div', {}, n.comment) : null,
            h('div', { style: S.small }, [n.tag, n.anchor, new Date(n.createdAt).toLocaleString('ru-RU')].filter(Boolean).join(' · ')),
            h('button', { type: 'button', style: S.trigger, onClick: () => remove(n.id) }, 'Удалить'),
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
