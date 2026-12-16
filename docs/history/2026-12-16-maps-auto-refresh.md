# 2026-12-16: автообновление карт портала

## Что
- `scripts/maps-sync.mjs` — единая синхронизация карт: `tools-map`, `admin-scripts-catalog`, `rules-map` (`--check`/`--write`), тест `scripts/maps-sync.test.mjs`.
- `scripts/deploy-tgbridge.sh` перед сборкой портала пересобирает карты в архивной копии origin/main (`maps-sync --write`), живая страница не ждёт ручного `--write`.
- `scripts/analytics-refresh-run.sh` (systemd-таймер, ежедневно 09:00) тоже запускает `maps-sync --write` и включает изменения карт в PR с авто-мержем и выкладкой.
- Обновлены `docs/admin-scripts.md`, `AGENTS.md`, `docs/tools/registry.json`, `docs/tasks/registry.json`, `docs/portal/README.md`, CHANGELOG/build.py (1.43.1).

## Где видно (после выкладки портала 1.43.1)
- Вкладка «Инструменты» и «Карта правил» портала; `docs/portal/tools.md`, `docs/portal/rules.md`.
- `node scripts/maps-sync.mjs --check` — `maps-sync: 3/3 ok`.

## Как проверить
- `node --test scripts/maps-sync.test.mjs scripts/tools-map.test.mjs scripts/admin-scripts-catalog.test.mjs scripts/rules-map.test.mjs`
- `node scripts/maps-sync.mjs --check`
- `bash -n scripts/deploy-tgbridge.sh scripts/analytics-refresh-run.sh`

## Замер
- `node scripts/maps-sync.mjs --check` — 3/3 карт, <1 с, 0 токенов модели. До — ручной `--write` на каждую правку реестра; после — пересборка в выкладке и таймером analytics-refresh.

## Откат
- `git revert` PR; вернуть предыдущую версию портала выкладкой предыдущего коммита; ручные `--write` остаются доступны.
