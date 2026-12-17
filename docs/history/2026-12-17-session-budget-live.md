# @stratum/session-handoff 0.2.2 — live-выкладка 17.12.2026

Основание: handoff 17.12 (E6.16); PR #957
(https://github.com/vdovets/Stratum/pull/957, merge `a8000df7`); владелец дал
«да» на установку и рестарт DSH.

## Что сделано

- `scripts/dsh-install-plugins.sh 20261217-session-handoff-022 dsh-session-handoff`
  (SRC — worktree с 0.2.2): live-версия 0.2.2; бэкап прежней 0.2.1 —
  `/opt/stacks/dsh/home/profile-backups/20261217-session-handoff-022/dsh-session-handoff`.
- Рестарт DSH штатным `scripts/dsh-restart-dsh.sh` (отложенный, verify
  `verify-main.mjs`, авто-откат плагина при сбое проверки):
  `var/deferred-live.json` → `{"status":"ok","at":"2026-12-17T09:52:46+01:00"}`;
  в `restart.log` — `VERIFY OK`, `prompt-session.mjs` вернул сессию к работе.
- После рестарта: `plugins-live/dsh-session-handoff/package.json` — `0.2.2`;
  состояние маршрута `/api/stratum-session-handoff/state` проверено
  `verify-main.mjs` (200), контейнер `dsh` Up/healthy.

## Где видно

- Вкладка «Переход» в сайдбаре; рамка «Бюджет сессии» под полем ввода
  (`conversation.composer.dock`, id `session-handoff-budget`) появляется при
  `contextPct ≥ 65%` ИЛИ (`requests ≥ 25` и `pressure ≥ 80k`) ИЛИ
  `savingsPerStep ≥ 60k`; кнопка «Сделать handoff и перейти».
- Визуальная проверка рамки требует длинного контекста/порога — при следующем
  длинном ходе (после порога) либо принудительно; маршрут и версия уже live.

## Как откатить

```bash
# на хосте
cd /srv/stratum/volume
sudo bash scripts/dsh-install-plugins.sh --rollback 20261217-session-handoff-022 dsh-session-handoff
# затем рестарт DSH по штатному scripts/dsh-restart-dsh.sh
```
