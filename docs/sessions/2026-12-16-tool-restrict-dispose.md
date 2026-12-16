---
topic: tool-restrict: снятие ограничения через ctx.effect
branch: fix/tool-restrict-dispose-1216
worktree: .worktrees/tool-restrict-dispose-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 4, навигатор 3, методист 5
приёмка: 0 вопросов, до/после — нет (носитель не нужен: проверка юнит-тестом; баг найден сверкой с Cordis)
долгов заведено: 2 / в очередь: 2
---
# Сессия 2026-12-16 — tool-restrict: честное снятие ограничения
## Цель и контракт
Цель: довести tool-restrict до конца — ограничение снимается при остановке по правилам Cordis.
Контракт: плагин использует `ctx.effect` (события `dispose` в Cordis нет); тесты зелёные; живой профиль не трогаем без «да» владельца.
## План
1. Проверить tool-restrict в репозитории и Cordis — done
2. Починить снятие ограничения и тест — done
3. Портал: строка о `ctx.effect` в docs/portal/plugins.md — done
## Сделано
- `infra/spiral-home/presets/tool-restrict/index.js`: `ctx.effect(() => ctx.tools.restrict(filter))` вместо несуществующего события `dispose`.
- Тест проверяет регистрацию эффекта и снятие по cleanup; README уточняет семантику `allow: []` и no-op.
- Портал: `docs/portal/plugins.md` дополнен `ctx.effect` и отсутствием события `dispose`; `docs/portal/releases.json` пересобран (запись #925 пришла из main).
## Проверки
- `node --test infra/spiral-home/test/tool-restrict.test.mjs infra/spiral-home/test/presets.test.mjs` — 8/8; `node scripts/portal-sync.mjs --check` — зелёный; `node scripts/pr-ready.mjs` — чисто; `bash scripts/check-secrets.sh` — чисто; `node scripts/knowledge-map.mjs --check` — 296/296.
## Открыто
- Живой профиль: патчи пресетов с `tool-restrict` в репозитории есть; в `~/.dsh/profiles/web/cordis.patch.yml` — старая версия `preset-minimum` без него. Вставка — скриптом с бэкапом, рестарт DSH — после «да» владельца; **скрипта вставки пресета в профиль ещё нет** — нужен отдельный PR с бэкапом/откатом.
- P2: тест мокает `ctx.effect`, реальный Cordis не поднимается; тест ловит регрессию на `ctx.on`, но интеграцию проверять на новой сессии.
## Сомнения
- После установки в живой профиль путь `./node_modules/@stratum/spiral-home/...` резолвится от профиля — проверить на новой сессии.
- Страж Методист: снимок `releases.json` с чужой записью #925 попал в коммит из-за пересборки; без него `pr-ready` красный на main.
## Публикация
нет
## Дифф
- `infra/spiral-home/presets/tool-restrict/{index.js,README.md}`, `infra/spiral-home/test/tool-restrict.test.mjs`, `docs/portal/{plugins.md,releases.json}`, карточка, `docs/sessions/active.md`.
Простыми словами: ограничитель инструментов теперь снимается штатным способом Cordis, тесты это подтверждают; в живой профиль его ещё нужно установить с бэкапом.
