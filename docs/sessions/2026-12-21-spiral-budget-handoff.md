---
topic: E6.16 бюджет сессии и handoff-карточка
branch: docs/session-handoff-live-21
worktree: .worktrees/session-handoff-live
pr: #1153
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.16 закрыт: бюджет 65%/источник честно, handoff-карточка docs/sessions в live
долгов заведено: 1 / в очередь: 0
---
# E6.16: бюджет сессии и handoff-карточка — 2026-12-21
## Цель и контракт
Закрыть E6.16: метрика заполнения контекста честно (DSH не отдаёт `/context/token-meter` — `metricSource: session-log-usage`, usage + contextWindow из журнала), порог 65% и напоминание; кнопка «Сделать переход» создаёт `docs/sessions/YYYY-MM-DD-<тема>.md` ≤40 строк (цель, сделано, ветка/PR, следующий шаг, не трогать) + короткий промт; без простыней в чат; тест восстановления состояния по файлу.
## План (статусы)
1. Плагин 0.2.5 — сделан и в live: `infra/dsh-session-handoff/index.js` — `makeHandoff` по умолчанию `target: 'docs'`, карточка `docs/sessions/YYYY-MM-DD-<тема>.md` (транслит темы, без перезаписи, ≤40 строк, проходит `check-session-card`), промт «Прочитай файл … и продолжай», `parseHandoffCard`/`readHandoff`; старый `inbox` — `target: 'inbox'`; `state` — `metricSource: 'session-log-usage'`, `tokenMeter: false`; тесты 13/13.
2. UI — сделано и в live: Spiral UI 0.10.6 — вкладка «Переход» показывает контекст %, токены/окно, порог (`thresholdPct`), кэш, вердикт/напоминание, честный источник, кнопку «Сделать переход»; клиент плагина — док «Бюджет сессии» с той же кнопкой/пометкой; тесты Spiral UI 95/95.
3. Выкладка 21.12 — PR https://github.com/vdovets/Stratum/pull/1153 (squash c8b5b60a); staging `scripts/dsh-install-plugins.sh 20261221-handoff-025 dsh-session-handoff` (бэкап в `profile-backups/20261221-handoff-025`), бэкап Spiral 0.10.5 — `.cache/backups/20261221-spiral-home-0106/spiral-home`; рестарт DSH 0.10.6: `ok:true, ts 15:50:39Z, pub 401`.
4. Живая проверка — verify-spiral-0106 ok (handoff 0.2.5, карточка 36 строк, presets 5, gatewayServers 9, gatewayTools 3); `GET state` → metricSource session-log-usage, tokenMeter false, contextPct 40.5, thresholdPct 38 (окно 1M, абсолютный порог 400k), verdict time, reminder true; `POST make target docs` → `docs/sessions/2026-12-21-verify-handoff.md` 36 строк, `check-session-card --all` прошёл, тестовый файл удалён.
5. Документы — docs/dsh-plugins.md, docs/portal/plugins.md (секция E6.16 live), docs/history/2026-12-21-session-budget-handoff.md, docs/program/plan.json (E6.16 done, current E6.17, next E6.18), docs/backlog.md (P3 token-meter), docs/recon/{registry,matrix}.md (PL-35 ✅).
6. Следующий шаг — E6.17 AGENTS.md diet и профиль-гигиена (план: current E6.17, next E6.18).
7. Итог сессии: ИИ/математика — handoff-карточка, парсинг/восстановление, порог/источник метрики; без ИИ — сборка из журнала, check-session-card, тесты, staging/рестарт/verify.
8. Портал: docs/portal/plugins.md — live-факты E6.16; `portal-sync --check`.
## Проверки
`node --test infra/dsh-session-handoff/test/*.test.mjs` 13/13; `infra/spiral-home/test/*.test.mjs` 95/95; `node .cache/verify-spiral-0106.mjs` ok; `check-session-card --all`; `plugin-versions --check`; точка сборки: инвентарь и индекс пересобраны.
## Сомнения
DSH 0.2.2 не отдаёт `/context/token-meter` — UI/API честно пишут `session-log-usage` (P3 в backlog); при окне 1M `thresholdPct`=38 (абсолютный порог 400k), поэтому напоминание пришло на 40.5% — это прежнее правило больших окон; handoff-карточка с долгами ссылается на саму себя (перенос долгов) и проходит валидатор; старый `inbox` оставлен для совместимости.
## Публикация
c8b5b60a
## Дифф
`infra/dsh-session-handoff/*`, `infra/spiral-home/*` (0.10.6), docs/dsh-plugins.md, docs/portal/plugins.md, docs/history/2026-12-21-session-budget-handoff.md, docs/program/plan.json, docs/backlog.md, docs/recon/{registry,matrix}.md.
## Долги
- решён: E6.16 — PR https://github.com/vdovets/Stratum/pull/1153 (merge c8b5b60a), живая выкладка и проверка 21.12; проверено 2026-12-21 (docs/history/2026-12-21-session-budget-handoff.md).
Простыми словами: E6.16 закрыт — бюджет сессии показывается с порогом и честным источником, кнопка «Сделать переход» делает карточку docs/sessions ≤40 строк, по которой новая сессия восстанавливает состояние; всё в live и проверено.
Без ИИ: журнал, проценты, генерация/проверка карточки, тесты, staging, рестарт, verify и портал — скриптами; ИИ — только код/тексты интерфейса.
