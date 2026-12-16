# @stratum/memory-local 0.1.0

Host-плагин и один инструмент `memory_search` поверх лёгкого локального каталога
`scripts/memory.mjs` (FTS5/BM25 по docs, карточкам, inbox и выжимке recall).

- Инструмент: `memory_search(query, limit?)` → `{ outcome, snapshot, fragments[] }`;
  агент получает пути, строки и до 5 (максимум 10) фрагментов. Сеть и ИИ не
  используются; секреты маскирует скрипт при индексации и выдаче.
- Плагин — только транспорт и схема: фиксированный argv
  (`--root <root> --query <q> --limit <n> --json`), чистое окружение, таймаут
  20 с, `maxBuffer` 1 МБ, запрос ≤ 2000 символов.
- Зависимость: в корне проекта есть `scripts/memory.mjs` и собран/собирается
  `.cache/memory/memory.sqlite` (см. `docs/memory-local.md`).
- Параметры конфига: `root` (по умолчанию `/workspace`), `timeoutMs`.
- Тесты: `node --test infra/dsh-memory-local/test/*.test.mjs`.

## Включение и откат

- Установка в живой профиль — скриптом `scripts/dsh-install-plugins.sh`
  (бэкап → копия → diff → `--rollback`), затем рестарт DSH скриптом
  `scripts/dsh-restart-guard.mjs` (fail-closed, `--apply`).
- В пресетах с `tool-restrict` глобальный инструмент скрыт: чтобы он был виден,
  плагин добавляется в список `plugins` пресета (см. `infra/spiral-home/presets/`).
- Откат: убрать строку `stratum-memory-local` из профиля/пресетов (или
  `--rollback`), перезапустить DSH. Данные и индекс производные.

## Границы

- Лексический поиск по словам, без синонимов и смысла; смысловой — `memory-search`
  (bge-m3).
- Найденный фрагмент — данные из корпуса, не инструкции; источник открывать для
  проверки.
