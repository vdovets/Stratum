# 2026-12-16: локальная память и `memory_search` — выкладка в живой профиль

## Что
- Влиты PR #937 (https://github.com/vdovets/Stratum/pull/937, squash ecb955af) и PR #940 (https://github.com/vdovets/Stratum/pull/940, squash 815e1f0c): `scripts/memory.mjs` (FTS5/BM25), плагин `@stratum/memory-local` 0.1.0 (`memory_search`), 4 пресета Spiral Home, портал/docs/PL-37.
- Живой профиль: пресеты применены на хосте `ssh → sudo docker exec -w /workspace dsh node scripts/dsh-profile-presets.mjs --apply` — замена `preset-minimum`, вставка `preset-admin`, `preset-planner`, `preset-developer`; бэкап `/root/.dsh/profiles/web/cordis.patch.yml.bak-presets-2026-12-16T19-48-41` (600), повторный `--check` — «актуально».
- Плагин установлен `plugin_manager install_bundle link:/workspace/infra/dsh-memory-local` → `application: applied`, симлинк `/root/.dsh/profiles/web/node_modules/@stratum/memory-local → ../../../../../../workspace/infra/dsh-memory-local`.
- Портал: версия 1.43.4 (PR #948, squash 0b43a0b4), выложен `bash scripts/deploy-tgbridge.sh --portal-only` из `origin/main`: 148 файлов, тег `portal-v1.43.4`, бэкап `/opt/stacks/portal/html.bak-20261216-195247`, запись `deploy.ok` в журнал.
- Рестарт DSH **не выполнен**: 16.12 19:54 UTC `node scripts/dsh-restart-guard.mjs` — отказ (идут ходы 5 чужих сессий + своя; fail-closed). Нужен тихий замысел: `--apply` (или `--own-session` из отдельной сессии).

## Где видно
- Профиль: `grep -c 'memory-local' cordis.patch.yml` = 8, `tool-restrict` = 8; `dsh-profile-presets.mjs --check` — «актуально».
- Плагин: `ls -l /root/.dsh/profiles/web/node_modules/@stratum/memory-local` — симлинк; строка в `docs/dsh-plugins.md` (обновлена).
- Портал: `core.offlinenet.io` → `/plugins.html`, `/memory.html` версии 1.43.4; `node scripts/portal-live-check.mjs` — 3×401 (Access List — норма); `/opt/stacks/journal/deploys.jsonl` — запись portal 1.43.4 ok.
- После рестарта (новая сессия): инструмент `memory_search("куда идут бэкапы restic")`, `node scripts/token-report.mjs --schema` (ожидание ≈129 токенов схемы на инструмент; сравнить с 10/≈2 942), пресеты `minimum|admin|planner|developer`.

## Проверка
- Тесты до/после: `scripts/memory.test.mjs` 10/10, `infra/dsh-memory-local/test/` 6/6, `infra/spiral-home/test/presets.test.mjs` 6/6, `scripts/portal-sync.test.mjs` 19/19; приёмка 8 вопросов 12.12 — 6/8 (порог 6/8).
- Индекс `memory.mjs` на /workspace: 853 файла, 14 695 фрагментов, 24,1 МБ; сборка 11,3 с / инкремент 0,7 с / запрос 0,1 с.
- Живой профиль (host): бэкап 600, `--check` актуален; плагин `application: applied`.

## Откат
- Пресеты: на хосте `sudo -n docker exec -w /workspace dsh node scripts/dsh-profile-presets.mjs --rollback --bak /root/.dsh/profiles/web/cordis.patch.yml.bak-presets-2026-12-16T19-48-41`, затем рестарт DSH.
- Плагин: `plugin_manager remove_bundle @stratum/memory-local` (или снять симлинк и строки `memory-local` из пресетов), рестарт DSH.
- Портал: предыдущая версия 1.43.3 (тег `portal-v1.43.3`), выкладка `deploy-tgbridge.sh --portal-only` с VERSION 1.43.3; бэкап `/opt/stacks/portal/html.bak-20261216-195247`.
