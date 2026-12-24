---
topic: Закрытие live-выкладки session-folders 0.1.1 и Диспетчерской 0.2.5
branch: docs/folders-dispatcher-close-84
worktree: .worktrees/folders-dispatcher-close-84
pr: #1252
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 3, навигатор 4, методист 2
приёмка: 0 вопросов — live 0.1.1/0.2.5: verify ok 10:01:58Z, v1 /plugins dispatcher 0.2.5, state folders 200; карточки/история/портал/ledger обновлены; кода в PR нет
долгов заведено: 0 / в очереди: 1
---
# Закрытие live-выкладки session-folders 0.1.1 и Диспетчерской 0.2.5 — 2026-12-24
## Цель и контракт
Зафиксировать live-выкладку session-folders 0.1.1 (PR #1248, `57f8098e`) и dispatcher 0.2.5 (PR #1250, `2278ca53`), закрыть карточки/долги; кода не менять, только документация и история.
## План
- [x] Проверить live: verify-stratum-live, версии плагинов, state/catalog.
- [x] Обновить историю, портал, dsh-plugins, карточки, ledger, sessions-index, inventory.
- [x] Портал: docs/portal/plugins.md обновлён в PR.
## Сделано
- Live 24.12: установка `dsh-install-plugins.sh 20261224-plugins-1300 dsh-session-folders dsh-spiral-dispatcher` (бэкап 0.1.0/0.2.4), рестарт DSH через guard-обёртку (guard ok try 1 10:01:01Z), verify ok (spiral 0.22.0, plugin 0.2.5, state 0.22.0, apiPlugins 6, apiPaths 14=expectedPaths 14, apiProxies 4, oldStatus 405), deferred-live ok 11:01:58+01:00.
- Живые пробы: `GET /api/stratum/v1/plugins` → dispatcher:0.2.5 (session-folders не публикуется в v1: нет api/manifest; версия проверена по live package, `/api/stratum-folders/state` → 200 ok); `POST /spiral-dispatcher/api/session-catalog {limit:2,offset:0}` → total 1245, items 2; `{domain:"active",limit:2}` → total 1010, items 2.
- Карточки `2026-12-24-session-folders-fix.md` и `2026-12-24-dispatcher-catalog.md` → выложено/archived с публикацией; история `docs/history/2026-12-24-folders-dispatcher.md`; портал и dsh-plugins обновлены.
## Сомнения
- session-folders не входит в `/api/stratum/v1/plugins` (нет api/manifest) — вынесено долгом; логический пруф версии — package.json live-плагина и state 200.
- Рабочее дерево `/workspace` содержит незакоммиченные файлы других сессий; preflight предупредил, к плагинам не относятся.
## Проверки
- verify ok (см. историю); тесты 14/14 и 15/15; pr-ready --scope=own, check-session-card, links-check, check-secrets, portal-sync.
## Публикация
нет
## Дифф
docs/history/2026-12-24-folders-dispatcher.md; docs/portal/plugins.md; docs/dsh-plugins.md; docs/sessions/{2026-12-24-session-folders-fix.md,2026-12-24-dispatcher-catalog.md,2026-12-24-folders-dispatcher-close.md}; docs/recon/inventory*; docs/sessions/active.md.
## Долги
- нет
приёмка: 0 вопросов, до кода
проверено: 2026-12-24, verify-stratum-live и live-пробы
Простыми словами: оба плагина выложены и проверены в живом DSH; карточки и журналы закрыты.
