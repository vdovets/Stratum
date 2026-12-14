---
topic: Контроль dgs на Windows: пути с \ больше не обходят границу чтения
branch: fix/control-windows-paths-14
worktree: .agents/worktrees/fix/control-windows-14
pr: #788
status: в работе
date: 2026-12-14
guards: логик 6, навигатор 5, методист 2
---
## Цель и контракт
Цель: починить P1 — на Windows-пути `\` обходили `PROTECTED_READ`/`PROTECTED`/`BASH_SECRET_READS` (dgs прочитал профиль без карточки 15:35).
Контракт: нормализация `\` → `/` со схлопыванием `//`, регистронезависимые шаблоны, Windows-команды чтения, версия 0.7.2, тесты; прод не трогаем.
приёмка: 2 вопроса, до правки: (1) Windows-путь спрашивает во всех трёх видах; (2) POSIX-тесты не сломались.

## План
1) Воспроизвести причину — сделано. 2) Поправить index.js + тесты — сделано. 3) Версия 0.7.2, CHANGELOG, portal/plugins, parity/S4, clean-install, инцидент — сделано. 4) Гейты, стражи, PR — в работе.

## Сделано
- `infra/dsh-control/index.js`: `posixPath()` (серии `\` → `/`, схлопывание `//`), применён к `PROTECTED`, `PROTECTED_READ`, `BASH_SECRET_READS`, `IRREVERSIBLE`; шаблоны путей с `/i`; в шелл-список добавлены `get-content`, `gc`, `type`, `findstr`, `select-string`, `sls`; `VERSION = '0.7.2'`.
- `infra/dsh-control/test/read-guard.test.mjs`: 4 новых теста Windows (путь, двойные слэши, регистр, Select-String; write в .ssh/.env) + валидатор VERSION = package.json; весь `node --test` — 61/61.
- `package.json` 0.7.2 + `CHANGELOG.md`; `docs/portal/plugins.md`, `docs/agents-parity.md` S4/§5/таблица, `docs/dgs-clean-install.md` (как обновить на ноутбуке); `docs/incidents.md` + `journal/incidents.json` — инцидент 14.12.

## Проверки
- `node --test` — 61/61; `links-check`, `knowledge-map --check`, `pr-ready`, `check-secrets` — зелёные после правок.

## Открыто
- После мержа (infra мержит владелец): на ноутбуке `cd C:\Users\vdove\dsh\repo; git pull --ff-only`, перезапуск dgs (Plugins = 0.7.2), повторить `protected read`.
- долгов заведено: 1 (P2: необратимые Windows-команды, `inbox/duty/ledger.md`) / в очередь: 0.

## Сомнения
- Необратимые Windows-команды (`Remove-Item`, `del`, `rmdir`) и `Import-Csv`/`[IO.File]` в шелл-список не входят — в очереди P2; нормализация чинит чтение профиля.

## Публикация
нет

## Дифф
- `infra/dsh-control/index.js`, тест, CHANGELOG/package, `docs/portal/plugins.md`, `docs/agents-parity.md`, `docs/dgs-clean-install.md`, `docs/incidents.md`, `journal/incidents.json`, карточка, `docs/sessions/active.md`.

Простыми словами: защита «спрашивай про файлы с секретами» теперь работает и в Windows-путях с обратными слэшами, регистром и двойными слэшами.
