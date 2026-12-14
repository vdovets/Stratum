---
topic: Spiral Home — дом проекта как панель DSH
branch: feat/spiral-home-1
worktree: .worktrees/spiral-home-1
date: 2026-12-14
guards: не запускались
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
1) пакет/манифест/патч — todo; 2) client: кнопка + панель + полный экран — todo;
3) тесты slot/order и статический CI — todo; 4) docs `/tools.html` + карта — todo;
5) PR/проверки — todo; 6) установка и проверка в вебе — после мержа.
## Сделано
пока пусто
## Проверки
будут: `node --test infra/spiral-home/test/*.test.mjs`, `node --check`,
`portal-sync`, `plugins-ci`, `test_portal`.
## Открыто
установка в профиль после мержа; проверить, что кнопка выше Plugins.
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
