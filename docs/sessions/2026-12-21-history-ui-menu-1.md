---
topic: История выкладки UI меню и правил
branch: docs/history-ui-menu-1
worktree: .worktrees/history-ui-menu-1
pr: https://github.com/vdovets/Stratum/pull/1131 (merge 254db750)
status: влито
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 1, навигатор 1, методист 1
приёмка: 0 вопросов, до кода; носитель — handoff 17.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-21 — история UI
## Цель и контракт
Записать выкладку UI-правок (бренд, меню, правила/скилы) с бэкапами и откатом.
## Сделано
- `docs/history/2026-12-21-spiral-menu-cleanup.md`: PR #1130 (`3886048e`); Spiral UI 0.9.6 live-дерево + бэкап `20261221-spiral-home-096`; pwa-brand 0.4.1 live + бэкап `20261221-pwa-brand-041`; `verify ok` (rules 30, skills 14, tasks 34); рестарт DSH — отложенным скриптом в тихое окно (страж видел чужие активные сессии).
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` 75/75, `infra/dsh-pwa/test/*.test.mjs` 13/13; `verify-spiral-096.mjs` ок; `check-secrets`, `links-check`, `maps-sync` 4/4, `inventory`.
## Долги
- 8443 — ручное решение владельца: перенесён в `docs/sessions/2026-12-21-ui-menu-handoff.md` (ledger, 2026-12-21).
- Trivy-обновления образов — отдельным шагом: перенесён в `docs/sessions/2026-12-21-ui-menu-handoff.md` (ledger, 2026-12-21).
## Сомнения
CSS скрывает кнопки меню по `panelEntry` и `:has(...)`; при смене разметки DSH селектор поправить. Рестарт DSH нужен для применения в живом процессе; при чужих активных ходах страж откажет.
## Приёмка
0 вопросов, до кода; носитель `/root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md`.
## Публикация
нет
## Дифф
`docs/history/2026-12-21-spiral-menu-cleanup.md`, `docs/portal/releases.json`, карточка.
Простыми словами: изменения в файлах уже выложены с бэкапом; чтобы они появились в текущем окне, DSH нужно перезапустить в тихое окно — после этого в сайдбаре DeepSeek, в меню одна Spiral и новые вкладки.
Без ИИ: выкладка копированием с бэкапом/диффом и проверка — скриптами; ИИ только тексты.
