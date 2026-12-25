# Вкладка «Долги» в Диспетчерской — 25.12.2026

## Что
- PR #1290 (squash da98d617): Spiral Home 0.22.1 + Dispatcher 0.2.7.
- Spiral Home: `/api/stratum-spiral-home/dispatcher` отдаёт `ledger` из `inbox/duty/ledger.md` (только открытые, read-only) с полями `what/details/importance/purpose`, номером строки, приоритетом, датой.
- Dispatcher: новая вкладка «Долги» (после «Очереди») — карточки с ответами «Что это / Почему важно / Подробности и что сделать / Зачем», счётчик, источник, время снимка, кнопка «Обновить»; 0 токенов ИИ, без записи.
- Тесты плагинов: 147/147; общие гейты: program, inventory, sessions-index, docs-structure, portal-sync, scripts-catalog, maps-sync, secrets, cards, entity-registry — зелёные.

## Где видно и как проверить
- Файлы установлены: `/opt/stacks/dsh/home/plugins-live/dsh-spiral-dispatcher` (0.2.7), `/workspace/infra/spiral-home` (0.22.1, профиль `link:`).
- Проверка до рестарта: `docker exec dsh grep -c TAB_DEBTS /root/.dsh/plugins-live/dsh-spiral-dispatcher/lib/client.js` → 6; `docker exec dsh node --input-type=module -e "import('/workspace/infra/spiral-home/dispatcher.mjs').then(m=>console.log(m.readLedgerDebts('/workspace').open))"` → 50.
- В интерфейсе: боковая «Диспетчерская» → вкладка «Долги». Появится после рестарта DSH: `sudo -n bash /srv/stratum/volume/scripts/dsh-restart-dsh.sh <stamp> <session-id> <verify> "<ok>" "<fail>" -- spiral-home dsh-spiral-dispatcher`. Живой процесс до рестарта остаётся на 0.2.6/0.22.0.

## Проверка после рестарта (25.12.2026, владелец сделал рестарт)
- `node scripts/verify-stratum-live.mjs` → код 0: `spiral 0.22.1`, `plugin 0.2.7`, `state 0.22.1`, API 15/15, `dispatcherWorks 30`, `sessions 1251`.
- Живой `/api/stratum-spiral-home/dispatcher` → 200, `ledger.present=true`, `open=50`, `source=inbox/duty/ledger.md`, первая карточка — строка 235 (P3); `quotas.ledgerOpen=50`.
- `node scripts/portal-live-check.mjs --internal` → код 0: снаружи 3×401 (Access List — норма), внутри 3×200.
- Вкладка в интерфейсе: боковая «Диспетчерская» → «Долги» (после рестарта активна).

## Откат
- Бэкап установки: `/opt/stacks/dsh/home/profile-backups/20261225-dispatcher-debts-027`; исходников: `inbox/backups/plugins-source-20261225T055725Z.tar.gz`.
- Dispatcher: `sudo -n bash /srv/stratum/volume/scripts/dsh-install-plugins.sh --rollback 20261225-dispatcher-debts-027 spiral-home dsh-spiral-dispatcher` + рестарт.
- Spiral Home в профиле — `link:/workspace/infra/spiral-home`, поэтому дополнительно вернуть `infra/spiral-home` из `inbox/backups/plugins-source-20261225T055725Z.tar.gz` (там 0.22.0/0.2.6), затем рестарт.
