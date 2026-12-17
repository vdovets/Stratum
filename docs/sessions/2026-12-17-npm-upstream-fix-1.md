---
topic: NPM upstream keepalive — фикс дубля proxy_http_version
branch: fix/npm-upstream-keepalive-1
worktree: .worktrees/npm-upstream-fix-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — фикс NPM upstream keepalive
## Цель и контракт
Цель: живой `--apply` упал на `proxy_http_version is duplicate`; убрать дубль и выкатить keepalive.
Контракт: если в конфиге уже есть `proxy_http_version 1.1;` — не добавлять второй; если нет — добавить; тесты 8/8.
## Сделано
- `scripts/npm-upstream-keepalive.sh`: `has_http` guard; `docs/npm-upstream-keepalive.md` уточнён; `--apply` откатил конфиги при первой попытке (бэкап `20261217T084806Z-npm-upstream`).
## Проверки
- `node --test scripts/npm-upstream-keepalive.test.mjs` — 8/8; `bash -n`.
## Сомнения
- `proxy_http_version` в NPM-шаблоне есть в каждом локатионе; guard покрывает и обратный случай.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/npm-upstream-keepalive.sh`, `scripts/npm-upstream-keepalive.test.mjs`, `docs/npm-upstream-keepalive.md`, карточка.
## Открыто
- долгов заведено: 0 / в очередь: 0.
Простыми словами: убираем повторную строку proxy_http_version, из-за которой Nginx не принимал конфиги, и применяем keepalive заново.
