/** Client panel: two tabs of toggles — token economy and local mini-AI offload. */
window.__ModuleLoader__.load({
  id: '@stratum/token-tweaks',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React
    const PANEL_ID = 'token-tweaks'
    const ORDER = -8
    const API = '/api/stratum-token-tweaks'
    const S = {
      page: { boxSizing: 'border-box', minHeight: '100%', overflow: 'auto', padding: '24px 28px 40px', font: '14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif' },
      card: { maxWidth: '760px', border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '12px', padding: '18px 20px' },
      title: { margin: '0 0 4px', fontSize: '18px', fontWeight: 600 },
      lead: { margin: '0 0 14px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #666)' },
      row: { display: 'grid', gridTemplateColumns: '24px 1fr', gap: '8px', alignItems: 'start', padding: '10px 0', borderTop: '1px solid var(--dsw-alias-border-l1, #ececf1)' },
      label: { fontSize: '13.5px', fontWeight: 500, cursor: 'pointer' },
      note: { fontSize: '12px', color: 'var(--dsw-alias-label-tertiary, #777)' },
      status: { marginTop: '12px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary, #666)' },
      tabs: { display: 'flex', gap: '8px', margin: '0 0 6px' },
      tab: { border: '1px solid var(--dsw-alias-border-l1, #d6d6dc)', borderRadius: '8px', padding: '6px 12px', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' },
      tabActive: { border: '1px solid var(--dsw-alias-border-l1, #888)', borderRadius: '8px', padding: '6px 12px', background: 'var(--dsw-alias-bg-l2, rgba(0,0,0,0.06))', color: 'inherit', cursor: 'pointer', font: 'inherit', fontWeight: 600 },
      error: { marginTop: '10px', fontSize: '12.5px', color: '#a33' },
    }
    function TweaksPage() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [tab, setTab] = useState('economy')
      async function load() {
        try {
          const r = await fetch(API + '/state', { credentials: 'same-origin' })
          const j = await r.json()
          if (!r.ok || !j.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status))
          setState(j)
        } catch (e) { setError(String(e.message || e)) }
      }
      useEffect(() => { load() }, [])
      async function toggle(key, value) {
        setBusy(key); setError('')
        try {
          const r = await fetch(API + '/set', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, value }) })
          const j = await r.json()
          if (!r.ok || !j.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status))
          setState((s) => ({ ...s, settings: j.settings, applied: j.applied }))
        } catch (e) { setError(String(e.message || e)) } finally { setBusy('') }
      }
      if (!state) return h('div', { style: S.page }, h('div', { style: S.card }, h('div', { style: S.title }, 'Экономия токенов'), error ? h('div', { style: S.error }, error) : h('div', { style: S.status }, 'Загрузка…')))
      const settings = state.settings || {}
      const all = state.catalog || []
      const items = all.filter((item) => (item.group || 'economy') === tab)
      const aiItems = all.filter((item) => item.group === 'ai')
      const aiOn = settings.localAiEnabled === true ? aiItems.filter((item) => item.key !== 'localAiEnabled' && settings[item.key] === true).length : 0
      return h('div', { style: S.page },
        h('div', { style: S.card },
          h('div', { style: S.title }, 'Твики экономии и ИИ-разгрузки'),
          h('p', { style: S.lead }, 'Галки включают/выключают оптимизации и задачи локальной мини-ИИ. Компакция и обрезка выводов применяются сразу; hot-list — в новой сессии.'),
          h('div', { style: S.tabs },
            h('button', { type: 'button', style: tab === 'economy' ? S.tabActive : S.tab, onClick: () => setTab('economy') }, 'Экономия'),
            h('button', { type: 'button', style: tab === 'ai' ? S.tabActive : S.tab, onClick: () => setTab('ai') }, 'ИИ-разгрузка' + (aiOn ? ' · ' + aiOn : '')),
          ),
          tab === 'ai' ? h('p', { style: S.lead }, 'Локальная мини-ИИ (qwen2.5:1.5b, 0 токенов облака): только необязательные черновики вне критического пути, таймаут 30 с (handoff — 12 с), при сбое детерминированный фолбэк. Галки читают handoff, A/B и scripts/local-ai-tasks.mjs.') : null,
          ...items.map((item) => h('div', { key: item.key, style: S.row },
            h('input', { type: 'checkbox', checked: settings[item.key] === true, disabled: busy === item.key, onChange: (e) => toggle(item.key, e.target.checked), 'aria-label': item.title }),
            h('div', null,
              h('label', { style: S.label, onClick: () => busy !== item.key && toggle(item.key, !(settings[item.key] === true)) }, item.title),
              h('div', { style: S.note }, item.note),
            ),
          )),
          error ? h('div', { style: S.error }, error) : null,
          h('div', { style: S.status }, `Компакция: ${state.live?.compaction ? 'подключена' : 'нет'} · Прунер: ${state.live?.pruner ? 'подключён' : 'нет'} · ИИ-задач включено: ${aiOn}`),
          h('div', { style: S.status }, `Файл настроек: var/token-tweaks.json · плагин @stratum/token-tweaks ${state.version || '0.2.1'}`),
        ),
      )
    }
    function Icon() { return h('span', { 'aria-hidden': 'true' }, '⚙') }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: ORDER, label: 'Экономия' }, Icon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, TweaksPage))
      },
    }
  },
})
