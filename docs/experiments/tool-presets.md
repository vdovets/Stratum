# Пресеты и ToolRestriction в Spiral UI — план реализации (16.12.2026)

Статус: **пресеты и вкладка «Твики → Пресеты» реализованы 16.12; патчи вставлены в живой профиль 16.12, DSH перезапущен 17.12 10:25 UTC; 17.12 исправлен `tool-restrict`: явный allow вместо `allow: []` (см. ниже); живой замер после рестарта — п. «Живой замер 17.12»**. 

## Что проверено по исходникам DSH

- Пресет — плагин `@deepseek-ai/dsh-agent-preset`: конфиг-схема
  `{ id: string (required), name?, description?, order?, plugins: any[] (required) }`
  (`dsh-agent-preset/src/index.ts`); при инициализации вызывает
  `ctx.agentPresets.register(config)`. То есть пресет — строка в композиции Cordis,
  где `plugins` — дочерние плагины (включая `dsh-mcp-client` — сервер видит только сессия
  данного пресета, старт с `agentPreset`).
- `ToolRestriction {allow, deny}` и `when` — скрыть часть инструментов (по брифе/плану
  Spiral UI, блок D); это узкий allow-list: скрытый инструмент нельзя вызвать.
- `mcp-manager` управляет только своими серверами (сейчас пуст), не глобальный выключатель.
- Смена набора инструментов/пресета посреди сессии ломает provider prefix-кэш —
  применять только с новой сессии, предупреждать в UI.

## Наборы (черновик, цены — по token-report --schema)

| Пресет | Инструменты | Ожидаемая схема |
|---|---|---:|
| Минимум (регламент/рутина) | bash, read, edit, workflow + нужное по задаче | ≈5,5k (core hot) |
| Разработчик | core hot + git/PR-скрипты (gh-pr, preflight) без MCP | ≈5,5–6k |
| Админ | core hot + MCP yandex (admin/calendar/disk/mail/telemost) через шлюз | ≈5,7k + шлюз 174 токена |
| Планер | core hot + MCP plane через шлюз | ≈5,7k + шлюз 174 токена |
| Полный | как сейчас (core + все MCP через шлюз) | ≈12,7k (core) + 174 |

Сейчас без пресетов: схема 63,7k (ядро 12,5k + MCP 51,2k). После включения MCP-шлюза
(51,2k→174) и пресетов без MCP на рутине схема ≈5,5–6k — это и есть основная экономия
без потери качества (нужные инструменты остаются доступны в своём пресете).

## Как встраивать (Spiral UI)

1. Вкладка «Твики» → блок «Пресеты»: список наборов с ценой в токенах (из token-report),
   кнопка «новая сессия в режиме X» (создаёт сессию с `agentPreset`), предупреждение
   «набор инструментов изменится — кэш сбросится, применится к новой сессии».
2. Пресеты как Cordis-конфиг (id/name/description/plugins), MCP-строки — в `plugins`
   пресета, не глобально; `mcp-manager` не трогаем как «глобальный выключатель».
3. Проверка: `node scripts/token-report.mjs --schema` до/после для каждого пресета;
   откат — вернуть пресет `Полный` (глобальные настройки не меняются).
4. Ограничение: сначала один пилотный пресет «Минимум» (все правила/скрипты остаются),
   затем «Админ»/«Планер»/«Разработчик».

## Осталось

- Найти, в каком плагине живёт `ToolRestriction` (тип/схема) и как передаётся в пресет
  (grep по `@deepseek-ai` package dist на `restriction`/`allow`), затем реализовать
  конфиг пресетов + вкладку Spiral UI (UI + тесты), замерить и открыть PR.

## Уточнение 16.12: где именно живёт ToolRestriction (найдено по исходникам)

- Тип: `ToolRestriction { allow?: readonly string[]; deny?: readonly string[] }`
  (`dsh-tools`, api-catalog:10225). Он же — `toolFilter` в дескрипторе субагента
  (`dsh-subagent/src/descriptor.ts:27,85,151`; валидация `parseToolFilter`).
- На уровне Cordis-плагина: `ctx.tools.restrict(filter: ToolRestriction): () => void`
  (api-catalog:4338) — restriction действует в области плагина (скоуп агента),
  скрытый инструмент нельзя вызвать. Отдельного готового плагина `tool-restrict`
  в установленном DSH нет — нужен свой маленький плагин-обёртка, который на init
  вызывает `ctx.tools.restrict(config)` (allow/deny) и отдаёт disposer.
