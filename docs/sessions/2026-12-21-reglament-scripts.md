---
topic: E6.18 Регламент → скрипты и «Сэкономлено»
branch: docs/e618-live-21
worktree: .worktrees/e618-live
pr: #1157
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.18: регламент показывает таймеры/DSH/кандидатов, оценку и честное «сэкономлено»
долгов заведено: 0 / в очередь: 0
---
# E6.18: Регламент → скрипты и «Сэкономлено» — 2026-12-21
## Цель и контракт
Закрыть E6.18: читать registry + schedule_list; механическая задача — один node scripts/... без суждения/текста; показывать предлагаемый systemd-юнит (шаблон infra/reglament), оценку «прогонов × стоимость пробуждения сессии», риск; «создать PR с юнитом» — с предупреждением и без дублей таймеров; экран «Сэкономлено» — логи /var/log/reglament-*.log, token-report --scheduled до/после, токены/$, источник/период, честно «оценка».
## Сделано
1. Spiral UI 0.10.7: «Задачи» — блок «Регламент → скрипты» (host-таймеры, активные DSH-расписания из storages/schedule.json без промтов, дубли, кандидаты/предложения юнита/оценка/риск, кнопка «Создать PR с юнитом» с предупреждением и двухшаговым подтверждением); «Экономия» — «Сэкономлено регламентом (оценка)».
2. infra/spiral-home/reglament.mjs: loadReglament/classifyTask/renderUnit/buildProposal/computeSavings/estimateSavings; только чтение, 0 токенов ИИ, секреты/промты не отдаются; дубли (infra/reglament, registry, активное DSH) запрещают PR.
3. scripts/reglament-report.mjs: прогоны/логи/оценка и token-report --scheduled --json до/после → var/reglament-savings.json; scripts/token-report.mjs --scheduled --json (текст сохранён); scripts/reglament-propose.mjs: preview и --create-pr --confirm (ветка/worktree/юнит/registry/карточка/draft-PR без авто-мержа).
4. Живой срез 21.12: 3 dsh-задачи (journal-release, portal-loop, spiral) — mode ai, механических кандидатов нет; token-report --scheduled --json: 11 сессий, 224.9M, 3.3% за 7 дн.; до (12.12): 13 сессий, 5.8% (docs/decisions/0019-token-economy.md).
5. Тесты: reglament.test 4, reglament-report.test 2, reglament-propose.test 2; Spiral UI 99/99; маршруты GET /api/stratum-spiral-home/reglament и POST /api/stratum-spiral-home/reglament/propose (confirm обязателен, blocked/duplicate — 409).
6. Документы: docs/history/2026-12-21-reglament-scripts.md, docs/portal/plugins.md (секция E6.18), docs/dsh-plugins.md (0.10.7), docs/spiral-ui-plan.md (H), docs/program/plan.json (E6.18 doing → done после live; current E6.18, next E6.19).
6.1. Выложено 21.12: PR https://github.com/vdovets/Stratum/pull/1157 (squash a1ce88f4); рестарт DSH verify ok ts 16:25:26Z (0.10.7, pub 401); GET /reglament: schema reglament/1, counts tasks 35/host 32/dsh 3/mechanical 24/candidates 0, dshActive 3, duplicates 0, runs 393 (369 ok/24 сбоя), wake 3 154 950 ток. ≈ $0.95, scheduled after 11/3.3% (before 13/5.8%); propose без confirm 400, с confirm 409 blocked (не механика); economy 200 ok; reglament-report --write создал снимок.
7. Следующий шаг — E6.19 Лог-сторож и клерк (план: current E6.18, next E6.19).
8. Итог сессии: ИИ/математика — классификация/оценка/дубли; без ИИ — loadReglament, token-report --scheduled --json, reglament-report --write, тесты, проверки.
9. Портал: docs/portal/plugins.md — секция «Регламент → скрипты и Сэкономлено» (E6.18, 21.12.2026).
## Проверки
reglament/report/propose тесты — 8/8; Spiral UI 99/99; token-report --scheduled --json — 11 сессий / 224.9M / 3.3%; `node scripts/reglament-propose.mjs --task journal-release --json` — mode ai; link-check/структура/каталоги/стражи — зелёные (перед PR).
## Сомнения
Оценка не счёт: пробуждение 8550 токенов и полная оценка по среднему промпту базы; before (12.12, 5.8%) — исторический снимок, after — текущее окно 7 дн.; список тем --scheduled в token-report зашит (P3). Живых механических кандидатов нет — draft-PR сценарий проверен только на запретах (confirm/дубль/не механика) и preview; при появлении кандидата скрипт создаст ветку/worktree и draft-PR, оставит worktree до мержа.
## Публикация
a1ce88f4
## Дифф
infra/spiral-home/{reglament.mjs,index.js,client.js,package.json,CHANGELOG.md,test/reglament.test.mjs,test/state.test.mjs,test/spiral-home.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs}; scripts/{token-report.mjs,reglament-report.mjs,reglament-report.test.mjs,reglament-propose.mjs,reglament-propose.test.mjs}; .github/workflows/plugins-ci.yml; docs/{history/2026-12-21-reglament-scripts.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,recon/inventory.json,recon/inventory-report.md}; docs/scripts/registry.json; docs/portal/tools.md; docs/sessions/{2026-12-21-reglament-scripts.md,active.md}.
## Долги
- нет; проверено: агент 2026-12-21, E6.18 без новых долгов (оценки/список тем — в сомнениях).
Простыми словами: Spiral UI показывает регламент — установленные таймеры, активные DSH-расписания, кандидатов на перевод в скрипты с юнитом/оценкой/риском и защитой от дублей; в «Экономии» — честное «сэкономлено» из прогонов, логов и token-report --scheduled до/после с источником и «оценка».
Без ИИ: сбор данных, классификация, оценка, юнит-шаблон, отчёт --write и тесты — скриптами (0 токенов модели); ИИ — только тексты интерфейса и доков.
