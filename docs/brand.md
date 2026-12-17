# Бренд Stratum: пиктограмма и где она стоит

Одна пиктограмма на все точки входа проекта: планета с кольцом в тёмном небе.
Источник — два SVG, всё остальное (favicon, иконки PWA, обложки ссылок, аватары
площадок) генерируется из них одним скриптом. Руками PNG не правятся.

## Источник и генерация

| Файл | Что это |
|---|---|
| `infra/pwa/stratum-icon.svg` | полный рисунок: скруглённый квадрат, звёзды, планета, кольцо. Основа иконок 48 px и крупнее |
| `infra/pwa/stratum-mark.svg` | упрощённый знак: без звёзд и бликов, кольцо толще. Для 16–32 px — во вкладке мелкие детали превращаются в шум |
| `scripts/build-brand-icons.mjs` | генератор: читает оба SVG и перезаписывает весь набор |
| `scripts/build-brand-icons.sh` | обёртка: одна строка запуска, resvg ставит в `/tmp` сама |
| `scripts/build-portainer-logo.mjs` | логотип 155×55 (и @2x) для шапки Portainer: Playwright в образе `stratum/journal-tests:1.0` — нужны шрифты для надписи |
| `infra/pwa/assets/` | мастер-набор (в git): портал и журнал копируют его при сборке; заглушка отдаёт мастер-набор и аватары по `https://stratum.is/icons/<файл>` |

Генерация (resvg ставится в `/tmp`, в репозиторий не попадает):

```sh
bash scripts/build-brand-icons.sh
```

Скрипт пишет три места:

- `infra/pwa/assets/` — мастер-набор: favicon (svg/ico/png 16–48), apple-touch,
  maskable, `mask-icon.svg` (Safari), `mstile` + `browserconfig.xml` (Windows),
  `og-image.png` 1200×630, соц-обложка GitHub 1280×640, аватары 512 и манифесты
  четырёх сайтов;
- `infra/dsh-pwa/assets/` — ассеты плагина `@stratum/pwa-brand`: те же иконки,
  но с именами, которые ждёт DSH (`/favicon.svg`, `/favicon.ico`, `/icon-*.png`);
- `projects/crypto/btc-dashboard/public/icons/` — статика BTC-дашборда (в git,
  потому что image собирается из своего контекста и до `infra/` не дотягивается).

## Где пиктограмма стоит (выложено 2026-12-07)

| Где | Что видно | Чем сделано |
|---|---|---|
| `agents.offlinenet.io` — вкладка | знак вместо логотипа DSH на светлой и тёмной теме | плагин `@stratum/pwa-brand` 0.3.0: точные маршруты `/favicon.svg`, `/favicon.ico` + замена `<link rel="icon">` в `tapIndex` |
| `agents.offlinenet.io` — PWA | иконка на домашнем экране, метка «Стратум» | тот же плагин: манифест, `apple-touch-icon`, maskable |
| `agents.offlinenet.io` — запуск с домашнего экрана | тёмный экран с планетой вместо белого | плагин: 10 `apple-touch-startup-image` под размеры iPhone, картинки `apple-splash-<w>-<h>.png` |
| `agents.offlinenet.io` — Android 13+ | иконка в цвете обоев (themed icons) | манифест: слой `purpose: monochrome` (`icon-monochrome-512.png`) |
| `core.offlinenet.io` — портал | favicon, apple-touch, манифест, карточка ссылки (`og:image`) | `docs/portal/build.py`: `shell()` + `install_icons()`; иконки печёт генератор |
| `offlinenet.tech` — журнал | favicon, apple-touch, манифест; на OG-карточках в шапке маленький знак | `journal/build.py` + `scripts/journal-og.mjs` (знак — data-URI, 44 обложки) |
| `btc.offlinenet.io` — дашборд | favicon вместо оранжевой «₿» | `projects/crypto/btc-dashboard/public/index.html` + `public/icons/` |
| `stratum.is` (+ `stratumuniverse.com`, `stratumworld.com`) — заглушка | favicon, apple-touch, карточка ссылки | `docs/portal/stub.html`, выкладка — `scripts/deploy-stub.sh` |

Дополнения 2026-12-08 (плагин 0.3.0, выложено):

- **Экран запуска iPhone.** `tapIndex` вставляет 10 `apple-touch-startup-image` — тёмное
  небо со знаком, фон `#0b1226` совпадает с манифестом, переход в приложение незаметен.
  Кириллица не рисуется — текста нет, только картинка.
