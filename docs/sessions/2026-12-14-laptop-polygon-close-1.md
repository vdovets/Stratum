---
topic: Закрытие полигона T490, теги/plane и мелкие долги
branch: docs/laptop-polygon-close-1
worktree: .agents/worktrees/docs/laptop-polygon-close-1
date: 2026-12-14
status: в работе
pr: ""
guards: 0 (правки docs + мелкий bat/check по факту приёмки)
---
# Сессия 2026-12-14 — закрытие полигона
## Цель и контракт
Цель: полигон T490 принят полностью (6/6), теги и plane-mcp работают, долги закрыты одним PR без изменений прода/секретов.
Контракт: правим только `infra/dsh-laptop`, docs, карточки; значения секретов не печатаем; прод/ufw не тронуты.
- приёмка: вопросы пройдены 14.12 (носитель — `inbox/acceptance/2026-12-13-dsh-laptop-1.md`): браузер Playwright подтвердил портал, вход, 🏷, protected read и аудит.
## План
1) control-bridge.ps1 (ACL+Match); 2) check.mjs --dump-config + тест; 3) перекрёстные ссылки и 8790; 4) backlog/шаблон/README/страница портала; 5) PR.
## Сделано
- `infra/dsh-laptop/windows/control-bridge.ps1`: `setowner Administrators` у ключа и добавление блока `Match Group administrators / AuthorizedKeysFile` при отсутствии (дверь пускает из коробки).
- `infra/dsh-laptop/check.mjs`: `polygonRows()` и сверка строк `--dump-config` в проверке профиля; тест в `test/check.test.mjs`.
- `infra/dsh-laptop/cordis.patch.yml`: `plane-mcp disabled: false`; README — автозапуск, systemd-службы, туннель 8098, перенос секретов.
- Ссылки между `docs/local-dsh-laptop.md` и `docs/laptop-bridge.md`; 8790 — вне контура; в `docs/backlog.md` закрыты P2 живого прогона и P3 (теги, plane, check, автозапуск, ссылки, 8790).
- `docs/portal/plugins.md`: раздел «Полигон» — принят, что работает и где смотреть.
## Проверки
- `node --test infra/dsh-laptop/test/*.test.mjs`, `links-check`, `knowledge-map --write/--check`, `check-session-card --all`, `sessions-index`, `check-secrets`, `portal-sync --check --base origin/main` — зелёные (CI подтвердит).
## Открыто
- долгов заведено: 0 в работу / 0 в очередь.
- На ноутбуке при следующем setup.sh нужно перенести секреты заново (README).
## Сомнения
- IP tgbridge `172.20.0.9` закреплён в systemd-юните ноутбука: при пересоздании контейнера его надо обновить (записано в README).
- Тест `polygonRows` не запускает dsh (только парсер); в CI dsh нет, поэтому при отсутствии dsh строки не проверяются, а bundles-проверка остаётся.
## Публикация
нет
## Дифф
- `infra/dsh-laptop/windows/control-bridge.ps1`, `infra/dsh-laptop/check.mjs`, `infra/dsh-laptop/test/check.test.mjs`, `infra/dsh-laptop/cordis.patch.yml`, `infra/dsh-laptop/README.md`, `docs/local-dsh-laptop.md`, `docs/laptop-bridge.md`, `docs/backlog.md`, `docs/portal/plugins.md`, эта карточка.

Простыми словами: живой полигон принят полностью, теги и Plane работают, а этот PR фиксирует факты в документации и закрывает мелкие долги.
