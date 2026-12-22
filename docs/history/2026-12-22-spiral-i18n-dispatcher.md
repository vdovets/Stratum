# Диспетчерская на русском и кнопка языка в шапке (2026-12-22)

## Что сделано
- `@stratum/spiral-dispatcher` 0.1.1: клиентская панель полностью на русском —
  заполнены 61 недостающий ключ `ru`, добавлена вкладка «Очистка», fallback переведён
  с китайского на `ru`/`en`, 24 жёстко зашитые строки переведены; язык берётся из
  Spiral UI (`spiral.lang`) и `document.lang`, а не из host-словаря.
- Spiral UI 0.12.2: в шапке появилась кнопка `RU/EN` (`data-spiral-lang-toggle`);
  `actions.setLocale` синхронизирует `ctx.locale` DSH; при загрузке и при смене языка
  в «Твиках» язык также применяется к DSH.
- Тесты: Spiral 110/110 + Диспетчерская 6/6 = 116/116; токены кнопки, `dispatcherLang`,
  ru-словаря и отсутствия китайских fallback закреплены.

## Где видно
- DSH → сайдбар → **Spiral UI** → шапка, кнопка `RU/EN`; после переключения
  переводится оболочка Spiral UI, DSH и панель **Диспетчерская**.
- Диспетчерская: все вкладки и подписи на русском; выбор языка сохраняется в
  `localStorage.spiral.lang`, при загрузке синхронизируется с DSH.

## Live
- 22.12 05:55:15Z рестарт DSH: verify ok, pub 401; `/api/stratum-spiral-home/state` →
  200, version 0.12.2; `/i18n?lang=en` → nav 22, Mathematics Inside; `/dispatcher` →
  works 5; `session-catalog` → 200, items 1205; favorites/health → 200; старый
  `/manage-session/api/session-catalog` → 405; плагин live 0.1.1.
- Клиент содержит `data-spiral-lang-toggle`, `actions.setLocale`, `dispatcherLang`,
  `dictionaries$1[dispatcherLang()]`, `dictionaries[dispatcherLang()]`, «Очистка».
- PR #1181, squash `b775e0b0`; профиль не менялся, плагин обновлён
  `scripts/dsh-install-plugins.sh`.

## Как проверить / откатить
- Проверка: `node --test infra/spiral-home/test/*.test.mjs
  infra/dsh-spiral-dispatcher/test/*.test.mjs` (116/116);
  `node .cache/verify-spiral-0122.mjs`; live `GET /state` → 0.12.2.
- Откат: Spiral UI 0.12.1 из `.cache/backups/20261222-spiral-i18n-0122/spiral-home`
  и плагин `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback
  20261222-spiral-i18n-0122 dsh-spiral-dispatcher`, затем рестарт DSH.
- Осталось: серверные CLI-команды и часть технических сообщений хоста Диспетчерской
  всё ещё содержат китайский — отдельный слой локализации ядра.