- Следствие для пресетов Spiral UI: пресет (`@deepseek-ai/dsh-agent-preset`)
  несёт список `plugins`; в него кладём: core-плагины инструментов + опционально
  наш `tool-restrict` с allow/deny (для «Минимум» — только bash/read/edit/workflow и
  нужные) + MCP-клиенты пресета (только для «Админ»/«Планер») + UI-запрет менять
  пресет посреди сессии (только «новая сессия в режиме X»).
- Для субагентов/тиммейтов — тот же фильтр через `toolFilter` дескриптора.

### Следующий конкретный шаг

1. Мини-плагин `infra/spiral-home/presets/tool-restrict/index.js` (Cordis: inject
   `['tools']`, init → `ctx.tools.restrict({allow, deny})`, возврат при остановке).
2. Конфиг пресетов (id/name/description/order/plugins) + пилот «Минимум» на новой
   сессии; замер `node scripts/token-report.mjs --schema` до/после (цель ≈5,5k).
3. Вкладка «Твики → Пресеты» в Spiral UI: список с ценой в токенах, кнопка
   «новая сессия в режиме X», предупреждение о сбросе prefix-кэша.
4. Откат: убрать плагин/пресет — вернётся полный набор (63,7k или ≈12,7k после шлюза).

## Важное ограничение `tools.restrict()` (проверено 16.12)

`ctx.tools.restrict(filter)` работает **только в скоупе агента** (`dsh-tools/src/index.ts:162`):
вызов в глобальном контексте бросает ошибку «requires a scoped context (agent.ctx) — a
context-global restriction would mask every agent». Пустой `{}` — тоже ошибка
(`:170`), зарезервированные имена (`run_code`) запрещены (`:177`), неизвестные имена
инструментов — ошибка (`:182`).

Следствие: плагин-ограничитель должен выполняться в контексте агента/пресета (дочерний
плагин пресета или хук скоупа агента), а не как глобальный плагин профиля. Проверка —
`tools.restrict({allow:[...]})` в тестовом скоупе агента; ошибка не должна ронять
сессию (fail-open с предупреждением, либо строго после теста).

## Реализовано 16.12 (ветка feat/token-presets-1216)

- Пресеты `admin`, `planner`, `developer` добавлены рядом с `minimum`; MCP-клиент
  (`@deepseek-ai/dsh-mcp-client` → `spiral_gateway`) только в `admin`/`planner`;
  `developer` без MCP, с скиллами (`catalogDescriptionMaxLength: 100`), планом,
  делегацией и вебом.
- Замер цен: `scripts/preset-report.mjs` → `presets/catalog.json` (minimum 2586,
  admin/planner 2774, developer 5289 токенов схемы; оценка по DSH tool-catalog).
- Вкладка «Твики → Пресеты» в Spiral UI 0.5.0: цена, состояние подключения,
  предупреждение о prefix-кэше, кнопка «Новая сессия в режиме X» через
  `uiWorkspace.startSession(undefined, { clearPreviousDraft: false, agentPreset })`.
- Патчи вставлены в профиль 16.12 (`dsh-profile-presets.mjs --apply`); после рестарта
  владельцем 17.12 20:55 UTC применены allow-патчи с `tool_search` и снят замер
  (п. «Живой замер 17.12»); deferred для Flash включён 16.12 (`@stratum/deferred-tools`).

## Живой замер `minimum` (16.12.2026)

- Создана новая сессия через DSH API с `agentPreset: minimum` (один короткий ответ «тест»).
- Живая шапка `request/header`: **40 инструментов, ≈7 320 токенов** (оценка по схеме
  `JSON.stringify(tool).length / 4`; `token-report --schema` на копии этой сессии — 7,3k).
- В наборе остались bash/read/edit/write, файловый поиск, todo/goal, compaction,
  терминал, события сессий и 3 мета-инструмента MCP-шлюза.
- Оценка `preset-report` (16.12: 2 586 токенов / 15 инструментов; 17.12 с `memory_search`: 2 714 / 16) считает только плагины
  из `minimum.patch.yml` и расходится с живым профилем: профиль пока несёт больше
  базовых плагинов, чем файл пресета. Расхождение — долг на сверку.
