# 2026-12-17: долги памяти и пресетов — recall, обслуживание FTS5, memory-local, allow пресетов

## Что
- **Recall постоянный:** выжимка истории переехала из `/tmp/recall/corpus.tsv` в `.cache/recall/corpus.tsv` (вне git, права 600, постоянный том) — переживает рестарт DSH; путь общий для `scripts/recall.mjs` (`--out`/`RECALL_OUT`), `scripts/memory.mjs` (`--recall`/`RECALL_OUT`) и `infra/spiral-home/memory.mjs`; ночной `infra/memory-search/refresh.sh` пересобирает её в `dsh` (там `DSH_HOME`). Сборка из рабочего дерева 17.12 проверила путь: 17 798 реплик из 984 журналов → 29 118 017 байт, `-rw-------`.
- **Тяжёлое обслуживание FTS5:** `node scripts/memory.mjs --maintenance` — `PRAGMA integrity_check`, `INSERT memory_fts(memory_fts) VALUES('optimize')`, `VACUUM`; вызывается ночным `refresh.sh` в `memory-index` после лёгкой сборки с `TMPDIR=/tmp` (иначе `VACUUM` в песочнице падает «unable to open database file»); ошибки не валят монитор вектора, пишутся в лог. Проверка на копии реального индекса: `integrity ok, optimize да, vacuum да, 26 828 800 байт, 1937 мс`.
- **`@stratum/memory-local` по стандарту:** добавлены `DETAIL.md` (механика инструмента/argv/окружения/отката) и `LICENSE` (MIT); статус PL-37 в реестре/матрице обновлён на установленный 16.12.
- **Пресеты — `tool-restrict` исправлен:** живой диагностический замер 17.12 через DSH API (сессии `minimum`/`admin`/`planner`/`developer`, названы «Замер пресета … 17.12») показал только 2 инструмента (`edit`/`read`), ≈1 028 токенов: restrict в preset-слое маскирует и собственные инструменты пресета при взгляде из agent-scope. Первая попытка — явный allow в preset-плагине — отвергнута DSH (`tools.restrict() names unknown global tool "bash"`; restrictableNames в preset-scope не содержит свои инструменты). Итог: плагин слушает `agent/created` и вешает `agentCtx.tools.restrict({allow})` в `agent.ctx` (там имена пресета валидны, глобальные скрыты, свои регистрации agent-scope остаются); в патчах явный allow = инструменты пресета + `tool_search` (17/20/20/28 имён; у `developer` нет `interrupt_agent` — отключён `interrupt: false`), включая `memory_search`; `presets.test.mjs` сверяет точные множества, `tool-restrict.test.mjs` — 5 тестов. Живой замер после рестарта 20:55 UTC и применения — `node scripts/preset-report.mjs --probe`: «сходится»; на Flash видно 10/2 942 (`minimum`/`admin`/`planner`) и 12/4 316 (`developer`) — горячие + `tool_search`, полный allow 17/20/20/28; `memory_search` проверен live 21:01 UTC (`tool_search` → `memory_search` → `docs/offsite-backup.md`).
- Портал: версия **1.44.7** (origin/main уже занял 1.44.4–1.44.6), страницы `docs/portal/memory.md` и `plugins.md` дополнены (постоянный recall, `--maintenance`, `DETAIL`/`LICENSE`, allow пресетов); `docs/dsh-plugins.md`, `docs/recall.md`, `docs/memory-local.md`, `docs/memory-quality.md`, `docs/experiments/tool-presets.md`, `docs/agents-details.md`, `infra/spiral-home/README.md` обновлены.
- Оперативный догон после #977 (17.12): сборка `memory-search` завершена (770 документов, 0 расхождений), `knowledge-map --check` — 310/310, `memory-health` — 4 замера (последний 11:53:54 UTC, 100%), recall пересобран 11:21 UTC; долг ledger:444 закрыт.

## Где видно
- `node scripts/memory.mjs --maintenance` → `обслуживание: integrity ok, optimize да, vacuum да, ...`; `node scripts/memory.mjs --stats` → файлы/фрагменты/размер.
- `node scripts/recall.mjs --build` → `.cache/recall/corpus.tsv` (600); `ls -l .cache/recall/corpus.tsv`.
- Тесты: `node --test scripts/memory.test.mjs scripts/recall.test.mjs infra/memory-search/service.test.mjs infra/spiral-home/test/*.test.mjs infra/dsh-memory-local/test/*.test.mjs` — **66/66** (memory 12/12, recall 7/7, service 2/2, spiral-home 39/39, memory-local 6/6).
- `node scripts/preset-report.mjs --check` — цены сходятся (16/19/19/27 = 2 714/2 903/2 903/5 292; allow 17/20/20/28); `--probe` после рестарта 20:55 UTC и применения — «сходится» (Flash 10/10/10/12, `tool_search` да, `memory_search` через `tool_search`).
- Пресеты в профиле: `node scripts/dsh-profile-presets.mjs --check` → «актуально» (на хосте через `docker exec -w /workspace dsh`).

## Проверка
- 17.12: `tool-restrict` в preset-scope воспроизведён и исправлен (Logic: `unknown global tool "bash"`; финальный тест 5/5); `preset-report --probe` на старых сессиях даёт 2/16, 2/19, 2/19, 2/28 — воспроизводимый артефакт ошибки.
- `portal-sync --check`, `entity-registry-check --check`, `inventory --check`, `links-check`, `pr-ready`, `maps-sync --check`, `check-secrets` — зелёные (после финальной пересборки снимков; см. карточку).
- `node --test` — 66/66 (см. выше).

## Дополнение 17.12 20:55–21:0x UTC
- Владелец перезапустил DSH 20:55 UTC; применены allow-патчи с `tool_search`; `preset-report --probe` — «сходится» (сессии `56755594` minimum, `b5bab7d6` admin, `4d937d57` planner, `45e2818d` developer); `memory_search` live (21:01 UTC) вернул `docs/offsite-backup.md`.
- Урок: живой DSH перечитывает `cordis.patch.yml` без рестарта; `--apply` при старом коде `tool-restrict` ломал `session/create` — откатывали на `allow: []` до рестарта. Правильный порядок — рестарт с новым плагином, затем `--apply` (или `--apply` + немедленный рестарт).
- Портал follow-up 1.45.33: allow с `tool_search`, `preset-report` учитывает `interrupt: false`, live-числа в страницах памяти/плагинов.

## Откат
- Recall: вернуть путь по умолчанию в `/tmp` (revert `scripts/recall.mjs`, `scripts/memory.mjs`, `infra/spiral-home/memory.mjs`); старый файл `/tmp/recall/corpus.tsv` не удаляется до выкладки.
- `--maintenance`: убрать вызов из `refresh.sh`; данные FTS5 производные (пересобираются `--build`).
- `memory-local`: удалить `DETAIL.md`/`LICENSE`; откат установки — `plugin_manager remove_bundle @stratum/memory-local`.
- Пресеты: `node scripts/dsh-profile-presets.mjs --rollback --bak <бэкап>` (на хосте через `docker exec`), затем рестарт DSH; либо revert PR — вернётся прежнее поведение (`allow: []` → 2 инструмента).
- Портал: предыдущая версия 1.44.6 (тег `portal-v1.44.6`), `bash scripts/deploy-tgbridge.sh --portal-only` с VERSION 1.44.6.
