---
topic: NPM dynamic DNS — защита от смены IP контейнеров
branch: fix/npm-dynamic-dns-1218
worktree: .worktrees/npm-dynamic-dns-1218
pr: —
status: в работе
date: 2026-12-18
guards: логик 3, навигатор 9, методист 8 — P1 нет
---
# Сессия 2026-12-18 — NPM dynamic DNS
## Цель и контракт
Цель: после пересоздания контейнера смена IP не ломает NPM по именам.
Контракт: upstream `zone + server <name>:<port> resolve`; resolver NPM уже есть;
`--check` краснеет на статическом upstream; тесты 13/13.
## Сделано
- `scripts/npm-upstream-keepalive.sh`: `resolve`+`zone`, проверка дрейфа;
  `docs/npm-upstream-keepalive.md`, `scripts/npm-upstream-keepalive.test.mjs`,
  `docs/history/2026-12-18-npm-dynamic-dns.md`.
## Проверки
- `node --test scripts/npm-upstream-keepalive.test.mjs` — 13/13; `bash -n`.
- Живой `--apply`: бэкап `20261217T222614Z-npm-upstream`, `--check` 23/23,
  `nginx -t`+reload; health 401, `--smoke` 401/SSE 38636; первая попытка
  откатилась (`20261217T222553Z`). Изолированный live-тест динамического
  resolve в NPM: `{"a":"A","b":"B","ok":true}`.
## Сомнения
- `resolve` требует resolver в http-контексте; NPM даёт `127.0.0.11`.
- Полный end-to-end смены IP — на повторе pwm3 (пересоздание dsh); в истории
  это явно отмечено как непроверенное.
- приёмка: 0 вопросов, до кода; запрос владельца «давай сначала защиту от таких ошибок»; после мержа синхронизировать live `/workspace`.
## Публикация
нет
## Дифф
- `scripts/npm-upstream-keepalive.sh`, `.test.mjs`, `docs/npm-upstream-keepalive.md`,
  `docs/history/2026-12-18-npm-dynamic-dns.md`, `docs/sessions/2026-12-18-npm-dynamic-dns.md`.
## Открыто
- долгов заведено: 0 / в очередь: 1 (повтор pwm3 после «да» владельца).
Без ИИ: `node --test`, `bash -n`, `--smoke`, `nginx -t`, `check-secrets`, `pr-ready` — скрипты; ИИ только для разбора находок стражей и текстов.
Простыми словами: Nginx теперь переразрешает имена бэкендов через Docker DNS, поэтому смена IP контейнера не роняет прокси.
