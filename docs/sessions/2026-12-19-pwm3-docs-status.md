---
topic: "pwm3: статусы в доках и долги 3–6 (PR #1083 + фикс)"
branch: docs/pwm3-status-fix-1
branches: [docs/pwm3-status-1, docs/pwm3-status-fix-1]
worktree: .worktrees/pwm3-docs-1
pr: "#1083"
date: 2026-12-19
last-touched: 2026-12-19
status: влито
state: archived
session: session-e8a742e2-cb2a-47b4-9489-2003f9fcd06a
guards: логик 7, навигатор 8, методист 5
приёмка: 0 вопросов — долг из промта следующей сессии 18.12
долгов заведено: 0 / в очередь: 1
---
# Сессия 2026-12-19 — pwm3: статусы в доках и долги 3–6
## Цель и контракт
Убрать ложные статусы pwm2/«ждёт да» из docs со ссылками на факты (историю не переписывать), оформить долги 3–6; прод и выкладка портала — только после «да».
## План
1. Найти устаревшие статусы; поправить stack-audit, npm-dynamic-dns, image-history, portal/plugins — done (PR #1083 влит `38f9621e`)
3. Проверки, карточка, PR #1083 — done; исправления фактов после стражей — в ветке `docs/pwm3-status-fix-1`
4. Итог сессии: ИИ/математика — сверка скриптами
5. Портал: portal-sync, admin-scripts-catalog, карты — done
## Сделано
- `docs/stack-audit.md`, `docs/history/2026-12-18-npm-dynamic-dns.md`, `docs/history/2026-12-17-*image.md` — «Обновлено 18.12»: pwm3 применён 16:10:22Z (рестарт 16:10:37Z), см. `docs/history/2026-12-18-prod-actions.md` и PR https://github.com/vdovets/Stratum/pull/1065; `docs/portal/plugins.md` — Spiral UI 0.9.3 в live после рестарта 16:54:44Z и маркер в разделе «Runtime-барьер».
- `docs/admin-scripts.md` — подъём/откат pwm3: export (`<dir>/compose.yml`) → deploy → проверка; откат на pwm2 — бэкап `inbox/backups/20261218T154253Z-dsh-pwm3/compose.yml` + guard-рестарт.
- `docs/network-dns.md` — изолированная проверка resolve + план e2e смены IP (пересоздание стека; `docker restart` IP не меняет).
## Проверки
- `admin-scripts-catalog --check` (51), `links-check` (1051), `portal-sync --check`, `check-session-card`, `sessions-index --check`, `inventory --check` — зелёные.
## Сомнения
- Нет: факты сверены с `docs/history/2026-12-18-prod-actions.md`; замечания Логика/Навигатора исправлены.
## Публикация
38f9621e
## Дифф
- `docs/stack-audit.md`, `docs/network-dns.md`, `docs/admin-scripts.md`, `docs/history/2026-12-18-npm-dynamic-dns.md`, `docs/history/2026-12-17-*image.md`, `docs/portal/plugins.md`/`tools.md`, карточка, снимки.
## Долги
- решён: портал 1.47.2 выложен 18.12 по «да» владельца — `docs/history/2026-12-19-portal-1472.md`
- решён: долги 3–6 — `docs/admin-scripts.md`, `docs/network-dns.md`, `docs/stack-audit.md`, ledger (2026-12-19)
Простыми словами: статусы pwm3 в доках исправлены, процедуры подъёма/отката и e2e описаны; правки фактов после стражей в отдельном PR.
Без ИИ: поиск строк, сверка времени и команд, пересборка карт — скриптами; ИИ только суждение.
