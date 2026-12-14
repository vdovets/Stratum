---
topic: Spiral Home v1 — живые данные в панели
branch: feat/spiral-home-data-1
worktree: .worktrees/spiral-home-data-1
date: 2026-12-14
guards: логик 8, навигатор 5, методист 6
status: влито
---
## Цель
Дом Spiral показывает живые данные DSH-панели: план, заявки, заметки и события —
через read-only host-route, без переустановки и без управления сессиями.
## Контракт
`GET /api/stratum-spiral-home/state` через `ctx.connection.fetch` (как у реестра)
читает фиксированные пути `docs/program/plan.json`, `.cache/session-claims/`,
`.cache/session-notes/`, `var/spiral/events.jsonl`; только GET, без записи.
Клиент `@stratum/spiral-home` получает JSON и рисует секции; v0-ссылки остаются.
## План
1) host 0.2.0 + read-only маршрут — done; 2) client: секции план/заявки/заметки/события — done;
3) тесты host-маршрута и снимка — 10/10; 4) PR, стражи — done: #745;
5) docs/PL-18 + `/tools.html` (портал 1.31.1) — done; 6) установка 0.2.0 из main — done.
## Сделано
`GET /api/stratum-spiral-home/state`; план, заявки, заметки, события; `snapshot('/workspace')` — 1 заявка, 2 заметки, 20 событий.
## Проверки
`node --check` — 0; `node --test` — 10/10; `snapshot` на реальном корне — ок;
`portal-sync`, `pr-ready`, `links-check` — чисто.
## Открыто
закрыто: PR #745 влит 5d70d96; 0.2.0 установлен из main; ждёт только веб-приёмки после refresh.
## Сомнения
Не отдавать произвольные пути и не включать тексты вне заметок; только фиксированный снимок.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-spiral-home-data.md
## Публикация
5d70d96
долгов заведено: 0 / в очередь: 0
## Дифф
`infra/spiral-home/*`, тесты, `docs/program/plan.json`, `docs/dsh-plugins.md`, `/tools.html`, `docs/recon/*`, карточка, `active.md`.
Простыми словами: дом Spiral начнёт показывать живые план, заявки, заметки и события.
