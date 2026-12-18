---
topic: Bat «дверь управления» на ноутбук (OpenSSH для агента)
branch: feat/laptop-control-bat-1
worktree: .agents/worktrees/feat/laptop-control-bat-1
date: 2026-12-14
guards: 0 (маленький помощник по просьбе владельца)
status: влито
---
# Сессия 2026-12-14 — bat «дверь управления»
## Цель и контракт
Цель: один .bat от администратора поднимает SSH-дверь на ноутбук (OpenSSH, ключ агента, только loopback), чтобы агент с сервера доделал полигон через туннель 8411.
Контракт: только Windows-скрипт и docs; прод/секреты/ufw не трогаем; деструктивное на ноутбуке — после «да» владельца.
- приёмка: 3 вопроса, до кода, носитель — `inbox/acceptance/2026-12-14-laptop-control-bat-1.md`.
## План
1) acceptance до кода; 2) control-bridge.ps1 + control-bridge.bat; 3) docs и раздел портала; 4) PR.
## Сделано
- `infra/dsh-laptop/windows/control-bridge.bat`: подъём администратора и запуск PS из main-ссылки; `control-bridge.ps1`: OpenSSH (ZIP, без Windows Update), ключ `dsh-agent@stratum` с ACL, конфиг (PasswordAuthentication no, PubkeyAuthentication yes, ListenAddress 127.0.0.1, AllowUsers текущий пользователь), перезапуск и проверка; идемпотентно.
- README комплекта, `docs/local-dsh-laptop.md`, раздел «Полигон» на странице «Плагины».
## Проверки
- Самопроверка скрипта: bat ссылается на ps1, ps1 с BOM и CRLF, содержит ключ и четыре строки конфига.
- `links-check`, `knowledge-map --check`, `check-session-card --all`, `portal-sync --check`, `check-secrets` — зелёные.
## Открыто
- долгов заведено: 0 в работу / 0 в очередь.
- Запуск на T490 и проверка `ssh -p 8411 ... echo ok` с сервера — за владельцем; после этого установка полигона идёт через SSH.
## Сомнения
- Конфиг sshd правится текстом и перезапускается служба; если на ноутбуке уже стоит другой sshd с иными настройками, скрипт заменит четыре директивы — это осознанно (management-дверь).
## Публикация
нет
## Дифф
- `infra/dsh-laptop/windows/control-bridge.ps1`, `infra/dsh-laptop/windows/control-bridge.bat`, `infra/dsh-laptop/README.md`, `docs/local-dsh-laptop.md`, `docs/portal/plugins.md`, эта карточка.

Простыми словами: один двойной клик от администратора открывает на ноутбуке закрытую SSH-дверь с нашим ключом, и дальше установку полигона агент доводит сам.
