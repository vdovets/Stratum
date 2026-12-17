---
topic: История админ-страницы портала
branch: docs/history-admin-1
worktree: .worktrees/history-admin-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история админ-страницы
## Цель и контракт
Цель: записать живую выкладку страницы «Админ» и честный состав автоматики.
Контракт: история с проверками/откатом, снимок релизов портала, карточка, проверки.
## Сделано
- `docs/history/2026-12-17-admin-page.md`: PR #978, сборщик `dispatcher-2026-12-17T1154`, портал 1.44.3 (бэкап `html.bak-20261217-115556`), живые данные (Ubuntu 26.04.1, ядро 7.0.0-48-generic, apt 0/0, ufw active 9 правил, fail2ban 2 jail, 49 таймеров).
- Зафиксировано: unattended-upgrades/apt-таймеры, trivy, restore-drill, audit, backup, dispatcher/alerts — автоматические; ufw/fail2ban — активные службы со статичными правилами; полный host-patch-upgrade — по скрипту.
- `releases.mjs --write` — снимок с тегом `portal-v1.44.3`.
## Проверки
- Живые: `nginx_page=ok`, `nginx_json=ok`, внешний 401 (Access List); внутри данные совпадают.
- Репо: `check-secrets`, `links-check`, `inventory --check`, `releases --check`, `portal-sync --check`.
## Открыто
- MinIO/AWS и beszel KEY/TOKEN (ротация); P2/P3: сертификаты, дайджест, SLO/404-фильтр, staging/smoke, capacity, runbook’и, Trivy-fixable.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Первый запуск `deploy-dispatcher.mjs` был из `/workspace` со старым main и не обновил сборщик; повтор из worktree сработал — в истории отмечено.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-admin-page.md`, `docs/portal/releases.json`, карточка.
Простыми словами: записали, как новая страница «Админ» выложена, что она показывает и как откатить; заодно обновили снимок релизов портала.
