/**
 * Client-половина бандла «Реестр»: кнопка «📋» в шапке сессии и панель
 * «Реестр тем». Данные берутся только у хоста: `GET /api/stratum-registry/state` —
 * серверный прокси к мосту tgbridge (`GET /registry.json`, снимок таймера).
 * Панель ничего не хранит: открыл — прочитал, «Обновить» — прочитал снова.
 */
window.__ModuleLoader__.load({
  id: '@stratum/registry',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    let createPortal
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    /** Слот шапки сессии: свой id, порядок после тегов (30) и сторожа связи (40). */
    const SLOT = 'conversation.session.header.actions'
    const SLOT_ID = 'stratum-registry'
    const SLOT_ORDER = 50
    const API = '/api/stratum-registry'
    const REFRESH_MS = 60000

    const ACTION_FLAGS = ['задача без сессии', 'архив, задача «В работе»', 'нет задачи в Plane']

    const S = {
      trigger: {
        display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '28px',
        padding: '3px 6px', borderRadius: 'var(--dsw-radius-sm)', border: 0,
        background: 'transparent', color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '12px', lineHeight: '18px', cursor: 'pointer', fontFamily: 'inherit',
      },
      panel: {
        position: 'fixed', top: '56px', right: '16px', zIndex: 120,
        width: 'min(460px, calc(100vw - 24px))', maxHeight: 'min(72vh, 640px)',
        overflow: 'auto', display: 'grid', gap: '8px', padding: '12px',
        borderRadius: 'var(--dsw-radius-md)', border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-primary, #fff)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)', font: '12.5px/18px system-ui, sans-serif',
        wordBreak: 'break-word', overscrollBehavior: 'contain',
      },
      head: { display: 'flex', gap: '8px', alignItems: 'baseline', justifyContent: 'space-between' },
      title: { fontWeight: 600, fontSize: '13px' },
      stamp: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      button: {
        padding: '3px 8px', borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'transparent',
        color: 'inherit', font: 'inherit', cursor: 'pointer',
      },
      area: { fontWeight: 600, fontSize: '12px', marginTop: '4px' },
      row: { display: 'grid', gap: '2px', padding: '4px 0', borderBottom: '1px solid var(--dsw-alias-border-l1)' },
      line: { display: 'flex', gap: '6px', alignItems: 'baseline' },
      meta: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      warn: { color: 'var(--dsw-alias-label-warning, #b26a00)', fontSize: '11.5px' },
      error: { color: 'var(--dsw-alias-label-danger, #b00020)', fontSize: '12px' },
      empty: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '12px' },
      link: { color: 'var(--dsw-alias-interactive-bg-active, #2b4a6f)', textDecoration: 'none' },
    }

    function fresh(payload) {
      return payload && payload.ok === true && Array.isArray(payload.rows)
    }

    function when(iso) {
      if (!iso) return '—'
      try {
        return new Intl.DateTimeFormat('ru-RU', {
          timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
        }).format(new Date(iso)) + ' МСК'
      } catch {
        return String(iso)
      }
    }

    function ago(seconds) {
      const min = Math.round(Number(seconds || 0) / 60)
      if (min < 1) return 'только что'
      if (min < 60) return `${min} мин назад`
      const hours = Math.floor(min / 60)
      return `${hours} ч ${min % 60} мин назад`
    }

    function topicHref(row) {
      const chat = String(row.chatId == null ? '' : row.chatId)
      if (!chat.startsWith('-100') || row.thread == null) return ''
      const base = `https://t.me/c/${chat.slice(4)}`
      return Number(row.thread) ? `${base}/${row.thread}` : base
    }

    function RegistryPanel({ data, loading, error, onRefresh, onClose }) {
      const rows = fresh(data) ? data.rows : []
      const areas = (data && data.areas) || {}
      const groups = useMemo(() => {
        const map = new Map()
        for (const row of rows) {
          const area = String(row.area || 'workspace')
          if (!map.has(area)) map.set(area, [])
          map.get(area).push(row)
        }
        for (const list of map.values()) {
          list.sort((a, b) => {
            const aa = Array.isArray(a.flags) && a.flags.some((x) => ACTION_FLAGS.includes(x)) ? 0 : 1
            const ab = Array.isArray(b.flags) && b.flags.some((x) => ACTION_FLAGS.includes(x)) ? 0 : 1
            return aa - ab || String(a.theme || a.title || '').localeCompare(String(b.theme || b.title || ''), 'ru')
          })
        }
        return [...map.entries()]
      }, [rows])

      const counts = (data && data.counts) || {}
      return h('div', { style: S.panel, role: 'dialog', 'aria-label': 'Реестр тем' },
        h('div', { style: S.head },
          h('span', { style: S.title }, 'Реестр тем'),
          h('span', { style: S.stamp },
            fresh(data)
              ? `снимок ${when(data.updatedAt)} · ${ago(data.ageSeconds)}`
              : 'снимка нет')),
        fresh(data)
          ? h('div', { style: S.meta },
              `строк ${counts.total ?? rows.length} · действия: ${counts.actionable ?? 0} · неполные: ${counts.incomplete ?? 0}` +
              ` · с темами ${counts.withTopic ?? 0}`)
          : null,
        fresh(data) && data.stale
          ? h('div', { style: S.warn }, 'Снимок старше 15 минут — таймер реестра молчит, проверьте его.')
          : null,
        error ? h('div', { style: S.error }, String(error)) : null,
        loading && !data ? h('div', { style: S.empty }, 'Читаю снимок…') : null,
        !loading && !fresh(data) && !error
          ? h('div', { style: S.empty }, 'Снимка реестра нет: таймер пишет его раз в 5 минут.')
          : null,
        groups.map(([area, list]) =>
          h('div', { key: area },
            h('div', { style: S.area }, areas[area] || area, h('span', { style: S.meta }, ` · ${list.length}`)),
            list.map((row, index) => {
              const href = topicHref(row)
              const label = String(row.theme || row.title || 'без темы')
              const flags = Array.isArray(row.flags) ? row.flags : []
              return h('div', { key: area + index, style: S.row },
                h('div', { style: S.line },
                  href ? h('a', { href, target: '_blank', rel: 'noreferrer', style: S.link }, label) : h('span', null, label),
                  h('span', { style: S.meta }, row.task || row.id || '—'),
                  h('span', { style: S.meta }, row.thread == null ? 'без потока' : `#${row.thread}`)),
                flags.length
                  ? h('div', { style: flags.some((f) => ACTION_FLAGS.includes(f)) ? S.warn : S.meta }, '⚠ ' + flags.join(', '))
                  : null)
            }))),
        h('div', { style: { display: 'flex', gap: '6px', justifyContent: 'space-between', alignItems: 'center' } },
          h('span', { style: S.meta }, 'источник: tgbridge /registry.json · таймер раз в 5 минут'),
          h('span', { style: { display: 'flex', gap: '6px' } },
            h('button', { type: 'button', style: S.button, onClick: onRefresh, disabled: loading }, loading ? '…' : 'Обновить'),
            h('button', { type: 'button', style: S.button, onClick: onClose }, 'Закрыть'))))
    }

    function RegistryAction() {
      const [open, setOpen] = useState(false)
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const timer = useRef(null)

      const load = async () => {
        setLoading(true)
        try {
          const res = await fetch(`${API}/state`, { headers: { accept: 'application/json' } })
          const payload = await res.json()
          if (!res.ok || !fresh(payload)) {
            setError(payload && payload.error === 'upstream'
              ? 'Снимка реестра нет: таймер пишет его раз в 5 минут.'
              : (payload && payload.message ? String(payload.message) : `мост ответил ${res.status}`))
          } else {
            setError('')
            setData(payload)
          }
        } catch (e) {
          setError('Прокси реестра недоступен: ' + String(e && e.message ? e.message : e))
        } finally {
          setLoading(false)
        }
      }

      useEffect(() => {
        if (!open) return undefined
        load()
        timer.current = setInterval(load, REFRESH_MS)
        return () => clearInterval(timer.current)
      }, [open])

      return h('span', { style: { display: 'inline-flex' } },
        h('button', {
          type: 'button', style: S.trigger, 'aria-expanded': open ? 'true' : 'false',
          'aria-haspopup': 'dialog', title: 'Реестр тем: папка → тема → задача → сессия',
          onClick: () => setOpen((v) => !v),
        }, '📋', h('span', { style: { fontSize: '11.5px' } }, 'Реестр')),
        open
          ? createPortal
            ? createPortal(
                h(RegistryPanel, { data, loading, error, onRefresh: load, onClose: () => setOpen(false) }),
                document.body)
            : h(RegistryPanel, { data, loading, error, onRefresh: load, onClose: () => setOpen(false) })
          : null)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              name: SLOT,
              id: SLOT_ID,
              order: SLOT_ORDER,
              label: 'Реестр',
              inject: (sessionId) => ({ sessionId }),
            },
            RegistryAction,
          ),
        )
      },
    }
  },
})
