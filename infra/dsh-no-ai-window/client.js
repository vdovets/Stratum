/**
 * Client half of «Красное окно»: a sidebar entry and a soft red decision window.
 * It only calls same-origin routes; no external network, no secrets.
 */
window.__ModuleLoader__.load({
  id: '@stratum/no-ai-window',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React
    const PANEL_ID = 'no-ai-window'
    const ORDER = -9
    const API = '/api/stratum-no-ai'
    const S = {
      page: { boxSizing: 'border-box', minHeight: '100%', overflow: 'auto', padding: '24px 28px 40px', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'var(--dsw-alias-label-primary, #111)', font: '14px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif' },
      card: { maxWidth: '760px', border: '1px solid rgba(185, 28, 28, 0.42)', borderRadius: '12px', background: 'rgba(185, 28, 28, 0.055)', padding: '18px 20px' },
      title: { margin: '0 0 4px', fontSize: '18px', fontWeight: 600, color: 'var(--dsw-alias-label-primary, #7f1d1d)' },
      lead: { margin: '0 0 14px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #6b4a4a)' },
      textarea: { width: '100%', minHeight: '74px', boxSizing: 'border-box', padding: '9px 10px', borderRadius: '8px', border: '1px solid rgba(185, 28, 28, 0.35)', background: 'var(--dsw-alias-bg-primary, #fff)', color: 'inherit', font: 'inherit', resize: 'vertical' },
      row: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '10px' },
      button: { border: '1px solid rgba(185, 28, 28, 0.5)', borderRadius: '8px', padding: '7px 13px', background: 'rgba(185, 28, 28, 0.10)', color: 'inherit', cursor: 'pointer', font: 'inherit' },
      fields: { marginTop: '14px', display: 'grid', gap: '7px' },
      field: { display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px', alignItems: 'baseline' },
      label: { fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--dsw-alias-label-tertiary, #8a5a5a)' },
      value: { fontSize: '13px', wordBreak: 'break-word' },
      error: { marginTop: '8px', fontSize: '12.5px', color: '#a33' },
      foot: { marginTop: '14px', fontSize: '11.5px', color: 'var(--dsw-alias-label-tertiary, #8a5a5a)' },
    }
    const FIELDS = [
      ['verdict', 'Вердикт'], ['ruleGain', 'Что даст правило'], ['cost', 'Затрата'],
      ['analysis', 'Анализ'], ['maxWithoutAi', 'Максимально без ИИ'], ['needsAi', 'Где нужен ИИ'],
    ]
    function NoAiWindowPage() {
      const [text, setText] = useState('')
      const [win, setWin] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      useEffect(() => {
        let alive = true
        fetch(API + '/state', { credentials: 'same-origin' }).then(r => r.json()).then(j => {
          if (!alive) return
          if (j && j.window) { setWin(j.window); setText(j.request || '') }
        }).catch(() => {})
        return () => { alive = false }
      }, [])
      async function check() {
        setBusy(true); setError('')
        try {
          const r = await fetch(API + '/check', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ request: text }) })
          const j = await r.json()
          if (!r.ok || !j.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status))
          setWin(j.window)
        } catch (e) { setError(String(e.message || e)) } finally { setBusy(false) }
      }
      return h('div', { style: S.page },
        h('div', { style: S.card },
          h('div', { style: S.title }, '⚠️ Красное окно: можно ли без ИИ'),
          h('p', { style: S.lead }, 'Проверка до работы: скрипт/математика/кэш/пресет вместо модели. Красный — не запрет, а внимание; 1 токен — как 1 биткоин.'),
          h('textarea', { style: S.textarea, value: text, placeholder: 'Опишите просьбу…', onChange: (e) => setText(e.target.value), 'aria-label': 'Текст просьбы' }),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.button, disabled: busy || !text.trim(), onClick: check }, busy ? 'Проверяю…' : 'Проверить без ИИ'),
            h('span', { style: S.foot }, 'Локально, 0 токенов модели')),
          error ? h('div', { style: S.error }, error) : null,
          win ? h('div', { style: S.fields }, FIELDS.map(([key, label]) =>
            h('div', { key, style: S.field }, h('span', { style: S.label }, label), h('span', { style: S.value }, String(win[key] ?? '—')))),
          ) : h('p', { style: S.foot }, 'Введите просьбу — окно покажет вердикт, затрату и путь без ИИ.'),
          h('div', { style: S.foot }, 'Плагин @stratum/no-ai-window 0.1.0 · маршрут /api/stratum-no-ai'),
        ),
      )
    }
    function NoAiIcon() {
      return h('span', { style: { fontSize: '13px' }, 'aria-hidden': 'true' }, '⚠️')
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: ORDER, label: 'Проверка' }, NoAiIcon))
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, NoAiWindowPage))
      },
    }
  },
})
