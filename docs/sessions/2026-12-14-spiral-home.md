---
topic: Spiral Home — дом проекта как панель DSH
branch: feat/spiral-home-1
worktree: .worktrees/spiral-home-1
date: 2026-12-14
guards: логик 4, навигатор 8, методист 7
status: в работе
---
## Цель
Дом Spiral внутри DSH: кнопка Spiral выше «Плагинов», полноэкранная main-панель
как «Менеджер сессий», внутри — каркас комбайна.
## Контракт
Клиентский плагин `@stratum/spiral-home`: `sidebar.panellist` id `spiral` order -10;
`main` key `spiral`; fullscreen через Fullscreen API; ссылки на шесть страниц портала.
Не трогает другие панели, профиль, сессии и сеть; host-половина пустая.
## План
1) пакет/манифест/патч — done; 2) кнопка + панель + полный экран — done;
3) тесты + CI — done; 4) docs/карта — done; 5) PR/проверки — #743 зелёный; 6) установка — applied из worktree.
## Сделано
плюс `infra/spiral-home` (client-only), 5 тестов, шаг plugins-ci, PL-18, `/tools.html`; `plugin_manager` — `application: applied`.
## Проверки
`node --check` — 0; `node --test` — 5/5; `portal-sync` — страницы обновлены;
`pr-ready` — чисто; `links-check` — чисто; `releases --write` — 37 записей.
## Открыто
PR #743 ждёт мержа; после мержа переставить из main; веб-приёмка после refresh.
## Сомнения
Встраивание портала через iframe не делаем в v0; сначала ссылки и каркас.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-spiral-home.md
## Публикация
нет
долгов заведено: 0 / в очередь: 0
## Дифф
`infra/spiral-home`, `.github/workflows/plugins-ci.yml`, `scripts/portal-sync.mjs`,
`docs/dsh-plugins.md`, `docs/portal/tools.md`, карточка/active.
Простыми словами: Spiral станет верхней кнопкой в меню DSH и откроет свой полноэкранный дом.
