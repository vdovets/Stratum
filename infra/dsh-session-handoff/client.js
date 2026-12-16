/** Client panel: handoff reminder + "переоткрыть сессию" with auto prompt in draft. */
window.__ModuleLoader__.load({
  id: '@stratum/session-handoff',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React
    const PANEL_ID = 'session-handoff'
    const ORDER = -7
    const API = '/api/stratum-session-handoff'
    const actions = { workspace: null }
    const S = {
      page: { boxSizing: 'border-box', minHeight: '100%', overflow: 'auto', padding: '24px 28px 40px', font: '14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif' },
      card: { maxWidth: '760px', border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '12px', padding: '18px 20px' },
      title: { margin: '0 0 4px', fontSize: '18px', fontWeight: 600 },
      lead: { margin: '0 0 14px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      box: { padding: '12px 14px', border: '1px solid rgba(185, 28, 28, 0.35)', borderRadius: '10px', background: 'rgba(185, 28, 28, 0.05)', fontSize: '13px' },
      button: { marginTop: '12px', border: '1px solid var(--dsw-alias-border-l1, #cfcfd6)', borderRadius: '8px', padding: '8px 14px', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' },
      status: { marginTop: '10px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      error: { marginTop: '10px', fontSize: '12.5px', color: '#a33' },
    }
    function currentSessionId() {
      try { return new URLSearchParams(window.location.search).get('session') || '' } catch { return '' }
    }
    function HandoffPage() {
      const [info, setInfo] = useState(null)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')
      const [error, setError] = useState('')
      const sid = currentSessionId()
      useEffect(() => {
        const q = sid ? '?session=' + encodeURIComponent(sid) : ''
        fetch(API + '/state' + q, { credentials: 'same-origin' }).then((r) => r.json()).then((j) => { if (j && j.ok) setInfo(j) }).catch(() => {})
      }, [sid])
      async function reopen() {
        setBusy(true); setError(''); setMessage('')
        try {
          const r = await fetch(API + '/make', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: sid }) })
          const j = await r.json()
          if (!r.ok || !j.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status))
          const workspace = actions.workspace
          if (!workspace || typeof workspace.startSession !== 'function') throw new Error('uiWorkspace недоступен')
          workspace.startSession(undefined, { clearPreviousDraft: true, prompt: j.prompt })
          setMessage('Новая сессия открыта; промт из handoff уже в поле ввода — нажмите Enter. Файл: ' + j.path)
        } catch (e) { setError(String(e.message || e)) } finally { setBusy(false) }
      }
      const many = info && (info.messages >= 3 || info.requests >= 12)
      return h('div', { style: S.page },
        h('div', { style: S.card },
          h('div', { style: S.title }, 'Переход в новую сессию'),
          h('p', { style: S.lead }, 'Лайфхак: 1 вопрос = 1 сессия (1–3 шага). Длинная сессия умножает цену каждого шага — переносите этап в новую сессию с коротким handoff.'),
          h('div', { style: S.box },
            many ? 'Похоже, сессия уже длинная — хороший момент перейти.' : 'Можно переходить в любой момент: старый контекст не потащится.',
            info ? h('div', { style: S.lead }, `Сообщений: ${info.messages || 0} · запросов: ${info.requests || 0}`) : null,
          ),
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: reopen }, busy ? 'Готовлю handoff…' : 'Создать handoff и переоткрыть сессию'),
          message ? h('div', { style: S.status }, message) : null,
          error ? h('div', { style: S.error }, error) : null,
          h('div', { style: S.status }, 'Handoff — файл ≤40 строк в inbox/; промт вставляется в новую сессию. Модель — только если включена галка localAiHandoff (таймаут 12 с, иначе фолбэк).'),
          h('div', { style: S.status }, 'Плагин @stratum/session-handoff 0.2.1'),
        ),
      )
    }
    function Icon() { return h('span', { 'aria-hidden': 'true' }, '↪') }
    return {
      inject: ['slots', 'uiWorkspace'],
      apply(ctx) {
        actions.workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: ORDER, label: 'Переход' }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, HandoffPage))
      },
    }
  },
})
