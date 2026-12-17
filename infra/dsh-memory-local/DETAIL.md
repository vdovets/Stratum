# @stratum/memory-local 0.1.0 — механика

Host-плагин DSH, который даёт один инструмент `memory_search` поверх лёгкого
локального каталога `scripts/memory.mjs` (SQLite FTS5/BM25 по `docs/`, `AGENTS.md`,
`README.md`, `inbox/` и постоянной выжимке `.cache/recall/corpus.tsv`).

## Что регистрирует

- `apply(ctx, config)` в `ctx.effect`: если у контекста есть `ctx.tools`, регистрирует
  определение через `ctx.tools.register(definition)` и снимает его на dispose.
- Имя инструмента — `memory_search`. Описание и JSON-схема параметров —
  `buildMemorySearchDefinition()` в `index.js` (запрос ≤ 2000 символов, `limit`
  зажимается в 1..10, по умолчанию 5). Схема занимает ≈129 токенов.
- `config.root` (по умолчанию `/workspace`) — корень проекта, где лежат
  `scripts/memory.mjs` и `.cache/`; `config.timeoutMs` (по умолчанию 20000).

## Как выполняется

- `runMemorySearch()` запускает `process.execPath` с фиксированным argv:
  `[<root>/scripts/memory.mjs, --root, root, --query, q, --limit, n, --json]`,
  `cwd = root`, таймаут 20 с, `maxBuffer` 1 МБ.
- Окружение чистое: только `PATH`, `HOME`, `TMPDIR`, `LANG`, `DSH_HOME`,
  `DSH_PROFILE`, `DSH_PROFILE_DIR` (секреты и лишние переменные не передаются).
- Скрипт сам обновляет индекс (инкрементально по sha1) и возвращает JSON-контракт
  `{ outcome: 'found' | 'no_results', snapshot, fragments[] }`; плагин отдаёт его
  как есть. Ошибка исполнения/таймаут — текст ошибки инструменту, не падение хоста.
- Сеть и ИИ не используются. Секреты маскируются `scripts/memory.mjs` при
  индексации и при выдаче фрагмента; выжимка recall — только счётчики/реплики без
  инструментов и служебного контекста.

## Зачем отдельный плагин

Инструмент нужен только в пресетах с ограниченным набором (`minimum`, `admin`,
`planner`, `developer`), поэтому пакет не устанавливается глобальным рядом, а
добавляется в `plugins` каждого пресета в `infra/spiral-home/presets/` и
разрешается через симлинк профиля `node_modules/@stratum/memory-local`.

## Эксплуатация

- Индекс: `.cache/memory/memory.sqlite` (600, вне git); выжимка recall —
  `.cache/recall/corpus.tsv` (600, постоянный том); ночной `refresh.sh` пересобирает
  recall, догоняет FTS5 и запускает `scripts/memory.mjs --maintenance`
  (`PRAGMA integrity_check`, optimize, VACUUM).
- Проверка: `node --test infra/dsh-memory-local/test/*.test.mjs` (6 тестов);
  живой профиль — `memory_search("куда идут бэкапы restic")` в сессии с пресетом.
- Откат: `plugin_manager remove_bundle @stratum/memory-local` (или снять симлинк и
  строки `memory-local` из пресетов), перезапуск DSH. Данные производные.
