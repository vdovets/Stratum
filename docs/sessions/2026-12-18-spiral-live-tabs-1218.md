---
topic: Spiral UI 0.9.2 — live-вкладки и «Без ИИ» в origin/main и live
branch: feat/spiral-live-tabs-1218
worktree: .worktrees/spiral-live-tabs-1218
pr: —
status: в работе
date: 2026-12-18
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-18 — Spiral UI 0.9.2 (1218)
## Цель и контракт
Цель: закрыть долг live-дерева Spiral UI — перенести его вкладки в origin/main вместе с вкладкой «Без ИИ», выложить с бэкапом/откатом и проверить автомерж всех открытых PR.
Контракт: 19 live-вкладок + `noAiSnapshot` в `/state`, версия 0.9.2, тесты; PR авто; активация — рестарт DSH в тихое окно; pwm3 не трогать при активных сессиях.
- приёмка: до кода; носитель inbox/acceptance/2026-12-18-spiral-live-tabs-1218.md.
## План
1. перенести live-вкладки Spiral UI в origin/main и вернуть noAiSnapshot — done
2. тесты/доки/портал-страница/PR с автомержем — в работе
3. выложить merged-дерево в live скриптом с бэкапом и проверить — в работе
4. итог сессии: ИИ/математика — в работе
5. портал core: живые вкладки/страница и уборка — в работе
## Сделано
- Ветка `feat/spiral-live-tabs-1218` от origin/main; перенесены live-вкладки и модули scheme/selfdev/updates, возвращён `noAiSnapshot`; версия 0.9.2; тесты 65/65.
- Доки: docs/dsh-plugins, docs/portal/plugins, history 2026-12-18-spiral-live-tabs-main.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs` → 65/65; далее снимки/one-gate/portal-sync.
## Открыто
- pwm3: guard 18.12 15:24 UTC — 3 активных сессии (включая нашу), стек не трогали; образ pwm3 на хосте есть.
- Портал 1.47.0 не выложен — отдельное «да» владельца (не выкладывали).
- долгов заведено: 2 / в очередь: 2 (pwm3; портал 1.47.0).
## Сомнения
- Live-дерево было смесью работ; переносим только `infra/spiral-home` в отдельную ветку, чужие файлы main не трогаем.
## Публикация
нет
## Дифф
- `infra/spiral-home/*`, `docs/portal/plugins.md`, `docs/dsh-plugins.md`, `docs/history/2026-12-18-spiral-live-tabs-main.md`, `docs/sessions/2026-12-18-spiral-live-tabs-1218.md`, снимки.
Простыми словами: в main перенесены все живые вкладки Spiral UI и возвращена вкладка «Без ИИ», дальше — выкладка в живое дерево и рестарт в тихое окно.
