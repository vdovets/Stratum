# История: каталог тем `/topics` и General-дашборд (1.14.0)

Дата: 2026-12-07. Задание 1 плана тем/тегов (`docs/prompts/tgbridge-topics-tags-plan.md`,
`docs/prompts/tgbridge-1-topics-dashboard.md`), сессия «Темы и теги — задание 1»,
состояние — `docs/sessions/2026-12-07-topics-1.md`.

## Что сделано

- Каталог **`/topics`** (`projects/tgbridge/src/features/topics-index.js`): разделы
  «Активные», «Архив», «Проекты» (по областям), «Служебные» (General и защищённые
  темы); поиск `/topics <подстрока>`; страницы по 20; тема открывается URL-кнопкой
  `https://t.me/c/<чат без -100>/<threadId>`. Каталог только читает `state.json`;
  переходы — `editMessageText`, устаревший callback — «Список устарел — /topics».
  В General меню закрепляется (`state.topicsPin`), повторный вызов и кнопки правят
  то же сообщение, удалили — пересоздаётся; закрепление — только по роли владельца.
- **General-дашборд** (`projects/tgbridge/src/features/dashboard.js`, `/dashboard`):
  одно закреплённое сообщение — версия, аптайм, `active/queued`, счётчики тем,
  вопросы и подтверждения; обновление при старте, после `/reconcile`, раз в 5 минут;
  не чаще 60 секунд, без изменений не редактируется (подпись без времени); сообщение
  удалили — пересоздаётся; нет права закрепить — одно предупреждение владельцу.
- Реестр команд — 59 (`/topics`, `/dashboard`), кнопка «Все темы» в `/bindings`,
  viewer каталог видит без изменений.
- Тесты: `test/topics-index.test.js`, `test/dashboard.test.js`,
  `test/topics-command.test.js`, полигон команд. Итог — 408/408.
- Документы: `docs/telegram-bridge.md`, `docs/tgbridge-test-plan.md`
  (T-160…T-165, T-170…T-176), `CHANGELOG` 1.14.0, `CONTEXT.md`, `README.md`,
  `docs/portal/guide.md`, реестр (`BT-01`, итог 59, `PR-02`, `DC-05`),
  макет `docs/images/topics-mockup.png`.

## Как это было с параллельными сессиями

Пока PR #159 шёл, `main` дважды ушёл вперёд (1.11.0 → 1.12.0, 1.13.0, 1.13.1):
триплекс занял версии 1.12–1.13 и ID тестов T-128…T-143. PR перебазирован дважды,
версия перенумерована 1.12.0 → 1.14.0, тесты — T-160…T-165 и T-170…T-176.
Чтобы это ловилось до PR, зафиксирован промт отдельной сессии —
`docs/prompts/branch-version-guard.md` (проверки версии, дублей в ветках/PR,
занятых T-ID, сверка `BOT_COMMANDS`/реестра/доков, свежесть базы; CI-job и preflight).

## Проверки и деплой

- `npm run verify` — 408/408; CI по `3d95ce4` — verify, plugins, static, secrets,
  links, build, title — зелёные; `check-secrets.sh` и `links-check.mjs` — чисто.
- Ревью `code-review` (Standards + Spec) и `ui-review`: 36 находок, P1 нет;
  в PR — 5 правок расхождений с заданием, остальные P2/P3 — `docs/backlog.md`.
- Деплой 2026-12-07: `/health` → `version 1.14.0`, 59 команд, 34 страницы портала.
  Бэкапы: `app.bak-20261207-005322`, `data/state.json.bak-20261207-005319`.
  Запись — `docs/tgbridge-deploy-log.md`.

## Откат

- Код: `sudo cp -a /opt/stacks/tgbridge/app.bak-20261207-005322/. /opt/stacks/tgbridge/app/`
  (или Portainer → Redeploy) и Restart; состояние — вернуть
  `data/state.json.bak-20261207-005319` при необходимости.
- Закреплённые сообщения — открепить/удалить вручную; `dashboard`/`topicsPin`
  в `state.json` старый код просто игнорирует.

## Уборка

- Ветка `feat/tgbridge-topics-dashboard-1` влита squash-коммитом `3d95ce4`,
  дерево `.worktrees/topics-1` и локальная ветка удалены; запись в
  `docs/sessions/active.md` снята этой же docs-сессией.
