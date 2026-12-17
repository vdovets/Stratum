---
topic: Фикс корня дайджеста для таймера
branch: fix/digest-root-1
worktree: .worktrees/fix-digest-root-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — фикс корня дайджеста
## Цель и контракт
Цель: таймер дайджеста должен находить `.cache/dispatcher` при копии в `/workspace/.cache/dispatcher/`.
Контракт: найти корень вверх по дереву (`.cache/dispatcher/status.json` или `docs/host/notify.json`), не ломать ручной запуск; тест `--dry` и `node --test`.
## Сделано
- `scripts/dispatcher-digest.mjs`: `findRoot` поднимается от каталога скрипта до корня воркспейса (до 6 уровней), поддерживает `DISPATCHER_WORKSPACE`; путь SMTP остаётся относительным `./lib/smtp.mjs` (копируется рядом).
- Проверка: `DISPATCHER_WORKSPACE=/workspace node scripts/dispatcher-digest.mjs --dry` — ок; `node --test scripts/dispatcher-digest.test.mjs` — ок.
## Проверки
- `check-secrets`, `links-check`, `releases --check`, `inventory --check`.
## Открыто
- После мержа: переустановить/скопировать скрипт (`deploy-digest.mjs --apply`), `--test`, проверить историю/Telegram/почту; долг: 404-фильтр, staging/smoke, ротации, Trivy; 8443 вручную.
- долгов заведено: 0 / в очередь: 1.
## Сомнения
- Таймер уже стоял на неудачном пути; причина — ROOT был `.cache`, а не `/workspace`; после фикса сервис должен писать историю.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/dispatcher-digest.mjs`, карточка.
Простыми словами: скрипт дайджеста теперь сам находит папку с данными, где бы он ни лежал, поэтому таймер не падает с «нет status.json».
