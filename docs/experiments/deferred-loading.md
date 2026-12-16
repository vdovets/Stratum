# Эксперимент: deferred loading для DeepSeek Flash (план и математика)

Дата: 16.12.2026. Статус: **план + замер идеи; код-производитель флага ещё не написан**.
Связано: docs/spiral-ui-plan.md (блок E, E6.15), docs/decisions/0019-token-economy.md.

## Что уже есть в DSH (проверено по исходникам)

- `deferLoading?: true` есть в описании инструмента (`dsh-tools/src/schema.ts:500-501, 596, 642-645`;
  `dsh-llm/src/types.ts:521-523`): помеченный инструмент не едет полной схемой в начале,
  а объявляется/активируется через `tool-addition` (`dsh-agent-loop/src/agent.ts:702`).
- Адаптер DeepSeek Flash: модель каталога с `toolUpdate: 'addition-only'`
  (`dsh-llm-deepseek/src/models.ts:15`), сериализация `tool-addition` →
  `tool_reference` (`dsh-llm-deepseek/src/serialize.ts:95`). То есть для `deepseek-flash`
  это работает; **V4 Pro и OpenRouter (Chat Completions) — нет**.
- **Производителя флага нет**: ни один встроенный инструмент/плагин DSH не выставляет
  `deferLoading: true` (поиск по исходникам: только чтение/сериализация). Значит,
  эксперимент = написать небольшой плагин-производитель (обёртка регистрации инструментов
  или реестр с флагом для выбранных групп) и включить его только для flash.

## Математика (по замеру token-report --schema, 16.12.2026)

| Что | Токенов | Комментарий |
|---|---:|---|
| Всего схема сейчас | 63,7k | 175 инструментов |
| MCP (plane, calendar, admin, telemost, disk, mail, laptop) | 51,2k | после MCP-шлюза — ~0,17k (174 токена), это отдельная победа |
| Ядро (core) | 12,5k | workflow 0,8k, diff_approval_annotate 0,7k, plugin_manager 0,7k, edit 0,7k, schedule_create 0,6k, bash 0,6k, subagent 0,5k, subagent_fork 0,4k, session_search 0,4k, read 0,4k, schedule_edit 0,4k, ask_user_question 0,4k, team_task_update 0,3k, … |
| Горячие 8–10 инструментов (bash, read, edit, workflow, session_search, ask_user_question, subagent, diff_approval_annotate) | ≈4,5–5,0k | держим в начале всегда |
| Остальное ядро (≈160 инструментов) | ≈7,5–8,0k | кандидат в deferred |
| `tool_search`-инструмент (новый) | ≈0,3k | поиск по отложенным |

**Потенциал:** схема на запрос падает с 12,5k (ядро; MCP уже за шлюзом) до ≈4,8–5,3k —
**экономия ≈7,2–7,7k токенов на каждом запросе** в сессиях на `deepseek-flash` (а до
включения шлюза — до ≈58k, если отложить и MCP). На OpenRouter/V4 Pro эффекта нет.

## Ограничения и риски (не нарушать)

- Только `deepseek-flash`; на других провайдерах флаг не должен менять поведение.
- Первый запрос и смена набора инструментов ломают prefix-кэш — deferred применяем на
  старте сессии, не в середине; предупреждать в UI.
- `tool_search` должен уметь найти любой отложенный инструмент по имени/описанию
  (иначе агент «слеп»); горячие инструменты не откладываем.
- Откат: снять плагин/флаг → возвращается полная схема (12,5k), ничего не ломается.
- Один эксперимент за раз: не смешивать с пресетами и MCP-шлюзом в одном замере.

## План работ

1. **Прототип-производитель** (плагин Cordis в `infra/spiral-home/` или отдельный spike):
   помечает `deferLoading: true` для инструментов не из hot-list (8–10 имён).
2. **Инструмент `tool_search`** (верхний уровень, всегда в начале): args query → имена
   отложенных инструментов; при вызове нужного инструмента DSH добавляет `tool-addition`.
3. **Замер:** `node scripts/token-report.mjs --schema` до/после; сравнить `request/header`
   первого запроса в тестовой сессии на `deepseek-flash` (ожидание: 63,7k → ~5k).
4. **Откат:** выключить плагин (настройка профиля) — вернуть как было.
5. **Только после зелёного замера** — решение о включении по умолчанию в `standard`-пресете.

## Пресеты/тумблеры (следующий слой, для Spiral Home)

- `ToolRestriction {allow, deny}` / `when` в пресете: «Минимум» (bash/read/edit/workflow + нужное),
  «Админ» (yandex_admin/calendar/disk/mail/telemost), «Планер» (plane), «Разработчик»;
  сессия стартует в режиме (`agentPreset`).
- Тумблеры в Spiral Home: показывать серверы/группы с ценой в токенах; переключение —
  с предупреждением «сброс кэша, применится к новой сессии».
- MCP-строки — в `plugins` пресета, не глобально; `mcp-manager` управляет только своими
  серверами (сейчас пуст) и глобальным выключателем не является.

## Уточнение 16.12 (второй замер `token-report --json`)

`--json` отдаёт до 12 групп схемы; суммы сходятся с `--schema`: MCP-группы
(plane 16 954, calendar 11 611, admin 8 959, telemost 4 887, disk 4 780, mail 3 547 + laptop ≈400)
= **≈51,1k**; ядро **≈12,5k** (workflow 847, diff_approval_annotate 686,
plugin_manager 669, edit 663, schedule_create 648, bash 570 — остальные ~160 инструментов
добирают до ≈12,5k).

**Рекомендуемый hot-list для плагина-производителя (10 имён, ≈5,2–5,5k токенов):**
`bash`, `read`, `edit`, `workflow`, `diff_approval_annotate`, `schedule_create`,
`schedule_edit`, `ask_user_question`, `session_search`, `subagent` (+ `subagent_fork` по желанию).

**Уточнённая оценка deferred (после MCP-шлюза, только `deepseek-flash`):**
12,5k ядра → hot ≈5,4k + `tool_search` ≈0,3k = **≈5,7k**, экономия **≈6,5–7,0k токенов
на запрос**; всё остальное ядро (≈6,8k) едет по требованию через `tool-search`/`tool-addition`.
На OpenRouter/V4 Pro изменений нет.

Проверка после реализации: сравнить `schema.total` до/после на тестовой сессии
`deepseek-flash` и `request/header` первого запроса.
