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
    const DOCK_CSS = '[data-composer-dock]{flex-wrap:wrap;height:auto;max-height:none;align-items:flex-start;row-gap:4px}[data-composer-dock] [data-session-budget="true"]{flex:1 1 100%;width:100%;max-width:100%;box-sizing:border-box;height:auto;max-height:none;overflow:visible;white-space:normal}'
    function ensureDockCss() {
      if (typeof document === 'undefined' || document.getElementById('session-handoff-budget-css')) return
      const st = document.createElement('style')
      st.id = 'session-handoff-budget-css'
      st.textContent = DOCK_CSS
      document.head.appendChild(st)
    }
    const S = {
      page: { boxSizing: 'border-box', minHeight: '100%', overflow: 'auto', padding: '24px 28px 40px', font: '14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif' },
      card: { maxWidth: '760px', border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '12px', padding: '18px 20px' },
      title: { margin: '0 0 4px', fontSize: '18px', fontWeight: 600 },
      lead: { margin: '0 0 14px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      box: { padding: '12px 14px', border: '1px solid rgba(185, 28, 28, 0.35)', borderRadius: '10px', background: 'rgba(185, 28, 28, 0.05)', fontSize: '13px' },
      button: { marginTop: '12px', border: '1px solid var(--dsw-alias-border-l1, #cfcfd6)', borderRadius: '8px', padding: '8px 14px', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' },
      status: { marginTop: '10px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      error: { marginTop: '10px', fontSize: '12.5px', color: '#a33' },
      banner: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '6px 10px', padding: '6px 10px', border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '10px', fontSize: '12px', lineHeight: '18px', boxSizing: 'border-box', width: '100%', maxWidth: '100%', height: 'auto', maxHeight: 'none', overflow: 'visible' },
      bannerText: { flex: '1 1 280px', minWidth: 0, color: 'var(--dsw-alias-label-secondary, #666)', whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word', lineHeight: '18px' },
      bannerButton: { flex: '0 0 auto', alignSelf: 'flex-start', border: '1px solid var(--dsw-alias-border-l1, #cfcfd6)', borderRadius: '8px', padding: '2px 10px', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit', fontSize: '12px' },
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
      const many = info && (info.reminder || info.messages >= 3 || info.requests >= 12)
      return h('div', { style: S.page },
        h('div', { style: S.card },
          h('div', { style: S.title }, 'Переход в новую сессию'),
          h('p', { style: S.lead }, 'Лайфхак: 1 вопрос = 1 сессия (1–3 шага). Длинная сессия умножает цену каждого шага — переносите этап в новую сессию с коротким handoff.'),
          h('div', { style: S.box },
            many ? 'Похоже, сессия уже длинная — хороший момент перейти.' : 'Можно переходить в любой момент: старый контекст не потащится.',
            info ? h('div', { style: S.lead }, `Контекст: ${info.contextPct || 0}% · кэш: ${info.cachePct || 0}% · экономия за шаг: ${info.savingsPerStep || 0} ток. (5 шагов: ${info.savingsNext5 || 0}) · сообщений: ${info.messages || 0} · запросов: ${info.requests || 0}`) : null,
          ),
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: reopen }, busy ? 'Готовлю handoff…' : 'Создать handoff и переоткрыть сессию'),
          message ? h('div', { style: S.status }, message) : null,
          error ? h('div', { style: S.error }, error) : null,
          h('div', { style: S.status }, 'Handoff — файл ≤40 строк в inbox/; промт вставляется в новую сессию. Модель — только если включена галка localAiHandoff (таймаут 12 с, иначе фолбэк).'),
          h('div', { style: S.status }, 'Плагин @stratum/session-handoff 0.2.2'),
        ),
      )
    }
    function fmtTokens(n) {
      const v = Number(n || 0)
      return Math.round(v).toLocaleString('ru-RU')
    }
    function SessionBudgetBanner(props) {
      const sid = (props && props.sessionId) || currentSessionId()
      const [info, setInfo] = useState(null)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')
      const [error, setError] = useState('')
      useEffect(() => {
        let alive = true
        let timer = null
        const load = () => {
          const q = sid ? '?session=' + encodeURIComponent(sid) : ''
          fetch(API + '/state' + q, { credentials: 'same-origin' })
            .then((r) => r.json())
            .then((j) => { if (alive && j && j.ok) setInfo(j) })
            .catch(() => {})
        }
        load()
        timer = setInterval(load, 15000)
        return () => { alive = false; clearInterval(timer) }
      }, [sid])
      async function go() {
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
      if (!info || !info.reminder) {
        if (!message && !error) return null
        return h('div', { style: S.banner }, h('span', { style: S.bannerText }, message || error))
      }
      return h('div', { role: 'status', 'data-session-budget': 'true', style: S.banner, title: 'Порог подсказки: контекст ≥65% или ≥25 запросов при давлении ≥80k, или экономия ≥60k токенов на шаг. Переход выполняется по кнопке, сам по себе не запускается.' },
        h('span', { style: S.bannerText }, `Контекст ${info.contextPct || 0}% (${fmtTokens(info.pressure)} / ${fmtTokens(info.contextWindow)}) · попадание в кеш ${info.cachePct || 0}% · экономия ≈ ${fmtTokens(info.savingsPerStep)} ток./шаг, за 5 шагов ≈ ${fmtTokens(info.savingsNext5)}`),
        h('button', { type: 'button', style: S.bannerButton, disabled: busy, onClick: go }, busy ? 'Готовлю handoff…' : 'Сделать handoff и перейти'),
      )
    }
    function Icon() { return h('span', { 'aria-hidden': 'true' }, '↪') }
    return {
      inject: ['slots', 'uiWorkspace'],
      apply(ctx) {
        ensureDockCss()
        actions.workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: ORDER, label: 'Переход' }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, HandoffPage))
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'session-handoff-budget', order: 30, label: 'Бюджет сессии' }, SessionBudgetBanner))
      },
    }
  },
})