- Вывод: после MCP-шлюза обычная сессия ≈12,0k, а `minimum` — ≈7,3k; экономия
  около 4,7k токенов на запрос до приведения профиля к файлу пресета.

## Решение владельца 16.12.2026

Живой замер **40 инструментов / ≈7 320 токенов** принят как фактическая цена
пресета `minimum` в профиле; оценка `preset-report` (2 586 / 15) остаётся
ориентиром по файлу, а не фактом профиля (17.12: 2 714 / 16 с `memory_search`). Отдельный долг на сверку профиля
закрыт — базовой линией считаем 7,3k; обычная сессия ≈12,0k.

## Снижение `minimum` 16.12.2026: `tool-restrict`

- В патчи всех четырёх пресетов добавлен дочерний плагин `tool-restrict`
  (`infra/spiral-home/presets/tool-restrict/index.js`, путь от файла профиля:
  `./node_modules/@stratum/spiral-home/presets/tool-restrict/index.js`) с явным списком инструментов пресета: он скрывает **унаследованные глобальные**
  инструменты профиля (terminal/session/MCP/UI). Изначально был `allow: []`; живой
  замер 17.12 показал, что пустой allow скрывает и унаследованные инструменты
  пресета (остались только `edit`/`read`), поэтому список теперь явный: инструменты пресета + `tool_search` (16/19/19/27 + `tool_search` = 17/20/20/28 имён; у `developer` нет `interrupt_agent` — он отключён `interrupt: false`).
- Живой замер 16.12: ранняя база `minimum` **40/≈7 320** была до deferred/tweaks; после них живой профиль дал **10 инструментов / ≈2 942** (новая сессия 15:23 МСК, ledger:346) — это было до включения `tool-restrict`. Оценка по файлу 17.12: `minimum` 16/2 714, `admin`/`planner` 19/2 903, `developer` 27/5 292. Живой замер после рестарта и применения — п. «Живой замер 17.12».
- Почему так: ограничение в preset-слое применяется к унаследованным инструментам
  и при взгляде из дочернего agent-scope (dsh-tools/src/index.ts:view), поэтому
  `allow: []` скрывает и инструменты пресета; а явные имена в preset-scope DSH
  отвергает (`unknown global tool`, проверка restrictableNames). Рабочий вариант —
  слушать `agent/created` и вешать `restrict` в `agent.ctx` с явным allow: там
  restrictableNames = глобальные + пресетные инструменты, свои регистрации
  agent-scope остаются. Тест `presets.test.mjs` сверяет allow с набором инструментов.
- Откат: удалить строку `id: tool-restrict` из пресета в профиле; сессия снова
  получит полный набор инструментов провайдера (как до ограничения/твиков).

## Скрипт вставки в живой профиль (16.12.2026)

Механическая вставка патчей пресетов — `scripts/dsh-profile-presets.mjs` (0 токенов
модели, тесты — `scripts/dsh-profile-presets.test.mjs`):

- `--check` — dry-run: что заменить (`preset-minimum`, старая версия без `tool-restrict`)
  и что вставить (`preset-admin`, `preset-planner`, `preset-developer`); проверяет YAML
  с тегом `!!js`; код 1 — нужны изменения, 0 — уже актуально.
- `--apply` — бэкап `cordis.patch.yml.bak-presets-<stamp>` (права 600) → запись через
  tmp+rename → проверка (секции и YAML) → авто-откат при ошибке; рестарт DSH скрипт
  не делает (отдельно `node scripts/dsh-restart-guard.mjs --apply`).
- `--rollback [--bak <файл>]` — вернуть последний бэкап `--apply` (или указанный).
- Профиль по умолчанию — `$DSH_PROFILE_DIR/cordis.patch.yml`; опции `--profile`,
  `--presets-dir` — проверка на копии. Дубликат пресета в профиле — отказ.
- Живой DSH перечитывает `cordis.patch.yml` без рестарта: `--apply` при старом коде `tool-restrict` в процессе ломает `session/create` (`agent-preset/invalid: unknown global tools`); применять только после рестарта с новым плагином или парой `--apply` + немедленный рестарт. Поймано и откатано 17.12 12:54 UTC (`--rollback` на бэкап `12-23-33`).


## Живой замер 17.12.2026: диагностика и исправление allow

