---
topic: Spiral Home — дом проекта как панель DSH
branch: feat/spiral-home-1
worktree: .worktrees/spiral-home-1
date: 2026-12-14
guards: логик 4, навигатор 8, методист 7
status: влито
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
3) тесты + CI — done; 4) docs/карта — done; 5) PR/проверки — #743 влит 580d293; 6) установка — applied из main.
## Сделано
плюс `infra/spiral-home` (client-only), 6 тестов, шаг plugins-ci, PL-18, `/tools.html`; `plugin_manager` — `application: applied` из main.
## Проверки
`node --check` — 0; `node --test` — 6/6; `portal-sync` — страницы обновлены;
`pr-ready` — чисто; `links-check` — чисто; `releases --write` — 37 записей.
## Открыто
закрыто: PR #743 влит 580d293; плагин переставлен из main; Spiral первой, панель и fullscreen проверены владельцем.
## Сомнения
Встраивание портала через iframe не делаем в v0; сначала ссылки и каркас.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-spiral-home.md
## Публикация
580d293
долгов заведено: 0 / в очередь: 0
## Дифф
`infra/spiral-home`, `.github/workflows/plugins-ci.yml`, `scripts/portal-sync.mjs`,
`docs/dsh-plugins.md`, `docs/portal/tools.md`, карточка/active.
Простыми словами: Spiral станет верхней кнопкой в меню DSH и откроет свой полноэкранный дом.
