# Выкладка портала 1.36.0 — 2026-12-14

Дата: 2026-12-14 14:12 МСК. Коммит: `94a47f1` (`main` после #752). Версия: 1.36.0.
Файлов на проде: 131. Откат: `/opt/stacks/portal/html.bak-20261214-111157` (предыдущее
состояние, 1.32.0).

## Что влито

- `#749` `7972dc2` — дерево меню из семи корней (Панель, DSH, Бот, Инфраструктура,
  Контроль, Проект, Stratum One), папки «Тесты» и «Программа» через поле `folder` в
  реестре; восьмой корень — ошибка `registry-check`.
- `#750` `5a9f624` — «Релизы и выкладки» одной страницей `/releases.html`; старый
  `/deploy.html` — файл-переход (`RETIRED`).
- `#751` `deb661b` — «Сервер: ресурсы» и «Инфраструктура» одной страницей
  `/resources.html` (схема, железо и ОС); старый `/infra.html` — переход.
- `#752` `94a47f1` — «Долги» одной страницей `/backlog.html` (очередь, улучшения,
  задачи); старые `/improvements.html` и `/tasks.html` — переходы.
- Сборка на хосте: `68 commands, 42 domains, 17 stacks, 60 pages, v1.36.0 94a47f1`.

## Что стало видно

- `core.offlinenet.io` — меню из семи корней вместо двенадцати групп; в «Контроле»
  папка «Тесты», в «Проекте» папка «Программа»; подвал — `v1.36.0` и `94a47f1`.
- В реестре 60 страниц (64 минус четыре сведённые: `deploy`, `infra`, `improvements`,
  `tasks`); карта портала `/sitemap.html` без сведённых, старые адреса отдают переход
  (`meta refresh` + ссылка).

## Как проверить

- Глазами: портал → любая страница → меню слева (7 корней, две папки); `/sitemap.html`.
- `curl -s -o /dev/null -w '%{http_code}' https://core.offlinenet.io/` — 200 или 401
  (Access List), либо Portainer → Stacks → `portal` → `/opt/stacks/portal/html`
  (файлов 131, есть `deploy.html`, `infra.html`, `improvements.html`, `tasks.html` —
  переходы).
- Журнал: `/opt/stacks/journal/deploys.jsonl` — последняя строка `portal 1.36.0 ok`.
- `node scripts/registry-check.mjs` — «60 страниц, 7 групп — цел».

## Грабли и их цена

- `RETIRED` в `build.py` — новая механическая часть: файл-переход собирается `shell()`
  (с меню), `test_portal` проверяет `переехала` и адрес; без этого старый адрес 404
  (`nginx` отдаёт `try_files $uri =404`).
- Каждый минорный PR с CHANGELOG требует `node scripts/releases.mjs --write`
  (снимок релизов) — без него красный шаг «Релизы — снимок совпадает с тегами»
  в job `build` workflow `portal`.
- Python в контейнере нет — `build.py`/`test_portal.py` проверяет только CI job `portal`;
  сборка выкладки идёт на хосте.

## Как откатить

Вернуть `docs/portal/build.py`, `docs/portal/registry.json` и `VERSION` из коммита
`7972dc2` (до слияний; дерево уже есть) или из `dac87c8` (до дерева), пересобрать и выложить:
`scripts/deploy-tgbridge.sh --portal-only`; либо подменить каталог бэкапом
`/opt/stacks/portal/html.bak-20261214-111157` (`sudo cp -a` на хосте).
