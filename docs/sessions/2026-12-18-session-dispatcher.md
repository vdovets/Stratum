---
topic: Диспетчер сессий и автопилот 1 — очередь, долги, 20 сессий
session: session-8c231d0c-5b89-4c23-a042-51480b6267af
branch: feat/session-dispatcher-1
worktree: .worktrees/session-dispatcher-1
pr: —
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: логик 9, навигатор 5, методист 6 — P1: п.6 ждёт «да» владельца
---
# Сессия 2026-12-18 — диспетчер сессий и автопилот 1
## Цель и контракт
Цель: детерминированный диспетчер сессий (WIP, очередь, долги), гейт долгов в карточках и отчёт по 20 сессиям. Контракт: `session-dispatcher.mjs --inventory/--advice/--check/--run` работает; `--check` даёт код 1 при >2 открытых PR / >3 claim; карточка без `## Долги` или с открытым долгом не архивируется; отчёт и тесты зелёные.
## Сделано
- `scripts/session-dispatcher.mjs`: `--inventory` (таблица + JSON: карточка, ветка, PR, checks, review, claim, дата, статус, долги), `--advice` (разблокирующее → ready → старейший active → stale/parked, с объяснением), `--check` (PR>2 / claim>3 / вопросы>5; без сети — предупреждение), `--questions`/`--question-add`/`--question-answer` (`.cache/dispatcher/questions.json`, ≤5, TTL 3 дня, просрочка замораживает зависимые), триггеры (схема, контракты, зависимости, удаление, секреты), `--run` (одна единица → чистая `dsh headless`, при EACCES — dry-run в `.cache/dispatcher/run.jsonl`).
- `scripts/lib/session-debts.mjs`: исход каждого долга (решён/перенесён/отклонён/допущение), «нет» только с «проверено: кем/когда/чем», ссылки существуют, допущения не просрочены. `scripts/check-session-card.mjs` требует `state`, `last-touched`, `## Долги` для нового формата; `scripts/session-close.mjs` отказывает при открытом долге, неснятом claim, неубранных ветке/дереве.
- Ворота: `scripts/preflight.sh` вызывает `--check` (без сети — предупреждение, с `--network` — блок), `scripts/gh-pr.mjs` — блок при сети, обход `--allow-wip="причина"` в журнале обходов. `docs/sessions/_template.md` обновлён; отчёт `docs/reports/2026-12-18-session-inventory.md`.
## Проверки
- `node --test scripts/session-dispatcher.test.mjs` — 13/13; `scripts/check-session-card.test.mjs` — 15/15; `scripts/session-close.test.mjs` — 10/10; вместе с `sessions-index`/`gh-pr` — 70/70.
- `node scripts/session-dispatcher.mjs --inventory --offline` — 266 карточек (archived 99, active 143, ready 20, parked 4, ledger 116); `--check --offline` — 0 (предупреждение); `--check` с сетью — код 1: открытых PR 7 > 2; `--run --offline` — dry-run (EACCES headless); `--triggers`/`--audit-debts` — работают; `node scripts/one-gate.mjs` — 14/14; `scripts-catalog --check` и `maps-sync --check` — ок.
- Портал: `node scripts/portal-sync.mjs --check` — «страницы обновлены: карта знаний»; `maps-sync --check` — 4/4 ok; `--audit-debts` — 1/1.
## Сомнения
- Пять ready-карточек без PR и 165 карточек без `## Долги` требуют суждения владельца; массово не менял, чтобы не писать формальное «нет».
- приёмка: 0 вопросов, написаны до кода
## Публикация
нет
## Дифф
- `scripts/session-dispatcher.mjs`, `scripts/session-dispatcher.test.mjs`, `scripts/lib/session-debts.mjs`, `scripts/check-session-card.mjs` (+test), `scripts/session-close.mjs` (+test), `scripts/preflight.sh`, `scripts/gh-pr.mjs`, `docs/sessions/_template.md`, `docs/sessions/2026-12-18-session-dispatcher.md`, `docs/sessions/active.md`, `docs/reports/2026-12-18-session-inventory.md`, `docs/knowledge-map.md`, `docs/scripts/registry.json`, `docs/scripts/switches.json`, `docs/recon/inventory.json`, `docs/recon/inventory-report.md`.
## Открыто
- 13 влитых ready-карточек; 5 ready без PR; открытых PR 7 (4 зелёных, 2 красных, 1 без проверок); 165 карточек без `## Долги`; 35 деревьев. После мержа: убрать ветку и дерево (оставлены до мержа — причина: сессия ещё идёт).
- долгов заведено: 0 / 0
## Долги
- нет — проверено: диспетчер, 2026-12-18, отчёт docs/reports/2026-12-18-session-inventory.md
Простыми словами: появился скрипт-диспетчер (0 токенов ИИ), который считает очередь, WIP и долги, а карточка без раздела «Долги» с исходом больше не уходит в архив; 20 «ready» сессий измерены, отчёт — в docs/reports.
