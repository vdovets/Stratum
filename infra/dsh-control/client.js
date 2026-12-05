/**
 * Client half of the control bundle. Three things in the browser:
 * - the approval explainer inside `conversation.approval.detail` (plain-language
 *   breakdown of the pending request);
 * - the permission banner in `conversation.composer.dock`;
 * - the dispatcher panel in `conversation.session.header.actions`: «в фоне: N»
 *   with live subagents and live background jobs, a drill-down per row and a
 *   stop on every live row.
 *
 * Pure presentation plus thin business faces handed to the slots: the panel
 * owns no transport of its own and reads only the shipped `jobs` and `sessions`
 * client services, so it cannot drift away from what the agent is doing.
 */
window.__ModuleLoader__.load({
  id: '@stratum/control',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React
    // Панель — поповер шапки: шапка клипает overflow, поэтому тело рисуем порталом.
    // Без `react-dom` (другая сборка веба) панель просто останется абсолютной.
    let createPortal
    try {
      createPortal = require('react-dom').createPortal
    } catch {
      createPortal = undefined
    }

    const RISK_COLOR = { high: '#b45309', medium: '#a16207', low: '#15803d' }
    const RISK_LABEL = { high: 'высокий', medium: 'средний', low: 'низкий' }

    const MODE_LEGEND = {
      'read-only': 'менять файлы нельзя вообще',
      'workspace-write': 'запись только внутри рабочей папки (/workspace)',
      'danger-full-access': 'можно менять что угодно в контейнере, включая файлы вне /workspace',
    }

    const S = {
      root: {
        display: 'grid',
        gap: '6px',
        marginTop: '2px',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        wordBreak: 'break-word',
      },
      row: { display: 'grid', gridTemplateColumns: '88px 1fr', gap: '8px', alignItems: 'baseline' },
      label: {
        fontSize: '10.5px',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      code: {
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '12px',
        padding: '1px 5px',
        borderRadius: '5px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
      },
      pre: {
        margin: '4px 0 0',
        padding: '8px',
        maxHeight: '180px',
        overflow: 'auto',
        borderRadius: '6px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '11px',
        lineHeight: '15px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      note: { fontSize: '11px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      rule: { height: '1px', background: 'var(--dsw-alias-border-tertiary, rgba(127,127,127,0.18))' },
    }

    /** @param {unknown} value */
    function clip(value, limit) {
      if (value === undefined || value === null) return ''
      const text = String(value)
      const flat = text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
      return flat
    }

    /** @param {unknown} raw */
    function parseArgs(raw) {
      if (typeof raw !== 'string' || raw.length === 0) return undefined
      try {
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined
      } catch {
        return undefined
      }
    }

    /** @param {Record<string, unknown> | undefined} args @param {string} key */
    function text(args, key, limit = 160) {
      const value = args === undefined ? undefined : args[key]
      return clip(value, limit)
    }

    /** @param {Record<string, unknown> | undefined} args */
    function commandOf(args) {
      if (args === undefined) return ''
      const candidate = args.command ?? args.text ?? args.input
      return typeof candidate === 'string' ? candidate : ''
    }

    /** @param {string} name */
    function shortToolName(name) {
      const mcp = /^mcp__([a-z0-9_]+)__(.+)$/i.exec(name)
      if (mcp !== null) return { family: 'mcp', server: mcp[1], tool: mcp[2] }
      return { family: name }
    }

    /** Heuristic risk for one tool call; never claims certainty. */
    function describe(name, args) {
      const tool = shortToolName(name)
      const mode = args === undefined ? undefined : args.sandbox_permissions
      const escalated = typeof mode === 'string' && MODE_LEGEND[mode] !== undefined

      if (tool.family === 'bash' || name === 'terminal_send') {
        const command = commandOf(args)
        const danger = [
          [/\brm\s+(-[a-z]*[rf][a-z]*\s+)+(['"]?\/|\/srv|\/etc|\/var|\/root|\/opt)/i, 'удаление системных файлов'],
          [/\bdocker\s+(rm|rmi|system|volume|network|stack|compose)\b/i, 'изменение контейнеров и стеков'],
          [/\b(systemctl|service)\s+\S+\s+(stop|restart|disable|mask)|reboot|shutdown/i, 'перезапуск служб или сервера'],
          [/\b(nginx|postgres|mysql)\b.*\b(reload|restart)\b/i, 'перезапуск сервиса'],
          [/\biptables\b|\bufw\b/i, 'изменение файрвола'],
        ].find(([re]) => re.test(command))
        const warn = [
          [/\b(curl|wget|nc|ssh|scp|rsync)\b/i, 'обращение по сети'],
          [/\bgit\s+(push|reset\s+--hard|clean\s+-[a-z]*d)/i, 'изменение удалённого репозитория или рабочего дерева'],
          [/>>?\s*\/(?!tmp)/, 'запись за пределами рабочей папки'],
          [/\bapt(-get)?\s+install|\bdpkg\b|\bpip\s+install|\bnpm\s+i\b/i, 'установка пакетов'],
        ].find(([re]) => re.test(command))
        const background = args !== undefined && args.run_in_background === true
        return {
          risk: escalated || danger !== undefined ? 'high' : warn !== undefined ? 'medium' : 'low',
          what: escalated
            ? `Выполнит команду с правами «${mode}» (${MODE_LEGEND[mode]}).`
            : danger !== undefined
              ? `Выполнит команду в контейнере — распознано: ${danger[1]}.`
              : 'Выполнит команду в контейнере.',
          where: escalated ? 'весь контейнер' : 'контейнер, рабочая папка',
          why: escalated
            ? `Команда просит права шире обычного режима сессии — на ${mode === 'danger-full-access' ? 'полный доступ' : 'запись вне папки'} нужно ваше «да».`
            : 'Инструмент может изменить данные, которые песочница не откатит автоматически.',
          detail: danger !== undefined ? `Похоже на: ${danger[1]}.` : warn !== undefined ? `Замечено: ${warn[1]}.` : undefined,
          extra: background ? 'Запуск в фоне: команда будет работать после ответа агента.' : undefined,
          command,
        }
      }

      if (name === 'write' || name === 'edit' || name === 'undo_last_edit') {
        const path = text(args, 'file_path', 120) || text(args, 'path', 120)
        const full = name === 'write'
        return {
          risk: name === 'write' ? 'medium' : 'low',
          what: full
            ? 'Запишет файл: старое содержимое по этому пути будет заменено целиком.'
            : 'Внесёт точечную правку в файл.',
          where: path.length > 0 ? `файл ${path}` : 'файловая система',
          why: 'Вызов меняет файлы — это видно в диффе после выполнения, но старую версию придётся восстанавливать вручную.',
          detail: full ? 'Полная перезапись, а не добавление строк.' : undefined,
        }
      }

      if (name === 'plugin_manager') {
        const action = text(args, 'action', 40)
        const target = text(args, 'target', 80)
        const strings = {
          list_plugins: ['Покажет список плагинов. Ничего не меняет.', 'low'],
          list_bundles: ['Покажет список наборов плагинов. Ничего не меняет.', 'low'],
          set_plugin: ['Включит или выключит плагин в профиле DSH.', 'medium'],
          set_bundle: ['Подключит или отключит набор плагинов в профиле DSH.', 'medium'],
          install_bundle: ['Установит новый пакет в профиль DSH. Код пакета начнёт исполняться на хосте.', 'high'],
          remove_bundle: ['Удалит пакет из профиля DSH.', 'medium'],
          set_version_exemption: ['Разрешит несовместимую версию плагина — риск падения и потери данных.', 'high'],
        }
        const entry = strings[action]
        return {
          risk: entry === undefined ? 'medium' : entry[1],
          what: entry === undefined ? `Действие «${action || 'неизвестное'}» над профилем DSH.` : entry[0],
          where: 'профиль DSH (общий для всех сессий)',
          why: 'Изменение профиля действует на все сессии сразу и переживает перезапуск — поэтому спрашивают отдельно.',
          detail: target.length > 0 ? `Объект: ${target}.` : undefined,
          extra: action === 'install_bundle' ? 'Ставим только проверенные пакеты — см. docs/dsh-plugins.md.' : undefined,
        }
      }

      if (name === 'subagent' || name === 'subagent_fork' || name === 'workflow') {
        const prompt = text(args, 'prompt', 120) || text(args, 'description', 120)
        return {
          risk: 'medium',
          what: name === 'workflow'
            ? 'Запустит отдельную оркестрацию: скрипт раздаст работу нескольким агентам.'
            : 'Запустит отдельного агента со своей сессией.',
          where: 'подчинённые сессии',
          why: 'Работа уйдёт из этого чата в отдельные сессии — их ход виден в дереве агентов, но не в основной ленте.',
          detail: prompt.length > 0 ? `Задача: ${prompt}` : undefined,
        }
      }

      if (tool.family === 'mcp') {
        return {
          risk: 'medium',
          what: `Вызовет действие «${tool.tool}» во внешнем сервисе ${tool.server}.`,
          where: `внешний сервис ${tool.server}`,
          why: 'Действие уходит за пределы контейнера — песочница файлов его не ограничивает.',
        }
      }

      if (name === 'web_fetch' || name === 'web_search') {
        return {
          risk: 'low',
          what: name === 'web_fetch' ? 'Загрузит страницу из интернета.' : 'Поищет в интернете.',
          where: 'интернет',
          why: 'Исходящий запрос; ответ считается внешними данными, а не командой.',
          detail: text(args, 'url', 120) || undefined,
        }
      }

      if (name === 'terminal_open' || name === 'terminal_send' || name === 'terminal_close') {
        return {
          risk: 'medium',
          what: 'Работа с интерактивным терминалом: команды видны вам в боковой панели.',
          where: 'терминал контейнера',
          why: 'Терминал переживает ход агента, поэтому спрашивают подтверждение.',
        }
      }

      if (name === 'create_worktree') {
        return {
          risk: 'medium',
          what: 'Создаст новую ветку git и отдельный рабочий каталог.',
          where: 'репозиторий',
          why: 'Меняется структура git-дерева; откат — удалить ветку и каталог.',
        }
      }

      const printable = Object.keys(args ?? {})
      return {
        risk: 'low',
        what: 'Действие инструмента, которое DSH считает требующим подтверждения.',
        where: 'рабочая папка',
        why: 'Правило безопасности инструмента или расширенные права.',
        detail: printable.length > 0 ? `Параметры: ${printable.join(', ')}.` : undefined,
      }
    }

    /** @param {{ risk: string }} info */
    function riskLine(info) {
      return h(
        'span',
        { style: { color: RISK_COLOR[info.risk] ?? RISK_COLOR.medium, fontWeight: 600 } },
        `риск ${RISK_LABEL[info.risk] ?? 'средний'}`,
      )
    }

    /** @param {string} label @param {unknown} value */
    function row(key, label, value) {
      return h(
        'div',
        { key, style: S.row },
        h('span', { style: S.label }, label),
        h('span', null, value),
      )
    }

    /**
     * Render the breakdown for one pending approval.
     * `useChat` is a store selector; returning one string keeps the snapshot stable.
     */
    function ApprovalExplain(props) {
      let packed = ''
      try {
        packed = props.useChat((snapshot) => {
          try {
            for (const node of snapshot.nodes.values()) {
              if (node.kind !== 'tool-call') continue
              const root = node.data === undefined ? undefined : node.data.root
              if (root === undefined || root.callId !== props.callId) continue
              if ('kind' in root) continue
              if (root.phase !== 'start') continue
              return `${root.name}\n${root.argsRaw ?? ''}`
            }
          } catch {
            return ''
          }
          return ''
        }) ?? ''
      } catch {
        return null
      }
      if (packed.length === 0) return null

      const split = packed.indexOf('\n')
      const name = split < 0 ? packed : packed.slice(0, split)
      const raw = split < 0 ? '' : packed.slice(split + 1)
      const args = parseArgs(raw)

      let info
      try {
        info = describe(name, args)
      } catch {
        info = { risk: 'medium', what: 'Не удалось разобрать аргументы вызова.', where: '' }
      }

      const sections = [
        row('risk', 'Риск', riskLine(info)),
        row('what', 'Что будет', info.what),
      ]
      if (info.where) sections.push(row('where', 'Где', info.where))
      if (info.why) sections.push(row('why', 'Почему', info.why))
      if (info.detail) sections.push(row('detail', 'Детали', info.detail))
      if (info.extra) sections.push(row('extra', 'Учтите', info.extra))

      const command = info.command
      if (command) {
        sections.push(
          h(
            'pre',
            { key: 'command', style: S.pre },
            command,
          ),
        )
      }

      sections.push(h('div', { key: 'rule', style: S.rule }))
      sections.push(
        h(
          'div',
          { key: 'footer', style: S.note },
          '«Разрешить один раз» действует только на этот вызов; следующее действие спросит снова. Отказ безопасен: агент получит отказ и продолжит без этого действия.',
        ),
      )

      if (args !== undefined) {
        sections.push(
          h(
            'details',
            { key: 'raw' },
            h('summary', { style: { cursor: 'pointer', fontSize: '11.5px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' } },
              'Технические аргументы вызова'),
            h('pre', { style: S.pre }, JSON.stringify(args, null, 2)),
          ),
        )
      }

      return h('div', { style: S.root, 'data-approval-explain': '' }, sections)
    }

    /**
     * Persistent warning while the session runs with permission questions off.
     * The projection is the same one the permission picker writes.
     */
    const BANNER_TONES = {
      'danger-full-access': {
        color: '#b91c1c',
        border: 'rgba(220,38,38,0.35)',
        background: 'rgba(220,38,38,0.08)',
        title: 'Полный доступ',
        text: 'DSH не задаёт вопросов: агент может менять что угодно в контейнере, включая файлы вне /workspace. Всё, что ниже, выполняется без подтверждения.',
        hint: 'вернуть — селектор прав · снимется через 10 мин простоя',
      },
      auto: {
        color: '#b45309',
        border: 'rgba(180,83,9,0.35)',
        background: 'rgba(180,83,9,0.08)',
        title: 'Авто-ревью',
        text: 'Файловая песочница снята целиком. Решение принимает модель, а не человек: вы увидите отказ, но не вопрос.',
        hint: 'человек не спрашивается · снимется через 10 мин простоя',
      },
      custom: {
        color: '#a16207',
        border: 'rgba(161,98,7,0.35)',
        background: 'rgba(161,98,7,0.08)',
        title: 'Режим прав изменён',
        text: 'Пресет не совпадает ни с одним стандартным: песочница и вопросы могли быть выставлены вручную. Проверьте, спрашивает ли DSH подтверждения.',
        hint: 'проверьте селектор прав',
      },
    }

    function FullAccessBanner(props) {
      let value
      try {
        value = props.useProjection('permissions')
      } catch {
        return null
      }
      const preset = value === undefined || value === null ? undefined : value.currentValue
      const tone = preset === undefined ? undefined : BANNER_TONES[preset]
      if (tone === undefined) return null
      return h('div', {
        role: 'status',
        'data-control': 'permissions',
        style: {
          display: 'flex',
          gap: '8px',
          alignItems: 'baseline',
          margin: '4px 0 2px',
          padding: '6px 10px',
          borderRadius: '8px',
          border: '1px solid ' + tone.border,
          background: tone.background,
          color: tone.color,
          fontSize: '12px',
          lineHeight: '17px',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        },
      }, h('strong', { style: { whiteSpace: 'nowrap' } }, tone.title), h('span', null, tone.text), h('span', { style: { marginLeft: 'auto', whiteSpace: 'nowrap', opacity: 0.85 } }, tone.hint))
    }

    // ── Диспетчерская: кто работает в фоне и как это остановить ─────────────
    //
    // Замысел владельца: открыл — увидел, что происходит под капотом; при
    // интересе провалился в субагента или задание. Данные только штатные:
    // `ctx.jobs` (ростер сессии и живые наблюдения) и `ctx.sessions.list`
    // (сессии, включая дочерние). Своего транспорта нет — панель не может
    // «зависнуть» отдельно от агента и не показывает придуманных состояний.

    /** Слот шапки сессии: рядом со штатным списком фоновых заданий. */
    const DISPATCH_SLOT = 'conversation.session.header.actions'
    /**
     * Порядок в шапке. Штатные соседи: пресет −10, каталог субагентов 10,
     * список заданий 20. Диспетчерская встаёт последней, чтобы не разрывать
     * родственные кнопки.
     */
    const DISPATCH_ORDER = 30
    /** Сколько ждёт «стоп» подтверждения вторым нажатием, мс. */
    const ARM_MS = 3000
    /** Сколько держится «не вышло» после отказа, мс. */
    const FAILED_MS = 4000
    /**
     * С какого числа фоновых строк кнопка становится янтарной. Порог из разведки:
     * один-два фоновых процесса — обычная работа, пять и больше — повод посмотреть.
     */
    const BUSY_THRESHOLD = 4
    /** Стабильное пустое значение: без него сессия без фона меняет props каждый рендер. */
    const NO_ROWS = Object.freeze([])
    /** Селектор снимка целиком: стабильная ссылка — залог, что хук не пересоздаётся каждый рендер. */
    const IDENTITY = (value) => value

    /**
     * Живо ли задание. `stopping` тоже живо: процесс ещё не завершился, строка
     * актуальна, а повторный «стоп» предлагать нечего.
     * @param {unknown} job
     */
    function jobIsLive(job) {
      return job !== null && typeof job === 'object' && (job.status === 'running' || job.status === 'stopping')
    }

    /**
     * Живые фоновые задания одной сессии из ростера `ctx.jobs.state`.
     * @param {unknown} state снимок `ctx.jobs.state`
     * @param {string} sessionId
     */
    function liveJobsOf(state, sessionId) {
      const rows = state === null || typeof state !== 'object' || state.rows === undefined ? undefined : state.rows[sessionId]
      if (!Array.isArray(rows)) return NO_ROWS
      const live = rows.filter(jobIsLive)
      return live.length === 0 ? NO_ROWS : live
    }

    /**
     * Идёт ли сессия `id` вниз от `rootId`. Цикл в данных не крутит панель
     * в бесконечность — просто не находит предка.
     * @param {Record<string, { parentId?: string }>} byId
     * @param {string} id
     * @param {string} rootId
     */
    function descendsFrom(byId, id, rootId) {
      let current = byId[id] === undefined ? undefined : byId[id].parentId
      const seen = new Set()
      while (typeof current === 'string' && current.length > 0 && !seen.has(current)) {
        if (current === rootId) return true
        seen.add(current)
        current = byId[current] === undefined ? undefined : byId[current].parentId
      }
      return false
    }

    /**
     * Живые субагенты этой сессии: дочерние сессии, которые прямо сейчас
     * работают. Источник — тот же `ctx.sessions.list`, что и у штатного
     * каталога, поэтому счётчик и каталог не расходятся.
     * @param {unknown} state снимок `ctx.sessions.list`
     * @param {string} rootId
     */
    function liveSubagentsOf(state, rootId) {
      const byId = state === null || typeof state !== 'object' ? undefined : state.byId
      if (byId === undefined || byId === null || typeof byId !== 'object') return NO_ROWS
      const rows = []
      for (const id of Object.keys(byId)) {
        const row = byId[id]
        if (row === null || typeof row !== 'object') continue
        if (id === rootId || row.origin !== 'subagent' || row.running !== true) continue
        if (!descendsFrom(byId, id, rootId)) continue
        rows.push(row)
      }
      return rows.length === 0 ? NO_ROWS : rows
    }

    /** «12 с», «3 мин 4 с», «2 ч 15 мин» — две соседние единицы, без дней. */
    function elapsedText(ms) {
      const total = Math.max(0, Math.floor(ms / 1000))
      const seconds = total % 60
      const minutes = Math.floor(total / 60) % 60
      const hours = Math.floor(total / 3600)
      if (hours > 0) return `${hours} ч ${minutes} мин`
      if (minutes > 0) return `${minutes} мин ${seconds} с`
      return `${seconds} с`
    }

    /**
     * Адрес чата субагента в правой панели. Формат совпадает с
     * `@deepseek-ai/dsh-client-ui-subagent`
     * (`dsh-resource://subagentchat/session/<id>?parent&mode`): панель открывает
     * штатный таб, а не рисует свой. Модуль целиком не подключаем — нужна одна
     * строка адреса.
     * @param {{ parentSessionId: string, childSessionId: string, mode: string }} address
     */
    function subagentChatAddress(address) {
      const query = new URLSearchParams({ parent: String(address.parentSessionId), mode: String(address.mode) })
      return 'dsh-resource://subagentchat/session/'
        + encodeURIComponent(String(address.childSessionId)) + '?' + query.toString()
    }

    /** Стили панели. Токены хоста с запасными значениями — панель живёт в теме DSH. */
    const P = {
      wrap: { position: 'relative', display: 'inline-flex', alignItems: 'center' },
      pill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '3px 9px',
        borderRadius: '999px',
        cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-tertiary, rgba(127,127,127,0.28))',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        font: 'inherit',
        fontSize: '11.5px',
        lineHeight: '16px',
        whiteSpace: 'nowrap',
      },
      pillLive: {
        borderColor: 'rgba(22,163,74,0.45)',
        background: 'rgba(22,163,74,0.10)',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      // Порог из разведки: «много фона» — тот случай, когда стоит поднять глаза.
      pillBusy: {
        borderColor: 'rgba(180,83,9,0.5)',
        background: 'rgba(180,83,9,0.10)',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      dot: { width: '6px', height: '6px', borderRadius: '999px', background: '#16a34a', flex: 'none' },
      dotBusy: { width: '6px', height: '6px', borderRadius: '999px', background: '#b45309', flex: 'none' },
      dotIdle: { width: '6px', height: '6px', borderRadius: '999px', background: 'rgba(127,127,127,0.45)', flex: 'none' },
      panel: {
        display: 'grid',
        gap: '8px',
        zIndex: 60,
        padding: '10px',
        overflow: 'auto',
        borderRadius: '12px',
        border: '1px solid var(--dsw-alias-border-secondary, rgba(127,127,127,0.3))',
        background: 'var(--dsw-alias-bg-primary, #ffffff)',
        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.18)',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
        fontSize: '12.5px',
        lineHeight: '18px',
        color: 'var(--dsw-alias-label-primary, #1f2937)',
      },
      head: { display: 'flex', alignItems: 'center', gap: '8px' },
      title: { fontWeight: 600 },
      headHint: { marginLeft: 'auto', fontSize: '11px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      close: {
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        padding: '2px 4px',
        fontSize: '14px',
        lineHeight: '14px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      section: { display: 'grid', gap: '4px' },
      sectionTitle: {
        fontSize: '10.5px',
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
      },
      empty: { fontSize: '11.5px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
      row: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '2px',
        borderRadius: '8px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.08))',
      },
      rowMain: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flex: 1,
        minWidth: 0,
        padding: '5px 7px',
        border: 'none',
        borderRadius: '6px',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      },
      rowText: { display: 'grid', minWidth: 0, gap: '1px' },
      rowTitle: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      rowHint: {
        fontSize: '11px',
        color: 'var(--dsw-alias-label-tertiary, #8a93a0)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      },
      stop: {
        flex: 'none',
        padding: '2px 7px',
        border: '1px solid var(--dsw-alias-border-tertiary, rgba(127,127,127,0.3))',
        borderRadius: '6px',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary, #55606e)',
        font: 'inherit',
        fontSize: '11px',
        lineHeight: '16px',
        cursor: 'pointer',
      },
      stopArmed: { borderColor: 'rgba(220,38,38,0.5)', background: 'rgba(220,38,38,0.08)', color: '#b91c1c' },
      pre: {
        margin: '0 0 2px',
        padding: '7px 8px',
        maxHeight: '160px',
        overflow: 'auto',
        borderRadius: '6px',
        background: 'var(--dsw-alias-bg-secondary, rgba(127,127,127,0.10))',
        fontFamily: 'var(--ds-font-family-code, ui-monospace, monospace)',
        fontSize: '11px',
        lineHeight: '15px',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      footer: { fontSize: '10.5px', color: 'var(--dsw-alias-label-tertiary, #8a93a0)' },
    }

    /**
     * Кнопка «в фоне: N» и панель под ней.
     *
     * Счётчик — живые субагенты плюс живые фоновые задания этой сессии. Строка
     * субагента по клику открывает его чат в правой панели (штатный таб
     * `subagentchat`), строка задания — живой вывод прямо здесь. «Стоп» есть на
     * каждой живой строке и просит второе нажатие: случайный клик не убивает
     * работу. Всё, что панель знает о мире, приходит из `props.read` и хуков
     * `jobs`/`sessions`; сама она ничего не запрашивает.
     */
    function DispatcherPanel(props) {
      const sessionId = props.sessionId
      const jobsState = props.useJobs(IDENTITY)
      const sessionsState = props.useSessions(IDENTITY)
      const read = props.read
      const liveJobs = useMemo(() => read.liveJobs(jobsState), [read, jobsState])
      const liveAgents = useMemo(() => read.liveSubagents(sessionsState), [read, sessionsState])
      const observed = jobsState === null || typeof jobsState !== 'object' || jobsState.observed === undefined
        ? {}
        : jobsState.observed
      const count = liveJobs.length + liveAgents.length

      const [ui, setUi] = useState({ sessionId, open: false })
      // Сессия сменилась — чужая панель не должна оставаться открытой.
      if (ui.sessionId !== sessionId) setUi({ sessionId, open: false })
      const [armed, setArmed] = useState(undefined)
      const [expanded, setExpanded] = useState(undefined)
      const [rect, setRect] = useState(undefined)
      const [now, setNow] = useState(() => Date.now())

      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const menuRef = useRef(null)
      const watchRows = useRef(props.watchRows)
      const observe = useRef(props.observe)
      watchRows.current = props.watchRows
      observe.current = props.observe

      const open = ui.sessionId === sessionId && ui.open
      const close = () => { setUi({ sessionId, open: false }) }
      const toggle = () => {
        setNow(Date.now())
        setUi({ sessionId, open: !open })
      }

      // Ростер этой сессии живёт, пока живёт кнопка: один поток на панель.
      useEffect(() => {
        const stop = watchRows.current(sessionId)
        return typeof stop === 'function' ? stop : undefined
      }, [sessionId])

      // Вывод течёт только пока он кому-то виден: раскрыли — открыли поток,
      // свернули или закрыли панель — закрыли.
      useEffect(() => {
        if (!open || expanded === undefined) return undefined
        const stop = observe.current(expanded)
        return typeof stop === 'function' ? stop : undefined
      }, [open, expanded])

      // Панель привязывается к кнопке на каждом ресайзе и прокрутке: шапка
      // прокручивается вместе с лентой, а сама панель порталится в body.
      useEffect(() => {
        if (!open) return undefined
        const place = () => {
          const element = triggerRef.current
          if (element === null) return
          const box = element.getBoundingClientRect()
          const width = Math.min(380, Math.max(240, window.innerWidth - 16))
          const left = Math.min(Math.max(8, box.left), Math.max(8, window.innerWidth - width - 8))
          const top = box.bottom + 6
          setRect({ left, top, width, maxHeight: Math.max(160, window.innerHeight - top - 12) })
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => {
          window.removeEventListener('resize', place)
          window.removeEventListener('scroll', place, true)
        }
      }, [open])

      // Клик мимо и Escape закрывают панель; фокус возвращается на кнопку.
      useEffect(() => {
        if (!open) return undefined
        const onPointer = (event) => {
          const target = event.target
          const insideRoot = rootRef.current !== null && rootRef.current.contains(target)
          const insideMenu = menuRef.current !== null && menuRef.current.contains(target)
          if (!insideRoot && !insideMenu) setUi({ sessionId, open: false })
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setUi({ sessionId, open: false })
          if (triggerRef.current !== null) triggerRef.current.focus()
        }
        document.addEventListener('pointerdown', onPointer, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', onPointer, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [open, sessionId])

      // Часы идут только пока панель открыта и есть что мерить.
      useEffect(() => {
        if (!open) return undefined
        setNow(Date.now())
        const timer = setInterval(() => { setNow(Date.now()) }, 1000)
        return () => { clearInterval(timer) }
      }, [open])

      // Взведённый «стоп» сам снимается: подтверждение не висит вечно.
      useEffect(() => {
        if (armed === undefined || armed.state === 'pending') return undefined
        const timer = setTimeout(() => { setArmed(undefined) }, armed.state === 'armed' ? ARM_MS : FAILED_MS)
        return () => { clearTimeout(timer) }
      }, [armed])

      // Строка, которая перестала быть живой, не оставляет висящего «стоп?».
      useEffect(() => {
        if (armed === undefined) return
        const present = armed.kind === 'job'
          ? liveJobs.some((job) => String(job.id) === armed.key && job.status === 'running')
          : liveAgents.some((row) => String(row.id) === armed.key)
        if (!present) setArmed(undefined)
      }, [armed, liveJobs, liveAgents])

      // Раскрытый вывод закрывается вместе с заданием.
      useEffect(() => {
        if (expanded === undefined) return
        if (!liveJobs.some((job) => String(job.id) === expanded)) setExpanded(undefined)
      }, [expanded, liveJobs])

      /**
       * Два нажатия на «стоп»: первое взводит, второе просит остановку. Отказ
       * показывается словом, а не исчезает молча.
       */
      const press = (kind, key, run) => {
        if (armed === undefined || armed.kind !== kind || armed.key !== key || armed.state !== 'armed') {
          setArmed({ kind, key, state: 'armed' })
          return
        }
        setArmed({ kind, key, state: 'pending' })
        Promise.resolve()
          .then(run)
          .then((ok) => {
            setArmed((current) => (current !== undefined && current.kind === kind && current.key === key && ok !== true
              ? { kind, key, state: 'failed' }
              : current))
          })
          .catch(() => { setArmed({ kind, key, state: 'failed' }) })
      }

      const stopButton = (kind, key, run) => {
        const phase = armed !== undefined && armed.kind === kind && armed.key === key ? armed.state : 'idle'
        const label = phase === 'armed' ? 'стоп?' : phase === 'pending' ? '…' : phase === 'failed' ? 'не вышло' : 'стоп'
        return h('button', {
          key: `${kind}:${key}:stop`,
          type: 'button',
          style: phase === 'armed' || phase === 'failed' ? { ...P.stop, ...P.stopArmed } : P.stop,
          title: phase === 'armed' ? 'нажмите ещё раз — работа остановится' : 'остановить',
          onClick: (event) => {
            event.stopPropagation()
            press(kind, key, run)
          },
        }, label)
      }

      const agentRow = (row) => {
        const key = String(row.id)
        const timing = row.projectionValues === undefined || row.projectionValues === null
          ? undefined
          : row.projectionValues.subagentTiming
        const since = timing === undefined || timing === null || timing.active === undefined ? undefined : timing.active.since
        const hint = typeof since === 'number' ? `работает ${elapsedText(now - since)}` : 'дочерняя сессия'
        return h('div', { key: `agent:${key}`, style: P.row },
          h('button', {
            type: 'button',
            style: P.rowMain,
            title: 'открыть чат субагента в правой панели',
            onClick: () => { props.openSubagent(key) },
          },
            h('span', { style: P.dot }),
            h('span', { style: P.rowText },
              h('span', { style: P.rowTitle }, typeof row.displayTitle === 'string' && row.displayTitle.length > 0 ? row.displayTitle : key),
              h('span', { style: P.rowHint }, hint),
            ),
          ),
          stopButton('agent', key, () => props.stopSubagent(key)),
        )
      }

      const jobRow = (job) => {
        const key = String(job.id)
        const view = observed[key]
        const isExpanded = expanded === key
        const progress = typeof job.progress === 'string' && job.progress.length > 0 ? job.progress : undefined
        const hint = progress !== undefined
          ? progress
          : job.status === 'stopping'
            ? 'останавливается'
            : typeof job.startedAt === 'number'
              ? `работает ${elapsedText(now - job.startedAt)}`
              : 'работает'
        const body = view === undefined
          ? undefined
          : typeof view.error === 'string' && view.error.length > 0
            ? `наблюдение упало: ${view.error}`
            : view.text
        const empty = view !== undefined && view.streaming === true ? 'вывод пока пуст — ждём' : 'вывода нет'
        return h('div', { key: `job:${key}`, style: { display: 'grid', gap: '2px' } },
          h('div', { style: P.row },
            h('button', {
              type: 'button',
              style: P.rowMain,
              'aria-expanded': isExpanded,
              title: isExpanded ? 'свернуть вывод' : 'показать живой вывод',
              onClick: () => { setExpanded(isExpanded ? undefined : key) },
            },
              h('span', { style: job.status === 'running' ? P.dot : P.dotIdle }),
              h('span', { style: P.rowText },
                h('span', { style: P.rowTitle }, typeof job.label === 'string' && job.label.length > 0 ? job.label : key),
                h('span', { style: P.rowHint }, hint),
              ),
            ),
            job.status === 'running' ? stopButton('job', key, () => props.stopJob(key)) : null,
          ),
          isExpanded ? h('pre', { style: P.pre }, typeof body === 'string' && body.length > 0 ? body : empty) : null,
        )
      }

      const section = (title, rows, emptyText, render) => h('div', { key: title, style: P.section },
        h('div', { style: P.sectionTitle }, rows.length > 0 ? `${title} · ${rows.length}` : title),
        rows.length > 0 ? rows.map(render) : h('div', { style: P.empty }, emptyText),
      )

      const body = [
        h('div', { key: 'head', style: P.head },
          h('span', { style: P.title }, 'Диспетчерская'),
          h('span', { style: P.headHint }, count === 0 ? 'фон пуст' : `в работе ${count}`),
          h('button', {
            key: 'close',
            type: 'button',
            style: P.close,
            'aria-label': 'закрыть диспетчерскую',
            onClick: close,
          }, '×'),
        ),
        section('Субагенты', liveAgents, 'живых субагентов нет', agentRow),
        section('Фоновые задания', liveJobs, 'фоновых заданий нет', jobRow),
        h('div', { key: 'footer', style: P.footer },
          'клик по строке задания раскрывает живой вывод; «стоп» просит второе нажатие'),
      ]

      const panelStyle = rect === undefined
        ? undefined
        : {
          ...P.panel,
          position: createPortal === undefined ? 'absolute' : 'fixed',
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.width}px`,
          maxHeight: `${rect.maxHeight}px`,
        }
      const panel = open && panelStyle !== undefined
        ? (createPortal === undefined
          ? h('div', { ref: menuRef, role: 'dialog', 'aria-label': 'Диспетчерская', style: panelStyle }, body)
          : createPortal(h('div', { ref: menuRef, role: 'dialog', 'aria-label': 'Диспетчерская', style: panelStyle }, body), document.body))
        : null

      return h('div', { ref: rootRef, style: P.wrap },
        h('button', {
          ref: triggerRef,
          type: 'button',
          'data-control': 'dispatcher',
          'aria-expanded': open,
          'aria-haspopup': 'dialog',
          'aria-label': `в фоне: ${count} — открыть диспетчерскую`,
          title: 'Диспетчерская: субагенты и фоновые задания',
          style: count === 0 ? P.pill : { ...P.pill, ...(count > BUSY_THRESHOLD ? P.pillBusy : P.pillLive) },
          onClick: toggle,
        },
          h('span', { style: count === 0 ? P.dotIdle : count > BUSY_THRESHOLD ? P.dotBusy : P.dot }),
          h('span', null, `в фоне: ${count}`),
        ),
        panel,
      )
    }

    /**
     * Деловая часть панели для одной сессии: хуки, ростер, наблюдение, «стоп»
     * и провал в чат субагента. Компонент получает это через `inject`, поэтому
     * в нём нет ни одного обращения к сервисам напрямую.
     * @param {any} ctx клиентский контекст со сервисами `jobs` и `sessions`
     * @param {string} sessionId
     */
    function dispatcherFace(ctx, sessionId) {
      const jobs = ctx.jobs
      const sessions = ctx.sessions
      return {
        hooks: { jobs: jobs.state, sessions: sessions.list },
        watchRows: (id) => jobs.watchRows(id),
        observe: (id) => jobs.observe(sessionId, id),
        read: {
          liveJobs: (state) => liveJobsOf(state, sessionId),
          liveSubagents: (state) => liveSubagentsOf(state, sessionId),
        },
        stopJob: async (jobId) => {
          const result = await jobs.kill(sessionId, jobId)
          return result !== null && typeof result === 'object' && result.ok === true
        },
        stopSubagent: async (childId) => {
          try {
            const scope = typeof sessions.scope === 'function' ? sessions.scope(childId) : undefined
            const conversation = scope === undefined || scope === null || typeof scope.get !== 'function'
              ? undefined
              : scope.get('conversation')
            if (conversation === undefined || conversation === null || typeof conversation.cancel !== 'function') return false
            const result = await conversation.cancel()
            return result !== null && typeof result === 'object' && result.ok === true
          } catch {
            return false
          }
        },
        openSubagent: (childId) => {
          const known = typeof sessions.subagentAddress === 'function' ? sessions.subagentAddress(childId) : undefined
          const address = known === undefined || known === null
            ? { parentSessionId: sessionId, childSessionId: childId, mode: 'unknown' }
            : known
          try {
            const sidebar = ctx.sidebarRight
            if (sidebar !== undefined && sidebar !== null && typeof sidebar.openResource === 'function') {
              sidebar.openResource(subagentChatAddress(address), { kind: 'subagentchat', preferNewPane: true })
              return true
            }
          } catch {
            // правая панель может отказать — ниже запасной путь
          }
          try {
            const workspace = ctx.uiWorkspace
            if (workspace !== undefined && workspace !== null && typeof workspace.openSession === 'function') {
              workspace.openSession(address)
              return true
            }
          } catch {
            // открыть нечем: панель покажет строку, но провал не сработает
          }
          return false
        },
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.approval.detail', () =>
          ctx.slots.register(
            // priority -1: слот single, встроенный ui-chat держит его с приоритетом 0
            // (в `register()` это `options.priority ?? 0`), а два равных приоритета роняют boot веба.
            // Меньший приоритет заменяет встроенный — наш разбор и должен его заменить.
            { name: 'conversation.approval.detail', id: 'control-explain', priority: -1 },
            ApprovalExplain,
          ),
        )
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'control-full-access', order: 40, label: 'Full access warning' },
            FullAccessBanner,
          ),
        )
        // Диспетчерская нужна и без правой панели: «стоп» и раскрытие вывода
        // живут в ней самой, провал в чат субагента — бонус. Поэтому обязательны
        // только `jobs` и `sessions`: без них панели не из чего собраться, и
        // регистрироваться она не должна (пустой счётчик врал бы).
        ctx.inject(['jobs', 'sessions'], (scope) => {
          scope.slots.inject(DISPATCH_SLOT, () =>
            scope.slots.register(
              {
                name: DISPATCH_SLOT,
                id: 'control-dispatcher',
                order: DISPATCH_ORDER,
                label: 'Dispatcher: background work',
                inject: (sessionId) => dispatcherFace(scope, sessionId),
              },
              DispatcherPanel,
            ),
          )
        })
      },
    }
  },
})
