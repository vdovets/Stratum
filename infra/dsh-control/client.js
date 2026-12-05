/**
 * Client half of the approval explainer: renders a human-readable breakdown of the
 * pending approval inside the approval card's `conversation.approval.detail` slot.
 *
 * Pure presentation: it never answers the request and never hides the technical
 * arguments — it only adds a plain-language layer on top of them.
 */
window.__ModuleLoader__.load({
  id: '@stratum/control',
  factory(require) {
    const React = require('react')
    const h = React.createElement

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
      },
    }
  },
})