- **Тёмная тема Android.** В манифест всех сайтов и плагина добавлен слой
  `purpose: monochrome` — Android 13+ перекрашивает силуэт под обои, обычная иконка
  остаётся как была.
- **Обложки журнала.** В шапку каждой OG-карточки добавлен знак; пересобраны все 44.

Проверка (публичные ассеты отдаются без cookie):

```sh
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://agents.offlinenet.io/favicon.svg
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://agents.offlinenet.io/apple-splash-1179-2556.png
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://core.offlinenet.io/icons/favicon.ico
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://offlinenet.tech/icons/favicon.svg
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://btc.offlinenet.io/icons/favicon-32.png
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://stratum.is/icons/favicon.svg
```

Ожидается `200` и `image/svg+xml` / `image/x-icon` / `image/png`. В браузере —
вкладка со знаком; на телефоне «На экран Домой» — иконка «Стратум».

Манифест сайтов называется `site.json` намеренно: в `mime.types` образа nginx:1.27
(портал, заглушка) и на хостинге журнала нет типа для `.webmanifest` — файл ушёл бы
как `application/octet-stream`, и Android его проигнорировал. `application/json`
спека Manifest принимает: Chrome и Safari читают манифест.
Проверка: `curl -sI https://offlinenet.tech/site.json | grep -i content-type` — ждём
`application/json`. Хостинг журнала (reg.ru) отдаёт из `/icons/` только картинки
и 404 на `.ico`/`.json`, поэтому там `favicon.ico` и `site.json` лежат в корне сайта.

## Выложено 2026-12-07

Порядок и результат (все проверки — живыми запросами):

| Шаг | Чем | Проверено |
|---|---|---|
| Заглушка | `scripts/deploy-stub.sh` | `/icons/favicon.svg` 200 `image/svg+xml`, `site.json` 200 `application/json`, `og-image.png` 200; бэкап `html.bak-20261207-011446` |
| Портал | `deploy-tgbridge.sh --portal-only` | в контейнере `portal`: 14 файлов в `/icons`, `favicon.svg` 200, `site.json` `application/json`; бэкап `html.bak-*` |
| Журнал | `journal-deploy.sh` | `/favicon.ico` 200, `/site.json` 200 `application/json`, `/icons/*` 200; старые копии в `/icons` удалены |
| BTC | пересборка `stratum/btc-dashboard:0.2.1` + `compose up --no-deps` | внутри контейнера `/icons/favicon.svg` и `/icons/site.json` 200; прежний образ — тег `0.2.1-bak-20261207` |
| DSH | `plugin_manager`: remove + install 0.2.0 | `/favicon.svg` 1530 Б `image/svg+xml`, `/favicon.ico` 6252 Б, манифест «Стратум»; вкладку смотрит владелец в браузере |

Откат по шагам: заглушка и портал — каталог из `html.bak-<штамп>`; журнал — предыдущая
выкладка в git + `journal-deploy.sh`; BTC — `docker tag stratum/btc-dashboard:0.2.1-bak-20261207 stratum/btc-dashboard:0.2.1`
и повторный `compose up`; DSH — `plugin_manager remove_bundle @stratum/pwa-brand`.

Ручные площадки закрыты 08.12: Kuma, Portainer (URL), Telegram (бот, тестовый бот, канал), GitHub (аватар, соц-превью).

## Выложено 2026-12-08

| Шаг | Проверено |
|---|---|
| Заглушка | `icon-monochrome-512.png` 200, манифест `['any','any','maskable','monochrome']`; бэкап `html.bak-20261207-234321` |
| Портал | в контейнере `portal` манифест `['any','any','maskable','monochrome']`, `icon-monochrome-512.png` 200; бэкап `html.bak-*` |
| Журнал | `site.json` с monochrome, `/icons/icon-monochrome-512.png` 200, OG-карточка 43 797 Б с знаком |
| BTC | образ `0.2.1` пересобран (бэкап-тег `0.2.1-bak-20261208`), контейнер пересоздан; манифест с monochrome, `icon-monochrome-512.png` 200 |
| DSH 0.3.0 | `/apple-splash-1179-2556.png` 131 801 Б, `/apple-splash-750-1334.png` 71 267 Б, `icon-monochrome-512.png` 8 861 Б, манифест с monochrome, favicon 1 530 Б |

