---
topic: Пресеты и memory-local в живом профиле (после мержа)
branch: docs/memory-live-1216
worktree: .worktrees/memory-live-1216
pr: —
status: active
date: 2026-12-16
guards: не требовались (выкладка/документы)
приёмка: 0 вопросов, до/после — не требуется
долгов заведено: 2 / в очередь: 0
---
# Пресеты и memory-local в живом профиле
## Цель и контракт
Цель: применить влитые PR #937/#940 к живому профилю (пресеты + плагин `@stratum/memory-local`), перезапустить DSH в тихое окно, выложить портал и записать журнал; готово — факты в docs, рестарт/выкладка выполнены или отказ guard записан.
## План
1. Проверить живой профиль: `dsh-profile-presets.mjs --apply` на хосте через `docker exec` (бэкап `cordis.patch.yml.bak-presets-2026-12-16T19-48-41`, 600) — **сделано**, `--check` актуален.
2. Плагин: `plugin_manager install_bundle link:/workspace/infra/dsh-memory-local` — **сделано**, `application: applied`, симлинк в профиле.
3. Рестарт DSH: `dsh-restart-guard.mjs` отказал (идут ходы 5 чужих сессий + своя) — ждёт тихое окно, записать долгом.
4. Портал: VERSION 1.43.4 + CHANGELOG; выкладка `deploy-tgbridge.sh --portal-only` после мержа; журнал `docs/history/2026-12-16-memory-local.md` после выкладки.
## Проверки
- `dsh-profile-presets.mjs --check` на хосте: «актуально: профиль совпадает с пресетами»; бэкап 600.
- `memory.test.mjs` 10/10, `memory-local.test.mjs` 6/6, `presets.test.mjs` 6/6, `portal-sync.test.mjs` 19/19 (ранее в ветке #940), `check-session-card`, `portal-sync --check`, `links-check`, `pr-ready` — зелёные.
- Рестарт: guard отказ (5 чужих сессий с ходом); повтор после тишины.
## Дифф
`docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/dsh-plugins.md`, `docs/sessions/2026-12-16-memory-presets-handoff.md`, эта карточка; generated: `docs/portal/releases.json`, `docs/knowledge-map.md`, `docs/recon/inventory*.json`, `docs/sessions/active.md`.
## Публикация
нет
## Сомнения
Живой профиль: прямой write из контейнера запрещён песочницей (EACCES) — операции идут через хост `ssh → sudo docker exec`; `plugin_manager` применил плагин сразу (`application: applied`), но патчи пресетов требуют рестарта DSH.
## Открыто
- Рестарт DSH `dsh-restart-guard.mjs --apply` в тихое окно; после — `memory_search` и `token-report --schema` в новой сессии, проверить `agentPreset`.
- Выкладка портала 1.43.4 (`deploy-tgbridge.sh --portal-only`) и журнал `docs/history/2026-12-16-memory-local.md`.
Простыми словами: пресеты и плагин уже в живом профиле, осталось перезапустить DSH без чужих ходов и выложить портал.
