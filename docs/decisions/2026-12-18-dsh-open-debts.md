---
wish: "Влить открытые долги, связанные с контейнером dsh, выложить Spiral UI 0.9.1 с бэкапом и откатом, перезапустить DSH"
tier: T3
triggers: ["прод/деплой/релиз", "обновление/архитектура/правила/цена", "рестарт/откат/доступность", "данные/бэкап/необратимое"]
date: 2026-12-18
status: accepted
---
# Хотелка: влить открытые долги DSH-контейнера и выложить Spiral UI 0.9.1
Уровень: **T3** (реестр, деплой, рестарт, бэкап/откат).

## Факты
- На старте 7 открытых PR: `#1057` влит squash `06e49b38` (18.12 13:20 UTC); `#1044`, `#932`, `#1056`, `#541`, `#395` влиты squash тем же днём после rebase/перепроверок; `#839`, `#840` — в работе (rebase, проверки).
- Живое дерево `/workspace/infra/spiral-home` — 0.9.0 с доп. вкладками (selfdev/scheme/updates, без «Без ИИ»), не `origin/main` 0.9.1. 3-way merge с 0.9.1: конфликты только в client.js (6), CHANGELOG, README, test; объединённая версия — `node --test infra/spiral-home/test/*.test.mjs` 63/63.
- Выкладка: `scripts/dsh-spiral-home-deploy.sh --apply 20261218-spiral-home-091 <merged-tree>` → бэкап `/workspace/.cache/backups/20261218-spiral-home-091/spiral-home`, `diff -rq` + `node --check`, откат `--rollback 20261218-spiral-home-091`.
- Рестарт: `node scripts/dsh-restart-guard.mjs` — мост active 0/queued 0, сессия с ходом 1 (своя); в `plugins-live` старые `verify-main.mjs`/`prompt-session.mjs` с жёстким IP `172.20.0.27` (текущий IP `172.20.0.5`) — не использовать, применён динамический `scripts/prompt-session.mjs`.
- `idea-gate --wish` — T3; MCP Perplexity `sensor_ask` — Connection was reset.

## Источники
- [Microsoft Azure — Architecture strategies for safe deployment practices](https://learn.microsoft.com/hr-hr/azure/well-architected/operational-excellence/safe-deployments): все изменения прод-контура рискованны; обязательны поэтапная выкладка, наблюдаемость и готовый откат.
- [GitHub Docs — Automatically merging a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request): авто-мерж только для PR с ожидающими проверками/условиями; на clean-PR мерж выполняется сразу.

## Второе мнение
- `inbox/second-opinion-2026-12-18-dsh-debts.md`; MCP вернул Connection was reset → бриф подготовлен, отправляет владелец; verified:false; выводов, меняющих решение, нет.

## Решение
- **Принять с условиями** (override владельца: «да» на выкладку 0.9.1 с бэкапом/откатом; «влить все» — 18.12): вливать PR по одному — rebase на `origin/main`, зелёные проверки, squash; при неразрешимом конфликте — отложить ветку, а не форсировать; выкладка — только скриптом с бэкапом и авто-откатом при несовпадении; рестарт DSH — только при `active/queued=0` и только со своей сессией, с динамическим prompt-session; после рестарта — проверка версии/маршрутов/вкладок и продолжение долгов.
- Портал и pwm3-образ отдельно: требуют своего «да» и окна, в этот шаг не входят.

## Почему хотелка не очень
- «Влить все» одним заходом на 7 разновозрастных PR — риск конфликтов в общих docs/реестрах и скрытого отката чужих правок; спасает только поочерёдный rebase + проверки + squash.
- Живое дерево — не git-checkout: полная перезапись из main потеряла бы доп. вкладки; нужен объединённый источник и бэкап.
- Рестарт DSH обрывает текущий ход — нужен отложенный скрипт с prompt-session и записанным handoff.

## Что может быть (риски)
- Конфликт в `client.js`/`index.js` ломает вкладки или маршруты — покрыто тестами 63/63 и `diff -rq`, откат из бэкапа.
- Устаревшие `verify-main.mjs`/`prompt-session.mjs` в plugins-live смотрят на несуществующий IP → ложный «рестарт не прошёл» и откат; поэтому используется динамический prompt-session.
- #839/#840 могут снова отстать от main при параллельных мержах — делать rebase перед мержем последним.
- Следующий деплой из `origin/main` сотрёт вкладки живого дерева — долг на PR.

## Альтернативы
- Не вливать старые PR, а пересоздать их поверх main — дороже по токенам/времени; оставлено на случай семантического конфликта.
- Выкладывать live-дерево только копированием файлов фичи без объединения — теряется «Без ИИ» и расходится с main; отвергнуто.
- Рестарт из чужой сессии/Portainer — нет; только своя сессия при тишине.

## Откат
- Живое дерево: `scripts/dsh-spiral-home-deploy.sh --rollback 20261218-spiral-home-091` (бэкап `/workspace/.cache/backups/20261218-spiral-home-091/spiral-home`), затем рестарт DSH скриптом.
- PR: `git revert <squash-sha>` по каждому; ветки/worktree удалены после мержа.
- Рестарт DSH: при сбое проверки — повторный рестарт на прежних файлах (откат выше).

## Стоимость
- ИИ: только суждение/разбор конфликтов; факты, rebase, тесты, деплой, бэкап — скриптами (0 ИИ). Веб-поиск 1 вызов, Perplexity MCP — ошибка (0 квоты списано, файл для владельца).