- Через DSH API созданы сессии с `agentPreset: minimum|admin|planner|developer` (по одному короткому ответу «тест», сессии названы «Замер пресета … 17.12»; ID: `session-074447c1-fe02-4b8d-9053-02b57b37b146` minimum, `session-e8c7680c-a69d-4a46-83ee-18cc76edd67d` admin, `session-7fb0e7de-587…` planner, `session-15dba69c-586…` developer). Живая шапка `request/header` дала во всех четырёх **2 инструмента** (`edit`, `read`), ≈1 028 токенов схемы — `tool-restrict` с `allow: []` в preset-слое скрыл и унаследованные инструменты пресета.
- Первая попытка исправить явным allow в preset-плагине отвергнута DSH: Logic воспроизвёл `tools.restrict() names unknown global tool "bash"` (restrictableNames в preset-scope не содержит свои инструменты). Рабочий вариант — `tool-restrict` слушает `agent/created` и применяет `agentCtx.tools.restrict({allow})` в agent-scope; в патчах allow = инструменты пресета + `tool_search` (17/20/20/28 имён; у `developer` 27 без `interrupt_agent`), `presets.test.mjs` сверяет множества; `tool-restrict.test.mjs` — 5 тестов (agent-ctx, снятие по effect, fail-closed).
- После рестарта DSH владельцем 17.12 20:55 UTC и применения патчей ~21:00 UTC проверено: на Flash (`deepseek-flash`) видно 10 инструментов / 2 942 токена у `minimum`/`admin`/`planner` и 12 / 4 316 у `developer` — горячие + `tool_search`; `read_image` и остальные не-горячие отложены до `tool_search` (`@stratum/deferred-tools`); барьер vision отдельно не проверялся — его state endpoint вернул 404. Полный allow — 17/20/20/28 имён; `memory_search` в allow и достижим: 21:01 UTC `tool_search` «memory» нашёл `memory_search`, следующий шаг вызвал его с вопросом «Куда идут бэкапы restic» и получил `docs/offsite-backup.md`. `preset-report --probe` — «сходится» (код 0; сессии `56755594` minimum, `b5bab7d6` admin, `4d937d57` planner, `45e2818d` developer).

```
node scripts/dsh-profile-presets.mjs --check  # на хосте: актуально
# новая сессия agentPreset: minimum|admin|planner|developer через DSH API;
# Flash: видно 10/10/10/12 при allow 17/20/20/28; tool_search да, memory_search через tool_search
node scripts/preset-report.mjs --probe        # замеры «Замер пресета …» + сессия «Проверка memory_search»
```


## E6.14 (21.12.2026): тумблеры шлюза и пресет «Почта-Календарь»

- Шлюз `infra/spiral-home/gateway/index.mjs`: `GET/POST /admin/servers` — список и переключение только серверов из конфига (управляемые), неизвестный/не-boolean → 400; выключенный сервер помечен «выключен» в `mcp_servers`/`mcp_tools`, `mcp_call` возвращает ошибку; падение upstream не блокирует остальные (тесты `gateway-toggles.test.mjs`, всего 9/9).
- Пресеты: `mail.patch.yml` — «Почта-Календарь» (id `mail`, order 25, MCP-шлюз), теперь 5 пресетов: minimum («Минимум»/«Без MCP»), admin, mail, planner (MCP), developer (без MCP). `dsh-profile-presets.mjs` ORDER и `presets/catalog.json` обновлены; тесты 12/12.
- Spiral UI 0.10.5: «Твики → MCP-серверы шлюза» — тумблеры только управляемых серверов (маршруты `/api/stratum-spiral-home/mcp-servers`, `/mcp/toggle`), предупреждение: схема шлюза (3 мета-инструмента) не меняется, prefix-кэш не сбрасывается, настройка до рестарта шлюза; недоступный шлюз — ошибка, не блокирует UI. Тесты 95/95.
- Перезапуск шлюза: `scripts/dsh-spiral-gateway-restart.sh` (бэкап старого `gateway-index.mjs` обязателен, синтаксис, restart, verify, авто-откат) + `scripts/dsh-gateway-check.mjs [--admin]`; тест 4/4.
- Выкладка: после мержа PR — бэкап старого gateway-index.mjs, pull, restart шлюза скриптом, `dsh-profile-presets.mjs --apply` (появится preset-mail), рестарт DSH 0.10.5 с verify. Живой замер схемы: шлюз — 697 символов ≈174 токена (3 инструмента; с префиксом ≈188) против ≈51k прямых MCP-схем; `token-report --schema` в сессии с пресетом admin/mail/planner.
