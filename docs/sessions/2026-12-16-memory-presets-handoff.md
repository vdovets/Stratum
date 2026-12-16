---
topic: Handoff — память, пресеты и memory_search после мержа
branch: —
worktree: —
pr: —
status: handoff
date: 2026-12-16
guards: не требовались (handoff-файл)
приёмка: 0 вопросов, до/после — не требуется
долгов заведено: 2 / в очередь: 0
---
# Handoff: прочитай файл и продолжай
## Цель и контракт
Цель: довести пресеты и `@stratum/memory-local` до рабочего живого DSH. Контракт: рестарт в тихое окно, проверка `memory_search`/`token-report --schema`, портал 1.43.4 и `docs/history/2026-12-16-memory-local.md`.
## Сделано 16.12
- PR #937 (https://github.com/vdovets/Stratum/pull/937) влит squash ecb955af; пресеты в живом профиле применены на хосте через `ssh agent@82.23.177.216 -p 2222 'sudo -n docker exec -w /workspace dsh ...'`, бэкап `cordis.patch.yml.bak-presets-2026-12-16T19-48-41` (600), `--check` — актуален.
- PR #940 (https://github.com/vdovets/Stratum/pull/940) влит squash 815e1f0c; плагин `@stratum/memory-local` 0.1.0 установлен `plugin_manager install_bundle link:/workspace/infra/dsh-memory-local` (`application: applied`), симлинк в профиле.
- Портал 1.43.4 выложен 16.12 19:52 UTC (`deploy-tgbridge.sh --portal-only`): 148 файлов, тег `portal-v1.43.4`, бэкап `/opt/stacks/portal/html.bak-20261216-195247`; страницы plugins/memory живые (portal-live-check 3×401 — норма).
- Журнал: `docs/history/2026-12-16-memory-local.md` (этот PR). Прямой write в `/root/.dsh` из контейнера запрещён песочницей — только хост `ssh → sudo docker exec`.
## Осталось
1. Рестарт DSH в тихое окно: `node scripts/dsh-restart-guard.mjs` (fail-closed; 16.12 19:54 UTC отказ — идут ходы 5 чужих сессий + своя) → `--apply` из отдельной сессии/после тишины; вход и граф.
2. В новой сессии: `memory_search("куда идут бэкапы restic")`, `node scripts/token-report.mjs --schema` (сравнить с 10/≈2 942; схема memory_search ≈129 токенов), проверить `agentPreset: minimum|admin|planner|developer`; при провале — откат из журнала.
## Долги (inbox/duty/ledger.md)
- P2 memory-search «догон на лету»: индекс отстаёт до ночной сборки/ручного `--build` (16.12 18:20 UTC: 134 расхождения, сборка шла).
- P3 каталог: индекс 24 МБ вместо ~10 МБ; приёмка 6/8 на границе.
- Старые PR: 23 устаревших закрыты 16.12 (проверено: 23 closed, 0 merged, 0 open); остались #840/#839 и код-PR #541/#395 — решение владельца.
## Проверки
- `dsh-profile-presets.mjs --check` на хосте — актуально; тесты memory 10/10, плагин 6/6, пресеты 6/6, portal-sync 19/19; `portal-sync --check`, `links-check`, `pr-ready`, `check-session-card` — зелёные.
## Публикация
нет
## Дифф
PR #937 (https://github.com/vdovets/Stratum/pull/937), PR #940 (https://github.com/vdovets/Stratum/pull/940), PR #948 (https://github.com/vdovets/Stratum/pull/948); карточки `docs/sessions/2026-12-16-dsh-profile-presets.md`, `docs/sessions/2026-12-16-memory-lexical.md`, `docs/sessions/2026-12-16-memory-live.md`; `docs/memory-local.md`; `docs/history/2026-12-16-memory-local.md`; `docs/portal/plugins.md`, `docs/portal/memory.md`.
## Сомнения
Песочница контейнера не даёт писать в `/root/.dsh` — только хост-мост; профиль правился скриптом и `plugin_manager`, откат — бэкап + `--rollback`/`remove_bundle`. Рестарт DSH невозможен из сессии с работой и при чужих активных ходах.
Простыми словами: пресеты и плагин уже в живом профиле, портал 1.43.4 выложен, журнал записан; остался только рестарт DSH в тихое окно и проверка в новой сессии.
