/**
 * Client half of «Публичная ссылка на сессию»: a compact button in the session
 * header ("Публичная ссылка") that creates, copies and revokes a public
 * read-only snapshot link for the current session (for Perplexity and other
 * external readers). It only calls the plugin's same-origin routes.
 */
window.__ModuleLoader__.load({
  id: '@stratum/public-session-link',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    let createPortal
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    const API = '/api/stratum-public-link'
    const SLOT = 'conversation.session.header.actions'
    const SLOT_ID = 'stratum-public-link'
    const SLOT_ORDER = 25
    const NS = 'stratum.publicSessionLink'

    const en = {
      trigger: 'Public link',
      title: 'Public session snapshot',
      lead: 'A static read-only copy of this session. Anyone with the link reads it without signing in — handy for external readers such as Perplexity.',
      ttl: 'Valid for',
      ttl1: '1 hour',
      ttl24: '24 hours',
      ttl168: '7 days',
      create: 'Create link',
      creating: 'Creating…',
      none: 'No public links for this session yet.',
      links: 'Links',
      copy: 'Copy',
      copied: 'Copied',
      revoke: 'Revoke',
      revoking: 'Revoking…',
      close: 'Close',
      secret: 'The link is a password: do not publish it. The snapshot is static — new messages will not appear in it.',
      messages: 'messages',
      until: 'until',
      txt: 'Plain text',
      error: 'Error',
      badSession: 'No session selected.',
      copyFailed: 'Copy failed — select the link and copy it manually.',
    }
    const ru = {
      trigger: 'Публичная ссылка',
      title: 'Публичный снимок сессии',
      lead: 'Статическая копия сессии только для чтения. Кто угодно со ссылкой прочитает её без входа — удобно для внешних читателей вроде Perplexity.',
      ttl: 'Срок действия',
      ttl1: '1 час',
      ttl24: '24 часа',
      ttl168: '7 дней',
      create: 'Создать ссылку',
      creating: 'Создаю…',
      none: 'Публичных ссылок на эту сессию пока нет.',
      links: 'Ссылки',
      copy: 'Копировать',
      copied: 'Скопировано',
      revoke: 'Отозвать',
      revoking: 'Отзываю…',
      close: 'Закрыть',
      secret: 'Ссылка — это пароль: не публикуйте её. Снимок статичный — новые сообщения в нём не появятся.',
      messages: 'сообщений',
      until: 'до',
      txt: 'Текст',
      error: 'Ошибка',
      badSession: 'Сессия не выбрана.',
      copyFailed: 'Не скопировалось — выделите ссылку и скопируйте вручную.',
    }

    const S = {
      wrap: { display: 'inline-flex', position: 'relative' },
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
        width: 'min(460px, calc(100vw - 24px))',
        maxHeight: 'min(78vh, 680px)',
        overflow: 'auto',
        display: 'grid',
        gap: '10px',
        padding: '12px',
        borderRadius: 'var(--dsw-radius-md)',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-base)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        wordBreak: 'break-word',
        overscrollBehavior: 'contain',
      },
      head: { display: 'flex', gap: '8px', alignItems: 'baseline', justifyContent: 'space-between' },
      title: { fontWeight: 600, fontSize: '13px' },
      note: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11.5px', margin: 0 },
      row: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
      select: {
        padding: '3px 6px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'inherit',
        font: 'inherit',
      },
      linkInput: {
        flex: '1 1 170px',
        minWidth: 0,
        boxSizing: 'border-box',
        padding: '4px 6px',
        borderRadius: 'var(--dsw-radius-sm)',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-layer-1)',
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
        border: '1px solid var(--dsw-alias-button-primary-fill)',
        background: 'var(--dsw-alias-button-primary-fill)',
        color: 'var(--dsw-alias-label-primary-foreground)',
        font: 'inherit',
        cursor: 'pointer',
      },
      item: {
        display: 'grid',
        gap: '4px',
        padding: '6px 0',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
      },
      meta: { color: 'var(--dsw-alias-label-tertiary)', fontSize: '11px' },
      error: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '11.5px' },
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

    function PublicLinkAction(props) {
      const sessionId = String(props.sessionId || '')
      const tProp = props.t
      const t = (key) => (typeof tProp === 'function' ? tProp(key) : ru[key] || en[key] || key)
      const [open, setOpen] = useState(false)
      const [items, setItems] = useState([])
      const [ttl, setTtl] = useState('168')
      const [busy, setBusy] = useState('')
      const [created, setCreated] = useState(null)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const rootRef = useRef(null)
      const panelRef = useRef(null)
      const aliveRef = useRef(true)

      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])

      const load = async () => {
        if (!sessionId) return
        try {
          const res = await fetch(`${API}/list?sessionId=${encodeURIComponent(sessionId)}`, {
            cache: 'no-store',
            credentials: 'same-origin',
          })
          const body = await res.json().catch(() => null)
          if (!aliveRef.current) return
          if (res.ok && body && body.ok === true) setItems(Array.isArray(body.items) ? body.items : [])
        } catch { /* список необязателен */ }
      }

      useEffect(() => {
        if (open) load()
      }, [open, sessionId])

      useEffect(() => {
        if (!open) return undefined
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        const onDown = (event) => {
          if (rootRef.current && rootRef.current.contains(event.target)) return
          if (panelRef.current && panelRef.current.contains(event.target)) return
          setOpen(false)
        }
        document.addEventListener('keydown', onKey)
        document.addEventListener('mousedown', onDown)
        return () => {
          document.removeEventListener('keydown', onKey)
          document.removeEventListener('mousedown', onDown)
        }
      }, [open])

      const create = async () => {
        if (!sessionId) { setError(t('badSession')); return }
        setBusy('create')
        setError('')
        setNotice('')
        try {
          const res = await fetch(`${API}/create`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, ttlHours: Number(ttl) }),
          })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body || body.ok !== true) {
            throw new Error((body && (body.message || body.error)) || `HTTP ${res.status}`)
          }
          if (!aliveRef.current) return
          setCreated(body)
          await load()
        } catch (e) {
          if (aliveRef.current) setError(`${t('error')}: ${String((e && e.message) || e)}`)
        } finally {
          if (aliveRef.current) setBusy('')
        }
      }

      const revoke = async (token) => {
        setBusy(token)
        setError('')
        try {
          const res = await fetch(`${API}/revoke`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ token }),
          })
          const body = await res.json().catch(() => null)
          if (!res.ok || !body || body.ok !== true) {
            throw new Error((body && (body.message || body.error)) || `HTTP ${res.status}`)
          }
          if (!aliveRef.current) return
          if (created && created.token === token) setCreated(null)
          await load()
        } catch (e) {
          if (aliveRef.current) setError(`${t('error')}: ${String((e && e.message) || e)}`)
        } finally {
          if (aliveRef.current) setBusy('')
        }
      }

      const copy = async (value) => {
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(value)
          } else {
            throw new Error('no clipboard')
          }
          setNotice(t('copied'))
          setTimeout(() => { if (aliveRef.current) setNotice('') }, 1800)
        } catch {
          setError(t('copyFailed'))
        }
      }

      const linkRow = (item) => h('div', { key: item.token, style: S.item },
        h('div', { style: S.row },
          h('input', {
            type: 'text',
            readOnly: true,
            value: item.link,
            style: S.linkInput,
            'aria-label': t('links'),
            onFocus: (e) => { try { e.target.select() } catch { /* ignore */ } },
          }),
          h('button', { type: 'button', style: S.button, onClick: () => copy(item.link) }, t('copy')),
          h('button', {
            type: 'button',
            style: S.button,
            disabled: busy === item.token,
            onClick: () => revoke(item.token),
          }, busy === item.token ? t('revoking') : t('revoke')),
        ),
        h('div', { style: S.row },
          h('button', { type: 'button', style: S.button, onClick: () => copy(item.txtLink) }, `${t('txt')}: ${t('copy')}`),
          h('span', { style: S.meta },
            `${item.messages} ${t('messages')} · ${t('until')} ${formatWhen(item.expiresAt)}`),
        ),
      )

      const allItems = created && !items.some((it) => it.token === created.token)
        ? [{ token: created.token, link: created.link, txtLink: created.txtLink, messages: created.messages, expiresAt: created.expiresAt, active: true }, ...items]
        : items

      const panel = h('div', { ref: panelRef, style: S.panel, role: 'dialog', 'aria-label': t('title') },
        h('div', { style: S.head },
          h('span', { style: S.title }, t('title')),
          h('button', { type: 'button', style: S.button, 'aria-label': t('close'), onClick: () => setOpen(false) }, '✕'),
        ),
        h('p', { style: S.note }, t('lead')),
        h('div', { style: S.row },
          h('label', { style: S.note, htmlFor: `stratum-public-ttl-${sessionId}` }, t('ttl')),
          h('select', {
            id: `stratum-public-ttl-${sessionId}`,
            style: S.select,
            value: ttl,
            onChange: (e) => setTtl(e.target.value),
          },
          h('option', { value: '1' }, t('ttl1')),
          h('option', { value: '24' }, t('ttl24')),
          h('option', { value: '168' }, t('ttl168')),
          ),
          h('button', {
            type: 'button',
            style: S.primary,
            disabled: busy === 'create',
            onClick: create,
          }, busy === 'create' ? t('creating') : t('create')),
        ),
        notice ? h('div', { style: S.meta }, notice) : null,
        error ? h('div', { role: 'alert', style: S.error }, error) : null,
        allItems.length === 0
          ? h('p', { style: S.note }, t('none'))
          : h('div', { style: S.section }, allItems.map(linkRow)),
        h('p', { style: S.note }, t('secret')),
      )

      return h('span', { ref: rootRef, style: S.wrap },
        h('button', {
          type: 'button',
          style: S.trigger,
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': t('trigger'),
          title: t('trigger'),
          onClick: () => { setOpen((v) => !v); setError(''); setNotice('') },
        },
          h('span', { 'aria-hidden': 'true' }, '🔗'),
          h('span', { style: { fontSize: '11.5px' } }, t('trigger')),
        ),
        open ? (typeof createPortal === 'function' ? createPortal(panel, document.body) : panel) : null,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect?.(() => ctx.locale.register(NS, { en, ru }), 'stratum-public-link: dictionaries')
        ctx.slots.inject(SLOT, () =>
          ctx.slots.register(
            {
              name: SLOT,
              id: SLOT_ID,
              order: SLOT_ORDER,
              label: () => ctx.locale.bind(NS)('trigger'),
              locale: NS,
              inject: (sessionId) => ({ sessionId }),
            },
            PublicLinkAction,
          ),
        )
      },
    }
  },
})
