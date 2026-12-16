---
topic: ИИ-твики галками, статья «мини-ИИ часть 2», handoff
branch: feat/local-ai-tweaks-1216
worktree: .worktrees/local-ai-tweaks-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 7, навигатор 6, методист 4
---
# Сессия 2026-12-16 — ИИ-разгрузка
## Цель и контракт
Цель: вкладка ИИ-твиков с галками, статья в копилку, второе мнение в долги, handoff-промт; готово — проверки/PR/живой отчёт.
Контракт: галки реально управляют задачами (handoff, долги, факты, explain, отчёт), таймаут/фолбэк, переносимые пакеты, откат с бэкапом.
## План
1. Факты, ветка, заявка — done
2. token-tweaks 0.2.0: вкладка ИИ + ai.mjs + /ai/run + CLI + тесты — done
3. session-handoff 0.2.0 и A/B читают галки — done
4. Статья №96, 2-е мнение в ledger, портал 1.42.6 — done
5. Проверки, стражи, PR — done (PR открывается); live-установка и галки — после мержа
6. Портал: 1.42.6 выложить и handoff-промт новой сессии
## Сделано
- token-tweaks 0.2.0: вкладка «ИИ-разгрузка», галки master/handoff/debts/facts/explain/report; `ai.mjs` с таймаутом 12 с и фолбэком; `/api/stratum-token-tweaks/ai/run`; `scripts/local-ai-tasks.mjs`.
- session-handoff 0.2.0: `makeHandoff` асинхронный, галка `localAiHandoff`, таймаут 8 с, фолбэк; A/B читает `localAiExplain`.
- journal/topics-backlog.md: тема №96; ledger: долг второго мнения.
- Тесты: 32/32 (7 пакетов) (token-tweaks, handoff, A/B, local-ai, local-ai-tasks); CI/gate обновлены.
## Проверки
- `node --test` семи пакетов — 32/32; `infra/dsh-*` — 238 pass; полный `node scripts/one-gate.mjs` — 10/10 ok; local-ai-tasks — 3/3.
## Открыто
- live-установка 0.2.0 и переключение галок; A/B ≥10 длинных сессий; синхронизация /workspace и spiral-guards; snapshot docs/agents-global.md.
- Приёмка: /workspace/inbox/acceptance/2026-12-16-local-ai-tweaks.md.
- долгов заведено: 3 / в очередь: 3 (live-установка/рестарт+handoff-промт; A/B-набор; второе мнение).
## Сомнения
- Локальная ИИ медленная (CPU): таймаут 8–12 с; галки по умолчанию выключены, включаются после live-проверки.
- Хук/маршруты меняются в новой сессии; handoff-файл — короткий.
## Публикация
нет
## Дифф
- `infra/dsh-token-tweaks/`, `infra/dsh-session-handoff/`, `scripts/local-ai-tasks.mjs`, `scripts/token-tweaks-ab.mjs`, journal/topics, docs/portal/registry/CI.
Простыми словами: ИИ-задачи теперь собираются в отдельную вкладку с галками, каждая с таймаутом и запасным детерминированным вариантом; статья и второе мнение записаны.
