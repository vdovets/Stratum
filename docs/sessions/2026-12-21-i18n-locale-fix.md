---
topic: E6.4 фикс пути локалей (live /i18n)
branch: fix/e64-locale-path-21
worktree: .worktrees/e64-locale-fix
pr: нет
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — i18n.mjs читает locale относительно модуля; live /i18n?lang=en отдаёт en; тест с другим root
долгов заведено: 0 / в очереди: 0
---
# E6.4 фикс пути локалей — 2026-12-21
## Цель и контракт
После live 0.11.2 `GET /i18n?lang=en` вернул `lang: ru`, `exact: false`, labels/nav/hints 0: `loadLocale` искал `root/locale/*.json`, а live-root — корень репозитория `/workspace`, не `infra/spiral-home`. Исправить путь и подтвердить live.
## Сделано
- `infra/spiral-home/i18n.mjs`: `LOCALE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'locale')`; `loadLocale` читает JSON из `LOCALE_DIR`, а не из переданного `root`; сигнатура/поведение/ru-фолбэк сохранены.
- `infra/spiral-home/test/i18n.test.mjs`: добавлен тест `localePayload('/nonexistent-root','en')` → lang en, strings.nav.memory Memory (локаль относительно модуля, не корня проекта).
- Версия Spiral UI 0.11.3: package.json/index.js/CHANGELOG.md, тесты finance/memory/noai/state; routes 25 без изменений; клиент не менялся (fetch-счётчики 12/13).
- Проверки: `node --test infra/spiral-home/test/*.test.mjs` 110/110; `localePayload('/workspace','en')` → Memory, labels 13; `?lang=xx` → ru-фолбэк; `node --check`; docs/ссылки/структура/секреты/каталоги.
- Live: после рестарта 0.11.3 проверить `/state` version 0.11.3 и `/i18n?lang=en` → lang en, exact true, labels 13/nav 24/hints 8, memory Memory; `/i18n?lang=xx` → ru (Память).
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` 110/110; `node --check infra/spiral-home/i18n.mjs`; live verify после рестарта 0.11.3 (GET /state, GET /i18n?lang=en/xx/ru).
## Сомнения
Причина была в несовпадении root: юнит-тесты передавали `infra/spiral-home`, live — `/workspace`; теперь путь привязан к модулю, это устойчиво к рабочему каталогу/монтированию; кэш маршрута не вводили (чтение JSON на запрос дёшево, 25 маршрут); других изменений i18n-логики нет.
## Публикация
нет
## Дифф
infra/spiral-home/{i18n.mjs,index.js,package.json,CHANGELOG.md,test/i18n.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs,test/state.test.mjs}, docs/sessions/2026-12-21-i18n-locale-fix.md, docs/sessions/active.md, docs/recon/inventory.json, docs/recon/inventory-report.md.
## Долги
- нет; проверено: агент 2026-12-21, тест с другим root + живой /workspace.
Простыми словами: языковой пакет теперь читается от самого модуля Spiral UI, а не от корня репозитория; live-маршрут /i18n?lang=en должен отдавать английские строки, а неизвестный язык — русский фолбэк.
Без ИИ: правка пути, тест, проверки, рестарт и проверка API — скриптами (0 токенов модели).
