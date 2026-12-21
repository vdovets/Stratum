---
topic: E6.15 замер deferred loading для DeepSeek Flash
branch: docs/deferred-e615-close-21
worktree: .worktrees/deferred-e615-close
pr: #1151
status: закрыто
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — замер E6.15 воспроизводим скриптом, эксперимент только для Flash
долгов заведено: 0 / в очередь: 0
---
# E6.15: замер deferred loading — 2026-12-21
## Цель и контракт
Закрыть E6.15 замером и документацией: эксперимент `@stratum/deferred-tools` 0.3.1 уже в live (только `deepseek-official/deepseek-flash`; горячий список + `tool_search`, активация через `tool-addition`; V4 Pro/OpenRouter без изменений); нужен воспроизводимый отчёт по журналам, порог выгоды (>10k токенов/≥10 инструментов) и явный откат.
## План (статусы)
1. Отчёт — сделан и в main: `scripts/deferred-report.mjs` (только чтение `~/.dsh/sessions`, 0 ИИ/0 сети): первая/последняя шапка, `tool_search`, `tool-addition`/-removal, порог выгоды; экспорт `parseJournalText`/`summarize`/`renderReport`; тест 2/2.
2. Живой замер — выполнен: выборка 300 последних сессий (295 с моделью) — flash 278, другие (deepseek-v4-pro) 17; порог выгоды — 271 из 278 Flash; первая шапка Flash в среднем 27 инструментов / ≈9 401 токен; `tool_search` 102 сессии / 167 вызовов; `tool-addition` 133 сессии / 1 891 добавление / 3 074 удаления; у других `tool_search` 0; текущая live-шапка Flash — 12 инструментов, `token-report --schema` ≈3.9k токенов.
3. Документы — docs/experiments/deferred-loading.md (итог 21.12, уточнение механизма: плагин скрывает не-горячие, DSH пишет tool-addition в журнал; адаптер Flash addition-only), docs/portal/plugins.md (секция замера), docs/history/2026-12-21-deferred-report.md, docs/program/plan.json (E6.15 done, current E6.16, next E6.17), docs/spiral-ui-plan.md (строка E), CI-шаг теста.
4. Выкладка — не требовалась: плагин 0.3.1 и твики уже в live; отчёт только читает журналы. PR https://github.com/vdovets/Stratum/pull/1151 (squash 458d2938) влит.
5. Следующий шаг — E6.16 Session budget + handoff (план обновлён: current E6.16, next E6.17).
6. Итог сессии: ИИ/математика — разбор журналов и агрегаты без ИИ; ИИ — только выбор метрик и выводов; отчёт воспроизводим `node scripts/deferred-report.mjs`.
7. Портал: docs/portal/plugins.md обновлён (секция замера и PR #1151); `portal-sync --check` перед PR.
## Проверки
`node --test scripts/deferred-report.test.mjs` — 2/2; `node --test infra/dsh-deferred-tools/test/*.test.mjs` — 8/8; `node scripts/deferred-report.mjs --limit 300`; check-session-card/sessions-index/inventory/portal-sync/counters-guard — перед PR; точка сборки: инвентарь и индекс пересобраны.
## Сомнения
Горячий список ядра — 13 имён (эффективно 11 твиками), а не 3–5: goal/todo/ask/subagent/workflow нужны на старте, иначе агент слепнет до `tool_search`; 3 всегда загруженных — мета-инструменты MCP-шлюза. Замер — выборка 300 последних сессий (295 с моделью), не вся история; отчёт честно показывает min/max и порог. Откат эксперимента — снять `stratum-deferred-tools` из профиля + рестарт или выключить твики `defer*` (новая сессия).
## Публикация
458d2938
## Дифф
`scripts/deferred-report.{mjs,test.mjs}`, docs/experiments/deferred-loading.md, docs/portal/plugins.md, docs/history/2026-12-21-deferred-report.md, docs/program/plan.json, docs/spiral-ui-plan.md, `.github/workflows/plugins-ci.yml`.
## Долги
- решён: E6.15 замер и отчёт воспроизводимы, PR https://github.com/vdovets/Stratum/pull/1151 влит; проверено 2026-12-21 (docs/history/2026-12-21-deferred-report.md).
Простыми словами: E6.15 закрыт — deferred loading измерен на живых журналах, работает только для Flash, 133 сессии уже пользуются tool-addition, у других моделей tool_search не вызывается; отчёт в main.
Без ИИ: подсчёт сессий, шапок, tool_search/tool-addition и порог выгоды — скриптом; ИИ — только выбор метрик и формулировки итога.
