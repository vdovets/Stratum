---
topic: лёгкая локальная память и инструмент memory_search
branch: feat/memory-lexical-1216
worktree: .worktrees/memory-lexical-1216
pr: "#940 — ждёт мержа владельца"
status: в работе
date: 2026-12-16
guards: логик 4, навигатор 4, методист 1
приёмка: 0 вопросов — рутина по handoff 16.12 (решения 2–3: «да»)
долгов заведено: 2 / в очередь: 0
---
# Сессия 2026-12-16 — лёгкая память и memory_search
## Цель и контракт
Цель: каталог FTS5/BM25 (`scripts/memory.mjs`) и один инструмент `memory_search` (плагин `@stratum/memory-local`) поверх docs/карточек/inbox/recall; без сервиса, Ollama и сети.
Контракт: `--json` по Search (`outcome/snapshot/fragments`), приёмка 8 вопросов 12.12 ≥6/8, тесты, секреты маскируются; установка/рестарт — скриптами после мержа.
## План
1. `scripts/memory.mjs`, замер 8 вопросов, тесты 10/10 — done
2. Плагин `@stratum/memory-local`, тесты 6/6, в 4 пресетах (16/2714, 19/2903, 19/2903, 28/5418) — done
3. Доки/реестр/матрица/инвентарь/AGENTS — done
4. Портал: plugins.md, memory.md, releases.json — правки в ветке
## Сделано
- Каталог: FTS5 (`unicode61 remove_diacritics 2`), RU/EN основы, веса источников, карта знаний «вторым голосом», инкремент по sha1, recall 400 символов без служебного, маскирование секретов; текст фрагмента — из источника.
- Плагин: `memory_search(query, limit)` → `scripts/memory.mjs` (фиксированный argv, чистое окружение, таймаут 20 с, ≈129 токенов схемы); замер: 6/8 в топ-3, индекс 24,1 МБ (853 файла, 14 695 фрагментов), сборка 11,3 с / 0,7 с / запрос 0,1 с.
- Векторный `memory-search` проверен фактом: правило в `AGENTS.md`, CLI+доки, таймеры/контейнер (04:20 + свежесть Kuma id 31), индекс 04:12Z/632 файла, `--check` — 724 документа и 134 расхождения, идёт сборка; таймеры добавлены в `docs/tasks/registry.json`; разрыв «догон только ночью/вручную» — долг P2.
## Проверки
- `node --test scripts/memory.test.mjs` — 10/10; `infra/dsh-memory-local/test/*.test.mjs` — 6/6; `presets.test.mjs` — 6/6; `--accept` — 6/8; `entity-registry`, `inventory`, `portal-sync`, `links-check` — зелёные (после правок).
## Открыто
- Установка в живой профиль и рестарт DSH — после мержа скриптами (`dsh-install-plugins.sh`, `dsh-restart-guard.mjs --apply`); затем `token-report --schema` до/после и `memory_search` в новой сессии; живые страницы портала — после выкладки, журнал `docs/history/2026-12-16-memory-local.md` — там же.
## Сомнения
- Индекс 24 МБ вместо оценки «~10 МБ» (корпус вырос: docs+inbox 12,5 МБ, recall 26 МБ); 6/8 — на границе; `docs/portal/*`, `docs/recon/*`, `AGENTS.md` заявлены соседней сессией — правки в ветке, нужен rebase.
## Публикация
нет
## Дифф
- `scripts/memory.mjs`, `scripts/memory.test.mjs`, `scripts/preset-report.mjs`, `infra/dsh-memory-local/`, `infra/spiral-home/presets/`, `docs/memory-local.md`, `docs/dsh-plugins.md`, `docs/portal/{plugins,memory,releases}.*`, `docs/recon/{registry,matrix,inventory*}`, `AGENTS.md`, `.github/workflows/plugins-ci.yml`, карточка.
Простыми словами: один локальный запрос и инструмент memory_search дают пути и фрагменты без модели; приёмка 6 из 8, тесты 16/16.
