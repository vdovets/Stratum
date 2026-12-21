---
topic: Spiral UI E6.22: обёртки one-gate/agent-diet/spiral-guards/no-ai-window в Spiral UI
branch: chore/spiral-e622-close
worktree: .agents/worktrees/spiral-e622-wrappers
status: влито
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 5, навигатор 6, методист 5
приёмка: 0 вопросов
долгов заведено: 0 / в очередь: 0
---
# 2026-12-21 — Spiral UI E6.22: консольные проверки обёрток в одном плагине
## Цель и контракт
Свести 4 обёртки (one-gate, agent-diet, spiral-guards, no-ai-window) в Spiral UI 0.10.0:
маршруты + вкладка «Проверки» с тестами; live-профиль не трогать, удаление обёрток —
только после проверки и отдельного «да». DSH 0.3, расписание и чужие сессии не трогаем.
## План
1. Контекст: preflight, план E6.22, README/тесты обёрток — сделано.
2. Хост: checks.mjs + маршруты gate/diet/guards/noai — сделано, 81 тест зелёный.
3. Клиент: «Проверки» на новых маршрутах + диета/факты — сделано.
4. Документы: README/CHANGELOG/plan.json/plugins.md/dsh-plugins.md — сделано.
5. Проверки: skeleton-guard ок, plugin-versions ок, portal-sync ок, check-secrets чисто.
6. PR #1129 влит squash f7910800 — сессия закрыта.
7. Портал: страница plugins.md обновлена (0.10.0, маршруты), portal-sync зелёный.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` (81); тесты обёрток (15) не тронуты;
skeleton-guard; plugin-versions --live --check; pr-ready; portal-sync --check.
## Сомнения
Авто-хук красного окна остаётся в dsh-no-ai-window до удаления (дублировать нельзя); удаление обёрток из live-профиля меняет поведение DSH — без явного «да» не удалять. Следующий сеанс: удаление обёрток после «да» (с переносом авто-хука), затем E6.13 шаг 2.
## Публикация
f7910800
## Дифф
PR #1129 влит: https://github.com/vdovets/Stratum/pull/1129 (squash f7910800); ветку удаляет GitHub.
## Долги
- нет
проверено: план, git, тесты и portal-sync сверены агентом 2026-12-21; карточка — check-session-card; стражи: логик 5/навигатор 6/методист — ниже.
Простыми словами: четыре панели проверок сведены в одну вкладку Spiral UI с теми же ядрами и состоянием; живой DSH до «да» не трогается.
Без ИИ: маршруты и ядра перенесены редакторами и проверены тестами; модель выбирала только состав переноса.
