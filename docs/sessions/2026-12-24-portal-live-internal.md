---
topic: portal-live-check: внутренняя проверка страниц в обход Access List (5xx за авторизацией)
branch: fix/portal-live-internal-120
worktree: .worktrees/portal-live-internal-120
pr: #1287
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — --internal проверяет страницы контейнера portal напрямую (docker inspect IP + curl), снаружи 401 норма; 5xx/нет ответа — провал; deploy-tgbridge вызывает с --internal; тесты 4/4, живой прогон 3/3 internal 200
долгов заведено: 0 / в очереди: 53 (ledger, вне git)
---
# portal-live-check: внутренняя проверка — 2026-12-24
## Цель и контракт
Долг L275: снаружи все страницы отдают 401 от Access List до приложения, поэтому 5xx за авторизацией невидимы. Контракт: `scripts/portal-live-check.mjs --internal` дополнительно проверяет страницы контейнера `portal` по внутреннему IP через SSH хоста (docker inspect + curl), снаружи по-прежнему 200/401 норма, внутренне 200/401 норма, 5xx/404/нет ответа — провал; `deploy-tgbridge.sh` зовёт проверку с `--internal`.
## План
- [x] `scripts/portal-live-check.mjs`: `checkInternalPages`, `defaultInternalRun`, `--internal`, JSON-итог.
- [x] `scripts/deploy-tgbridge.sh`: вызов `portal-live-check.mjs --internal`.
- [x] Тесты `portal-live-check` + `deploy-portal-live` — 4/4; живой прогон: внешние 401, внутренние 3/3 — 200.
- [x] `check-session-card`, `check-secrets`, снимки (sessions-index, maps, knowledge, inventory последним).
- [ ] PR и зелёный CI; после мержа закрыть L275.
Портал: продуктовая страница не меняется; меняется только проверка выкладки.
## Сделано
- Проверка выкладки теперь видит 5xx за Access List через прямой запрос к контейнеру portal.
## Сомнения
- Внутренний IP контейнера берётся `docker inspect` на хосте; если контейнер переименуют, проверка честно упадёт с «IP не найден».
- Без SSH-ключа проверка fail-closed (ошибка), а не молча зелёная.
## Проверки
- `node --test scripts/portal-live-check.test.mjs scripts/deploy-portal-live.test.mjs` — 4/4; живой `node scripts/portal-live-check.mjs --internal` — код 0 (внешние 401, internal 200×3).
## Публикация
cf21f447
## Дифф
scripts/portal-live-check.mjs; scripts/portal-live-check.test.mjs; scripts/deploy-tgbridge.sh; scripts/deploy-portal-live.test.mjs; карточка; снимки.
## Долги
- нет
проверено: 2026-12-24, тесты 4/4, живой прогон --internal код 0
Простыми словами: снаружи страницы портала закрыты паролем и всегда отвечают «401», поэтому ошибки приложения за этим паролем не были видны. Теперь проверка после выкладки дополнительно заходит к контейнеру портала напрямую и смотрит, что страницы реально отвечают 200.
Без ИИ: тесты, живой прогон, снимки — скриптами; ИИ — только код и тексты.
