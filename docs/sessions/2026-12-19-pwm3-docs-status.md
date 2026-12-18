---
topic: "pwm3: ложные статусы в доках (долг 4)"
branch: docs/pwm3-status-1
worktree: .worktrees/pwm3-docs-1
pr: —
date: 2026-12-19
last-touched: 2026-12-19
status: в работе
state: active
session: session-e8a742e2-cb2a-47b4-9489-2003f9fcd06a
guards: pending
приёмка: 0 вопросов — долг из промта следующей сессии 18.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-19 — pwm3: статусы в доках
## Цель и контракт
Убрать ложные статусы pwm2/«ждёт да» из docs: добавить «Обновлено 18.12» со ссылкой на docs/history/2026-12-18-prod-actions.md и PR #1065, историю не переписывать; проверить строку Spiral UI в docs/portal/plugins.md.
## План
1. Найти устаревшие статусы — done
2. Поправить stack-audit, npm-dynamic-dns, vision-guard-image, portal/plugins — done
3. Проверки, карточка, PR — pending
4. Итог сессии: ИИ/математика — сверка скриптами
5. Портал: portal-sync, карты, knowledge-map — pending
## Сделано
- `docs/stack-audit.md`, `docs/history/2026-12-18-npm-dynamic-dns.md`, `docs/history/2026-12-17-vision-guard-image.md` — пометки «Обновлено 18.12» + ссылки; историчность сохранена.
- `docs/portal/plugins.md` — строка `@stratum/spiral-home`: 0.9.3 в main и в live после рестарта 16:54:44Z.
- Долг 3: `docs/admin-scripts.md` — процедура «Образ dsh (pwm3): подъём/откат» (export → deploy → проверка → откат, guard-рестарт).
- Долг 5: `docs/network-dns.md` — явная запись об изолированной проверке resolve и безопасный план полного e2e смены IP.
## Проверки
- `node scripts/links-check.mjs`, `node scripts/portal-sync.mjs --check`, `check-session-card` — см. лог.
## Сомнения
- Нет: факты из docs/history/2026-12-18-prod-actions.md и 2026-12-18-spiral-093-portal-1471.md; прод не трогали.
## Публикация
нет
## Дифф
- `docs/stack-audit.md`, `docs/network-dns.md`, `docs/admin-scripts.md`, два history-дока, `docs/portal/plugins.md`/`tools.md`, карточка.
## Долги
- нет — проверено: сессия 2026-12-19, статусы сверены с docs/history/2026-12-18-prod-actions.md
Простыми словами: в документах больше не написано, что pwm3 не применён — статусы исправлены со ссылкой на факты.
Без ИИ: поиск строк, проверки и пересборка карт — скриптами; ИИ только суждение.
