# Выкладка портала 1.37.0 — 2026-12-14

Дата: 2026-12-14 14:18 МСК. Коммит: `7018afc` (`main` после #759). Версия: 1.37.0.
Файлов на проде: 131. Откат: `/opt/stacks/portal/html.bak-20261214-111816` (предыдущее
состояние, 1.36.0).

## Что влито

- `#759` `7018afc` — на странице «Мост Stratum» (`/mcp.html`) раздел «PowerShell на
  ноутбуке: все команды простыми словами»: `bridge.ps1` (`-Status/-All/-Sensor/-Tunnel/-InstallTask`),
  установка `pwm`, ручные команды сенсора и туннеля, проверки по одной и что искать
  в ответе, установка sshd одной строкой (с SID в `icacls`), разбор ошибок из PowerShell.
- Сборка на хосте: `68 commands, 42 domains, 17 stacks, 60 pages, v1.37.0 7018afc`.

## Что стало видно

- `core.offlinenet.io/mcp.html` — раздел «PowerShell на ноутбуке» ниже «Адреса сенсора»:
  таблицы «что ввести → что делает → что искать в ответе», команды `bridge.ps1`, ручной
  туннель, проверки (`Test-NetConnection`, `Get-NetTCPConnection`, `Test-Path`, `Get-Service`,
  `Get-ScheduledTask`), ошибки `The source files could not be found`, `No mapping between…`,
  `Cannot find module … probe.mjs`, `Sudo is disabled on this machine`.
- Подвал страницы — `v1.37.0` и `7018afc`; журнал: `/opt/stacks/journal/deploys.jsonl`
  — последняя строка `portal 1.37.0 ok`.

## Как проверить

- Глазами: портал → «DSH» → «мост Stratum» → пролистать до «PowerShell на ноутбуке»;
  в подвале `v1.37.0`.
- `curl -s https://core.offlinenet.io/mcp.html | grep -c 'PowerShell на ноутбуке'` (за Access
  List — 401 тоже нормально) или на хосте: `grep -c 'PowerShell на ноутбуке'
  /opt/stacks/portal/html/mcp.html` → 1.
- `node scripts/registry-check.mjs` — «60 страниц, 7 групп — цел»;
  `node scripts/sessions-index.mjs --check` — «совпадает».

## Грабли и их цена

- Ветка дважды перебазировалась: пока шёл PR, соседняя сессия выложила 1.36.0 —
  версию пришлось поднять до 1.37.0 и свести запись CHANGELOG (один конфликт, решён вручную).
- В контейнере нет python — сборку `build.py` проверил CI job `portal`; странную
  синтаксическую ошибку `page_mcp` (перенос строки в кавычках) нашёл страж Логик до PR.

## Как откатить

Вернуть `docs/portal/mcp.md`, `docs/portal/build.py` и `docs/portal/CHANGELOG.md` из
коммита до этого PR (`7188b0e`), пересобрать и выложить:
`scripts/deploy-tgbridge.sh --portal-only`; либо подменить каталог бэкапом
`/opt/stacks/portal/html.bak-20261214-111816` (под `sudo cp -a` на хосте).
