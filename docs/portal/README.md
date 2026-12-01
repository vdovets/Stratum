# Портал `core.offlinenet.io`

Статическая страница со ссылками на сервисы. Без JS, без зависимостей — один HTML-файл.

## Как устроено

- Стек `portal` в Portainer: `nginx:1.27-alpine`, содержимое `/opt/stacks/portal/html`.
- В NPM: `core.offlinenet.io` → `portal:80`, Access List `Stratum_admin`.
- Логи Dozzle — отдельный домен `logs.offlinenet.io` (под путём Dozzle не работает:
  отдаёт абсолютные пути к ресурсам).

## Как править

1. Меняешь `docs/portal/index.html` в репозитории.
2. Пересобираешь страницы: `python3 docs/portal/build.py` (нужен python на хосте;
   в контейнере агента его нет — запускать на сервере).
3. Копируешь: `sudo install -m 644 docs/portal/html/*.html docs/portal/html/style.css /opt/stacks/portal/html/`.
4. Обновляешь страницу в браузере — перезапуск не нужен.

`bot.html`, `resources.html`, `infra.html` и `code.html` — генерируемые. Руками их не
правят: источники — `projects/tgbridge/src/ui.js`, `docs/inventory.md`, `infra.svg` и
`projects/tgbridge/src/` соответственно.

## Страница кода

`/code.html` собирается `code_page.py` из `projects/tgbridge/src/`: файлы, шапки,
номера строк, sha256 рабочего дерева и коммит. В git страница не хранится
(`docs/portal/html/code.html` в `.gitignore`), её обновляет деплой бота.

## Почему статика

Панель должна открываться даже когда всё остальное лежит. Один HTML на nginx
не зависит ни от базы, ни от приложения.
