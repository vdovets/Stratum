# Комбайн тоннелей `tunnels-all.bat` (27.12.2026)

## Что изменилось

- `C:\Users\vdove\Desktop\ioainet_io\tunnels-all.bat` (и исходник `tunnels-all.ps1` рядом)
  теперь держит **пять** каналов: offlinenet (`172.20.0.1:8410/8411` + `pwm` :8000),
  ioainet (`ioainet-tunnel.bat`: 9443/8081/8443/13389/SOCKS 1080), ioainet Perplexity
  (`tunnel-ioainet.bat` → `pplx-bridge.ps1`: `172.21.0.1:8410`), stratum RDP `127.0.0.1:13390`,
  stratum SOCKS `127.0.0.1:1081`. Добавлена проверка `Ensure-IoainetPplx` (ssh `-R 172.21.0.1:8410`
  или живой цикл `pplx-bridge.ps1 -All`).
- Задача `ioainet-pplx-bridge` отключена (не удалена): бэкап XML —
  `C:\Users\vdove\Desktop\ioainet_io\ioainet-pplx-bridge.backup.xml`.
- `dsh-laptop-autostart.vbs` сокращён до WSL keep-alive; строки обратного туннеля и `pwm`
  убраны. Бэкап: `dsh-laptop-autostart.vbs.bak-20261227` рядом в Startup и
  `inbox/tunnels-all/dsh-laptop-autostart.vbs.before-20261227`.
- Старые дубли `Desktop\ioainet_io\bridge.bat` и `tunnel-offlinenet.bat` уже отсутствуют;
  `C:\Users\vdove\ioainet\tunnel-ioainet.bat` и `pplx-bridge.ps1` — нужны, не удалять.

## Где видно

- Лог: `C:\Users\vdove\Desktop\ioainet_io\tunnels-all.log` (строки `tunnels-all loop started ...`
  и `ioainet-pplx started`).
- Копии и инструкция: `inbox/tunnels-all/` (`README.md`, `tunnels-all.ps1`,
  `build-tunnels-all.mjs`, `verify-tunnels.ps1`).

## Проверка

- До перезагрузки 27.12 21:44–21:48: порты ноутбука 8000/1080/1081/13389/13390 слушают;
  `172.20.0.1:8410` отвечает (`perplexity-web-mcp 2.14.7`, 8 мс); SOCKS 1081 → Frankfurt, DE.
- После входа/перезагрузки: `powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\vdove\Desktop\ioainet_io\verify-tunnels.ps1`
  и `node infra/laptop-bridge/probe.mjs --host 172.20.0.1 --port 8410 --initialize`.
- На 27.12 перезагрузка ещё не выполнялась; временные ручные петли до 27.12 уходят при выходе.

## Откат

- Вернуть `tunnels-all.bat` из `tunnels-all.bat.bak-20261227-2158` (и `tunnels-all.ps1` удалить).
- До возврата VBS и включения `ioainet-pplx-bridge` восстановить задачу `dsh-laptop-bridge` из `dsh-laptop-bridge.backup.xml` (старое действие на `tunnel-offlinenet.bat`), иначе после входа старый комбайн и `tunnels-all.bat` будут дублировать контуры; проверить, что в системе один комбайн.
- Включить задачу `ioainet-pplx-bridge` (`Enable-ScheduledTask`) или импортировать
  `ioainet-pplx-bridge.backup.xml`.
- Вернуть `dsh-laptop-autostart.vbs` из `.bak-20261227`.

## Журнал

- 27.12.2026, 21:44–22:05 МСК: обновлён комбайн и автозапуск на ноутбуке; отключена
  дублирующая задача; копии и проверки — в `inbox/tunnels-all/`.
