# E6.15: замер deferred loading для DeepSeek Flash — 2026-12-21

## Что
- PR https://github.com/vdovets/Stratum/pull/1151 (squash `458d2938`) влит; `scripts/deferred-report.mjs` в main; отдельная выкладка не требовалась — плагин `@stratum/deferred-tools` 0.3.1 и твики уже в live.
- Эксперимент уже работает в live через `@stratum/deferred-tools` 0.3.1 (`infra/dsh-deferred-tools`, профиль `link:/root/.dsh/plugins-live/dsh-deferred-tools`, bundle включён): для `deepseek-official/deepseek-flash` в схеме только горячий список + `tool_search`, остальное скрыто до поиска; активация на следующем шаге — `developer/message` с `tool-addition` (адаптер Flash `addition-only`, механизм `defer_loading`/`tool_reference` в проекции DSH). Другие модели/провайдеры получают полный набор без изменений; `tool_search` зарегистрирован с `when` только для Flash. Горячий список ядра — 13 имён (по умолчанию скрыты `skill` и `subagent_fork` твиками; `subagent`/`workflow` по галкам); MCP-слой — 3 мета-инструмента шлюза.
- Новый скрипт `scripts/deferred-report.mjs` (только чтение журналов `~/.dsh/sessions`, 0 ИИ, 0 сети): первая/последняя шапка (инструменты/токены), `tool_search`, `tool-addition`/`tool-removal`, порог выгоды (>10k токенов или ≥10 инструментов). Экспорт `parseJournalText`/`summarize`/`renderReport`; CLI `--sessions-dir`, `--limit`, `--days`, `--json`, `--threshold-tokens`, `--threshold-tools`; тест 2/2.

## Где видно
- `node scripts/deferred-report.mjs --limit 300`.
- `node scripts/token-report.mjs --schema` — текущая схема Flash.
- Твики эксперимента — «Экономия» → `deferSkill`, `deferSubagentFork`, `deferSubagent`, `deferWorkflow` (`var/token-tweaks.json`).

## Живой замер 21.12 (выборка 300 последних сессий; 295 с моделью)
- flash 278, другие (deepseek-v4-pro) 17; порог выгоды — 271 из 278 Flash;
- первая шапка Flash: в среднем 27 инструментов / ≈9 401 токен (min 2, max 201);
- `tool_search`: 102 сессии / 167 вызовов; `tool-addition`: 133 сессии / 1 891 добавление / 3 074 удаления;
- другие модели: `tool_search` — 0 сессий (плагин не действует), первая шапка в среднем 56 / ≈11 798;
- текущая live-шапка Flash (эта сессия): 12 инструментов, `token-report --schema` ≈3.9k токенов (16.12 до deferred+шлюза — 63.7k/175 инструментов; MCP-шлюз — 51k→174 токена, вклад deferred в ядре ≈6.5–8k);
- вывод: deferred включать только для Flash, порог выгоды применим к сессиям с большой библиотекой; другие маршруты не затронуты.

## Проверка и откат
- `node --test scripts/deferred-report.test.mjs` — 2/2; `node --test infra/dsh-deferred-tools/test/*.test.mjs` — 8/8; `node --test scripts/preset-report.test.mjs` — цены/проба.
- Откат: снять строку `stratum-deferred-tools` из профиля и перезапустить DSH, либо выключить твики `deferSkill`/`deferSubagentFork`/`deferSubagent`/`deferWorkflow` (применится к новой сессии); профиль — из бэкапа; смена набора в середине сессии ломает prefix-кэш — только новая сессия.
- Эксперимент не по умолчанию для других моделей и не меняет набор правил/инструментов в середине сессии.
