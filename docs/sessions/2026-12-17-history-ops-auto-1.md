---
topic: История автоматики патчей, сертификатов и firewall
branch: docs/history-ops-auto-1
worktree: .worktrees/history-ops-auto-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история автоматики
## Цель и контракт
Цель: записать живую выкладку таймера патчей, TLS-проверок и ручного порядка ufw.
Контракт: история с фактами/бэкапами/откатом, снимок релизов, карточка, проверки.
## Сделано
- `docs/history/2026-12-17-host-patches-timer.md`: PR #983 (`395f8f5b`), `stratum-host-patches.timer` active/enabled (следующий 2027-01-03), тестовый прогон success + бэкап `20261217T121532Z-host-patches`; сертификаты core/agents/plane/infra 70.3/71.4/81.2/70.3 дн., алерты 0; портал 1.44.6 (`portal-v1.44.6`), `page_ok/json_ok`, внешний 401; Telegram test sent.
- Зафиксировано: авто-перезагрузка не включена; ufw-правила только вручную (напоминание на странице).
## Проверки
- Живые: timer active/enabled, service success, admin JSON certs=4, portal 1.44.6, Telegram test sent.
- Репо: `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Остальные долги: MinIO/AWS и beszel KEY/TOKEN; P2/P3 дайджест 05:00 МСК, SLO/burn-rate, 404-фильтр, staging/smoke, capacity, runbook’и, Trivy fixable.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Полный apt-upgrade теперь ежемесячный (первое воскресенье 04:30) и без авто-перезагрузки; при ядре потребуется ручное окно.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-host-patches-timer.md`, `docs/portal/releases.json`, карточка.
Простыми словами: записали, что полный apt-upgrade теперь идёт по таймеру раз в месяц с бэкапом, сертификаты проверяются и дают алерты, а firewall — только вручную; всё выложено и проверено.
