/**
 * @file client.js
 * @role Клиент-половина `@stratum/reconnect`: сторож связи в вебе и PWA.
 *   Сам DSH подключается заново (экспоненциальный backoff в
 *   `ConnectionController`), но четыре сценария он не закрывает: (1) вкладка/PWA
 *   была усыплена, сокет умер без события `close` — реакция на `online/offline`
 *   есть, на `visibilitychange`/`pageshow` нет; (2) retry-цикл «прилип» и
 *   продолжается дольше, чем человек готов ждать; (3) после рестарта `dsh`
 *   подписка может закрыться — тогда спасает только свежая генерация;
 *   (4) журнал сессии умер терминально (`openState: 'error'`) — новая генерация
 *   его не открывает, и без перезагрузки страницы переписка остаётся пустой.
 *   Здесь: сторож, человеческий индикатор и починка журнала; страницу плагин
 *   не перезагружает.
 * @exports window.__ModuleLoader__ registration (`policy` — для тестов)
 * @uses React (слот `conversation.session.header.actions`), сервисы `connection` и `sessions`
 * @invariants
 * - `reconnect()` вызывается только когда человек онлайн и не чаще
 *   `FORCE_EVERY_MS`: сторож не спорит с backoff контроллера, а будит его.
 * - Плагин не перезагружает страницу: восстановление — это новая генерация.
 * - Журнал переоткрывается только при `openState: 'error'` и не больше
 *   `HEAL_ATTEMPTS` раз на одну поломку: иначе сторож зациклится на мёртвом сервере.
 * - Снимок стора меняется только на переходах: `useSyncExternalStore` не любит
 *   новые объекты на каждый тик.
 * - Всё живёт внутри IIFE: топ-уровневые имена в combo-скрипте общие для всех
 *   плагинов страницы, свои функции нельзя выносить наружу.
 */
