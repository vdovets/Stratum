---
topic: Плагин стражей на математике
branch: feat/guard-plugin-1216
worktree: .worktrees/guard-plugin-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 3, навигатор 1, методист 1
---
# Сессия 2026-12-16 — плагин @stratum/spiral-guards
## Цель и контракт
Цель: отдельный плагин-обёртка стражей (факты `guard-facts` по HTTP, без модели) в пакете `infra/dsh-spiral-guards`.
Контракт: пакет+тесты 2/2, маршрут с валидацией, 0 токенов модели, портал/реестр/матрица обновлены; установка — после синхронизации /workspace.
## План
1. Контекст, ветка, заявка — done
2. Пакет `infra/dsh-spiral-guards` + тесты — done
3. Документы, портал 1.42.1, PL-33 — done
4. Проверки, стражи, PR — in progress
5. Портал: страница плагинов и portal-sync — done
## Сделано
- `index.js`: `GET /api/stratum-spiral-guards/facts` → `scripts/guard-facts.mjs --json`; валидация `card`/`session`.
- `package.json`, `cordis.patch.yml`, `README`, `CHANGELOG`, `icon.svg`, тесты 2/2.
- `docs/portal/plugins.md`, `catalog.json`, `build.py` 1.42.1, `CHANGELOG.md`; PL-33 в `registry.md`/`matrix.md`.
- `docs/guard-scripts.md`, `docs/history/2026-12-16-spiral-guards-plugin.md`; CI-шаг тестов.
## Проверки
- `node --test infra/dsh-spiral-guards/test/*.test.mjs` — 2/2; `node scripts/catalog-check.mjs --quiet`; `links-check`; `inventory`; `portal-sync` — перед PR.
## Открыто
- Установка плагина и рестарт DSH — после синхронизации /workspace; долг в ledger.
- Приёмка: /workspace/inbox/acceptance/2026-12-16-guard-plugin.md.
- долгов заведено: 1 / в очередь: 1 (P2: установка плагина и рестарт после синхронизации /workspace; бюджет витка — 0021).
## Сомнения
- Плагин транспортный: при переносе нужен `scripts/guard-facts.mjs` в корне проекта.
## Публикация
нет
## Дифф
- `infra/dsh-spiral-guards/`, `docs/portal/*`, `docs/recon/*`, `docs/guard-scripts.md`, `docs/history/*`, `.github/workflows/plugins-ci.yml`.
Простыми словами: стражи на математике теперь доступны отдельным плагином: один HTTP-запрос отдаёт готовые факты без вызова ИИ и без токенов модели.
