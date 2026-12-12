---
topic: «Пиктограмма Stratum везде» — favicon и бренд-набор
branch: не зафиксирована
worktree: не зафиксировано
pr: —
status: архив
date: 2026-12-07
guards: не прогонялись
legacy: true
---
# «Пиктограмма Stratum везде» — favicon и бренд-набор
## Цель и контракт
Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.
## Проверки
Отдельно не зафиксированы; что запускалось — видно в архиве.
## Сомнения
нет
## Публикация
нет
## Дифф
см. архив ниже
приёмка: не проводилась (карточка до скелета)
Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.
## Архив (до скелета)
# «Пиктограмма Stratum везде» — favicon и бренд-набор

Тема: одна иконка (планета с кольцом) на всех наших сайтах и площадках: вкладки,
PWA, карточки ссылок в Telegram, GitHub, заглушка `stratum.is`.
Ветка `feat/brand-icons-everywhere-1`, дерево `.worktrees/brand-icons-1`, PR #160;
`/workspace` остаётся на `main`.

## Старт

- `bash scripts/preflight.sh` → `/workspace` был позади `origin/main` на 1 (PR #157):
  в дереве лежала незакоммиченная копия того же диффа `projects/crypto/docs/research-inbox.md`
  (правка сессии Perplexity, уже влита). Файл восстановлен из `HEAD` — содержимое
  не потеряно, оно пришло из `origin/main`; `git pull --ff-only` → `0ad1863`.
- `.worktrees/topics-1` — влит, можно убирать (чужая сессия, не трогал).
- прод 1.11.0, `active 0 | queued 0 | stale 32` (stale не мой, см. preflight бота).
- `git worktree add .worktrees/brand-icons-1 -b feat/brand-icons-everywhere-1 origin/main`.

## Что сделано

1. **Один генератор** — `scripts/build-brand-icons.mjs` (заменил `build-pwa-icons.mjs`).
   Два источника: `infra/pwa/stratum-icon.svg` (полный) и новый
   `infra/pwa/stratum-mark.svg` (упрощённый знак для 16–32 px: во вкладке звёзды
   превращались в шум). Результат — 39 файлов в трёх местах:
   `infra/pwa/assets/` (мастер-набор), `infra/dsh-pwa/assets/` (плагин),
   `projects/crypto/btc-dashboard/public/icons/` (docker-контекст).
   В наборе: `favicon.svg/ico/16–48`, apple-touch 180, maskable 512, `mask-icon.svg`
   (Safari), `mstile-150x150` + `browserconfig.xml`, `og-image.png` 1200×630,
   `github-social-preview-1280x640.png`, `github-avatar-512.png`,
   `telegram-avatar-512.png`, манифесты четырёх сайтов.
2. **Портал** `docs/portal/build.py`: голова страницы — favicon, apple-touch,
   mask-icon, манифест, `theme-color`, `og:*`/`twitter:card`; `install_icons()`
   копирует набор в `html/icons`. Деплой `scripts/deploy-tgbridge.sh` кладёт `icons/`
   рядом с HTML.
3. **Журнал** `journal/build.py`: те же теги в голове, копирование в `dist/icons`;
   `journal/deploy.py` пускает `.ico` и `.webmanifest` на FTP.
4. **BTC-дашборд**: оранжевая «₿» во вкладке заменена знаком, добавлены `icons/`,
   манифест и `og:*`.
5. **Заглушка** `docs/portal/stub.html` (stratum.is + два домена) — favicon,
   `og:*`; новый `scripts/deploy-stub.sh` (бэкап `html.bak-*`, откат в одну строку).
6. **Плагин** `@stratum/pwa-brand` 0.2.0: маршруты `/favicon.svg` и `/favicon.ico`,
   `brandIndex` убирает штатные light/dark иконки DSH и ставит наш знак; тестов 9.
7. **Документация**: `docs/brand.md` (источник, где стоит, проверка, откат,
   ручные шаги Telegram/GitHub/Kuma/Portainer), строка DC-25 в реестре,
   README портала/журнала/плагина, аудит `docs/dsh-plugins.md`.

## Проверено

| Что | Как | Результат |
|---|---|---|
| Плагин | `cd infra/dsh-pwa && node --test test/*.test.mjs` | 9/9 |
| Портал | на хосте: `PORTAL_OUT=/tmp/portal-brand python3 docs/portal/build.py` + `test_portal.py` | 33 страницы, ссылки живые, `icons/` 14 файлов |
| Журнал | на хосте: `sudo python3 journal/build.py` | 18+18 записей, `/icons/` 11 файлов, теги в RU и EN |
| ICO | разбор заголовка: 3 записи 16/32/48, PNG внутри | ok |
| Вид | 16/32/48 px и 1200×630 отрисованы и просмотрены | знак читается, упрощённый вариант выбран для мелких |
| CI | PR #160 | все шесть проверок зелёные (title, static, secrets, build, plugins, verify) |

## Ревью

`code-review` по двум осям (стандарты и задача), две находки P1 исправлены в ветке:

1. **Манифест не доходил до Android.** В `mime.types` nginx:1.27 нет типа для
   `.webmanifest` (проверено в контейнере `portal`); файл уходил как
   `octet-stream`. Манифесты сайтов теперь `site.json` (спека Manifest принимает
   `application/json`), заодно убраны лишние копии Windows-плиток и OG из
   docker-контекста BTC. Портал и журнал проверены сборкой.
2. **Документы выдавали желаемое за сделанное.** Таблица в `docs/brand.md`,
   DC-25 в реестре/матрице и версия плагина в `docs/dsh-plugins.md` теперь говорят
   «код в PR #160, выкладки не было»; в таблице плагина — установленная 0.1.0.

Сверх того: генератор получил обёртку `scripts/build-brand-icons.sh` (одна строка
запуска по правилу терминала), ручные команды из README портала убраны.

## Выложено 2026-12-07 (по порядку, с проверками)

Перед выкладкой нашлись два дефекта, оба починены отдельными PR:

1. **Заглушка ссылалась на `icons/site.webmanifest`,** которого не было (манифесты
   переименованы в `site.json`) — PR #176, после него перевыложена.
2. **Журнал на reg.ru не отдаёт не-картинки из `/icons/`:** живые запросы вернули 404
   на `.ico`, `.json`, `.txt`, пока png/svg — 200. `favicon.ico` и `site.json`
   переехали в корень сайта — PR #178; старые копии `deploy.py` удаляет.

| Шаг | Проверено |
|---|---|
| Заглушка `deploy-stub.sh` | `stratum.is/icons/favicon.svg` 200 svg, `site.json` 200 json, `og-image.png` 200; бэкап `html.bak-20261207-011446` |
| Портал `deploy-tgbridge.sh --portal-only` | в контейнере `portal` 14 файлов `/icons`, `favicon.svg` 200, `site.json` `application/json`; бэкап `html.bak-*` |
| Журнал `journal-deploy.sh` | `offlinenet.tech/favicon.ico` 200, `/site.json` 200 json, `/icons/*` 200 |
| BTC | образ `0.2.1` пересобран (бэкап-тег `0.2.1-bak-20261207`), `compose up --no-deps`; внутри контейнера `favicon.svg` и `site.json` 200; db/collector не тронуты |
| DSH 0.2.0 | `plugin_manager` remove + install; `/favicon.svg` 1530 Б svg, `/favicon.ico` 6252 Б, манифест «Стратум» |

## Осталось владельцу

- Аватары Telegram (`@stratumagent_bot`, `@stratum_ai`, тестовый `@stratum_test_bot`) —
  BotFather/настройки канала, файл `infra/pwa/assets/telegram-avatar-512.png`.
- GitHub: аватар и соц-превью — файлы готовы, загрузка ручная (`docs/brand.md`).
- Uptime Kuma: иконка страницы статуса; Portainer: «Custom logo», если есть в CE.

## Откат

См. `docs/brand.md`, раздел «Откат»: `git revert` + пересборка/выкладка;
DSH — `plugin_manager remove_bundle @stratum/pwa-brand`.

## Продолжение 2026-12-08: splash, monochrome, обложки

Владелец: «на все да» на три безопасных улучшения. Ветка `feat/brand-polish-1`.

- **Экран запуска iPhone.** Генератор печёт 10 `apple-splash-<w>-<h>.png` (размеры
  iPhone 8…16 Pro Max) на плоском `#0b1226` — без градиента, иначе PNG в разы тяжелее;
  фон совпадает с манифестом, переход в приложение незаметен.
- **Тёмная тема Android.** `icon-monochrome-512.png` (силуэт) + `purpose: monochrome`
  в манифестах; обычная иконка не меняется.
- **Обложки журнала.** В шапку OG-карточки добавлен знак (data-URI), пересобраны 44.
- Плагин 0.3.0: 18 точных маршрутов, ссылки `apple-touch-startup-image` в `tapIndex`,
  тесты 10/10.

После выкладки: обновить раздел «Выложено» в `docs/brand.md` и историю.

### Выложено 2026-12-08

| Шаг | Проверено |
|---|---|
| Заглушка | monochrome 200, манифест с `monochrome`; бэкап `html.bak-20261207-234321` |
| Портал | контейнер: манифест с `monochrome`, `icon-monochrome-512.png` 200 |
| Журнал | `site.json` с monochrome, OG-карточка с знаком (43 797 Б) |
| BTC | образ `0.2.1` пересобран (бэкап `0.2.1-bak-20261208`), манифест с monochrome |
| DSH 0.3.0 | splash 1179×2556 — 131 801 Б, 750×1334 — 71 267 Б, monochrome 8 861 Б, favicon 1 530 Б |

Уборка ветки `feat/brand-polish-1` и дерева — после мержа записи.
