---
topic: Утренний дайджест 05:00 МСК и runbook’и инцидентов
branch: feat/digest-runbook-1
worktree: .worktrees/digest-runbook-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — дайджест и runbook’и
## Цель и контракт
Цель: сделать ежедневный дайджест 05:00 МСК без ИИ (Telegram + почта + история) и рунбуки инцидентов.
Контракт: скрипт только читает статусы и шлёт сводку; таймер с бэкапом/откатом; тесты; портал/доки согласованы.
## Сделано
- `scripts/dispatcher-digest.mjs`: сборка дайджеста из `status.json` и `admin-status.json` (хост/apt/контейнеры/ресурсы/PSI/steal/SLO/тренды/сертификаты/firewall/бэкап/алерты), Telegram (`docs/host/notify.json`), почта SMTP, история `.cache/dispatcher/digest-history.jsonl` (400 строк); режимы `--dry`, `--no-mail`, `--no-tg`.
- `scripts/deploy-digest.mjs`: установка `stratum-dispatcher-digest.{service,timer}` (02:00 UTC = 05:00 МСК, Persistent), копия скрипта и smtp в `/workspace/.cache/dispatcher/` (чтобы таймер не зависел от устаревшего `/workspace` main), бэкап, `--status|--apply|--rollback|--test`.
- `docs/runbook.md`: раздел «Инциденты: быстрые runbook’и» (диск/inode, сертификат, контейнер/OOM, доступ/8443, молчание сборщика/таймеров).
- `docs/tasks/registry.json` + `docs/tasks/README.md`: строка/описание дайджеста.
## Проверки
- `node --test scripts/dispatcher-digest.test.mjs` — 2/2; `--dry` на живых статусах — ок (SLO health 99.819% burn 0.36, HTTP 100% burn 0, тренды 4.37→5.14 GiB, 8443 без ALLOW, бэкап rc 0).
- `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Живая выкладка таймера (`node scripts/deploy-digest.mjs --apply` + `--test`) после мержа; проверка `timer=active`, истории, Telegram/почты; история деплоя.
- Ещё долги: 404-фильтр, staging/canary+smoke, ротации MinIO/AWS и beszel, Trivy fixable; 8443 — ручное решение. Факт для 8443: TCP открыт, TLS-сертификат `www.microsoft.com` (x-ui/Xray), ufw ALLOW нет — не менял.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Скрипт таймера кладётся в `.cache`, т.к. `/workspace` main отстаёт; после обновления main можно перевести на `/workspace/scripts/...`; откат — `deploy-digest.mjs --rollback`.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `scripts/dispatcher-digest.mjs`, `.test.mjs`, `deploy-digest.mjs`, `docs/runbook.md`, `docs/tasks/{registry.json,README.md}`, карточка.
Простыми словами: каждое утро в 05:00 МСК скрипт без ИИ соберёт короткую сводку по серверу и отправит её в Telegram и на почту; для типовых аварий появились короткие инструкции.
