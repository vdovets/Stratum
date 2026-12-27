# Снимок «Аудит» в регламенте и чистка вкладок — 27.12.2026

## Что
- `portal-pulse.service` (существующий таймер 09:45, без нового таймера) теперь запускает `node scripts/context-audit.mjs && node scripts/portal-pulse.mjs`; вкладка «Аудит» в Spiral UI получает свежий снимок.
- Spiral UI `0.23.0`: сняты вкладки «Портал» и «Журнал изменений» (дубли), «Твики» → «Пресеты»; навигация 20 вкладок (`nav` ru/en 20). Диспетчерская `0.2.8`: «Очередь» и «Сессии» объединены в одну вкладку «Очередь и сессии» с переключателем. Правки — в PR #1345.

## Где видно и как проверить
- Хост: `systemctl cat portal-pulse.service` → ExecStart с `context-audit.mjs && portal-pulse.mjs`; `systemctl list-timers portal-pulse.timer` → следующий запуск 09:45.
- Вручную (контейнер dsh): `node scripts/context-audit.mjs` → `/api/stratum-spiral-home/audit` `ok:true`.
- После мержа PR #1345 и рестарта DSH: `node scripts/verify-stratum-live.mjs` (Spiral 0.23.0, nav 20; Диспетчерская 0.2.8, вкладок 4); в интерфейсе — Spiral UI без «Портала»/«Журнала», «Пресеты»; Диспетчерская → «Очередь и сессии» → переключатель.

## Откат
- Юнит: `sudo cp /etc/systemd/system/portal-pulse.service.bak-20261227-2245 /etc/systemd/system/portal-pulse.service && sudo systemctl daemon-reload`.
- Плагины — откат к версиям 0.22.1/0.2.7 из бэкапов установки/исходников и рестарт DSH; правки вкладок — revert PR #1345.

Простыми словами: «Аудит» теперь обновляется ежедневно тем же таймером, что и пульс портала; лишние вкладки убраны, очередь и сессии Диспетчерской — в одной вкладке.
Без ИИ: юнит, бэкап, daemon-reload, тесты, синтаксис и проверки — командами; ИИ — только формулировки.
