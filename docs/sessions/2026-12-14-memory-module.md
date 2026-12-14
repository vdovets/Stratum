---
topic: Память Spiral — модуль: P2
branch: feat/memory-p2-1
worktree: .worktrees/memory-p2-1
session: session-ad6636ab-7843-438a-aad7-67e1f186ef68
date: 2026-12-14
guards: логик 4, навигатор 5, методист 5
branches: [feat/memory-p1-1]
prs: [809]
pr: —
status: в работе
---
## Цель и контракт
Цель: память Spiral — модуль; P2.1 свежесть индекса в Kuma (`builtAt` старше 36 ч → down), P2.2 недельный `memory-quality` с динамикой Hit@1/токенов в `docs/spiral/state.json`. P1 влит: #809 (squash `4a7ca2f`). Не трогаем прод и индекс в git; установка Kuma/таймера — после 2FA/доступа к хосту.
## План
1) Kuma «Свежесть памяти» (скрипт, юнит/таймер, установщик, 8 тестов, доки) — done; 2) `--update-state` + Виток/state/prompt + 4 теста, 2-й прогон — done; 3) проверки/PR/стражи — в работе; 4) P2.3 покрытие и P2.4 кэш чанка — следующий PR; 5) портал: memory/kuma обновлены — done.
## Сделано
- `infra/memory-search/memory-freshness.sh`: `builtAt` по UTC, >36 ч → `down age-Nh`, свежий → `up`, нет индекса → `down no-index`, битый JSON → `down parse-error`; `.service`/`.timer` (часовой), `scripts/install-memory-freshness.sh`, `freshness.test.mjs` (8 тестов, без сети).
- `scripts/memory-quality.mjs`: `--update-state` пишет раздел `memory` (baseline/latest/delta/runs) в `docs/spiral/state.json`; `memory-quality.test.mjs` (4 теста); 2-й прогон 4/12, 10/12, MRR 0.493, 2317 токенов, state/runs/portal обновлены.
- `docs/kuma-monitor.md`, `memory-search.md`, `memory-quality.md`, `docs/portal/memory.md`, `infra/memory-search/README.md`, `docs/spiral/prompt.md` (шаг 6), registry TM-10 + matrix, CI-тесты памяти.
## Проверки
- `node --test scripts/memory-quality.test.mjs infra/memory-search/freshness.test.mjs` — 12/12.
- `node scripts/memory-quality.mjs --write --update-doc --update-state` — код 0; предупреждение об отставшем индексе (78 нет / 71 устарело).
- `links-check`, `knowledge-map --check`, `pr-ready`, `portal-sync --check` — прогнать до PR (в отчёте).
## Открыто
- Приёмка: Q1 — done; Q2 — частично (топ-3 — P3); Q3 — 2 прогона есть, Hit@1 4/12 → P3; Q4 — правило в AGENTS, проверка после мержа; Q5 — файлы готовы, монитор/таймер ждут 2FA/доступа к хосту.
- P2.3 покрытие, P2.4 кэш чанка, P3 качество (30+3), MCP-спайк; выкладка портала — после мержа, версия >1.38.2.
- `docs/backlog.md` занят соседней сессией — строку о долгах обновить после освобождения.
- долгов заведено: 4 / в очередь: 0.
## Сомнения
- 12 вопросов — шумная метрика; расширенный набор 30–50 и новая база — P3.
- приёмка: 5 вопросов, до/после — `inbox/acceptance/2026-12-14-memory-module.md`.
## Публикация
нет
## Дифф
- `infra/memory-search/*freshness*`, `infra/memory-search/README.md`, `scripts/install-memory-freshness.sh`, `scripts/memory-quality*`, `docs/kuma-monitor.md`, `docs/memory-*`, `docs/portal/memory.md`, `docs/spiral/*`, `docs/recon/*`, `journal/memory-runs.json`, `.github/workflows/plugins-ci.yml`, карточка.
Простыми словами: теперь видно, если индекс памяти устарел, а недельный замер сам считает динамику Hit@1 и токенов.
