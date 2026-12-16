# Админ-операции скриптами и мост ноутбука одной кнопкой (16.12.2026)

## Что изменено
- Правило владельца «всё, что можно без ИИ, — скриптами»: глобальный `/root/.dsh/AGENTS.md`
  (`owner-token-rule`, бэкап `.bak-20261216-admin-scripts`), проектный `AGENTS.md` §
  «Админ-операции — скриптами», `docs/no-ai-first.md`, список — `docs/admin-scripts.md`.
- `infra/laptop-bridge/laptop/bridge.bat`: один файл (сам запрашивает администратора),
  по умолчанию `-All` поднимает `pwm serve-mcp` и ssh-туннель вместе, `-Status` —
  состояние и задача, `-InstallTask` — автозапуск.
- `bridge.ps1`: `Resolve-Pwm` (ищет pwm через `uv tool dir --bin`), `Stop-Tunnel`
  (заменяет старый туннель моста), переподключение туннеля каждые 5 с, задача
  `dsh-laptop-bridge` — AtLogOn, Highest, `AllowStartIfOnBatteries`,
  `DontStopIfGoingOnBatteries`, без лимита времени, перезапуск при сбое.
- `scripts/dsh-install-plugins.sh`: установка/обновление live-плагинов с бэкапом и diff.
- `docs/portal/plugins.md` (раздел 1.42.8), README моста, `docs/laptop-bridge.md`.

## Записи об автозапуске
Автозапуск был предусмотрен только `bridge.ps1 -InstallTask` (AtLogOn, без настроек
батареи); подтверждения, что задача установлена на ноутбуке, в записях нет — на
сервере это не проверить. Теперь `bridge.bat -Status` показывает задачу, а
`bridge.bat -InstallTask` ставит её с питанием от батареи. Запуск — при входе
пользователя (не SYSTEM: токен Perplexity лежит в профиле пользователя).

## Проверка/откат
- `bash scripts/check-secrets.sh`, `node scripts/one-gate.mjs`, `node scripts/links-check.mjs`,
  `node scripts/portal-sync.mjs --check`, `pr-ready.mjs`.
- На Windows: `bridge.bat -Status` → pwm/MCP :8000/ключ/sshd/задача; `bridge.bat -InstallTask`
  → `Get-ScheduledTask -TaskName dsh-laptop-bridge | Get-ScheduledTaskInfo`; `bridge.bat -All`.
  С сервера: `probe --host laptop-proxy --port 8412 --timeout 60000 --call sensor_usage`.
- Откат: вернуть `bridge.ps1`/`bridge.bat` из PR (`git revert`); задачу снять
  `Unregister-ScheduledTask -TaskName dsh-laptop-bridge -Confirm:$false`; глобальный AGENTS —
  из `.bak-20261216-admin-scripts`.

## Live-выкладка 16.12 (после «да» владельца)
- Портал 1.42.7: сборка `1.42.7 688c7931`, тег `portal-v1.42.7` на origin, на хосте `/opt/stacks/portal/html/plugins.html` — 1.42.7.
- Плагины 0.2.1: `scripts/dsh-install-plugins.sh 20261216-local-ai-021 dsh-token-tweaks dsh-session-handoff` (бэкап `profile-backups/20261216-local-ai-021`), рестарт host-скриптом; `verify-local-ai-021.mjs` → `{ok:true, version:"0.2.1", ai:6, handoff:200}`; `/workspace/var/deferred-live.json` — `status:ok`; лог `restart.log` — `VERIFY OK 2026-12-16T16:14:06+01:00`.
- qwen explain: с дефолтными 30 с — фолбэк (`ollama:This operation was aborted`), с `--timeout-ms 120000` — `localAi:true` за 46 с (долг: поднять/умерить).
- Probe 16.12: «ноутбук на связи, но демон Perplexity не запущен» — ждём `bridge.bat -All` владельца.
- Единый файл: `bridge.bat` теперь самодостаточный (PowerShell встроен между маркерами, `bridge.ps1` — исходник); режимы `-All`, `-Status`, `-Sensor`, `-Tunnel`, `-Stop`, `-RemoveTask`. Таймаут локальной мини-ИИ поднят 30→60 с (`@stratum/token-tweaks` 0.2.2) — после мержа/рестарта.
- PR #918: https://github.com/vdovets/Stratum/pull/918 (после #917: портал 1.42.9; ждёт мержа владельца).
- Исправление 1.42.11: `bridge.bat` пересобран в base64 (`rem B64:`) + CRLF; cmd больше не исполняет PS-строки; `node scripts/build-bridge-bat.mjs`.
