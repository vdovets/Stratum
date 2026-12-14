---
topic: Мост «ноутбук → сервер»: Perplexity Pro как сенсор
branch: docs/bridge-one-line
branches: feat/laptop-bridge-clean (#692, влита), feat/laptop-proxy-1 (#711, влита), docs/core-wait-stable (#718, открыт)
prs: #692 влит, #711 влит, #718 открыт; текущий — строка запуска моста

branch: docs/core-wait-stable
branches: feat/laptop-bridge-clean (#692, влита); feat/laptop-proxy-1 (#711, на ревью)
prs: #692 влит; #711 сенсор-прокси; текущий — решение по ядру
worktree: .worktrees/laptop-bridge-1
date: 2026-12-14
guards: логик 12, навигатор 7, методист 9
status: в работе
---
## Цель
Мост «ноутбук → сервер», переустановка dgs и сужение сенсора — по приёмкам фактом.
## Контракт
Без публичных портов (слушатели на `172.20.0.1`, ufw — `172.20.0.0/16`); секреты через `ask-secret`; серверный `.env` на ноутбук не едет.
## План
1) хост: sshd + ufw — done; 2) ноутбук: туннель и демон — done; 3) MCP в профиле —
done; 4) dgs и плагины — done; 5) записи — done; 6) портал и долги — done; 7) PR — в работе.
## Сделано
- Хост: `GatewayPorts clientspecified`, ufw `8410/8411`, скрипты в `infra/laptop-bridge/host/`.
- Ноутбук: демон `pwm serve-mcp`, туннель; профиль: `pnpm` в образ, бандл — `applied`.
- dgs: переустановлен, вход DeepSeek, плагины `control`/`reconnect`/`push` поставлены
  самим приложением (`applied`, слоты и аудит поднялись); Gemini — отказ владельца.
- Записи: [0022](../decisions/0022-laptop-mcp-bridge.md), [laptop-bridge](../laptop-bridge.md), [dgs-clean-install](../dgs-clean-install.md), [windows-desktop](../windows-desktop.md), реестр DC-88/89 и PR-66, PL-17, матрица, бэклог, страница «Инструменты» (портал 1.28.0).
- Прокси сенсора: `infra/laptop-proxy` — 4 инструмента, схема 345 токенов вместо 6844, 12 тестов; три P1 ревью исправлены.
- Долги закрыты: `knowledge-map` терял подчёркивания (фикс + тест); `Dockerfile` стека перенесён в `infra/dsh` и ставит `pnpm`; страж уникальности номеров реестра.
## Проверки
`probe` 5–9 мс, вызов агентом 0,8–1,8 с, отказ 82 мс; `node --test` 20/20 по мосту, установщику, образу и реестру; `check-branch` 0 ош.; `links-check` 612; `portal-map` 63; `knowledge-map --check` сходится; `portal-sync --check` — страницы обновлены.
## Открыто
Портал 1.30.0, образ с `pnpm` и ядро 0.3.x — отдельными шагами после «да». Выкладка образа с `pnpm` и ядро 0.3.x — после «да»; ссылку бандла в профиле переставить после мержа.
## Сомнения
Стражи нашли P1, которых не видел CI (дубли номеров, занятый PR-61) — теперь ловит `scripts/recon-ids.test.mjs`; «Простыми словами» пропускался в коротких статусах (process P3).
## Публикация
нет
## Дифф
`infra/laptop-bridge/*`, `infra/dsh-laptop-mcp/*`, `infra/dsh/Dockerfile`, `scripts/windows-plugins.ps1`, `scripts/dgs-snapshot.sh`, `scripts/recon-ids.test.mjs`, `scripts/rebase-union.mjs`, `docs/portal/tools.md`, документы и записи.
## Приёмка
приёмка: 5 вопросов, до/после — inbox/acceptance/2026-12-14-laptop-bridge.md
долгов заведено: 5 / в очередь: 2
Простыми словами: мост и переустановка сделаны, сенсор стал вчетверо дешевле.
