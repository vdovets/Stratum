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
Цель: применить после мержа PR #937 (пресеты в живой профиль) и PR #940 (`scripts/memory.mjs`, `@stratum/memory-local`, пресеты, доки/портал). Контракт: после мержа — `--check/--apply`, рестарт по guard, замер, выкладка, журнал.
## Шаги после мержа (PR #937 и #940)
1. `git pull --ff-only`; `node scripts/dsh-profile-presets.mjs --check` → `--apply`: 4 пресета (minimum/admin/planner/developer), старая `preset-minimum` заменена без дубля, `tool-restrict` на месте.
2. Плагин: `scripts/dsh-install-plugins.sh` (бэкап → копия → diff → `--rollback`), затем `--apply` пресетов; рестарт DSH только в тихое окно: `node scripts/dsh-restart-guard.mjs` (fail-closed), затем `--apply`; вход и граф.
3. В новой сессии: `memory_search("куда идут бэкапы restic")`, `node scripts/token-report.mjs --schema` до/после (≈129 токенов схемы, сравнить с 10/≈2 942); проверить `agentPreset`.
4. Выложить портал (страницы plugins/memory) и записать `docs/history/2026-12-16-memory-local.md`.
## Открытые долги (inbox/duty/ledger.md)
- P2 memory-search «догон на лету»: индекс отстаёт до ночной сборки/ручного `--build`; `--query` даёт код 4, но не пересобирает (16.12 18:20 UTC: 134 расхождения, сборка шла).
- P2 таймер A/B: `infra/reglament/token-tweaks-ab-remind.{service,timer}` в main, на хост не установлен; нужен скрипт установки с бэкапом/откатом, «да» владельца и синхронизация /workspace.
- P2 мост ноутбука: обновить `bridge.bat` из main, `-InstallTask` → `-Status` → `-All`; probe с сервера отвечает (laptop-proxy:8412, 4 инструмента), `sensor_usage` по таймауту не ответил.
- P3 каталог: индекс 24 МБ вместо ~10 МБ; приёмка 6/8 на границе. Старые PR: 23 устаревших закрыты 16.12; #840/#839 и старые код-PR — решение владельца.
## Проверки
- `node --test scripts/dsh-profile-presets.test.mjs` — 8/8; `scripts/memory.test.mjs` — 10/10; `infra/dsh-memory-local/test/` — 6/6; `presets.test.mjs` — 6/6; `--accept` — 6/8; entity-registry/inventory/portal-sync/links/pr-ready — зелёные.
## Публикация
нет
## Дифф
PR #937 (https://github.com/vdovets/Stratum/pull/937) и PR #940 (https://github.com/vdovets/Stratum/pull/940) ждут мержа владельца; карточки docs/sessions/2026-12-16-dsh-profile-presets.md, docs/sessions/2026-12-16-memory-lexical.md; docs/memory-local.md.
## Сомнения
Файлы docs/portal/, docs/recon/, AGENTS.md, knowledge-map.md, active.md правились при живой заявке соседней сессии d7d7a719; ветки перебазированы, конфликты сняты; при новых правках — rebase-union/координация.
Простыми словами: код и тесты готовы и ждут мержа; после мержа — применить скриптами, перезапустить DSH в тихое окно и записать журнал.
