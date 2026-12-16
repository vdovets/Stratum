---
topic: Память Spiral 2 — вернуть Hit@1 ≥ 8/12 на живом индексе
branch: —
worktree: —
pr: —
status: handoff
date: 2026-12-16
guards: не требовались (handoff-файл)
приёмка: 3 вопроса — inbox/acceptance/2026-12-16-memory-spiral-2.md
долгов заведено: 1 / в очередь: 4
---
# Handoff: прочитай файл и продолжай
## Цель и контракт
Цель: память Spiral — вернуть Hit@1 ≥ 8/12 на живом индексе, не меняя 12 smoke-вопросов. Контракт: публичная память — `docs/` + `.cache/memory-index.json`; индекс производный; секреты/профиль не индексировать; прод и чужие заявки не трогать.
## Факты (16.12, 21:10 МСК)
- Модуль влит: PR #809/#829/#830/#832/#833; приёмка 5/5 — `inbox/acceptance/2026-12-14-memory-module.md`.
- Индекс пересобран 16.12 04:12: 632 файла / 3388 фрагментов, `bge-m3`; сейчас отстал: нет 90, устарело 37, лишних 1.
- `node scripts/memory-quality.mjs` 16.12 на этом индексе: Hit@1 **6/12**, Hit@5 12/12, MRR 0.694, ~2216 токенов; промахи: `docs/recovery.md` (rank 4), `docs/telegram-bridge.md` (rank 4). В `journal/memory-runs.json` 3 старых прогона (последний 14.12), `state.memory` старый.
- Kuma-монитор 31 «Свежесть памяти» был UP 14.12; таймер на хосте active; `status 31` сейчас просит TOTP — проверить через `scripts/ask-secret.sh kuma-totp`/UI, не считать поломкой.
## Задачи
1. Сначала `memory-search --check`; пересобрать индекс (ночной таймер 04:20 или `--build`), затем `node scripts/memory-quality.mjs --write --update-doc --update-state`; обновить `state.json`, `docs/memory-quality.md`, портал (если не занят), карточку и историю.
2. Разобрать промахи `recovery.md`/`telegram-bridge.md` после роста корпуса; чинить в `memory-search` только согласовав с соседом (держит `scripts/memory-search.mjs`, `scripts/memory.mjs`, `docs/memory-contracts.md`); тесты `memory-search.test.mjs`, `memory-quality.test.mjs`, `freshness.test.mjs`; 12 вопросов не менять.
3. Перемерить набор B (`--set expanded`) после rebuild и записать отдельную линию в `memory-runs-expanded.json`/`state.memory_expanded`; порог smoke ≥8/12 и ≥10/12 на B — в приёмке.
4. Долги: `portal-sync` не видит `scripts/memory-*.mjs`; MCP-спайк/тонкий плагин; выкладка страницы памяти (версия/«да»/история). ADR 0025/маячки/Аватар — у владельца и соседней сессии, не начинать.
## Соседи — не трогать
- `session-7b053dcd` — «память Spiral: границы и пилот маячков»: ADR 0025, `docs/spiral/beacons.md`, `docs/prompts/avatar-1.md`, `docs/prompts/index.md`, `docs/sessions/2026-12-16-spiral-memory.md`; ждёт решений владельца.
- `session-575ae974` — «пресеты/лёгкая память/локальный поиск»: `scripts/dsh-profile-presets.*`, `infra/spiral-home/presets/`, `scripts/memory.mjs`, `scripts/memory-search.mjs`, `docs/dsh-plugins.md`, `docs/memory-contracts.md`; PR #937 (пресеты); не дублировать лёгкую память.
- `session-d7d7a719` — «софт-читалки»: `AGENTS.md`, `docs/no-ai-first.md`, `docs/admin-scripts.md`, `docs/tools/registry.json`, `docs/portal/`, `docs/sessions/active.md`, `docs/knowledge-map.md`, `inbox/duty/ledger.md`, `docs/recon/`; `active.md`/`knowledge-map` — только после согласования.
- `session-ad0e4455` — VPN/Xray/XRDP, не пересекается.
## Сомнения
- Владелец ещё не решил по ADR 0025 и пилоту маячков; не начинать их без «да».
- Старые 8/12 сняты на индексе 451 файла; на живом индексе цифры могут отличаться.
## Проверки
- `node scripts/memory-quality.mjs` — факт в отчёте/state; `links-check`, `check-secrets`, `check-session-card --all`, `pr-ready`; карточка ≤40 строк.
## Публикация
нет
## Дифф
- Handoff-файл; изменения — в новой ветке `feat|docs/...`.
Простыми словами: следующий шаг — вернуть памяти 8/12 на выросшем индексе и закрыть хвосты, не заходя в темы соседей.
