---
topic: "Уборка долгов: школа в расписание, напоминание A/B, inventory"
branch: chore/debts-cleanup-1216
worktree: .worktrees/spiral-ui-tabs-1
pr: "#920"
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 2, методист 1
---
# Сессия 2026-12-16 — уборка долгов и расписание школы

## Цель и контракт
Цель: снять свои/чужие долги без соседних сессий и оставить полный файл долгов.
Контракт: школа — расписание, не долг; A/B — напоминание скриптом; inventory зелёный; PR #920.

## Проверки
- `node --test scripts/inventory.test.mjs scripts/token-tweaks-ab-remind.test.mjs` — 6/6.
- `portal-sync`, `inventory --check`, `links-check`, `check-secrets` — чисто.
- Осталось: merge PR, установить таймер после «да», обновить plan.json и старые долги.

## Сомнения
- Таймер `token-tweaks-ab-remind.timer` не установлен — нужна синхронизация и «да».
- Часть старых таймеров/журнала может быть закрыта соседними сессиями — проверять фактом.
- долгов заведено: 1 / в очередь: 1 (таймер A/B не установлен).

## Публикация
8d168268

## Дифф
- docs/school-schedule.md, docs/school.md, docs/backlog.md — школа в расписание (не долг).
- scripts/token-tweaks-ab-remind.mjs + тест; infra/reglament/*-remind.{service,timer}; docs/tasks/*.
- scripts/inventory.mjs — исключения ignored runtime; docs/recon/*, docs/portal/*, docs/sessions/active.md.
- приёмка: 2 вопроса (школа не долг; напоминание без ИИ) — проверены тестами.
Простыми словами: расписание школы и скрипт напоминания готовы; PR #920 на проверке.
