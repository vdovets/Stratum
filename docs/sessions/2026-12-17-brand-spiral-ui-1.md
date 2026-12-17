---
topic: Spiral UI — бренд в сайдбаре (плагин pwa-brand 0.4.0)
branch: feat/brand-spiral-ui-1
worktree: .worktrees/brand-spiral-ui-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — Spiral UI в сайдбаре
## Цель и контракт
Цель: показать в сайдбаре Spiral UI и слоган «Математика внутри» по решению владельца.
Контракт: слоты `sidebar.brand.mark`/`name` перекрыты приоритетом -10; знак `/favicon.svg`; пакеты/репозиторий не переименовываются; откат на 0.3.0 описан.
## Сделано
- `infra/dsh-pwa/client.js` (SpiralMark/SpiralName, priority -10), `package.json` 0.4.0 (+ `./client`, `dsh.client`, files), `test/client.test.mjs`.
- `infra/dsh-pwa/README.md`, `docs/brand.md`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`.
## Проверки
- `node --check infra/dsh-pwa/client.js`; `cd infra/dsh-pwa && npm test` (brand + client); ссылки/секреты/портал — стандартные.
## Открыто
- После мержа PR: `dsh-install-plugins.sh` 0.4.0 в `plugins-live` с бэкапом, рестарт DSH (после «да»/через скрипт), живая проверка сайдбара, история в `docs/history/`.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Визуальная проверка в браузере: сайдбар должен показать «Spiral UI» и слоган; если высота строки не примет две строки — поправить стиль по факту.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `infra/dsh-pwa/{client.js,package.json,README.md,test/client.test.mjs}`, `docs/brand.md`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`, карточка.
Простыми словами: в шапке слева теперь будет написано Spiral UI с девизом «Математика внутри» вместо служебного имени движка.