Откат: заглушка и портал — каталог из `html.bak-<штамп>`; журнал — предыдущая
выкладка в git; BTC — `docker tag stratum/btc-dashboard:0.2.1-bak-20261208 stratum/btc-dashboard:0.2.1`
и `compose up`; DSH — `plugin_manager remove_bundle @stratum/pwa-brand`.

Для ручной загрузки на заглушке лежат: `telegram-avatar-512.png`,
`github-avatar-512.png`, `github-social-preview-1280x640.png`, `portainer-logo.png`
(и `portainer-logo@2x.png`) — скачать по `https://stratum.is/icons/<файл>`.
Заглушка перевыложена 08.12 (бэкап `html.bak-20261208-001311`), все пять файлов
проверены: 200 `image/png`. Для Portainer в поле URL — `https://stratum.is/icons/portainer-logo.png`.

## Выложено 2026-12-09: знак агента и бренд вкладки Plane

| Что | Где | Чем сделано |
|---|---|---|
| Знак агента: та же планета, но по кольцу летит ракета с пунктирным следом | `infra/pwa/stratum-agent-icon.svg` → аватар `telegram-avatar-agent-512.png` | `scripts/build-brand-icons.mjs` (три новых файла в мастер-наборе) |
| Обе обложки 1280×640 без текста: планета справа, звёзды слева | `infra/pwa/assets/cover-owner-1280x640.png`, `cover-agent-1280x640.png` | тот же генератор, функция `planetCover()` |
| Пиктограмма вкладки и заголовок `plane.offlinenet.io` | «Стратум · Планер», свой `favicon.svg` 200 `image/svg+xml` | `scripts/npm-brand-plane.cjs` через NPM, не внутри Plane |

Проверено живыми запросами: `curl -s https://plane.offlinenet.io/ | grep -o '<title>[^<]*</title>'`
даёт «Стратум · Планер», `/favicon.svg` и `/favicon-32.png` отдаются 200,
`/apple-touch-icon.png` — 26 995 Б. Подробности и откат — `infra/plane/brand-npm.md`.

Аватар агента в Telegram меняет только владелец: `@BotFather` → `/setuserpic` →
`@stratumagent_bot` → файл `infra/pwa/assets/telegram-avatar-agent-512.png`
(скачать: `https://stratum.is/icons/telegram-avatar-agent-512.png` после выкладки).

## Обложка профиля в Plane (09.12)

У профиля Plane есть поле `cover_image` — это **URLField** (проверено моделью:
`User._meta.get_field('cover_image')` → `URLField`, `max_length=800`), а не загрузка
в хранилище Plane. Поэтому картинки лежат в мастер-наборе, а профиль ссылается на них.

| Что | Значение |
|---|---|
| Размер | **1600×400** (4:1): в интерфейсе это широкая полоса над профилем, а не карточка |
| Файлы | `cover-plane-owner-1600x400.png`, `cover-plane-agent-1600x400.png` (+ обложки 1280×640 для карточек) |
| Где лежит | `https://stratum.is/icons/<файл>` — отдаёт заглушка, выкладка `scripts/deploy-stub.sh` |
| Кто | владелец — своя, агент — та же планета с ракетой |

Проставить или сменить — одним вызовом (внутри контейнера `plane-api-1`):

```bash
cd /code && DJANGO_SETTINGS_MODULE=plane.settings.production python3 -c "import django; django.setup(); from plane.db.models import User; u=User.objects.get(email='agent@stratum.is'); u.cover_image='https://stratum.is/icons/cover-plane-agent-1600x400.png'; u.save(update_fields=['cover_image'])"
```

Почему так: штатный путь — загрузка через веб-сессию (`/api/assets/…`), а у агента
сессии в браузере нет. Запись в поле — одноразовая операция, видна в интерфейсе как
обычная обложка профиля и меняется кнопкой «Change cover».

Откат: то же поле в `None` (`u.cover_image = None; u.save(...)`) — вернётся градиентная
заглушка Plane.

## Что ещё можно поставить (и как)

### Telegram

