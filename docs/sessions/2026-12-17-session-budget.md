---
topic: Handoff 17.12 — budget, NPM keepalive, drift и secrets
branch: feat/session-budget-1
worktree: .worktrees/session-budget-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — бюджет сессии и рамка перехода
## Цель и контракт
Цель: E6.16 видимо в UI — рамка «Бюджет сессии» под полем ввода с кнопкой «Сделать handoff и перейти».
Контракт: `state` читает `assistant/message.data.usage` и `request/context.data.contextWindow`; pressure = input + cacheRead + cacheWrite; savingsPerStep = max(0, pressure − 26000); рамка при contextPct ≥ 65% ИЛИ (requests ≥ 25 и pressure ≥ 80k) ИЛИ savingsPerStep ≥ 60k.
## Сделано
- `infra/dsh-session-handoff` 0.2.2: `sessionBudget`, поля `state`, слот `conversation.composer.dock` (id `session-handoff-budget`, опрос 15 с), кнопка handoff.
- Тесты 10/10; README/CHANGELOG, `docs/dsh-plugins.md`, портал «Плагины», каталог и инвентарь обновлены.
- `scripts/npm-upstream-keepalive.sh` (+ тест 7/7): статические upstream-группы keepalive 32, `map $http_upgrade`, бэкап → `nginx -t` → reload → автооткат, `--check` дрейфа, `--smoke`; `docs/npm-upstream-keepalive.md`, строка в `docs/admin-scripts.md`.
- `scripts/compose-drift.mjs` (+ тест 4/4): сверка repo/live compose через Portainer API без вывода содержимого; живой срез 17.12 — 15 drift, 6 no-repo, 1 no-live; `docs/compose-drift.md`.
- `scripts/compose-secrets-scan.mjs` (+ тест 3/3): поиск literal-секретов в repo/live compose без вывода значений; срез 17.12 — 7 live-ключей (beszel KEY/TOKEN, plane 5); план — `docs/compose-secrets.md`.
- `scripts/access-audit.sh` (read-only, живой прогон): auditd нет, security-обновлений 3, reboot_required, 0 правил auditd, trivy/scout нет; сертификаты NPM min 70 дн.; срез — `docs/reports/2026-12-17-access-audit.md`.
## Проверки
- `node --test infra/dsh-session-handoff/test/*.test.mjs` — 10/10; `--test scripts/npm-upstream-keepalive.test.mjs` — 7/7; `--test scripts/compose-drift.test.mjs` — 4/4; `--test scripts/compose-secrets-scan.test.mjs` — 3/3; `bash -n scripts/access-audit.sh` + живой read-only прогон; живые read-only `compose-drift --check` (23 стека) и `compose-secrets-scan --check` (7 hits); `nginx -t -c` временного конфига в npm — ok; `check-secrets`, `links-check`, `inventory --check`, `portal-sync --check`, `code-review-loop --check` — чисто.
## Открыто
- NPM keepalive live НЕ применён: ждёт «да» владельца (`--apply`, затем `--smoke` до/после, `docs/history/`).
- Compose drift: 15 drift, 6 no-repo, 1 no-live — чинить отдельными PR (сначала секреты plane/beszel).
- Literal-секреты live: beszel KEY/TOKEN, plane 5 ключей — план ротации/переноса в `docs/compose-secrets.md`, ждёт «да» и окна обслуживания.
- Live-плагин: после мержа и «да» владельца `scripts/dsh-install-plugins.sh <stamp> dsh-session-handoff` + рестарт DSH; E6.16 → `done` после живой проверки рамки.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- `requests` считает `request/header` (как раньше) — порог 25 редко достигается, но 65% и 60k от него не зависят.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12: «Проверки/приёмка»).
## Публикация
нет
## Дифф
- `infra/dsh-session-handoff/`, `scripts/npm-upstream-keepalive.{sh,test.mjs}`, `scripts/compose-drift.{mjs,test.mjs}`, `scripts/compose-secrets-scan.{mjs,test.mjs}`, `scripts/access-audit.sh`, `docs/npm-upstream-keepalive.md`, `docs/compose-drift.md`, `docs/compose-secrets.md`, `docs/reports/2026-12-17-access-audit.md`, `docs/admin-scripts.md`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`, `docs/portal/catalog.json`, `docs/recon/inventory*`, карточка сессии.
Простыми словами: в поле ввода появилась рамка с процентом контекста, долей кэша и экономией токенов, а кнопка сразу делает handoff и открывает новую сессию.
