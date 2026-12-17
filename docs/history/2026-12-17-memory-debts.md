# 2026-12-17: долги памяти и пресетов — recall, обслуживание FTS5, memory-local, allow пресетов

## Что
- **Recall постоянный:** выжимка истории переехала из `/tmp/recall/corpus.tsv` в `.cache/recall/corpus.tsv` (вне git, 600, постоянный том) — переживает рестарт DSH; путь общий для `scripts/recall.mjs` (`--out`/`RECALL_OUT`), `scripts/memory.mjs` (`--recall`/`RECALL_OUT`) и `infra/spiral-home/memory.mjs`; ночной `infra/memory-search/refresh.sh` пересобирает её в `dsh` (там `DSH_HOME`).
- **Тяжёлое обслуживание FTS5:** `node scripts/memory.mjs --maintenance` — `PRAGMA integrity_check`, `INSERT memory_fts(memory_fts) VALUES('optimize')`, `VACUUM`; вызывается ночным `refresh.sh` в `memory-index` после лёгкой сборки (ошибки не валят монитор вектора, пишутся в лог).
- **`@stratum/memory-local` по стандарту:** добавлены `DETAIL.md` (механика инструмента/argv/окружения/отката) и `LICENSE` (MIT).
- **Пресеты — исправлен `tool-restrict`:** живой диагностический замер 17.12 12:00 UTC через DSH API (сессии `minimum`/`admin`/`planner`/`developer`) показал только 2 инструмента (`edit`/`read`): `ctx.tools.restrict` пересекает ограничения по всей цепочке слоёв, поэтому `allow: []` скрывал и унаследованные инструменты пресета. В патчах четырёх пресетов теперь явный `allow` (16/19/19/28 инструментов, включая `memory_search`), тест `presets.test.mjs` проверяет список; комментарии/доки исправлены.
- Портал: версия 1.44.4, страницы `docs/portal/memory.md` и `plugins.md` дополнены (постоянный recall, `--maintenance`, `DETAIL`/`LICENSE`, allow пресетов); `docs/dsh-plugins.md`, `docs/recall.md`, `docs/memory-local.md`, `docs/memory-quality.md`, `docs/experiments/tool-presets.md` обновлены.
- Оперативный догон после #977 (17.12): сборка `memory-search` завершена (770 документов, 0 расхождений), `knowledge-map --check` — 310/310, `memory-health` — 4 замера (последний 11:53:54 UTC, 100%), recall пересобран 11:21 UTC.

## Где видно
- `node scripts/memory.mjs --maintenance` → `обслуживание: integrity ok, optimize да, vacuum да, ...`; `node scripts/memory.mjs --stats` → файлы/фрагменты/размер.
- `node scripts/recall.mjs --build` → `.cache/recall/corpus.tsv` (600); `ls -l .cache/recall/corpus.tsv`.
- `node --test scripts/memory.test.mjs scripts/recall.test.mjs infra/memory-search/service.test.mjs infra/spiral-home/test/*.test.mjs infra/dsh-memory-local/test/*.test.mjs scripts/preset-report.mjs` — тесты/цены пресетов.
- Пресеты в профиле: `node scripts/dsh-profile-presets.mjs --check` → «актуально»; живой замер после применения и рестарта — `docs/experiments/tool-presets.md` § «Живой замер 17.12».

## Проверка
- `--maintenance` на копии корпуса: integrity ok, optimize/vacuum да; тест `memory.test.mjs` 11/11.
- `infra/spiral-home/test`: 38 тестов; `presets.test.mjs` проверяет явный allow (16/19/19/28 и `memory_search`).
- `portal-sync --check`, `entity-registry-check --check`, `inventory --check`, `links-check`, `pr-ready` — зелёные (см. карточку сессии).

## Откат
- Recall: вернуть путь по умолчанию в `/tmp` (revert `scripts/recall.mjs`, `scripts/memory.mjs`, `infra/spiral-home/memory.mjs`); старый файл `/tmp/recall/corpus.tsv` не удаляется до выкладки.
- `--maintenance`: убрать вызов из `refresh.sh`; данные FTS5 производные (пересобираются `--build`).
- `memory-local`: удалить `DETAIL.md`/`LICENSE`; откат установки — `plugin_manager remove_bundle @stratum/memory-local`.
- Пресеты: `node scripts/dsh-profile-presets.mjs --rollback --bak /root/.dsh/profiles/web/cordis.patch.yml.bak-presets-2026-12-16T19-48-41` (на хосте через `docker exec`), затем рестарт DSH; либо revert PR — вернётся `allow: []` (2 инструмента в сессии).
- Портал: предыдущая версия 1.44.3 (тег `portal-v1.44.3`), `bash scripts/deploy-tgbridge.sh --portal-only` с VERSION 1.44.3.
