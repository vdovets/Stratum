---
topic: Твик с галкой — тихие рестарты и разрывы
branch: feat/auto-continue-tweak-1
worktree: .worktrees/auto-continue-tweak-1
pr: —
status: в работе
date: 2026-12-17
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-17 — твик autoContinue
## Цель и контракт
Цель: галка, при которой досылка после рестарта и разрыв связи закрываются сами, без внимания человека; правило «твик с галкой».
Контракт: ключ `autoContinue` в `@stratum/token-tweaks` (default true), потребители — `scripts/prompt-session.mjs` и `@stratum/reconnect`, тесты, откат снятием галки/бэкапом.
## Сделано
- `@stratum/token-tweaks` 0.2.3: `autoContinue` (true) + `CATALOG` подпись «Тихие рестарты и разрывы»; галка появляется в панели «Экономия».
- `scripts/prompt-session.mjs`: динамический IP контейнера (не 172.20.0.27 после reboot), читает `autoContinue`; `scripts/dsh-restart-dsh.sh` копирует его в `/tmp` и использует при рестарте.
- `@stratum/reconnect` 0.1.2: при `autoContinue=true` чип связи скрыт (тихо), при выключенной — показывается; переподключение/починка журнала как раньше.
- Правило — `AGENTS.md` § «Твик с галкой», `docs/agents-details.md`, `docs/dsh-plugins.md`, `docs/admin-scripts.md`, `docs/portal/plugins.md`.
## Проверки
- `node --check`; тесты `infra/dsh-token-tweaks` (pass), `infra/dsh-reconnect` (20 pass); ссылки/секреты/портал — стандартные; живая установка после мержа.
## Открыто
- После мержа: установить token-tweaks в `plugins-live`, reconnect/prompt-session в live-цель (бэкап), рестарт DSH; проверить галку и тихий режим; история.
- долгов заведено: 0 / в очередь: 0.
## Сомнения
- `autoContinue` по умолчанию true; снятая галка отключает автодосылку и возвращает чип связи. Изменение поведения reconnect (fetch state) — только same-origin, тесты зелёные.
- приёмка: 0 вопросов, до кода; носитель /root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md (handoff 17.12).
## Публикация
нет
## Дифф
- `infra/dsh-token-tweaks/{index.js,package.json,README.md,CHANGELOG.md,test/}`, `infra/dsh-reconnect/{client.js,package.json,README.md,CHANGELOG.md,test/}`, `scripts/{prompt-session.mjs,dsh-restart-dsh.sh}`, `AGENTS.md`, `docs/agents-details.md`, `docs/dsh-plugins.md`, `docs/admin-scripts.md`, `docs/portal/plugins.md`, карточка.
Простыми словами: появилась галка «Тихие рестарты и разрывы» — пока она включена, досылка после рестарта и восстановление после разрыва идут сами; снял галку — видишь чип связи и автодосылки нет.
