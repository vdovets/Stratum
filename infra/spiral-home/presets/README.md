# Пресеты инструментов Spiral UI

Пресеты — плагины `@deepseek-ai/dsh-agent-preset`: каждая сессия стартует в выбранном
режиме (`agentPreset`), и набор инструментов фиксируется на старте. Смена набора
ломает provider prefix-кэш — поэтому только новая сессия, а не переключение на ходу.

| id | Название | order | Цена схемы (оценка) | Инструментов | MCP | Файл |
|---|---|---:|---:|---:|---|---|
| `minimum` | Минимум | 10 | 2 714 | 16 | нет | `minimum.patch.yml` |
| `admin` | Админ | 20 | 2 903 | 19 | да (шлюз) | `admin.patch.yml` |
| `mail` | Почта-Календарь | 25 | 2 903 | 19 | да (шлюз) | `mail.patch.yml` |
| `planner` | Планер | 30 | 2 903 | 19 | да (шлюз) | `planner.patch.yml` |
| `developer` | Разработчик | 40 | 5 292 | 27 | нет | `developer.patch.yml` |

Цены — оценка схемы инструментов по `docs/tool-catalog.md` установленного DSH
(`JSON.stringify(tool)/4`, Linux) + схема MCP-шлюза; источник — `catalog.json`,
пересчёт: `node scripts/preset-report.mjs --write`, проверка:
`node scripts/preset-report.mjs --check`. Это не живой замер сессии: после включения
патча в профиль сверьте `node scripts/token-report.mjs --schema` в новой сессии.

## Состав

- **Минимум** — рутина/регламент: persona, agent-instructions, time-context,
  tool-bash/pwsh, tool-fs (read/edit/write, applyPatch выкл.), tool-fs-search,
  tool-jobs, command-goal/tool-goal, compaction, tool-ask-user, tool-todo.
- **Админ** — тот же минимум + MCP-клиент `@deepseek-ai/dsh-mcp-client` на шлюз
  (`SPIRAL_MCP_GATEWAY_URL`, по умолчанию `http://spiral-gateway:8413/mcp`):
  Яндекс 360 (админка, календарь, Диск, почта, Телемост) одним 3-инструментным
  шлюзом (≈174 токена вместо ≈51k прямых MCP-схем).
- **Почта-Календарь** (`mail`) — тот же минимум + MCP-клиент на шлюз для почты и
  календаря (yandex_mail/yandex_calendar/yandex_disk/yandex_telemost), без лишних схем.
- **Планер** — тот же минимум + тот же MCP-клиент на шлюз (Plane). MCP-клиенты есть
  в «Админ», «Почта-Календарь» и «Планер»; в «Минимуме» (он же «Без MCP») и «Разработчике» их нет.
- **Разработчик** — код без MCP: минимум + скиллы (`skill-filesystem`, `tool-skill`
  с `catalogDescriptionMaxLength: 100`), plan-mode, делегация (субагенты/workflow),
  веб. ≈5,3k схемы — близко к цели «5,5–6k».
- **Общее для всех**: дочерний `tool-restrict` слушает `agent/created` и вешает
  `tools.restrict` с явным `allow` (список инструментов пресета) в `agent.ctx`;
  остаются свои 16/19/19/27 плюс `tool_search` (17/20/20/28 имён allow), глобальные инструменты профиля скрыты; `interrupt_agent` у «Разработчика» отключён `interrupt: false` и в allow не входит. В preset-scope
  restrict не годится: `allow: []` там скрыл и инструменты пресета (живой замер
  17.12: остались только edit/read), а явные имена в preset-scope не проходят
  проверку DSH. Ограничение снимается `agentCtx.effect` при остановке агента.
  В `plugins` каждого пресета есть `@stratum/memory-local` — инструмент `memory_search`
  (локальный лексический поиск по памяти, `scripts/memory.mjs`; ≈129 токенов схемы).
  Путь к плагину относительный, от файла профиля, куда вставляется патч.

## Включение и замер

1. Вставить патчи пресетов в `cordis.patch.yml` профиля скриптом
   `node scripts/dsh-profile-presets.mjs --check` (dry-run) → `--apply` (бэкап
   `*.bak-presets-*`, права 600, проверка YAML, авто-откат при ошибке) → `--rollback`
   при необходимости. Вручную/ConfigEditor — тоже можно, но не из работающей сессии.
   Живой DSH перечитывает `cordis.patch.yml` без рестарта; если в процессе старый код
   `tool-restrict`, `--apply` с allow-списком ломает `session/create` (`agent-preset/invalid`).
   Безопасный порядок: рестарт DSH с обновлённым плагином → `--apply`, либо `--apply`
   и немедленный рестарт (`node scripts/dsh-restart-guard.mjs --apply`).
2. Новая сессия с `agentPreset: admin|planner|developer|minimum`; в Spiral UI
   вкладка **«Твики → Пресеты»** показывает цену, состояние подключения и кнопку
   «Новая сессия в режиме X».
3. Замер: `node scripts/token-report.mjs --schema` до/после в новой сессии.
   Живой замер 17.12 после рестарта DSH 20:55 UTC и применения allow: на Flash (`deferred-tools`) видно 10/2 942 у `minimum`/`admin`/`planner` и 12/4 316 у `developer` (горячие + `tool_search`; остальные не-горячие, включая `read_image`, скрыты до `tool_search`), полный allow — 17/20/20/28 имён; `memory_search` достижим через `tool_search` (проверено: `docs/offsite-backup.md`); проба — `node scripts/preset-report.mjs --probe`.
4. Откат: не выбирать пресет / убрать патч — вернётся `standard`.

MCP-клиент в пресетах ходит в `spiral-gateway` (`infra/spiral-home/gateway/`);
сервис шлюза и его конфиг включаются отдельно (см. `gateway/README.md`), секреты
в репозиторий не попадают — только `SPIRAL_MCP_GATEWAY_URL`.

## Скиллы и бюджет контекста

С 16.12 описания проектных скиллов сокращены (каталог `<available_skills>` в
сообщении сессии: 4004 → 2709 символов, 19 скиллов), а пресет «Разработчик» режет описания
до 100 символов. Бюджет и команды — `docs/token-budget.md`,
проверка — `node scripts/context-budget.mjs --check`.

## Тумблеры MCP-серверов

В «Твики → MCP-серверы шлюза» Spiral UI показывает только управляемые серверы из
конфига шлюза и позволяет включать/выключать их через внутренний админ-маршрут шлюза
(`GET/POST /admin/servers`; подробности — `gateway/README.md`). Схема MCP снаружи не
меняется (3 мета-инструмента), поэтому переключение не ломает prefix-кэш; оно действует
для новых вызовов и сбрасывается при рестарте шлюза. Смена пресета по-прежнему только
с новой сессии и с предупреждением о сбросе prefix-кэша.
