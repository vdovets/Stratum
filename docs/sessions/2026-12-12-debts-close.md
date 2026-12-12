---
topic: Закрытие долгов аналитики: реестр, карта, пагинация, свежесть
branch: docs/close-debts-32
worktree: .worktrees/close-debts-32
pr: —
status: в работе
date: 2026-12-12
guards: логик 2, навигатор 2, методист 1
---
# Сессия 2026-12-12 — четыре долга закрыты кодом
## Цель и контракт
Цель: закрыть долги 1–4 из списка сессии, оставив только решение владельца.
Контракт: реестр, карта, пагинация, проверка свежести; PR влит.
## План
1. Реестр и карта — done. 2. Пагинация — done. 3. Свежесть в CI — done. 4. PR.
## Сделано
- `docs/recon/registry.md`, `matrix.md`: каталог получил `PR-54`.
- `docs/portal-map.md`: строки для `/catalog.html` и `/analytics.html`.
- `scripts/analytics.mjs`: PR и прогоны CI читаются до 500 записей (было 100), снимок пересчитан.
- `scripts/analytics-fresh.mjs` + 3 теста; в CI шаг только предупреждает, чтобы протухший
  снимок не блокировал чужие PR.
## Проверки
- `prs.sample` и `ci.sample` = 500 после пагинации.
- `node scripts/analytics-fresh.mjs` — «снимок аналитики свежий».
- `node --test scripts/analytics-fresh.test.mjs` — 3/3; yaml валиден.
приёмка: 1 вопрос («закрой долги 1–4»), до: открыты, после: закрыты кодом
## Открыто
- Старые карточки без скелета — решение владельца, не долг агента.
## Сомнения
- Порог 48 ч и `continue-on-error`: протухание видно по жёлтому шагу, но не останавливает вливания.
- Отдельно не покрыто: будущая дата и мусорный `--max-hours` проходят проверку (записано в бэклог).
## Публикация
38868a4
## Дифф
- `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/portal-map.md`, `docs/backlog.md`,
  `scripts/analytics.mjs`, `docs/portal/analytics.json`, `scripts/analytics-fresh.mjs`,
  `scripts/analytics-fresh.test.mjs`, `.github/workflows/plugins-ci.yml`, этот файл, `active.md`.
Простыми словами: у каталога появился номер в сверке, у двух страниц — строка в карте портала, числа считаются по большей истории, а протухший снимок теперь ловит CI.
