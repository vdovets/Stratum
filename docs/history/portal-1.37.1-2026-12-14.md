# Выкладка портала 1.37.1 — 2026-12-14

Дата: 2026-12-14 14:52 МСК. Коммит: `fe2590e` (`main` после #773). Версия: 1.37.1.
Файлов на проде: 131. Откат: `/opt/stacks/portal/html.bak-20261214-115205` (предыдущее
состояние, 1.37.0).

## Что влито

- `#773` `fe2590e` — подблок «Норма» на `/spiral.html` приведён в соответствие с N3:
  «модуль измеряет корпус; срез висячих ссылок и сроков (N3) — только по «да» владельца:
  `cut --package <id> --apply`, откат `restore --batch <id>`»; у пакета-черновика подсказка
  про срез. Это закрытие долга P2 из истории `docs/history/norma-n3-2026-12-14.md`.
- В `docs/backlog.md` добавлена строка P3: приёмка N3 (рецизия) написана после кода.
- Сборка на хосте: `68 commands, 42 domains, 17 stacks, 60 pages, v1.37.1 fe2590e`.

## Что стало видно

- `core.offlinenet.io/spiral.html` → подблок «Норма» больше не пишет «ничего не удаляется»,
  говорит про срез по «да» и откат; в подвале `v1.37.1` и `fe2590e`.
- Журнал: `/opt/stacks/journal/deploys.jsonl` — последняя строка `portal 1.37.1 ok`;
  тег `portal-v1.37.1` поставлен деплоем и отправлен.

## Как проверить

- Глазами: портал → «Spiral» → подблок «Норма» (текст про `cut --package`/`restore --batch`),
  подвал `v1.37.1`.
- `curl -s -o /dev/null -w '%{http_code}' https://core.offlinenet.io/spiral.html` — 200 или 401
  (Access List), либо Portainer → Stacks → `portal` → `/opt/stacks/portal/html`.
- `node scripts/release-tag.mjs --project portal --check` — тег 1.37.1 на месте.

## Как откатить

Подменить каталог бэкапом `/opt/stacks/portal/html.bak-20261214-115205` (`sudo cp -a` на хосте)
или `git revert` коммита `fe2590e` и пересобрать: `bash scripts/deploy-tgbridge.sh --portal-only`.
