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
    const CANDIDATES_KEY = 'stratum-notes-candidates:v1'
    const MESSAGE_SELECTOR = '[data-chat-flow-key]:is([data-chat-flow-kind="user"], [data-chat-flow-kind="steering"], [data-chat-flow-kind="assistant-step"]:not([data-chat-group-part="reasoning"])), [data-message-id]'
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
        .replace(/\bsk-[A-Za-z0-9_.-]{8,}\b/g, '[redacted]')
        .replace(/\b(?:xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{20,})\b/g, '[redacted]')
        .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]')
        .replace(/(["']?(?:token|password|passwd|api[_-]?key|secret)["']?\s*[:=]\s*["']?)([^"'\s,;}]+)/gi, '$1[redacted]')
        .replace(/\bBasic\s+[A-Za-z0-9+/=]{8,}/g, 'Basic [redacted]')
        .replace(/:\/\/[^/\s:@]+:[^@\s]+@/g, '://[redacted]@')
        .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    }
    function clean(value, max = 2000) { return redact(value).trim().slice(0, max) }
    function stripControl(value) {
      return String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    }
    function escapeExport(value) {
      return stripControl(clean(value, 2000))
        .replace(/\r\n?|\n/g, '\\n')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\[/g, '&#91;')
        .replace(/\]/g, '&#93;')
        .replace(/`/g, '&#96;')
    }
    function newId() {
      return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    }
    function isCandidate(value) {
      if (!value || typeof value !== 'object') return false
      for (const key of ['id', 'noteId', 'sessionId', 'quote', 'comment', 'tag', 'anchor', 'status', 'createdAt', 'promotedAt']) {
        if (typeof value[key] !== 'string') return false
      }
      if (value.id.length < 1 || value.id.length > 64 || value.noteId.length > 64 || value.sessionId.length > 64) return false
      if (value.quote.length > 2000 || value.comment.length > 2000 || value.tag.length > 160 || value.anchor.length > 400) return false
      if (!['quarantine', 'promoted', 'rejected'].includes(value.status)) return false
      if (Number.isNaN(new Date(value.createdAt).getTime())) return false
      if (value.status === 'promoted') return value.promotedAt !== '' && !Number.isNaN(new Date(value.promotedAt).getTime())
      return value.promotedAt === ''
    }
    function readCandidates() {
      try {
        const raw = window.localStorage.getItem(CANDIDATES_KEY)
        if (!raw) return { candidates: [], error: '' }
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return { candidates: [], error: 'Повреждённые кандидаты; не перезаписываю.' }
        const valid = parsed.filter(isCandidate)
        const ids = new Set(valid.map((c) => c.id))
        if (valid.length !== parsed.length || ids.size !== valid.length) return { candidates: valid, error: 'Некоторые кандидаты повреждены или дублируются; не перезаписываю.' }
        return { candidates: valid, error: '' }
      } catch { return { candidates: [], error: 'Повреждённые кандидаты; не перезаписываю.' } }
    }
    const lockTails = new Map()
    async function withStoreLock(name, fn) {
      const navLocks = (typeof navigator !== 'undefined' && navigator && navigator.locks) || (typeof window !== 'undefined' && window.navigator && window.navigator.locks) || null
      if (navLocks && typeof navLocks.request === 'function') return navLocks.request('stratum-notes:' + name, { mode: 'exclusive' }, () => fn())
      const prev = lockTails.get(name) || Promise.resolve()
      const run = prev.catch(() => {}).then(() => fn())
      lockTails.set(name, run)
      try { return await run } finally { if (lockTails.get(name) === run) lockTails.delete(name) }
    }
    async function mutateCandidates(mutate) {
      return withStoreLock(CANDIDATES_KEY, () => {
        const current = readCandidates()
        if (current.error) return current
        const result = mutate(current.candidates)
        if (result && result.error) return { candidates: current.candidates, error: result.error }
        const next = Array.isArray(result) ? result : result && result.candidates
        if (!Array.isArray(next) || next.some((c) => !isCandidate(c))) return { candidates: current.candidates, error: 'Некорректные кандидаты; не перезаписываю.' }
        if (new Set(next.map((c) => c.id)).size !== next.length) return { candidates: current.candidates, error: 'Дубли кандидатов; не перезаписываю.' }
        if (next.length) window.localStorage.setItem(CANDIDATES_KEY, JSON.stringify(next))
        else window.localStorage.removeItem(CANDIDATES_KEY)
        return { candidates: next, error: '' }
      })
    }
    function toCandidate(note, now = new Date().toISOString()) {
      return {
        id: newId(), noteId: String(note.id || ''), sessionId: String(note.sessionId || ''),
        quote: clean(note.quote), comment: clean(note.comment), tag: clean(note.tag, 160),
        anchor: clean(note.anchor, 400), status: 'quarantine', createdAt: now, promotedAt: '',
      }
    }
    function promoteCandidate(candidate, at = new Date().toISOString()) {
      if (!candidate || candidate.status !== 'quarantine') return candidate
      return { ...candidate, status: 'promoted', promotedAt: at }
    }
    function rejectCandidate(candidate) {
      if (!candidate || candidate.status !== 'quarantine') return candidate
      return { ...candidate, status: 'rejected', promotedAt: '' }
    }
    function exportCandidates(list) {
      const rows = (Array.isArray(list) ? list : []).filter(isCandidate).map((c) => [
        `## Кандидат ${escapeExport(c.id)}`,
        `- статус: ${escapeExport(c.status)}${c.promotedAt ? ` (повышено владельцем ${escapeExport(c.promotedAt)})` : ' (ручное повышение не выполнено)'}`,
        `- сессия: ${escapeExport(c.sessionId)}`,
        `- цитата: ${escapeExport(c.quote)}`,
        `- комментарий: ${escapeExport(c.comment)}`,
        `- тег: ${escapeExport(c.tag)}`,
        `- якорь: ${escapeExport(c.anchor)}`,
        '',
      ].join('\n'))
      return ['# Кандидаты в память — карантин, не правило', '', ...rows].join('\n')
    }
    function isNote(value) {
      if (!value || typeof value !== 'object') return false
      for (const key of ['id', 'createdAt', 'quote', 'comment', 'tag', 'anchor']) {
        if (typeof value[key] !== 'string') return false
      }
      if (value.id.length < 1 || value.id.length > 64) return false
      if (value.quote.length > 4000 || value.comment.length > 2000 || value.tag.length > 160 || value.anchor.length > 400) return false
      return !Number.isNaN(new Date(value.createdAt).getTime())
    }
    function readNotes(sessionId) {
      try {
        const raw = window.localStorage.getItem(KEY(sessionId))
        if (!raw) return { notes: [], error: '' }
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return { notes: [], error: 'Повреждённые заметки; не перезаписываю.' }
        const valid = parsed.filter(isNote)
        const ids = new Set(valid.map((n) => n.id))
        if (valid.length !== parsed.length || ids.size !== valid.length) return { notes: valid, error: 'Некоторые заметки повреждены или дублируются; не перезаписываю.' }
        return { notes: valid, error: '' }
      } catch {
        return { notes: [], error: 'Повреждённые заметки; не перезаписываю.' }
      }
    }
    async function mutateNotes(sessionId, mutate) {
      const key = KEY(sessionId)
      return withStoreLock(key, () => {
        const current = readNotes(sessionId)
        if (current.error) return current
        const next = mutate(current.notes)
        if (!Array.isArray(next) || next.some((n) => !isNote(n))) return { notes: current.notes, error: 'Некорректная заметка; не перезаписываю.' }
        if (new Set(next.map((n) => n.id)).size !== next.length) return { notes: current.notes, error: 'Дубли заметок; не перезаписываю.' }
        window.localStorage.setItem(key, JSON.stringify(next))
        return { notes: next, error: '' }
      })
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
        const hostA = a && a.closest ? a.closest(MESSAGE_SELECTOR) : null
        const hostB = b && b.closest ? b.closest(MESSAGE_SELECTOR) : null
        if (hostA && hostB && hostA !== hostB) return ''
        if (!hostA) return ''
        return hostA.getAttribute('data-chat-flow-key') || hostA.getAttribute('data-chat-node-key') || hostA.getAttribute('data-message-id') || ''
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
      const [candidates, setCandidates] = useState([])
      const [exportText, setExportText] = useState('')
      const [candError, setCandError] = useState('')
      const [error, setError] = useState('')
      const [storeError, setStoreError] = useState('')
      const [recording, setRecording] = useState(false)
      const [transcribing, setTranscribing] = useState(false)
      const [voiceError, setVoiceError] = useState('')
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const triggerRef = useRef(null)
      const recorderRef = useRef(null)
      const chunksRef = useRef([])
      const streamRef = useRef(null)
      const stopStream = () => { try { streamRef.current?.getTracks?.().forEach((track) => track.stop()) } catch {} streamRef.current = null }
      const transcribeBlob = async (blob) => {
        setTranscribing(true); setVoiceError('')
        try {
          const fd = new FormData(); fd.append('audio', blob, 'note.webm')
          const res = await fetch('/api/stratum-notes/transcribe', { method: 'POST', body: fd, credentials: 'same-origin' })
          const data = await res.json().catch(() => ({}))
          if (!res.ok || data.ok !== true || typeof data.text !== 'string') throw new Error(data.error || ('HTTP ' + res.status))
          const text = data.text.trim()
          setComment((prev) => prev ? prev + '\n' + text : text)
        } catch (e) { setVoiceError('Не удалось распознать: ' + String(e?.message || e)) }
        finally { setTranscribing(false) }
      }
      const toggleVoice = async () => {
        setVoiceError('')
        if (recording) { try { recorderRef.current?.stop() } catch {} setRecording(false); return }
        try {
          if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== 'function') throw new Error('браузер не умеет запись')
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); streamRef.current = stream
          const recorder = new MediaRecorder(stream); recorderRef.current = recorder; chunksRef.current = []
          recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunksRef.current.push(e.data) }
          recorder.onstop = () => { stopStream(); const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' }); chunksRef.current = []; if (blob.size > 0) transcribeBlob(blob); else setVoiceError('Пустая запись.') }
          recorder.start(); setRecording(true)
        } catch (e) { stopStream(); setVoiceError('Микрофон недоступен: ' + String(e?.message || e)) }
      }
      const loadCandidates = () => {
        const r = readCandidates()
        setCandidates(r.candidates)
        setCandError(r.error)
      }
      const load = () => {
        const result = readNotes(sessionId)
        setNotes(result.notes)
        setStoreError(result.error)
        loadCandidates()
      }
      useEffect(() => {
        setNotes([])
        setSelected('')
        setAnchor('')
        setComment('')
        setTag('')
        setError('')
        setStoreError('')
        setCandidates([])
        setExportText('')
        setCandError('')
        try { recorderRef.current?.stop?.() } catch {}
        stopStream(); setRecording(false); setVoiceError('')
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
      const save = async () => {
        const quote = clean(selected, 4000)
        const body = clean(comment, 2000)
        if (!quote && !body) { setError('Выдели текст или напиши заметку.'); return }
        const id = newId()
        const note = { id, sessionId, quote, comment: body, tag: clean(tag, 160), anchor: clean(anchor, 400), createdAt: new Date().toISOString() }
        try {
          const result = await mutateNotes(sessionId, (notes) => [note, ...notes.filter((n) => n.id !== note.id)])
          if (result.error) { setError(result.error); setStoreError(result.error); return }
          setNotes(result.notes); setComment(''); setTag(''); setSelected(''); setAnchor(''); setError(''); setStoreError('')
        } catch { setError('Не удалось сохранить локально (хранилище недоступно или заполнено).') }
      }
      const remove = async (id) => {
        try {
          const result = await mutateNotes(sessionId, (notes) => notes.filter((n) => n.id !== id))
          if (result.error) { setError(result.error); setStoreError(result.error); return }
          setNotes(result.notes); setError('')
        } catch { setError('Не удалось удалить.') }
      }
      const addCandidate = async (note) => {
        try {
          const result = await mutateCandidates((candidates) => {
            if (candidates.some((c) => c.noteId === note.id)) return { error: 'Эта заметка уже в кандидатах.' }
            if (candidates.length >= 200) return { error: 'Лимит: 200 кандидатов.' }
            return [toCandidate(note), ...candidates]
          })
          if (result.error) { setCandError(result.error); return }
          setCandidates(result.candidates); setCandError(''); setExportText('')
        } catch { setCandError('Не удалось сохранить кандидата локально.') }
      }
      const promote = async (id) => {
        try {
          const result = await mutateCandidates((candidates) => {
            if (!candidates.some((c) => c.id === id)) return { error: 'Кандидат не найден.' }
            return candidates.map((c) => c.id === id ? promoteCandidate(c) : c)
          })
          if (result.error) { setCandError(result.error); return }
          setCandidates(result.candidates); setCandError(''); setExportText('')
        } catch { setCandError('Не удалось повысить кандидата.') }
      }
      const reject = async (id) => {
        try {
          const result = await mutateCandidates((candidates) => {
            if (!candidates.some((c) => c.id === id)) return { error: 'Кандидат не найден.' }
            return candidates.map((c) => c.id === id ? rejectCandidate(c) : c)
          })
          if (result.error) { setCandError(result.error); return }
          setCandidates(result.candidates); setCandError(''); setExportText('')
        } catch { setCandError('Не удалось отклонить кандидата.') }
      }
      const removeCand = async (id) => {
        try {
          const result = await mutateCandidates((candidates) => candidates.filter((c) => c.id !== id))
          if (result.error) { setCandError(result.error); return }
          setCandidates(result.candidates); setCandError(''); setExportText('')
        } catch { setCandError('Не удалось удалить кандидата.') }
      }
      const resetCandidates = async () => {
        try {
          const next = await withStoreLock(CANDIDATES_KEY, () => {
            const current = readCandidates()
            const deduped = Array.from(new Map(current.candidates.map((c) => [c.id, c])).values())
            if (deduped.length) window.localStorage.setItem(CANDIDATES_KEY, JSON.stringify(deduped))
            else window.localStorage.removeItem(CANDIDATES_KEY)
            return deduped
          })
          setCandidates(next); setCandError(''); setExportText('')
        } catch { setCandError('Не удалось сбросить повреждённых кандидатов.') }
      }
      const downloadExport = () => {
        try {
          if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') { setError('Экспорт недоступен в этом окружении.'); return }
          const blob = new Blob([exportCandidates(candidates)], { type: 'text/markdown;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = 'spiral-memory-candidates.md'
          document.body.appendChild(a)
          a.click()
          a.remove()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
        } catch { setError('Не удалось скачать экспорт.') }
      }
      useEffect(() => {
        if (!open) return undefined
        const onStorage = (event) => {
          if (!event.key || event.key === CANDIDATES_KEY || event.key.startsWith('stratum-notes:v1:')) load()
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [open, sessionId])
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
          h('div', { style: S.row }, h('button', { type: 'button', style: S.input, onClick: save }, 'Сохранить'), h('button', { type: 'button', style: S.input, onClick: () => { setSelected(''); setComment(''); setTag(''); setError('') } }, 'Очистить'), h('button', { type: 'button', style: S.input, onClick: toggleVoice, disabled: transcribing, title: 'Голос → черновик заметки (локальный STT)' }, transcribing ? 'Распознаю…' : recording ? '■ Стоп' : 'Голос')),
          storeError || error ? h('div', { style: S.small, role: 'alert' }, storeError || error) : null,
          voiceError ? h('div', { style: S.small, role: 'alert' }, voiceError) : null,
          storeError ? h('button', { type: 'button', style: S.input, onClick: resetStore }, 'Сбросить повреждённые заметки') : null,
          h('div', { style: S.small }, 'Часть шаблонов секретов редактируется перед сохранением; заметки и цитаты — только в этом браузере. Голос по кнопке «Голос» распознаёт локальный STT этого сервера; наружу аудио не уходит.'),
          notes.length ? notes.map((n) => h('div', { key: n.id, style: S.note },
            n.quote ? h('div', { style: S.quote }, n.quote) : null,
            n.comment ? h('div', {}, n.comment) : null,
            h('div', { style: S.small }, [n.tag, n.anchor, new Date(n.createdAt).toLocaleString('ru-RU')].filter(Boolean).join(' · ')),
            h('div', { style: S.row },
              h('button', { type: 'button', style: S.trigger, 'aria-label': `В кандидаты: ${n.quote ? n.quote.slice(0, 24) : n.id}`, onClick: () => addCandidate(n) }, 'В кандидаты'),
              h('button', { type: 'button', style: S.trigger, 'aria-label': `Удалить заметку ${n.quote ? n.quote.slice(0, 24) : n.id}`, onClick: () => remove(n.id) }, 'Удалить'),
            ),
          )) : h('div', { style: S.small }, 'Заметок пока нет.'),
          h('div', { style: S.note },
            h('div', { style: S.head }, h('span', { style: S.title }, 'Кандидаты в память'), h('span', { style: S.meta }, 'карантин; повышает только владелец')),
            h('div', { style: S.small }, 'Кандидат не становится правилом сам: он в карантине и ждёт ручного «Повысить».'),
            candError ? h('div', { style: S.small, role: 'alert' }, candError) : null,
            candError ? h('button', { type: 'button', style: S.trigger, onClick: resetCandidates }, 'Сбросить повреждённых кандидатов') : null,
            candidates.length ? candidates.map((c) => h('div', { key: c.id, style: S.note },
              h('div', { style: S.small }, `${c.status === 'quarantine' ? 'карантин' : c.status === 'promoted' ? 'повышено владельцем' : 'отклонено'}${c.promotedAt ? ' · ' + new Date(c.promotedAt).toLocaleString('ru-RU') : ''} · сессия ${c.sessionId}`),
              c.quote ? h('div', { style: S.quote }, c.quote) : null,
              c.comment ? h('div', {}, c.comment) : null,
              h('div', { style: S.small }, [c.tag, c.anchor].filter(Boolean).join(' · ')),
              h('div', { style: S.row },
                c.status === 'quarantine' ? h('button', { type: 'button', style: S.trigger, onClick: () => promote(c.id) }, 'Повысить (вручную)') : null,
                c.status === 'quarantine' ? h('button', { type: 'button', style: S.trigger, onClick: () => reject(c.id) }, 'Отклонить') : null,
                h('button', { type: 'button', style: S.trigger, onClick: () => removeCand(c.id) }, 'Удалить'),
              ),
            )) : h('div', { style: S.small }, 'Кандидатов пока нет.'),
            h('div', { style: S.row },
              h('button', { type: 'button', style: S.input, onClick: () => setExportText(exportCandidates(candidates)) }, 'Экспорт (redaction)'),
              exportText ? h('button', { type: 'button', style: S.input, onClick: downloadExport }, 'Скачать .md') : null,
            ),
            exportText ? h('textarea', { style: S.input, rows: 6, readOnly: true, 'aria-label': 'Экспорт кандидатов', value: exportText }) : null,
          ),
        ) : null,
      )
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, id: ID, order: ORDER }, NotesAction))
      },
      __test: { redact, toCandidate, promoteCandidate, rejectCandidate, exportCandidates, isCandidate, escapeExport, anchorOf, readNotes, readCandidates, mutateNotes, mutateCandidates, withStoreLock },
    }
  },
})
