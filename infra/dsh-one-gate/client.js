/** Client panel: one button runs all local checks in one request. */
window.__ModuleLoader__.load({
  id: '@stratum/one-gate',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React
    const PANEL_ID = 'one-gate'
    const ORDER = -6
    const API = '/api/stratum-one-gate'
    const S = {
      page: { boxSizing: 'border-box', minHeight: '100%', overflow: 'auto', padding: '24px 28px 40px', font: '14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif' },
      card: { maxWidth: '760px', border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '12px', padding: '18px 20px' },
      title: { margin: '0 0 4px', fontSize: '18px', fontWeight: 600 },
      lead: { margin: '0 0 14px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      button: { border: '1px solid var(--dsw-alias-border-l1, #cfcfd6)', borderRadius: '8px', padding: '8px 14px', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' },
      row: { display: 'flex', gap: '8px', alignItems: 'baseline', padding: '6px 0', borderTop: '1px solid var(--dsw-alias-border-l1, #ececf1)', fontSize: '12.5px' },
      status: { marginTop: '10px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      fail: { marginTop: '8px', padding: '8px 10px', border: '1px solid rgba(185, 28, 28, 0.3)', borderRadius: '8px', fontSize: '12px', whiteSpace: 'pre-wrap' },
    }
    function GatePage() {
      const [state, setState] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      useEffect(() => {
        fetch(API + '/state', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => { if (j?.ok) setState(j.last) }).catch(() => {})
      }, [])
      async function run(only) {
        setBusy(true); setError('')
        try {
          const r = await fetch(API + '/run', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(only ? { only } : {}) })
          const j = await r.json()
          if (!r.ok || !j.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status))
          setState(j)
        } catch (e) { setError(String(e.message || e)) } finally { setBusy(false) }
      }
      const result = state?.result
      return h('div', { style: S.page },
        h('div', { style: S.card },
          h('div', { style: S.title }, 'Один гейт'),
          h('p', { style: S.lead }, 'Один вызов проверяет всё сразу: тесты плагинов, секреты, ссылки, каталог, реестр, бюджет, инвентарь, карту знаний, сессии, портал, AGENTS, диету AGENTS и карту инструментов. Без модели и без сети.'),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => run() }, busy ? 'Проверяю…' : 'Проверить всё'),
            h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => run(['agents', 'agents-diet']) }, busy ? 'Проверяю…' : 'Проверить AGENTS'),
          ),
          error ? h('div', { style: S.fail }, error) : null,
          result ? h('div', null,
            h('div', { style: S.status }, `Итог: ${result.passed}/${result.total} ok · ${result.wallMs} мс · ${result.ok ? 'зелёный' : 'есть ошибки'}`),
            ...(result.results || []).map((r) => h('div', { key: r.id, style: S.row },
              h('span', null, r.ok ? '✓' : '✗'),
              h('span', { style: { minWidth: '120px' } }, r.id),
              h('span', { style: { color: 'var(--dsw-alias-label-secondary, #666)' } }, r.summary),
            )),
            ...(result.results || []).filter((r) => !r.ok).slice(0, 3).map((r) => h('pre', { key: 'o-' + r.id, style: S.fail }, `${r.id}\n${r.output || r.summary}`)),
          ) : h('div', { style: S.status }, 'Нажмите «Проверить всё» — результат придёт одним ответом.'),
          h('div', { style: S.status }, 'Плагин @stratum/one-gate 0.1.1'),
        ),
      )
    }
    function Icon() { return h('span', { 'aria-hidden': 'true' }, '⛩') }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: ORDER, label: 'Гейт' }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, GatePage))
      },
    }
  },
})
