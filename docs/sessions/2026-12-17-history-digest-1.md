---
topic: История дайджеста 05:00 МСК и runbook’ов
branch: docs/history-digest-1
worktree: .worktrees/history-digest-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история дайджеста
## Цель и контракт
Цель: записать выкладку дайджеста 05:00 МСК и runbook’ов с живыми фактами.
Контракт: история с PR/бэкапом/откатом, тесты/проверки, карточка.
## Сделано
- `docs/history/2026-12-17-digest-runbook.md`: PR #1013 (`da8ba3ca`), фикс #1014 (`0ba2b51e`); `stratum-dispatcher-digest.timer` active, next `Fri 2026-12-18 03:00 CET` = 05:00 МСК; `--test` success, Telegram/почта отправлены, история `{tg:true,mail:true}`; первый запуск падал из-за ROOT `.cache` — исправлено `findRoot`; бэкап `/root/stratum-opt-backup/dispatcher-digest-2026-12-17T1634`.
## Проверки
- Живые: timer active, server test success, digest history; `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- 404-фильтр, staging/canary+smoke, ротации MinIO/AWS и beszel, Trivy fixable; 8443 вручную (TCP открыт, TLS www.microsoft.com, ufw ALLOW нет — не менялось).
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Дайджест лежит в `.cache/dispatcher`, т.к. `/workspace` main отстаёт; после синхронизации main можно перенести в scripts; откат `deploy-digest.mjs --rollback`.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-digest-runbook.md`, `docs/portal/releases.json`, карточка.
Простыми словами: утренний дайджест в 05:00 МСК установлен, проверен и уже один раз дошёл до Telegram и почты; для аварий есть короткие инструкции; 8443 всё ещё ждёт ручного решения.
