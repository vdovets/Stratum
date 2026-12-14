---
topic: Контроль: аудит подтверждений ядра и Windows-команды (долги dgs)
branch: fix/control-debts-14
worktree: .agents/worktrees/fix/control-debts-14
pr: —
status: в работе
date: 2026-12-14
guards: логик 6, навигатор 6, методист 2
---
## Цель и контракт
Цель: закрыть два долга паритета dgs — `@stratum/control` не писал `approval-asked`, а Windows-команды не входили в узкие списки.
Контракт: чиним только `infra/dsh-control` + docs; прод не трогаем; ноутбук обновляем через мост 8411.
приёмка: 2 вопроса, постфактум (после кода), носитель — `inbox/acceptance/2026-12-14-control-debts.md`.

## План
1) Проверить состояние: соседи не делали; мост 8411 работает; клон на main 9a25fb4, плагин 0.7.2, dgs не запущен — сделано. 2) Аудит из `session/event` вместо `approval/request` — сделано. 3) Windows-команды + тесты — сделано. 4) Docs/portal — сделано. 5) Гейты, стражи, PR — в работе. 6) S4/S5 на ноутбуке — после мержа.

## Сделано
- `infra/dsh-control/index.js`: слушатель `approval/request` заменён на `session/event` (ядро пишет `approval/asked` до решения, в т.ч. при `policy: never`) — `approval-asked` и `approval-decided` снова в JSONL; в `BASH_SECRET_READS` — `Import-Csv`, `ipcsv`, `[(System.)IO.File]::ReadAll*`; в `IRREVERSIBLE` — Windows-удаление (`-Recurse/-Rec/-r//s//q//f`), `Format-Volume/Clear-Disk/Initialize-Disk`, `Restart-Computer/Stop-Computer`, `shutdown /r|/s`, `Stop-Service/Restart-Service`, `net stop`, `sc stop`; шаблоны привязаны к началу команды; версия 0.7.3.
- Тесты: `host-audit` — `session/event` (asked+decided, прочие игнор); `read-guard` — `[System.IO.File]::ReadAllLines`, `ipcsv`; `irreversible-git` — сокращения/службы и негативы; 65/65.
- Docs: `CHANGELOG` 0.7.3; `docs/portal/plugins.md` (0.7.3, атрибуция), `docs/portal/control.md` (аудит из `session/event`; в `danger-full-access` policy `never` — отказ fail-closed, а не карточка), `docs/agents-parity.md` (таблица/S4/§5), `docs/dgs-clean-install.md` 0.7.3, `docs/incidents.md` 0.7.3.

## Проверки
- `node --test infra/dsh-control/test/*.test.mjs` — 65/65; links/map/pr-ready/secrets — зелёные; portal-sync — после коммита.

## Открыто
- После мержа: живой `approval-asked` на сервере (рестарт DSH — владелец/оператор); S4/S5 на ноутбуке: pull, dgs 0.7.3, protected read → Reject → `protected-read-denied`; 9 плагинов.
- долгов заведено: 0 / в очередь: 0.

## Сомнения
- Черновик #811 (E2.4.4) тоже 0.7.3 и те же файлы — при мерже первым нужен rebase/0.7.4; наш PR лучше первым.
- Живой `approval-asked` проверить после мержа/рестарта DSH; на десктопе 0.3.0.x — после обновления.

## Публикация
нет

## Дифф
- `infra/dsh-control/index.js`, `test/*`, `package.json`, `CHANGELOG.md`, docs/portal/plugins.md, docs/portal/control.md, docs/agents-parity.md, docs/dgs-clean-install.md, docs/incidents.md, карточка, active.md.

Простыми словами: подтверждения снова пишутся в журнал, а Windows-команды чтения секретов и удаления теперь ловятся.