;(function reconnectBundle() {
  /** Сколько «не подключено» считаем застрявшим повтором. */
  const STUCK_MS = 45000
  /** Не форсировать чаще: иначе сторож спорит сам с собой. */
  const FORCE_EVERY_MS = 30000
  /** Столько скрытой вкладки — считаем, что сокет мог умереть во сне. */
  const WAKE_MS = 30000
  /** Сколько секунд показывать «связь восстановлена». */
  const RESTORED_MS = 8000
  /** Период проверки сторожа и обновления счётчика на чипе. */
  const TICK_MS = 5000
  /** Сколько раз переоткрываем журнал на одну поломку: сервер может быть ещё не готов. */
  const HEAL_ATTEMPTS = 2

  const SLOT = 'conversation.session.header.actions'
  const SLOT_ID = 'stratum-reconnect'
  const SLOT_ORDER = 40

  /**
   * Решение сторожа: будить ли соединение прямо сейчас.
   * Чистая функция — правило «когда» проверяется тестом без браузера.
   * @param {{state?:string, now:number, downSince:number|null, hiddenFor:number|null,
   *   lastForced:number|null, online:boolean, wake?:boolean}} input
   * @returns {'reconnect'|'wait'}
   */
  function decideRecovery(input) {
    if (!input.online) return 'wait'
    // Один и тот же потолок для всех путей: сторож не спорит сам с собой.
    if (input.lastForced !== null && input.now - input.lastForced < FORCE_EVERY_MS) return 'wait'
    // Свежий взгляд после сна или bfcache: даже «connected» не доказывает, что сокет жив.
    if (input.wake === true) return 'reconnect'
    if (input.hiddenFor !== null && input.hiddenFor >= WAKE_MS) return 'reconnect'
    if (input.state === 'connected' || input.downSince === null) return 'wait'
    if (input.now - input.downSince < STUCK_MS) return 'wait'
    return 'reconnect'
  }

  /**
   * Что показывать человеку: молчание, «переподключаюсь» или «восстановлена».
   * @param {{state?:string, now:number, recoveredAt:number|null, restoredMs?:number}} input
   * @returns {'quiet'|'reconnecting'|'restored'}
   */
  function phaseOf(input) {
    const restoredMs = input.restoredMs === undefined ? RESTORED_MS : input.restoredMs
    if (input.state === 'connected') {
      return input.recoveredAt !== null && input.now - input.recoveredAt < restoredMs ? 'restored' : 'quiet'
    }
    // До первого исхода (state === undefined) молчим: не пугаем «нет связи» на старте.
    return input.state === undefined ? 'quiet' : 'reconnecting'
  }

  /**
   * Правило починки журнала: переоткрывать только реально сломанное.
   * Клиент сам ставит `openState: 'error'`, когда поток истории закрылся
   * терминально; `cold` и `open` трогать нельзя — там открывать нечего.
   * @param {{openState?: string}|undefined} snapshot - снимок сессии
   * @returns {boolean} true — журнал надо переоткрыть
   */
  function needsResync(snapshot) {
    return snapshot !== undefined && snapshot !== null && snapshot.openState === 'error'
  }

  /**
   * Переоткрыть журналы сессий, у которых поток истории умер терминально.
   * `Session.resync()` в публичное лицо (`ISession`) не входит, поэтому зовём
   * его по факту наличия: если DSH переименует метод, сторож промолчит, а не
   * сломается. Счётчик попыток не даёт зациклиться на недоступном сервере.
   * @param {{sessions?: object, attempts: Map<string, number>, report: (message: string) => void}} input
   * @returns {number} сколько журналов отправлено на переоткрытие
   */
  function healJournals(input) {
    const { sessions, attempts, report } = input
    if (sessions === undefined || sessions === null) return 0
    const read = sessions.list
    const snapshot = read !== undefined && typeof read.getSnapshot === 'function' ? read.getSnapshot() : undefined
    // Публичный список — это `ids` и `byId` (а не `items` из снимка менеджера).
    const ids = snapshot !== undefined && snapshot !== null && Array.isArray(snapshot.ids)
      ? snapshot.ids
      : (snapshot !== undefined && snapshot !== null && typeof snapshot.byId === 'object' && snapshot.byId !== null
        ? Object.keys(snapshot.byId)
        : [])
    let healed = 0
    for (const id of ids) {
      if (typeof id !== 'string') continue
      let binding
      try {
        binding = sessions.binding(id)
      } catch (error) {
        report('session lookup failed: ' + String(error))
        continue
      }
      const session = binding === undefined || binding === null ? undefined : binding.session
      if (session === undefined || session === null) continue
      const state = typeof session.getSnapshot === 'function' ? session.getSnapshot() : undefined
      if (!needsResync(state)) {
        // Снимаем счётчик только когда журнал действительно открыт: иначе медленный
        // resync (openState: loading) обнулял бы лимит на каждом тике.
        if (state !== undefined && state !== null && state.openState === 'open') attempts.delete(id)
        continue
      }
      const used = attempts.get(id) ?? 0
      if (used >= HEAL_ATTEMPTS) continue
      if (typeof session.resync !== 'function') {
        attempts.set(id, HEAL_ATTEMPTS)
        report('journal is broken but this DSH exposes no resync: ' + id)
        continue
      }
      attempts.set(id, used + 1)
      healed += 1
      report('reopening the session journal: ' + id)
      try {
        const pending = session.resync()
        if (pending !== undefined && pending !== null && typeof pending.catch === 'function') {
          pending.catch(error => report('journal reopen failed: ' + String(error)))
        }
      } catch (error) {
        report('journal reopen threw: ' + String(error))
      }
    }
    return healed
  }

  /** Стор: снимок меняется только на переходах. */
  function createStore() {
    let snapshot = { phase: 'quiet', since: null }
    const listeners = new Set()
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      publish(next) {
        if (next.phase === snapshot.phase && next.since === snapshot.since) return
        snapshot = next
        for (const listener of [...listeners]) listener()
      },
    }
  }

  /** Сторож: состояние соединения, пробуждение вкладки, застрявший повтор и мёртвый журнал. */
  function startWatch({ connection, sessions, store, doc, win, now = () => Date.now() }) {
    let downSince = null
    let recoveredAt = null
    let lastForced = null
    let hiddenAt = null
    let hiddenFor = null
    let clearedHiddenAt = null
    let onlineTimer = null
    /** Сколько раз уже пробовали переоткрыть журнал этой сессии на текущую поломку. */
    const healAttempts = new Map()
    const report = message => console.info('[reconnect] ' + message)

    const readState = () => connection.state.getSnapshot()
    const readOnline = () => win.navigator === undefined || win.navigator.onLine !== false

    function publish() {
      store.publish({ phase: phaseOf({ state: readState(), now: now(), recoveredAt }), since: downSince })
    }

    function force(reason) {
      lastForced = now()
      console.info('[reconnect] forcing a new generation: ' + reason)
      try { connection.reconnect() } catch (error) { console.warn('[reconnect] reconnect call failed:', error) }
    }

    /** Починка журнала: только когда транспорт жив, иначе переоткрытие упадёт. */
    function heal() {
      if (readState() !== 'connected' || !readOnline()) return 0
      return healJournals({ sessions, attempts: healAttempts, report })
    }

    /**
     * Один шаг сторожа: решает, будит и чинит.
     * @param {string} reason - что скажем в консоли, если придётся будить
     * @param {boolean} wake - событие значит «мы только что проснулись»
     */
    function consider(reason, wake) {
      const decision = decideRecovery({
        state: readState(),
        now: now(),
        downSince,
        hiddenFor,
        lastForced,
        online: readOnline(),
        wake: wake === true,
      })
      if (decision === 'reconnect') force(reason)
      hiddenFor = null
      heal()
      publish()
    }

    const unsubscribe = connection.state.subscribe(() => {
      const state = readState()
      if (state === 'connected') {
        if (downSince !== null) recoveredAt = now()
        downSince = null
        // Журнал мог умереть вместе с носителем: лечим на переходе, не дожидаясь тика.
        heal()
      } else if (state === undefined) {
        downSince = null
      } else if (downSince === null) {
        downSince = now()
      }
      publish()
    })

    function onVisibility() {
      if (doc.hidden) { hiddenAt = now(); return }
      if (hiddenAt !== null && hiddenAt !== clearedHiddenAt) {
        hiddenFor = now() - hiddenAt
        clearedHiddenAt = hiddenAt
        hiddenAt = null
      }
      consider(
        hiddenFor !== null && hiddenFor >= WAKE_MS ? 'tab woke after a long sleep' : 'retry stuck for ' + String(STUCK_MS / 1000) + ' s',
        false,
      )
    }
    function onPageShow(event) {
      // Пробуждение — только возврат из bfcache; обычная загрузка страницы им не считается,
      // иначе каждая загрузка форсировала бы новую генерацию.
      const restored = event !== undefined && event.persisted === true
      consider(restored ? 'restored from bfcache' : 'page shown again', restored)
    }
    function onOnline() {
      onlineTimer = setTimeout(() => {
        onlineTimer = null
        consider('browser reported online again', false)
      }, 1500)
    }

    const timer = setInterval(() => consider('retry stuck for ' + String(STUCK_MS / 1000) + ' s', false), TICK_MS)
    doc.addEventListener('visibilitychange', onVisibility)
    win.addEventListener('pageshow', onPageShow)
    win.addEventListener('online', onOnline)
    publish()

    return () => {
      clearInterval(timer)
      if (onlineTimer !== null) clearTimeout(onlineTimer)
      unsubscribe()
      doc.removeEventListener('visibilitychange', onVisibility)
      win.removeEventListener('pageshow', onPageShow)
      win.removeEventListener('online', onOnline)
    }
  }

  /**
   * Собрать плагин для клиентского Cordis.
   * @param {(id: string) => unknown} require - фасад модулей страницы
   * @returns {{inject: string[], apply: (ctx: object) => void, policy: object}}
   */
  /** Тихий режим: галка autoContinue в token-tweaks включена (по умолчанию) — чип не показываем. */
  function quietFromState(state) {
    return !(state && state.settings && state.settings.autoContinue === false)
  }

function createPlugin(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const S = {
      chip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        minHeight: '28px',
        padding: '3px 8px',
        borderRadius: 'var(--dsw-radius-sm)',
        fontSize: '12px',
        lineHeight: '18px',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        whiteSpace: 'nowrap',
      },
      reconnecting: {
        color: 'var(--dsw-alias-state-warning-primary, #b45309)',
        background: 'var(--dsw-alias-state-warning-surface, rgba(180, 83, 9, 0.10))',
      },
      restored: {
        color: 'var(--dsw-alias-state-success-primary, #16794a)',
        background: 'var(--dsw-alias-state-success-surface, rgba(22, 121, 74, 0.10))',
      },
    }

    /** Чип в шапке сессии: молчит, когда всё в порядке. */
    function ReconnectChip({ useStatus }) {
      const status = useStatus(snapshot => snapshot)
      const [, setTick] = useState(0)
      const phase = status.phase
      const [quiet, setQuiet] = useState(true)

      useEffect(() => {
        let alive = true
        const load = () => {
          fetch('/api/stratum-token-tweaks/state', { credentials: 'same-origin' })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => { if (alive) setQuiet(quietFromState(j)) })
            .catch(() => {})
        }
        load()
        const timer = setInterval(load, 15000)
        return () => { alive = false; clearInterval(timer) }
      }, [])

      useEffect(() => {
        if (phase !== 'reconnecting') return undefined
        const timer = setInterval(() => setTick(value => value + 1), 1000)
        return () => clearInterval(timer)
      }, [phase])

      if (phase === 'quiet' || quiet) return null
      if (phase === 'restored') {
        return h('span', { style: { ...S.chip, ...S.restored }, role: 'status' }, '✓ связь восстановлена')
      }
      const seconds = status.since === null ? 0 : Math.max(0, Math.round((Date.now() - status.since) / 1000))
      return h(
        'span',
        {
          style: { ...S.chip, ...S.reconnecting },
          role: 'status',
          title: 'Веб-соединение с агентом переподключается само — страницу перезагружать не нужно',
        },
        '⟳ связь потеряна, переподключаюсь…',
        seconds >= 2 ? h('span', { style: { opacity: 0.75 } }, String(seconds) + ' с') : null,
      )
    }

    return {
      inject: ['slots', 'connection', 'sessions'],
      apply(ctx) {
        const connection = ctx.get('connection')
        const sessions = ctx.get('sessions')
        const store = createStore()
        const stop = startWatch({ connection, sessions, store, doc: document, win: window })
        ctx.effect(() => stop)
        ctx.slots.inject(SLOT, () => ctx.slots.register(
          {
            name: SLOT,
            id: SLOT_ID,
            order: SLOT_ORDER,
            label: 'Связь',
            inject: () => ({ hooks: { status: store } }),
          },
          ReconnectChip,
        ))
      },
    }
  }

  window.__ModuleLoader__.load({
    id: '@stratum/reconnect',
    // Загрузчик читает только `id` и `factory`; `policy` — чтобы чистые правила
    // проверялись `node --test` без браузера (см. test/policy.test.mjs).
    policy: { decideRecovery, phaseOf, needsResync, healJournals, startWatch, createStore, quietFromState },
    factory: createPlugin,
  })
})()
