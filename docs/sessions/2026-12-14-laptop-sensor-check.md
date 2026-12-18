---
topic: 'Мост ноутбук → сервер 2: проверка сенсора через прокси'
branch: docs/laptop-sensor-ok-1
branches: [feat/laptop-sensor-check-1, feat/laptop-sensor-restart-1, feat/laptop-powershell-1, feat/laptop-powershell-history-1]
worktree: .agents/worktrees/docs/laptop-sensor-ok-1
# session: b6ceb3e2-16a2-4d2d-b4dc-4f2d4517081d
date: 2026-12-14
guards: логик 5, навигатор 3, методист 3
status: влито
---
## Цель и контракт
Цель: на портале раздел — все команды PowerShell ноутбука простыми словами, что делает каждая и что искать в ответе.
Контракт: список сверен с README и `bridge.ps1`; прод-стеки, ядро `0.3.x` и установщик Windows не трогаем.
## Сделано
- раньше в этой сессии: замеры прокси (342 против 6 853 токенов), рестарт DSH 12:41 MSK,
  агент видит 4 `mcp__laptop__sensor_*`, `pplx_*` нет; сенсор на ноутбуке молчит (см. backlog P2).
- `docs/portal/mcp.md` — раздел «PowerShell на ноутбуке: все команды простыми словами»: `bridge.ps1` ×5
  (`-Status/-All/-Sensor/-Tunnel/-InstallTask`), установка `pwm`, ручные сенсор и туннель, 7 проверок,
  разбор ошибок; серверные команды (`node`, `sudo`) помечены «не PowerShell». Влито #759, выложено портал 1.37.0 (`7018afc`).
- `docs/history/portal-1.37.0-2026-12-14.md` — журнал выкладки: что влито, как проверить, откат.
- `docs/portal/build.py` — VERSION 1.37.0, вводная `page_mcp`; `docs/portal/CHANGELOG.md` — запись 1.37.0.
## Проверки
- `links-check.mjs`, `portal-sync.mjs --check`, `check-secrets.sh`, `check-session-card.mjs`, `registry-check.mjs`, `portal-map-check.mjs`, `portal-lint.mjs`, `sessions-index.mjs --check` — зелено.
- `probe.mjs --host laptop-proxy --port 8412 --tools` — 4 имени; шапка `-Status` сверена с `bridge.ps1`.
## Открыто
- Сенсор работает (проверено 14:32 MSK): 4 `mcp__laptop__sensor_*`, `sensor_usage` отвечает (Pro 200, Research 20), туннель 8410 — 34 инструмента; P2 закрыт, владелец перезапустил.
- Портал выложен 14.12 14:18 MSK (v1.37.0, `7018afc`): `deploy-tgbridge.sh --portal-only` зелёный, тег `portal-v1.37.0`; на хосте `mcp.html` — `PowerShell на ноутбуке` есть.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- `build.py`/`test_portal.py` локально не прогнать (нет python) — проверку держит CI job `portal`.
- приёмка: 4 вопроса, замер до/после — `inbox/acceptance/2026-12-14-laptop-sensor-check.md`.
## Публикация
7018afc
## Дифф
- `docs/portal/mcp.md`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/sessions/2026-12-14-laptop-sensor-check.md`.
Простыми словами: на странице портала теперь по-простому расписано, какую команду запускать на ноутбуке, что она делает и что искать в ответе.
