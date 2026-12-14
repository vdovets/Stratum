---
topic: Виртуальные папки сессий в DSH (SES-65)
branch: feat/session-folders-65
worktree: .worktrees/session-folders-65
session: session-6803f5f7-bebe-4db7-a925-eb994e19db50
prs: [797]
status: ждёт ревью
date: 2026-12-14
guards: логик 5, навигатор 8, методист 4
---
# Сессия 2026-12-14 — папки сессий
## Цель и контракт
Цель: сессии в складных папках сайдбара; папка DSH = проект Plane и общий реестр веб-ТГ-PWA; старый автонейминг отключён, имена возвращены; дальше — двусторонняя синхронизация.
Контракт: cwd/логи сессий не меняются; штатный `dsh-manage-session` не трогаем; реестр — `$DSH_HOME/storages/session-folders.json`; свои папки вместо переноса.
## План
1) диагноз `session-live` — done; 2) host-реестр и API — done; 3) клиент — done; 4) тесты/установка/GUI — done; 5) docs/портал — done; 6) PR #797 ждёт мержа; 7) кнопка и модули Plane — done.
## Сделано
- `infra/dsh-session-folders/`: `store.js`, `index.js`, `client.js`, 13 тестов; установлен 0.1.0; кнопка «＋ Папка» всегда видна.
- Движок Plane: папка DSH → проект RS (`planFolderSync`, `folders` в состоянии); миграция 5 задач в RS-1…RS-5; модуль SES удалён; автонейминг отключён, 13 имён возвращены.
- В `workspace` папка «Регламентные сессии» с сессией «Свод долгов регламента».
- Доки: `docs/dsh-plugins.md`, `docs/portal/plugins.md`, `docs/plane-engine.md`, `docs/planedhs.md`, `docs/portal/plane.md`, `docs/history/session-folders-2026-12-14.md`.
- Приёмка: 6 вопросов, до/после — `inbox/acceptance/2026-12-14-session-folders.md`.
## Проверки
- `node --test infra/dsh-session-folders/test/*.test.mjs` → 13/13.
- Playwright live: папка, сворачивание, «В папку», контекстное меню, диалог, кнопка «＋ Папка» (opacity=1), ошибок нет; без куки API 401, с кукой 200.
- `node --test scripts/plane-engine.test.mjs` → 54/54; живой --apply: проект RS + 5 миграций; имена возвращены; портал/ссылки зелёные.
## Открыто
- PR #797 ждёт мержа владельца (`.github` в диффе); после мержа переустановить из `/workspace/infra/dsh-session-folders`.
## Сомнения
- Клиент опирается на `data-row-key` сайдбара; после обновления DSH проверить.
## Публикация
нет
## Дифф
- `infra/dsh-session-folders/*`, `.github/workflows/plugins-ci.yml`, `scripts/plane-engine*.mjs`, `scripts/topics-registry.mjs`, docs.
долгов заведено: 0 / в очередь: 0
Простыми словами: кнопка папки всегда на виду, а папки DSH теперь видны в Plane как модули.
