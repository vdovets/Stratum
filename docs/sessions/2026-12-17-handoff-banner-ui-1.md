---
topic: Handoff-рамка — динамический размер и видимый кеш
branch: feat/handoff-banner-ui-1
worktree: .worktrees/handoff-banner-ui-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — динамическая рамка бюджета
## Цель и контракт
Цель: рамка «Бюджет сессии» подстраивается под длину текста, показывает «попадание в кеш», не обрезает статистику.
Контракт: `height:auto`/`maxHeight:none`/`overflow:visible`, перенос строк, `[data-composer-dock]` flex-wrap, текст с «попадание в кеш», подсказка о порогах; переход только по кнопке.
## Сделано
- `infra/dsh-session-handoff/client.js`: динамические стили рамки, `ensureDockCss()` (CSS для `[data-composer-dock]`), текст «попадание в кеш», title с порогами; `index.js`/`package.json` 0.2.3; тест на динамику/кеш (11 pass).
- `docs/dsh-plugins.md`, `docs/portal/plugins.md`, `CHANGELOG.md`.
## Проверки
- `node --test infra/dsh-session-handoff/test/*.test.mjs` — 11 pass; `node --check`; ссылки/секреты/портал — стандартные.
## Открыто
- После мержа: установить 0.2.3 в `plugins-live` (бэкап), рестарт DSH, живая проверка рамки на длинном тексте; история в `docs/history/`.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- Автоперехода нет: порог 65% контекста/25 запросов+80k/экономия 60k показывает кнопку, переход — только кликом; кружок 24% внизу — встроенный ContextMeter DSH, не триггер handoff.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `infra/dsh-session-handoff/{client.js,index.js,package.json,CHANGELOG.md,test/}`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`, карточка.
Простыми словами: блок Handoff теперь растёт по тексту и показывает попадание в кеш; переход — по кнопке при пороге, а не сам при 100% кружка.
