# Диспетчерская: скелет менеджера сессий, вкладка и чистка (2026-12-22)

## Что сделано
- Новый плагин `infra/dsh-spiral-dispatcher` (`@stratum/spiral-dispatcher` 0.1.0) — форк
  MIT-пакета `dsh-manage-session` 2.1.4: сохранены все возможности консоли сессий
  (активные/архив, поиск по рабочему пространству, избранное, архивация/разархивация,
  пакетные действия, перенос/переименование, корзина/очистка, осмотр), поверх добавлена
  вкладка **«Очередь»**: WIP-квоты, реестр работ, PR, заявки, вопросы, страж сессий;
  кнопки «Обновить», фильтры и «Открыть сессию». Данные — read-only
  `GET /api/stratum-spiral-home/dispatcher` (0 токенов ИИ).
- Панель зарегистрирована как отдельная запись боковой панели **«Диспетчерская»**
  (`sidebar.panellist` id `spiral-dispatcher` + `main` key `spiral-dispatcher`), order 6.
- Spiral UI 0.12.0: кнопка «Диспетчерская» убрана из шапки; добавлен планетный знак и
  слоган «Математика внутри» (шапка, подпись в сайдбаре, планета в иконке); убраны
  кнопки выбора пиктограмм-спиралей.
- Чистка дублей Spiral UI: убраны сервисные кнопки и быстрое меню (осталась навигация
  вкладками), вкладки «Живая схема» (дубль плана в «Обзоре») и «Без ИИ» (дубль
  красного окна в «Проверках»), каталог скиллов из «Твиков» (живёт во вкладке «Скилы»).
  Вкладок навигации 22.
- Автопилот `scripts/session-dispatcher.mjs --run` отключён: запуск сессий/PR/мержей
  только вручную; `--run` возвращает код 2 и сообщение «автопилот отключён».
  Остались `--inventory/--advice/--check/--questions`, долги и триггеры.
- Старый `dsh-manage-session` удаляется из профиля после установки нового плагина;
- Старый `dsh-manage-session` удалён из профиля web после live нового плагина;
  данные (избранное/корзина/namespace настроек `manage-session`) сохранены.

## Где видно
- DSH → сайдбар → **«Диспетчерская»** → вкладка «Очередь» (по умолчанию), затем
  «Сессии», «Осмотр», «Очистка»; кнопки фильтров/обновления/открытия сессии.
- DSH → сайдбар → **Spiral UI** → планетный знак + «Математика внутри»; вкладок 22,
  лишних кнопок в шапке и быстрого меню нет.

## Проверки (до live)
- `node --test infra/dsh-spiral-dispatcher/test/*.test.mjs` 6/6; `node --test
  infra/spiral-home/test/*.test.mjs` 110/110; `node --test
  scripts/session-dispatcher.test.mjs` 12/12; вместе 128/128.
- Host-тесты нового плагина: `session-catalog` (активные+архив через `sessionQuery`/
  registry), favorites set/list (tmp `dshHome`, без сети), archive/unarchive (registry),
  неизвестный метод/неверный payload — `ok:false`.
- Client-тест: `apply` регистрирует `sidebar.panellist` id `spiral-dispatcher` с
  подписью «Диспетчерская» и `main` key `spiral-dispatcher`; вкладка «Очередь»,
  `/api/stratum-spiral-home/dispatcher`, `data-spiral-dispatcher-queue`, нет автопилота.
- Spiral-тест: планета/слоган, нет `data-spiral-icons`, нет сервисных кнопок/быстрого
  меню, нет вкладок map/noai, нет «Каталога скиллов» в «Твиках», nav 22.

## Live
- 22.12 00:06:26Z рестарт DSH: verify ok, pub 401; `/state` → 200, version 0.12.0, ok true;
  `/i18n?lang=en` → nav 22, Memory, subtitle Mathematics Inside, exact true;
  `/api/stratum-spiral-home/dispatcher` → 200 ok true, works 5;
  `POST /spiral-dispatcher/api/session-catalog` → 200 ok true, items 1203;
  `session-history-favorites-list` → 200, favorites 0; `session-health-status` → 200;
  старый `/manage-session/api/session-catalog` → 405 (не 200).
- Профиль web: зависимость `@stratum/spiral-dispatcher` =
  `link:/root/.dsh/plugins-live/dsh-spiral-dispatcher`, bundle есть;
  `dsh-manage-session` удалён из зависимостей/bundles, каталог пакета убран;
  данные и namespace `manage-session` не менялись.
- Выкладка прошла с несколькими откатами из-за ошибок verify-скрипта: неверный путь
  `/api/spiral-dispatcher/api` → 404, токен из старого `web.log` → 401, гонка
  cookie-check/API → 404; каждый раз скрипт откатывал Spiral UI к 0.11.3 и профиль
  к старому менеджеру. Исправлено: публичный base, свежий cookie из Portainer-логов
  с ретраями, ретраи API, `--rollback` только у обёртки; финальный рестарт — verify ok.
  Инцидент записан в `inbox/duty/ledger.md`; E6.23 закрыт после ok.

## Откат (проверен на неудачных попытках выкладки)
- Spiral UI: бэкап 0.11.3 (`.cache/backups/20261222-spiral-home-0120/spiral-home`) +
  рестарт DSH; при ошибке verify обёртка автоматически возвращает 0.11.3.
- Профиль: бэкап `/root/.dsh/profile-backups/20261222-spiral-dispatcher-010`
  (`package.json.before-switch` + `dsh-manage-session-pkg`), вернуть
  `dsh-manage-session` 2.1.4, убрать `@stratum/spiral-dispatcher` из
  bundles/зависимостей/симлинков; данные сессий не трогаются.
- Автопилот: revert PR (код `--run` восстановится), но включать его без явного «да»
  владельца не следует.
