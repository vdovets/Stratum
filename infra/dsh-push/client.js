/**
 * @file client.js
 * @role Client half of `@stratum/push`: the «Уведомления» settings screen
 *   (включить, проверить, отключить, состояние подписки) и тихий heartbeat
 *   «вкладка видима», по которому хост не будит телефон зря.
 * @exports —
 * @uses window.__ModuleLoader__ (DSH client plugin), Slot «settings.section»,
 *   Push API, Notification API, Service Worker API
 * @invariants
 * - Разрешение спрашивается ТОЛЬКО по нажатию: iOS молча игнорирует запрос не
 *   из жеста, а повторный запрос после отказа не показывается вовсе.
 * - Ничего не отправляется без токена из `<meta name="stratum-push">`: сервер
 *   отвечает 403, и экран честно пишет «нет доступа к каналу», а не «готово».
 * - В обычной вкладке Safari push недоступен: экран объясняет порядок
 *   «Поделиться → На экран Домой» вместо того, чтобы предлагать кнопку-обманку.
 */
window.__ModuleLoader__.load({
  id: '@stratum/push',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useState } = React

    /** Имя заголовка повторяет константу host-части (`PUSH_TOKEN_HEADER`). */
    const TOKEN_HEADER = 'x-stratum-push'
    const TOKEN_META = 'stratum-push'
    /** Heartbeat: раз в 30 с, пока вкладка видима. */
    const HEARTBEAT_MS = 30_000

    const S = {
      root: {
        display: 'grid',
        gap: '12px',
        maxWidth: '760px',
        color: 'var(--dsw-alias-label-primary, #1f2430)',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '14px',
        lineHeight: '22px',
      },
      title: { margin: 0, fontSize: '18px', fontWeight: 600 },
      intro: { margin: 0, fontSize: '13px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      card: {
        display: 'grid',
        gap: '10px',
        padding: '14px 16px',
        borderRadius: '10px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.22))',
      },
      row: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' },
      button: {
        font: 'inherit',
        cursor: 'pointer',
        padding: '6px 14px',
        borderRadius: '8px',
        border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.3))',
        background: 'var(--dsw-alias-bg-primary, #fff)',
        color: 'inherit',
      },
      primary: {
        background: 'var(--dsw-alias-state-business-primary, #2563eb)',
        borderColor: 'transparent',
        color: '#fff',
      },
      disabled: { opacity: 0.55, cursor: 'default' },
      ok: { color: 'var(--dsw-alias-state-success-primary, #15803d)' },
      warn: { color: 'var(--dsw-alias-state-warning-primary, #a16207)' },
      error: { color: 'var(--dsw-alias-state-error-primary, #b91c1c)' },
      note: { fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary, #55606e)' },
      list: { margin: 0, paddingLeft: '20px', fontSize: '13px' },
    }

    /** @returns {{ standalone: boolean, ios: boolean, secure: boolean }} */
    function environment() {
      const ua = navigator.userAgent
      const ios = /iPad|iPhone|iPod/u.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      const standalone = window.navigator.standalone === true
        || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
      return { standalone, ios, secure: window.isSecureContext }
    }

    /** base64url VAPID-ключ → байты для `applicationServerKey`. */
    function urlBase64ToBytes(value) {
      const normalized = value.replaceAll('-', '+').replaceAll('_', '/')
      const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
      const raw = window.atob(padded)
      const bytes = new Uint8Array(raw.length)
      for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
      return bytes
    }

    function pushToken() {
      const meta = document.querySelector(`meta[name="${TOKEN_META}"]`)
      return typeof meta?.content === 'string' ? meta.content : ''
    }

    async function call(path, options = {}) {
      const token = pushToken()
      const response = await fetch(path, {
        ...options,
        headers: {
          ...(options.headers ?? {}),
          ...(token === '' ? {} : { [TOKEN_HEADER]: token }),
        },
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`)
      return body
    }

    /**
     * Состояние канала: поддержка, разрешение, подписка, устройства на сервере.
     * @returns {{ support: boolean, permission: string, subscribed: boolean,
     *   devices: number, version: string|null, loading: boolean, error: string|null }}
     */
    function usePushState() {
      const [state, setState] = useState(() => ({
        support: typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
        permission: typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default',
        subscribed: false,
        devices: 0,
        version: null,
        loading: true,
        error: null,
      }))

      const refresh = useCallback(async () => {
        const support = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
        let subscribed = false
        if (support) {
          try {
            const registration = await navigator.serviceWorker.getRegistration('/')
            subscribed = (await registration?.pushManager?.getSubscription()) !== null
              && (await registration?.pushManager?.getSubscription()) !== undefined
          } catch {
            subscribed = false
          }
        }
        let devices = 0
        let version = null
        let error = null
        try {
          const status = await call('/push/status')
          devices = Array.isArray(status.devices) ? status.devices.length : 0
          version = typeof status.version === 'string' ? status.version : null
        } catch (failure) {
          error = failure instanceof Error ? failure.message : String(failure)
        }
        setState({
          support,
          permission: support ? Notification.permission : 'default',
          subscribed,
          devices,
          version,
          loading: false,
          error,
        })
      }, [])

      return { ...state, refresh }
    }

    function NotificationsSection() {
      const push = usePushState()
      const env = useMemo(environment, [])
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState(null)

      useEffect(() => {
        void push.refresh()
        if (navigator.serviceWorker?.addEventListener === undefined) return undefined
        const onChange = () => { void push.refresh() }
        navigator.serviceWorker.addEventListener('controllerchange', onChange)
        return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange)
      }, [push.refresh])

      const enable = useCallback(async () => {
        setBusy(true)
        setMessage(null)
        try {
          const permission = await Notification.requestPermission()
          if (permission !== 'granted') {
            setMessage({ kind: 'error', text: 'Разрешение не выдано. Это можно сделать в настройках iPhone: Настройки → Уведомления → Стратум.' })
            return
          }
          await navigator.serviceWorker.register('/sw.js', { scope: '/' })
          const registration = await navigator.serviceWorker.ready
          const { key } = await call('/push/vapid')
          const existing = await registration.pushManager.getSubscription()
          const subscription = existing ?? await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToBytes(key),
          })
          const json = subscription.toJSON()
          const result = await call('/push/subscribe', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ subscription: { endpoint: subscription.endpoint, keys: json.keys } }),
          })
          setMessage({ kind: 'ok', text: `Готово. Устройств подписано: ${result.count}.` })
        } catch (failure) {
          setMessage({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          setBusy(false)
          await push.refresh()
        }
      }, [push.refresh])

      const disable = useCallback(async () => {
        setBusy(true)
        setMessage(null)
        try {
          const registration = await navigator.serviceWorker.getRegistration('/')
          const subscription = await registration?.pushManager?.getSubscription()
          if (subscription !== null && subscription !== undefined) {
            await call('/push/unsubscribe', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ endpoint: subscription.endpoint }),
            })
            await subscription.unsubscribe()
          }
          setMessage({ kind: 'ok', text: 'Устройство отписано. Уведомления на него больше не приходят.' })
        } catch (failure) {
          setMessage({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          setBusy(false)
          await push.refresh()
        }
      }, [push.refresh])

      const sendTest = useCallback(async () => {
        setBusy(true)
        setMessage(null)
        try {
          const result = await call('/push/test', { method: 'POST' })
          setMessage(result.ok
            ? { kind: 'ok', text: 'Проверка отправлена. Если уведомление не появилось — смотрите настройки iOS.' }
            : { kind: 'error', text: 'Отправлять некуда: ни одного устройства не подписано.' })
        } catch (failure) {
          setMessage({ kind: 'error', text: failure instanceof Error ? failure.message : String(failure) })
        } finally {
          setBusy(false)
        }
      }, [])

      const statusText = push.loading
        ? 'Проверяю состояние…'
        : !env.secure
          ? 'Страница открыта не по HTTPS: push невозможен.'
          : !push.support
            ? 'Этот браузер не умеет push из веб-приложения.'
            : push.permission === 'denied'
              ? 'Уведомления запрещены в настройках устройства.'
              : push.subscribed
                ? 'Устройство подписано.'
                : 'Подписки нет.'

      const needHomeScreen = env.ios && !env.standalone
      const canEnable = push.support && env.secure && !needHomeScreen && push.permission !== 'denied'
      const canUse = push.support && push.subscribed

      return h('div', { style: S.root },
        h('h2', { style: S.title }, 'Уведомления'),
        h('p', { style: S.intro },
          'Агент присылает на телефон конец хода, вопрос подтверждения, вопрос агента и конец фонового задания. Сам канал — системные push-уведомления, без Telegram.'),

        needHomeScreen
          ? h('div', { style: S.card },
            h('div', { style: { ...S.note, ...S.warn } }, 'На iPhone push работают только у приложения с домашнего экрана.'),
            h('ol', { style: S.list },
              h('li', null, 'Откройте приложение «Стратум» (значок на домашнем экране).'),
              h('li', null, 'Если значка нет: «Поделиться» → «На экран Домой», и откройте именно значок.'),
              h('li', null, 'Вернитесь на этот экран и нажмите «Включить уведомления».'),
            ))
          : h('div', { style: S.card },
            h('div', { style: S.row },
              h('span', null, statusText),
              h('span', { style: push.subscribed ? S.ok : S.warn }, push.subscribed ? '● подписка активна' : '○ подписки нет'),
            ),
            h('div', { style: S.row },
              h('button', {
                type: 'button',
                style: { ...S.button, ...S.primary, ...(busy || !canEnable ? S.disabled : {}) },
                disabled: busy || !canEnable,
                onClick: enable,
              }, push.subscribed ? 'Переподписать это устройство' : 'Включить уведомления'),
              h('button', {
                type: 'button',
                style: { ...S.button, ...(busy || !canUse ? S.disabled : {}) },
                disabled: busy || !canUse,
                onClick: sendTest,
              }, 'Проверить'),
              h('button', {
                type: 'button',
                style: { ...S.button, ...(busy || !canUse ? S.disabled : {}) },
                disabled: busy || !canUse,
                onClick: disable,
              }, 'Отключить'),
            ),
            message === null ? null : h('div', { role: 'status', style: message.kind === 'ok' ? S.ok : S.error }, message.text),
            push.error === null ? null : h('div', { style: { ...S.note, ...S.warn } }, `Сервер: ${push.error}`),
          ),

        h('div', { style: S.card },
          h('div', { style: S.note },
            `Подписано устройств: ${push.devices}. Версия канала: ${push.version ?? '—'}.`,
          ),
          h('ul', { style: S.list },
            h('li', null, 'Конец хода — когда агент закончил, упал или упёрся в лимит токенов.'),
            h('li', null, 'Подтверждение и вопрос — когда агент ждёт ответа.'),
            h('li', null, 'Фоновое задание — когда закончилось, а результат никто не ждал.'),
            h('li', null, 'Пока вкладка открыта и видима, телефон молчит: вы и так смотрите.'),
          ),
          h('div', { style: S.note },
            'Отключить все устройства: в профиле DSH у записи stratum-push удалить подписки; уведомления при этом не ломают работу агента.'),
        ),
      )
    }

    /**
     * Heartbeat видимости: без него телефон будится даже когда человек смотрит
     * на ответ. «Человек здесь» = вкладка видима И окно в фокусе: вкладка,
     * спрятанная за другим окном, — это «его нет», и уведомление уместно.
     */
    function startHeartbeat() {
      const here = () => document.visibilityState === 'visible'
        && (typeof document.hasFocus !== 'function' || document.hasFocus())
      const beat = async (visible = here()) => {
        try {
          await call('/push/hello', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ visible }),
          })
        } catch {
          // Канал ещё не включён или страница без токена — молчим: это не ошибка экрана.
        }
      }
      void beat()
      const timer = window.setInterval(() => {
        if (here()) void beat(true)
      }, HEARTBEAT_MS)
      const onVisibility = () => { void beat(here()) }
      const onFocus = () => { void beat(true) }
      const onBlur = () => { void beat(false) }
      document.addEventListener('visibilitychange', onVisibility)
      window.addEventListener('focus', onFocus)
      window.addEventListener('blur', onBlur)
      return () => {
        window.clearInterval(timer)
        document.removeEventListener('visibilitychange', onVisibility)
        window.removeEventListener('focus', onFocus)
        window.removeEventListener('blur', onBlur)
        void beat(false)
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(startHeartbeat)
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'notifications', order: 40, label: 'Уведомления' },
            NotificationsSection,
          ),
        )
      },
    }
  },
})
