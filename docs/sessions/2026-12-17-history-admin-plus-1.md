---
topic: История админ-страницы плюс (доступ, inode, SLO, тренды)
branch: docs/history-admin-plus-1
worktree: .worktrees/history-admin-plus-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — история admin-plus
## Цель и контракт
Цель: записать живую выкладку кнопки доступа, inode/SMART, SLO и трендов.
Контракт: история с фактами/бэкапами/откатом, снимок релизов, карточка, проверки.
## Сделано
- `docs/history/2026-12-17-admin-plus.md`: PR #1006 (`fef47607`), сборщик `dispatcher-2026-12-17T1615`, портал 1.45.15 (`portal-v1.45.15`), `recheck_button=yes`, `slo_ui=yes`; доступ all_ok (401/401/200/200 + tcp), SLO health 99.815% burn 0.37 / HTTP 100% burn 0, тренды 24ч mem 4.37→4.96 GiB, swap 0.6→3.04 GiB, running 42→43; inode 12.2%; SMART нет (`smartctl` не установлен); алерт `fw_port_without_rule`.
## Проверки
- Живые: portal wget admin.html/JSON ok, внешний 401; `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Открыто
- Остальные долги: MinIO/AWS + beszel; дайджест 05:00 МСК, 404-фильтр, staging/smoke, runbook’и, Trivy fixable; 8443 вручную; SMART-утилита по желанию.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- HTTP-SLO пока на 2 сэмплах (services появился в history только сейчас); health-SLO на 541 сэмпле.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `docs/history/2026-12-17-admin-plus.md`, `docs/portal/releases.json`, карточка.
Простыми словами: кнопка «Проверить доступ», inode, устройства, SLO и тренды за сутки выложены и проверены; SMART честно показывает, что утилиты нет, поэтому данные не выдумываются.
