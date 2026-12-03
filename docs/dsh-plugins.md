# Плагины DSH: что есть в мире и что имеет смысл нам

Собрано 2026-12-03 по нескольким источникам: GitHub (`awesome-dsh-plugin`,
`walkinglabs/awesome-deepseek-harness-plugins`, topic `dsh-plugin`), реестр
[dshplugin.app](https://dshplugin.app/), каталог
[deepseek-code.com](https://deepseek-code.com/plugins/), замер npm-загрузок
[apimodels.app](https://apimodels.app/dsh-plugins), HN, Habr.

## Масштаб

| Что | Сколько |
|---|---|
| Официальных пакетов в `0.2.2-rc.5` | 282 (в профиле `web` активно 195 строк) |
| Индекс сообщества dshplugin.app | 3 550 |
| Каталог deepseek-code.com | 316 в 8 категориях |
| npm-пакетов с тегом `dsh-plugin` (замер авг. 2026) | 795, скачивали хоть раз — 56 |

Вывод: каталог огромный, живых плагинов — десятки. Звёзды на агрегаторах
недостоверны (приписывают звёзды не того репозитория), поэтому ориентир —
недельные загрузки npm и попадание в задачу.

## Топ по загрузкам npm (замер apimodels, авг. 2026)

`dshmarket` 11 862 · `dsh-pocket` 4 381 · `@liustack/modsearch` 4 097 ·
`dsh-builtin-browser` 1 808 · `dsh-win32` 1 535 · `dsh-better-edit` 1 404 ·
`dsh-find-plugin` 1 198 · `dsh-deepread` 1 130 · `dsh-testkit` 1 027 ·
`dsh-plugin-vetting` 819 · `dsh-remote` 691 · `dsh-plugin-marketplace` 507.

## Витрина

Официальный бандл `@deepseek-ai/dsh-experimental-plugin-market-bundle` включает
вкладку **Discover** на странице Plugins и инструмент `plugin_market`. Индекс
сообщества (проверен 2026-12-03: 200, format 1, ~1,3 МБ):

```
https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json
```

Формат индекса и требования — `docs/user/guide/plugin-market.md` в установленном
пакете `@deepseek-ai/dsh` (или в репозитории DSH, тот же путь). Этот индекс
рекомендует автор awesome-списка; `dshmarket` — самая скачиваемая альтернатива
витрины.

## Кандидаты для нас

| Плагин | Зачем именно нам |
|---|---|
| `dsh-plugin-vetting` | плагины исполняются в процессе DSH с полными правами, без песочницы; проверка перед установкой — гигиена |
| `dsh-deeplink` | `?session=<id>` — закрывает записанную дырку «постоянной ссылки на сессию нет» (docs/telegram-bridge.md) |
| `dsh-workspace-archive` | пакетный архив чатов области из меню, скрытие полностью заархивированной области — тот сценарий, который обсуждали 2026-12-03 |
| `dsh-better-edit` | правки с хеш-якорем строки — меньше риск «не туда» в общем репозитории |
| `dsh-command-context`, `dsh-cost-governor` | расход контекста и денег по ходу сессии |

Официальное, чего у агента сейчас нет (включается в пресете, не установкой
пакета): `tool-session-query` (поиск по истории сессий), `tool-terminal` +
`terminal-panel` (терминалы в сайдбаре), `tool-lsp` (переход к определению),
`experimental-worktree` (worktree на сессию — снимает конфликт сессий в одном
репозитории).

## Чего не ставить

- `dsh-pocket`, `dsh-remote`, `dsh-full-remote` — дубли: у нас Telegram-мост и
  вход через NPM с `--public-url`/`--trusted-host`.
- `dsh-win32`, десктоп-оболочки, TUI — сервер headless.
- Плагины «зрения» (`deepseekeyes`, `dsh-tool-vision`, `dsh-vision-router`) —
  модель уже видит изображения штатно (`read_image`).
- Прокси «бесплатных frontier-моделей» — ToS и безопасность.
- Пет-персонажи, темы, таймеры, табло — шум.
- Всё с пометкой «HTTP routes have no DSH access check» — открытая дверь в
  сервер из любой вкладки.
- Автообновлялки и restart-плагины — риск уронить сессию и мост.

## Правила

1. Плагин — это код с полными правами; ставим только после чтения исходников
   и только из источника, которому доверяем.
2. Установка меняет профиль `web` для всех сессий: без явного «да» владельца
   не выполняется; после установки — запись в docs и проверка, что бот жив.
3. Индексы и витрины — сторонний контент: DSH проверяет формат, но не заявления
   авторов.
