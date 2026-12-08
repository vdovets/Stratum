/**
 * Client-половина бандла «Теги»: кнопка «🏷» в шапке сессии и панель окна тегов.
 *
 * Данные берутся только у хоста: `GET /api/stratum-tags/state` — это серверный
 * прокси к мосту tgbridge. Bearer-токена в браузере нет и не будет: запись идёт
 * через `POST /api/stratum-tags/tag`, где токен добавляет сервер. Панель ничего
 * не хранит: облако, темы, сниппеты и аудит — снимок магазина, обновление раз
 * в минуту плюс кнопка «Обновить».
 */
window.__ModuleLoader__.load({
  id: '@stratum/tags',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    // Панель — поповер шапки: шапка клипает overflow, поэтому тело рисуем порталом.
    let createPortal
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    /**
     * Слот шапки сессии: list-слот, id свой, порядок после встроенных
     * (`agent-preset` −10, `subagent-catalog` 10, `job-list` 20).
     */
    const SLOT = 'conversation.session.header.actions'
    const SLOT_ID = 'stratum-tags'
    const SLOT_ORDER = 30
    /** Наш серверный прокси; пути точные и объявлены хост-половиной. */
    const API = '/api/stratum-tags'
    /** Требование задания: изменение тега видно не позже минуты. */
    const REFRESH_MS = 60000
    const TICK_MS = 5000

    const S = {
      trigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        minHeight: '28px',
        padding: '3px 6px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: 0,
        background: 'transparent',
        color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '12px',
        lineHeight: '18px',
        cursor: 'pointer',
        touchAction: 'manipulation',
        fontFamily: 'inherit',
      },
      panel: {
        position: 'fixed',
        top: '56px',
        right: '16px',
        zIndex: 120,
        width: 'min(420px, calc(100vw - 24px))',
        maxHeight: 'min(72vh, 640px)',
        overflow: 'auto',
        display: 'grid',
        gap: '10px',
        padding: '12px',
        borderRadius: 'var(--dsw-radius-md)',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-primary, #fff)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        // Длинные названия и сниппеты не должны ломать вёрстку; прокрутка панели
        // не тянет за собой страницу.
        wordBreak: 'break-word',
        overscrollBehavior: 'contain',
      },
      head: { display: 'flex', gap: '8px', alignItems: 'baseline', justifyContent: 'space-between' },
      title: { fontWeight: 600, fontSize: '13px' },
      stamp: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      tools: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
      input: {
        flex: '1 1 150px',
        minWidth: 0,
        boxSizing: 'border-box',
        padding: '3px 6px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-secondary, #f6f6f6)',
        color: 'inherit',
        font: 'inherit',
      },
      button: {
        padding: '3px 8px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
      },
      primary: {
        padding: '3px 8px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-interactive-bg-active, #2b4a6f)',
        background: 'var(--dsw-alias-interactive-bg-active, #2b4a6f)',
        color: '#fff',
        font: 'inherit',
        cursor: 'pointer',
      },
      cloud: { display: 'flex', flexWrap: 'wrap', gap: '4px' },
      chip: {
        padding: '1px 6px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        fontSize: '11.5px',
        cursor: 'pointer',
        touchAction: 'manipulation',
      },
      chipActive: {
        padding: '1px 6px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-interactive-bg-active, #2b4a6f)',
        background: 'var(--dsw-alias-interactive-bg-active, #2b4a6f)',
        color: '#fff',
        font: 'inherit',
        fontSize: '11.5px',
        cursor: 'pointer',
      },
      group: {
        color: 'var(--dsw-alias-label-tertiary)',
        fontSize: '10.5px',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      },
      row: {
        display: 'grid',
        gap: '2px',
        padding: '5px 0',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
      },
      link: { color: 'var(--dsw-alias-label-primary)', textDecoration: 'none', fontWeight: 500 },
      meta: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      note: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11.5px' },
      error: { color: 'var(--dsw-alias-state-error-primary, #b42318)', fontSize: '11.5px' },
      empty: {
        padding: '10px',
        border: '1px dashed var(--dsw-alias-border-l1)',
        borderRadius: 'var(--dsw-radius-sm)',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      section: { display: 'grid', gap: '4px' },
    }


    function formatWhen(ts) {
      if (!ts) return ''
      try {
        return new Date(ts).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      } catch {
        return ''
      }
    }

    function topicsOf(data) {
      return data && Array.isArray(data.topics) ? data.topics : []
    }

    function messagesOf(data) {
      return data && Array.isArray(data.messages) ? data.messages : []
    }

    function eventsOf(data) {
      return data && Array.isArray(data.events) ? data.events : []
    }

    function tagsOf(data) {
      return data && Array.isArray(data.tags) ? data.tags : []
    }

    function hasTag(topic, tag) {
      if (!tag) return true
      return (topic.tags || []).indexOf(tag) >= 0 || (topic.auto || []).indexOf(tag) >= 0
    }

    /** Кнопка-чип тега: выбранный подсвечен, повторный клик снимает выбор. */
    function TagChip({ tag, count, selected, onPick, auto }) {
      const style = selected ? S.chipActive : S.chip
      return h(
        'button',
        {
          type: 'button',
          style: auto && !selected ? { ...style, borderStyle: 'dashed' } : style,
          'aria-pressed': selected ? 'true' : 'false',
          onClick: () => onPick(selected ? '' : tag),
        },
        `#${tag}`,
        count === undefined || count === null ? null : h('span', { style: { opacity: 0.75, marginLeft: 4 } }, String(count)),
      )
    }

    function TopicsList({ data, selected, area, status, query, readOnly, onWrite, notice }) {
      const list = useMemo(() => {
        const needle = String(query || '').trim().toLowerCase()
        return topicsOf(data).filter((topic) => {
          if (!hasTag(topic, selected)) return false
          if (area && topic.area !== area) return false
          if (status && topic.status !== status) return false
          if (!needle) return true
          const hay = [topic.title, topic.area, (topic.tags || []).join(' '), (topic.auto || []).join(' ')].join(' ').toLowerCase()
          return hay.indexOf(needle) >= 0
        })
      }, [data, selected, area, status, query])

      if (!data) return null
      if (!list.length) {
        return h('div', { style: S.empty }, selected
          ? 'С этим тегом тем нет. Тег мог быть снят — обновите.'
          : 'Тем с тегами пока нет. Поставьте тег в теме: /tag <тег> в Telegram.')
      }
      const parts = []
      for (const bucket of ['active', 'archive']) {
        const group = list.filter((topic) => topic.status === bucket)
        if (!group.length) continue
        parts.push(h('div', { key: 'h-' + bucket, style: S.group }, bucket === 'active' ? 'Активные' : 'Архив'))
        for (const topic of group.slice(0, 40)) {
          const href = topic.sessionUrl || topic.topicUrl || ''
          parts.push(h(
            'div',
            { key: 't-' + (topic.sessionId || topic.threadId), style: S.row },
            h(
              'div',
              null,
              href
                ? h('a', { href, style: S.link, rel: 'noopener' }, topic.title || ('Тема ' + topic.threadId))
                : h('span', { style: S.link }, topic.title || ('Тема ' + topic.threadId)),
              h('div', { style: S.meta }, [
                topic.threadId ? '#' + topic.threadId : 'General',
                topic.area || '',
                topic.status === 'active' ? 'актив' : 'архив',
              ].filter(Boolean).join(' · ')),
            ),
            h('div', { style: S.cloud },
              (topic.tags || []).map((tag) => h('span', { key: 'm-' + tag, style: S.chip }, `#${tag}`)),
              (topic.auto || []).map((tag) => h('span', { key: 'a-' + tag, style: { ...S.chip, borderStyle: 'dashed', opacity: 0.8 } }, `#${tag}`)),
            ),
            !readOnly && (topic.tags || []).length
              ? h('div', { style: S.cloud },
                (topic.tags || []).map((tag) => h(
                  'button',
                  {
                    key: 'r-' + tag,
                    type: 'button',
                    style: S.button,
                    onClick: () => onWrite('remove', tag, topic),
                  },
                  `Снять #${tag}`,
                )))
              : null,
          ))
        }
        if (group.length > 40) parts.push(h('div', { key: 'more-' + bucket, style: S.empty }, 'и ещё ' + (group.length - 40) + ' — сузьте фильтр'))
      }
      if (notice) parts.push(h('div', { key: 'notice', style: S.note }, notice))
      return parts
    }

    function TagDetail({ data, selected }) {
      if (!selected || !data) return null
      const messages = messagesOf(data).filter((item) => item.tag === selected).slice(0, 20)
      const events = eventsOf(data).filter((item) => item.tag === selected).slice(0, 10)
      return h(
        'div',
        { style: S.section },
        h('div', { style: S.group }, 'Последние сообщения'),
        messages.length
          ? messages.map((item, i) => h(
            'div',
            { key: 'msg-' + i, style: S.row },
            h('div', null,
              h('span', { style: S.meta }, formatWhen(item.ts) + ' · '),
              item.url ? h('a', { href: item.url, style: S.link, rel: 'noopener' }, item.snippet) : h('span', null, item.snippet),
            ),
            h('div', { style: S.meta }, [item.topicTitle, '#' + item.tag].filter(Boolean).join(' · ')),
          ))
          : h('div', { style: S.empty }, 'Сообщений с этим тегом нет: бот индексирует только явные хэштеги в том, что видел сам.'),
        events.length
          ? h('div', { style: S.section },
            h('div', { style: S.group }, 'Аудит: кто и когда'),
            events.map((event, i) => h(
              'div',
              { key: 'ev-' + i, style: S.meta },
              formatWhen(event.at) + ' · ' + [event.action, event.tag ? '#' + event.tag : '', event.source, event.by].filter(Boolean).join(' · '),
            )))
          : null,
      )
    }

    /** Теги текущей сессии: правка через серверный прокси, иначе — только текст. */
    function CurrentSession({ data, sessionId, readOnly, onWrite, notice }) {
      const topic = topicsOf(data).find((item) => item.sessionId === sessionId)
      const [draft, setDraft] = useState('')
      if (!data) return null
      if (!topic) {
        return h('div', { style: S.note }, 'У этой сессии нет темы в боте — теги ставятся в теме Telegram.')
      }
      return h(
        'div',
        { style: S.section },
        h('div', { style: S.group }, 'Эта сессия'),
        h('div', { style: S.cloud },
          (topic.tags || []).length
            ? (topic.tags || []).map((tag) => h('span', { key: 'cs-' + tag, style: S.chip }, `#${tag}`))
            : h('span', { style: S.note }, 'Ручных тегов нет'),
          (topic.auto || []).map((tag) => h('span', { key: 'ca-' + tag, style: { ...S.chip, borderStyle: 'dashed', opacity: 0.8 } }, `#${tag}`)),
        ),
        readOnly
          ? h('div', { style: S.note }, 'Запись выключена: на сервере нет токена тегов. Ставить и снимать — в Telegram.')
          : h('div', { style: S.tools },
            h('input', {
              style: S.input,
              value: draft,
              placeholder: 'новый тег',
              'aria-label': 'новый тег',
              onChange: (event) => setDraft(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && draft.trim()) {
                  onWrite('add', draft.trim(), topic)
                  setDraft('')
                }
              },
            }),
            h('button', {
              type: 'button',
              style: S.primary,
              onClick: () => {
                if (!draft.trim()) return
                onWrite('add', draft.trim(), topic)
                setDraft('')
              },
            }, 'Добавить'),
          ),
        notice ? h('div', { style: S.note }, notice) : null,
      )
    }

    function TagsAction(props) {
      const sessionId = String(props.sessionId || '')
      const [open, setOpen] = useState(false)
      const [state, setState] = useState({ phase: 'idle', data: null, error: '', at: 0, failed: false })
      const [, setTick] = useState(0)
      const [selected, setSelected] = useState('')
      const [query, setQuery] = useState('')
      const [area, setArea] = useState('')
      const [status, setStatus] = useState('')
      const [notice, setNotice] = useState('')
      const rootRef = useRef(null)
      const panelRef = useRef(null)

      const load = async () => {
        try {
          const res = await fetch(API + '/state', { cache: 'no-store', credentials: 'same-origin' })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body || body.ok !== true) {
            setState((prev) => ({
              phase: prev.data ? 'stale' : 'error',
              data: prev.data,
              at: prev.at,
              failed: true,
              error: (body && body.message) || ('HTTP ' + res.status),
            }))
            return
          }
          setState({ phase: 'ready', data: body, at: Date.now(), failed: false, error: '' })
        } catch (error) {
          setState((prev) => ({
            phase: prev.data ? 'stale' : 'error',
            data: prev.data,
            at: prev.at,
            failed: true,
            error: String((error && error.message) || error),
          }))
        }
      }

      useEffect(() => {
        if (!open) return undefined
        load()
        const refresh = setInterval(load, REFRESH_MS)
        const ticker = setInterval(() => setTick((n) => n + 1), TICK_MS)
        return () => {
          clearInterval(refresh)
          clearInterval(ticker)
        }
      }, [open])

      useEffect(() => {
        if (!open) return undefined
        const onPointer = (event) => {
          const insideRoot = rootRef.current !== null && rootRef.current.contains(event.target)
          const insidePanel = panelRef.current !== null && panelRef.current.contains(event.target)
          if (!insideRoot && !insidePanel) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') {
            setOpen(false)
            if (rootRef.current) {
              const trigger = rootRef.current.querySelector('button')
              if (trigger) trigger.focus()
            }
          }
        }
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onPointer)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const data = state.data
      const readOnly = !data || !data.proxy || data.proxy.readOnly !== false
      const counts = useMemo(() => (data ? data.totals || {} : {}), [data])

      const write = async (action, tag, topic) => {
        setNotice('')
        if (!topic) {
          setNotice('У сессии нет темы в боте — тег ставится в Telegram.')
          return
        }
        try {
          const res = await fetch(API + '/tag', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              action,
              tag,
              chatId: topic.chatId,
              threadId: topic.threadId,
            }),
          })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body || body.ok !== true) {
            setNotice((body && body.message) || ('Ошибка ' + res.status))
            return
          }
          setNotice(action === 'remove' ? `Снял #${tag}` : `Добавил #${tag}`)
          load()
        } catch (error) {
          setNotice('Нет связи с сервером тегов: ' + String((error && error.message) || error))
        }
      }

      const stampText = (() => {
        if (!state.at) return 'загрузка…'
        if (state.failed) return 'нет связи · данные от ' + new Date(state.at).toLocaleTimeString('ru-RU')
        const sec = Math.max(0, Math.round((Date.now() - state.at) / 1000))
        return 'обновлено ' + (sec < 5 ? 'только что' : sec + ' с назад')
      })()

      const areas = useMemo(() => {
        const set = new Set()
        for (const topic of topicsOf(data)) if (topic.area) set.add(topic.area)
        const auto = data && data.auto && data.auto.areas ? data.auto.areas : {}
        for (const key of Object.keys(auto)) set.add(key)
        return [...set].sort()
      }, [data])

      const panel = h(
        'div',
        {
          ref: panelRef,
          style: S.panel,
          role: 'dialog',
          'aria-label': 'Окно тегов',
          'aria-modal': 'false',
          'data-stratum-tags': 'panel',
        },
        h('div', { style: S.head },
          h('div', { style: S.title }, '🏷 Теги',
            data && counts.topics !== undefined ? h('span', { style: S.meta }, ' · ' + counts.topics + ' тем') : null),
          h('div', { style: S.stamp, 'aria-live': 'polite' }, stampText),
        ),
        h('div', { style: S.tools },
          h('button', { type: 'button', style: S.button, onClick: load }, 'Обновить'),
          h('button', { type: 'button', style: S.button, onClick: () => setOpen(false), 'aria-label': 'Закрыть окно тегов' }, 'Закрыть'),
          readOnly ? h('span', { style: S.note }, 'только чтение') : h('span', { style: S.note }, 'запись через сервер'),
        ),
        h('div', { style: S.tools },
          h('input', {
            style: S.input,
            type: 'search',
            value: query,
            placeholder: 'поиск: тег, тема, слово',
            'aria-label': 'поиск по тегам и темам',
            onChange: (event) => setQuery(event.target.value),
          }),
          h('select', {
            style: S.input,
            'aria-label': 'область',
            value: area,
            onChange: (event) => setArea(event.target.value),
          }, h('option', { value: '' }, 'все области'), areas.map((item) => h('option', { key: item, value: item }, item))),
          h('select', {
            style: S.input,
            'aria-label': 'статус',
            value: status,
            onChange: (event) => setStatus(event.target.value),
          },
          h('option', { value: '' }, 'все'),
          h('option', { value: 'active' }, 'активные'),
          h('option', { value: 'archive' }, 'архив')),
        ),
        state.error ? h('div', { style: S.error }, state.error) : null,
        h('div', { style: S.cloud },
          tagsOf(data).slice(0, 60).map((item) => h(TagChip, {
            key: 'cloud-' + item.tag,
            tag: item.tag,
            count: item.count,
            selected: selected === item.tag,
            onPick: (tag) => setSelected(tag),
          })),
          data && data.auto && data.auto.status
            ? Object.keys(data.auto.status).filter((tag) => data.auto.status[tag] > 0).map((tag) => h(TagChip, {
              key: 'auto-' + tag,
              tag,
              count: data.auto.status[tag],
              auto: true,
              selected: selected === tag,
              onPick: (value) => setSelected(value),
            }))
            : null,
          data && data.auto && data.auto.areas
            ? Object.keys(data.auto.areas).map((tag) => h(TagChip, {
              key: 'area-' + tag,
              tag,
              count: data.auto.areas[tag],
              auto: true,
              selected: selected === tag,
              onPick: (value) => setSelected(value),
            }))
            : null,
        ),
        !data && state.phase === 'error'
          ? h('div', { style: S.empty }, 'Данные недоступны: сервер тегов не ответил. Панель повторит запрос через минуту.')
          : null,
        data
          ? h('div', { style: S.section },
            h(CurrentSession, { data, sessionId, readOnly, onWrite: write, notice }),
            h(TopicsList, {
              data,
              selected,
              area,
              status,
              query,
              readOnly,
              onWrite: write,
              notice: '',
            }),
            h(TagDetail, { data, selected }))
          : null,
        h('div', { style: S.meta }, 'магазин один — tgbridge · обновление раз в минуту · ссылки: сессия и Telegram'),
      )

      const body = open
        ? createPortal
          ? createPortal(panel, document.body)
          : panel
        : null

      return h(
        'span',
        { ref: rootRef, style: { display: 'inline-flex' } },
        h('button', {
          type: 'button',
          style: S.trigger,
          'aria-expanded': open ? 'true' : 'false',
          'aria-haspopup': 'dialog',
          title: 'Теги: окно магазина tgbridge',
          onClick: () => setOpen((value) => !value),
        }, '🏷', h('span', { style: { fontSize: '11.5px' } }, selected ? '#' + selected : 'Теги')),
        body,
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              // list-слот: id обязателен и свой — иначе заняли бы чужую ячейку.
              name: SLOT,
              id: SLOT_ID,
              order: SLOT_ORDER,
              label: 'Теги',
              inject: (sessionId) => ({ sessionId }),
            },
            TagsAction,
          ),
        )
      },
    }
  },
})
