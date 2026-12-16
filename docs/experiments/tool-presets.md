# Пресеты и ToolRestriction в Spiral Home — план реализации (16.12.2026)

Статус: **пресеты и вкладка «Твики → Пресеты» реализованы 16.12; открыто включение в профиль и живой замер**.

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

## Как встраивать (Spiral Home)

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
  конфиг пресетов + вкладку Spiral Home (UI + тесты), замерить и открыть PR.

## Уточнение 16.12: где именно живёт ToolRestriction (найдено по исходникам)

- Тип: `ToolRestriction { allow?: readonly string[]; deny?: readonly string[] }`
  (`dsh-tools`, api-catalog:10225). Он же — `toolFilter` в дескрипторе субагента
  (`dsh-subagent/src/descriptor.ts:27,85,151`; валидация `parseToolFilter`).
- На уровне Cordis-плагина: `ctx.tools.restrict(filter: ToolRestriction): () => void`
  (api-catalog:4338) — restriction действует в области плагина (скоуп агента),
  скрытый инструмент нельзя вызвать. Отдельного готового плагина `tool-restrict`
  в установленном DSH нет — нужен свой маленький плагин-обёртка, который на init
  вызывает `ctx.tools.restrict(config)` (allow/deny) и отдаёт disposer.
- Следствие для пресетов Spiral Home: пресет (`@deepseek-ai/dsh-agent-preset`)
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
3. Вкладка «Твики → Пресеты» в Spiral Home: список с ценой в токенах, кнопка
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
- Вкладка «Твики → Пресеты» в Spiral Home 0.5.0: цена, состояние подключения,
  предупреждение о prefix-кэше, кнопка «Новая сессия в режиме X» через
  `uiWorkspace.startSession(undefined, { clearPreviousDraft: false, agentPreset })`.
- Открыто: включение патчей в профиль и рестарт DSH (владелец), живой замер
  `token-report --schema` в новой сессии; deferred для Flash ждёт решения по ядру.
