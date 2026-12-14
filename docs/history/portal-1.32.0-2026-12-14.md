# Выкладка портала 1.32.0 — 2026-12-14

Дата: 2026-12-14 14:00 МСК. Коммит: `dac87c8` (`main` после #740). Версия: 1.32.0.
Файлов на проде: 131. Откат: `/opt/stacks/portal/html.bak-20261214-110012` (предыдущее
состояние, 1.31.0).

## Что влито

- `#739` `06d0343` — 15 мёртвых ссылок: глагол по каждой «снять», разбор в
  [backlog.md](../backlog.md); `norma.mjs` — P2-мёртвых 0.
- `#740` `dac87c8` — реестр страниц `docs/portal/registry.json` (64 страницы, 12 групп)
  как единственный источник; `PAGES = load_pages()` в `build.py`; `scripts/registry-check.mjs`
  + тест + шаг CI; `portal-lint` и `portal-map-check` читают реестр; README и
  `docs/portal-map.md` обновлены.
- Сборка на хосте: `68 commands, 42 domains, 17 stacks, 64 pages, v1.32.0 dac87c8`.

## Что стало видно

- `core.offlinenet.io` — подвал каждой страницы показывает `v1.32.0` и `dac87c8`;
  меню и `/sitemap.html` собираются из реестра, состав страниц не изменился (64).
- `/backlog.html` — закрыта строка P2 про 15 мёртвых ссылок с решением по каждой.
- `/spiral.html` — подблок «Норма»: P2-мёртвых 0.

## Как проверить

- `curl -s https://core.offlinenet.io/sitemap.html | grep -o 'v1\.32\.0'` (за Access List —
  401 тоже нормально) или глазами: портал → карта портала, подвал.
- Portainer → Stacks → `portal` → HTML в `/opt/stacks/portal/html` (файлов 131);
  журнал `/opt/stacks/journal/deploys.jsonl` — последняя строка `portal 1.32.0 ok`.
- `node scripts/registry-check.mjs` — «64 страниц, 12 групп — цел».

## Грабли и их цена

- В контейнере нет `python3` — сборку `build.py` и `test_portal.py` прогнать локально
  нельзя, проверку держит CI job `portal`; деплой собирает на хосте (там python есть).
- Во время работы соседняя сессия K7 держала заявку на `build.py`/`CHANGELOG.md`
  (TTL 240 мин) — ждали ~20 мин, пошли после «да» владельца; урок записан в
  [backlog.md](../backlog.md) (P3, уроки сессии портала 14.12).
- Версия соседних веток пересекаясь: PR #740 поднял 1.32.0 поверх 1.31.1 — при
  слиянии конфликт в строке `VERSION` разобран влётом большего номера.

## Как откатить

Вернуть `docs/portal/build.py`, `docs/portal/registry.json` и `VERSION` из коммита до
этого PR (`06d0343`), пересобрать и выложить:
`scripts/deploy-tgbridge.sh --portal-only`; либо подменить каталог бэкапом
`/opt/stacks/portal/html.bak-20261214-110012` (под `sudo cp -a` на хосте).