Telegram не даёт боту менять аватар через API — только владелец в BotFather.
Порядок для `@stratumagent_bot`: открыть переписку с `@BotFather` → `/setuserpic` →
выбрать бота → отправить `infra/pwa/assets/telegram-avatar-512.png`.
Аватар канала `@stratum_ai` — там же, в настройках канала, тот же файл.
Тестовый бот стенда `@stratum_test_bot` и группа «Полигон tgbridge» — тот же файл,
чтобы весь контур выглядел одинаково.
Файл уже с запасом под круглую обрезку (рисунок 74 % от квадрата).
Скачать с любого устройства: `https://stratum.is/icons/telegram-avatar-512.png`.

### GitHub

| Куда | Файл | Скачать | Как |
|---|---|---|---|
| Аватар организации (или владельца) | `infra/pwa/assets/github-avatar-512.png` | `https://stratum.is/icons/github-avatar-512.png` | Settings → Profile → Upload a picture |
| Соц-превью репозитория | `infra/pwa/assets/github-social-preview-1280x640.png` | `https://stratum.is/icons/github-social-preview-1280x640.png` | Settings → Social preview → Upload an image (нужны права admin) |
| README | `infra/pwa/assets/icon-192.png` | — | уже вставлена в `README.md` — видна на странице репозитория |
| GitHub Pages (если появятся) | тот же мастер-набор | — | favicon в `<head>` страницы |
API для аватара организации нет: это ручной шаг владельца.

### Остальной контур

| Сервис | Можно ли | Как |
|---|---|---|
| Uptime Kuma, страница статуса | да | Edit status page → Icon: `https://stratum.is/icons/icon-192.png` (после выкладки заглушки) |
| Portainer | да | Settings → General → «Use custom logo» → URL: `https://stratum.is/icons/portainer-logo.png` (155×55, галочка включена; @2x рядом — `portainer-logo@2x.png`) |
| Dozzle, SearXNG, Beszel, code-server, Nginx Proxy Manager | нет | своя иконка вшита в приложение; менять только форком — не делаем |

## Откат

- Портал, журнал, BTC, заглушка: вернуть прежние файлы из git (`git revert`
  коммита бренда), пересобрать и выложить; у заглушки и портала перед выкладкой
  делается бэкап `html.bak-<штамп>` (см. `scripts/deploy-stub.sh`).
- DSH: `plugin_manager remove_bundle @stratum/pwa-brand` — вкладка и PWA
  возвращаются к штатным DSH. Уже добавленную на домашний экран иконку iOS не
  меняет: удалить и добавить заново.
- Telegram/GitHub: аватар меняется только вручную, откат — загрузить прежний файл.

## Правила

- PNG и ICO в репозитории — только из генератора. Правка руками = расхождение
  наборов на разных сайтах.
- Цвета: небо `#0d1631`, фон приложения `#0b1226`, кольцо `#cfe0ff`; `theme_color`
  всех сайтов — `#0d1631`.
- Меняется форма знака — правится SVG, запускается генератор, проверяются все
  пять адресов из таблицы выше, затем PR.

## Где это видно в проекте

- Страница DSH на портале — `core.offlinenet.io/dsh.html` (раздел PWA), страница
  «С телефона» — `core.offlinenet.io/mobile.html`.
- Плагин — `infra/dsh-pwa/README.md`, аудит — `docs/dsh-plugins.md`.
- Запись в реестре — `DC-25` (`docs/recon/registry.md`).

## Выбор владельца — 17.12.2026: Spiral OS / Spiral UI

- Платформа — **Spiral OS**, интерфейс — **Spiral UI**, слоган — **«Математика внутри»**.
- DSH — движок под интерфейсом; в имени пользовательского продукта не используется. Пакеты (`@stratum/*`) и репозиторий не переименовываются.
- Знак остаётся прежним (планета с кольцом); слоган — под логотипом/в шапке Spiral UI.
- Где применяется: этот раздел; сайдбар Spiral UI — плагин `@stratum/pwa-brand` 0.4.0 (`client.js`: слоты `sidebar.brand.mark`/`sidebar.brand.name`, priority -10: знак `/favicon.svg`, имя «Spiral UI», слоган «Математика внутри»); 0.4.0 установлен 17.12 в live-цель `/workspace/infra/dsh-pwa` (бэкап `profile-backups/20261217-pwa-brand-040`), DSH перезапущен; видно после перезагрузки страницы; история — `docs/history/2026-12-17-spiral-ui-live.md`. Старые метки «Стратум» на иконках/экранах меняются отдельной задачей, не в этом PR.
