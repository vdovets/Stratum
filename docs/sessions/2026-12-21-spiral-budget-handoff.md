---
topic: E6.16 бюджет сессии и handoff-карточка
branch: feat/session-handoff-docs-21
worktree: .worktrees/spiral-e616-handoff
pr: —
status: в работе
state: active
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — handoff-карточка docs/sessions ≤40 строк + бюджет 65% честно, live после выкладки
долгов заведено: 1 / в очередь: 0
---
# E6.16: бюджет сессии и handoff-карточка — 2026-12-21
## Цель и контракт
Закрыть E6.16: метрика заполнения контекста честно (DSH не отдаёт `/context/token-meter` — `metricSource: session-log-usage`, usage + contextWindow из журнала), порог 65% и напоминание; кнопка «Сделать переход» создаёт `docs/sessions/YYYY-MM-DD-<тема>.md` ≤40 строк (цель, сделано, ветка/PR, следующий шаг, не трогать) + короткий промт; без простыней в чат; тест восстановления состояния по файлу.
## План (статусы)
1. Плагин 0.2.5 — сделан: `infra/dsh-session-handoff/index.js` — `makeHandoff` по умолчанию `target: 'docs'`, карточка `docs/sessions/YYYY-MM-DD-<тема>.md` (транслит темы, без перезаписи `-2`/`-3`, ≤40 строк, проходит `check-session-card`), короткий промт «Прочитай файл … и продолжай», `parseHandoffCard`/`readHandoff`; старый `inbox` — `target: 'inbox'`; `state` — `metricSource: 'session-log-usage'`, `tokenMeter: false`; тесты 13/13.
2. UI — сделано: Spiral UI 0.10.6 — вкладка «Переход» показывает контекст %, токены/окно, порог 65% (`thresholdPct`), кэш, вердикт/напоминание, честную пометку источника, кнопку «Сделать переход»; клиент плагина — док «Бюджет сессии» с той же кнопкой/пометкой; тексты про docs/sessions; тесты Spiral UI 95/95.
3. Документы — docs/dsh-plugins.md, docs/portal/plugins.md (секция E6.16), docs/history/2026-12-21-session-budget-handoff.md, docs/program/plan.json (E6.16 doing), docs/backlog.md (P3 token-meter), docs/recon/registry.md + matrix.md (PL-35 0.2.5).
4. Live — после мержа PR: `scripts/dsh-install-plugins.sh <stamp> dsh-session-handoff` (бэкап + staging), бэкап Spiral 0.10.5 → `.cache/backups/<stamp>/spiral-home`, рестарт DSH 0.10.6 с verify; проверить `/state` (metricSource, contextPct), «Сделать переход» → карточка docs/sessions (check-session-card), UI; откат rollback плагина/Spiral + рестарт.
5. Следующий шаг — E6.17 AGENTS.md diet и профиль-гигиена (план: current E6.16, next E6.17).
6. Итог сессии: ИИ/математика — handoff-карточка, парсинг/восстановление, порог 65% и источник метрики; без ИИ — сборка из журнала, валидация check-session-card, тесты и выкладка.
7. Портал: docs/portal/plugins.md обновлён (секция E6.16, pre-live); после live — отметка live; portal-sync --check.
## Проверки
`node --test infra/dsh-session-handoff/test/*.test.mjs` — 13/13; `node --test infra/spiral-home/test/*.test.mjs` — 95/95; `plugin-versions --check`; точка сборки: инвентарь/индекс/каталоги/counters-guard/portal-sync/check-session-card — перед PR.
## Сомнения
DSH 0.2.2 не отдаёт `/context/token-meter` — UI и API честно пишут источник `session-log-usage` (P3 в backlog на подключение, когда появится); для окон ≥500k порог абсолютный 400k (`thresholdPct`), поэтому напоминание может прийти раньше 65%; handoff-карточка с открытыми долгами ссылается на саму себя (перенос долгов), валидатор `check-session-card` это принимает; старый `inbox` оставлен для совместимости.
## Публикация
нет
## Дифф
`infra/dsh-session-handoff/*`, `infra/spiral-home/{client.js,index.js,package.json,CHANGELOG.md,test/*}`, docs/dsh-plugins.md, docs/portal/plugins.md, docs/history/2026-12-21-session-budget-handoff.md, docs/program/plan.json, docs/backlog.md, docs/recon/{registry,matrix}.md.
## Долги
- решён: E6.16 код/UI/доки в PR; проверено 2026-12-21 (docs/history/2026-12-21-session-budget-handoff.md).
- допущение: живая выкладка (плагин 0.2.5 + Spiral UI 0.10.6 + рестарт DSH) — после мержа PR скриптами с бэкапами и verify (2026-12-21).
Простыми словами: бюджет сессии теперь показывается честно и с порогом 65%, кнопка «Сделать переход» делает короткую карточку в docs/sessions, по которой новая сессия восстанавливает состояние; live после мержа PR.
Без ИИ: журнал, проценты, генерация и проверка карточки, тесты и каталоги — скриптами; ИИ — только код/тексты интерфейса.
