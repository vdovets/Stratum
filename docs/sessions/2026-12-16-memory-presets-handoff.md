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
Цель: довести пресеты и `@stratum/memory-local` до рабочего живого DSH, выложить портал и записать журнал. Контракт: рестарт в тихое окно, проверка `memory_search`/`token-report --schema`, портал 1.43.4 и `docs/history/2026-12-16-memory-local.md`.
## Сделано 16.12
- PR #937 (https://github.com/vdovets/Stratum/pull/937) влит squash `ecb955af`; пресеты в живом профиле: `node scripts/dsh-profile-presets.mjs --apply` на хосте через `ssh agent@82.23.177.216 -p 2222 'sudo -n docker exec -w /workspace dsh ...'`, бэкап `cordis.patch.yml.bak-presets-2026-12-16T19-48-41` (600), `--check` — актуален.
- PR #940 (https://github.com/vdovets/Stratum/pull/940) влит squash `815e1f0c`; плагин `@stratum/memory-local` 0.1.0 установлен `plugin_manager install_bundle link:/workspace/infra/dsh-memory-local` (`application: applied`), симлинк в профиле.
- Прямой write в `/root/.dsh` из контейнера запрещён песочницей (EACCES) — админ-операции профиля идут через хост `ssh → sudo docker exec`.
## Осталось
1. Рестарт DSH в тихое окно: `node scripts/dsh-restart-guard.mjs` (fail-closed; 16.12 19:50 UTC отказ — идут ходы 5 чужих сессий) → `--apply`; вход и граф.
2. В новой сессии: `memory_search("куда идут бэкапы restic")`, `node scripts/token-report.mjs --schema` (сравнить с 10/≈2 942; схема memory_search ≈129 токенов), проверить `agentPreset: minimum|admin|planner|developer`.
3. Выложить портал 1.43.4: после мержа `bash scripts/deploy-tgbridge.sh --portal-only` (страницы plugins/memory), проверить `portal-live-check.mjs`, тег `portal-v1.43.4` ставит скрипт.
4. Записать `docs/history/2026-12-16-memory-local.md` (что, где видно, как проверить/откатить; выкладка портала, рестарт, замер).
## Долги (inbox/duty/ledger.md)
- P2 memory-search «догон на лету»: индекс отстаёт до ночной сборки/ручного `--build` (16.12 18:20 UTC: 134 расхождения, сборка шла).
- P3 каталог: индекс 24 МБ вместо ~10 МБ; приёмка 6/8 на границе.
- Старые PR: 23 устаревших закрыты 16.12 (проверено: 23 closed, 0 merged, 0 open); остались #840/#839 и код-PR #541/#395 — решение владельца.
## Проверки
- `dsh-profile-presets.mjs --check` на хосте — актуально; тесты memory 10/10, плагин 6/6, пресеты 6/6, portal-sync 19/19; `portal-sync --check`, `links-check`, `pr-ready`, `check-session-card` — зелёные.
## Публикация
нет
## Дифф
PR #937 (https://github.com/vdovets/Stratum/pull/937), PR #940 (https://github.com/vdovets/Stratum/pull/940); карточки `docs/sessions/2026-12-16-dsh-profile-presets.md`, `docs/sessions/2026-12-16-memory-lexical.md`, `docs/sessions/2026-12-16-memory-live.md`; `docs/memory-local.md`; `docs/portal/plugins.md`, `docs/portal/memory.md` (влиты в #940, живая выкладка — 1.43.4).
## Сомнения
Песочница контейнера не даёт писать в `/root/.dsh` — только хост-мост; профиль правился скриптом и `plugin_manager`, откат — бэкап + `--rollback`/`remove_bundle`.
Простыми словами: пресеты и плагин уже в живом профиле; нужен рестарт DSH в тихое окно и выкладка портала, потом журнал.
