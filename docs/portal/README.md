# Портал `core.offlinenet.io`

Статическая страница со ссылками на сервисы. Без JS, без зависимостей — один HTML-файл.

## Как устроено

- Стек `portal` в Portainer: `nginx:1.27-alpine`, содержимое `/opt/stacks/portal/html`.
- В NPM: `core.offlinenet.io` → `portal:80`, Access List `Stratum_admin`.
- Логи Dozzle — отдельный домен `logs.offlinenet.io` (под путём Dozzle не работает:
  отдаёт абсолютные пути к ресурсам).

## Как править

1. Меняешь `docs/portal/index.html` в репозитории.
2. Копируешь на сервер: `cp docs/portal/index.html /opt/stacks/portal/html/index.html`.
3. Обновляешь страницу в браузере — перезапуск не нужен.

## Почему статика

Панель должна открываться даже когда всё остальное лежит. Один HTML на nginx
не зависит ни от базы, ни от приложения.
