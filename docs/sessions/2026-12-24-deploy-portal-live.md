---
topic: deploy-tgbridge: живая HTTP-проверка страниц портала после выкладки
branch: fix/deploy-portal-live-105
worktree: .worktrees/deploy-portal-live-105
pr: #1270
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — после выкладки портала (в т.ч. --portal-only) скрипт вызывает portal-live-check.mjs и падает с кодом 1, если страницы не 200/401; тесты 3/3
долгов заведено: 0 / в очереди: 86 (ledger, вне git)
---
# deploy-tgbridge: живая проверка портала — 2026-12-24
## Цель и контракт
Долг 88: `--portal-only` не проверяет страницы по HTTP, `portal-live-check` не вызывался; сборка из origin/main уже сняла риск грязного дерева. Контракт: после успешной выкладки портала (`PORTAL_SKIP=0`, портал не отключён) деплой запускает `node scripts/portal-live-check.mjs`; 200 или 401 — норма, 5xx/таймаут — код 1 и сообщение; при пропуске портала (уже выложен) проверка не делается.
## План
- [x] `scripts/deploy-tgbridge.sh`: вызов `portal-live-check` после портальной выкладки, до выхода.
- [x] Тест-страж `scripts/deploy-portal-live.test.mjs` + `portal-live-check.test.mjs` — 3/3.
- [x] `bash -n`, `check-session-card`, `check-secrets`, `sessions-index`, `inventory`, `maps-sync`.
- [ ] PR и проверки; долг 88 закрыть после мержа.
Портал: скрипт деплоя; отдельная страница не нужна.
## Сделано
- «Портал обновлён» теперь подкреплено живой проверкой страниц; провал проверки роняет деплой с кодом 1.
## Сомнения
- Проверяются три страницы по умолчанию (`/spiral.html`, `/guide.html`, `/analytics.html`); новые страницы нужно добавлять в `PAGES` portal-live-check.
## Проверки
- `bash -n scripts/deploy-tgbridge.sh`; `node --test scripts/deploy-portal-live.test.mjs scripts/portal-live-check.test.mjs` (3/3).
## Публикация
d36ade71
## Дифф
scripts/deploy-tgbridge.sh; scripts/deploy-portal-live.test.mjs; карточка; закрытие карточки portal-release-version (влита).
## Долги
- нет
проверено: 2026-12-24, тесты 3/3 и bash -n; на живом портале portal-live-check: 401 на трёх страницах — норма
Простыми словами: после выкладки портала скрипт теперь сам проверяет, что страницы отвечают (200 или 401), и если нет — деплой считается неудачным, а не «молча обновлён».
Без ИИ: тесты 3/3, bash -n, portal-live-check (живой 401), check-session-card, check-secrets — скриптами; ИИ — только код и тексты.
