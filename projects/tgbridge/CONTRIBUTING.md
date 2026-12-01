# Как вести разработку tgbridge

Документ для людей и агентов. Правила обязательные: они же проверяются CI.

## 1. Одна ветка — одно изменение поведения

| Тип | Ветка | Пример |
|---|---|---|
| Новая возможность | `feat/tgbridge-<тема>` | `feat/tgbridge-mirror-assistant` |
| Исправление | `fix/tgbridge-<тема>` | `fix/tgbridge-dead-topic` |
| Документы/процесс | `docs/tgbridge-<тема>` | `docs/tgbridge-roadmap` |
| Инфраструктура | `chore/tgbridge-<тема>` | `chore/tgbridge-ci` |

- Ветка создаётся от актуального `main` (или от `origin/main`, если локальный отстал).
- Рабочее дерево другой сессии не переключаем: при необходимости — отдельный
  worktree (`git worktree add ../bindings -b feat/... origin/main`).
- В `main` не пушим напрямую. Только PR после зелёного CI и просмотра диффа.
- Разбиение файлов и изменение поведения — **разными** PR.

## 2. Коммиты

Conventional Commits, английский, императив:

```
feat(bridge): mirror assistant messages from web turns
fix(bridge): unbind deleted topics during reconcile
docs(bridge): record deploy and rollback for 1.1.0
chore(ci): run verify on pull requests
```

Один коммит — одна мысль. В теле — «почему», если не очевидно. Ссылка на issue:
`Refs #12`.

## 3. Обязательные проверки перед PR

```bash
cd projects/tgbridge
npm run verify      # check (синтаксис + шапки) + тесты без сети
```

- У каждого файла в `src/` — шапка `@file/@role` (проверяет `npm run check`).
- Новое поведение — новый тест в `test/`; имя теста начинается с `B<номер>` только
  для сценариев из `docs/telegram-bridge-rebind.md`.
- Тесты не ходят в сеть и не трогают Telegram: зависимости инжектируются,
  состояние — во временном `BRIDGE_STATE_FILE`.
- Секреты, `state.json`, `.env`, токены, `node_modules` в коммит не попадают.

## 4. PR

Шаблон — `.github/pull_request_template.md`. В описании: что, зачем, как проверено,
риски, откат. CI (GitHub Actions `.github/workflows/tgbridge-ci.yml`) должен быть
зелёным. Агент-ревьюер проверяет дифф на регрессии и секреты; владелец — на смысл.

Definition of Done:

1. Поведение описано в `docs/` (ADR — если это решение).
2. Тест на новый инвариант есть и падает без изменения.
3. `npm run verify` зелёный.
4. Deploy-план и откат записаны, если меняется прод.
5. `CHANGELOG.md` обновлён в секции `[Unreleased]`.

## 5. Архитектурные решения (ADR)

`docs/decisions/NNNN-<тема>.md`, статус `proposed → accepted`. Формат: контекст,
решение, альтернативы, последствия. Примеры: `0003-bot-thin-client.md`,
`0005-tgbridge-project.md`, `0007-web-turn-mirroring.md`.

ADR нужен, если решение: меняет модель данных, протокол с DSH, безопасность,
деплой или публичный контракт команд.

## 6. Деплой и откат

Деплой — **только после явного «да» владельца** в чате.

```bash
scripts/deploy-tgbridge.sh                 # check + тесты + smoke + бэкап + рестарт + портал
scripts/deploy-tgbridge.sh --no-restart    # файлы и портал без рестарта
scripts/deploy-tgbridge.sh --skip-smoke    # осознанно, если API DSH недоступен
```

Перед деплоем, меняющим `state.json` (миграции), сделать копию:

```bash
sudo cp -a /opt/stacks/tgbridge/data/state.json \
  /opt/stacks/tgbridge/data/state.json.bak-$(date +%Y%m%d-%H%M%S)
```

Результат записывается в `docs/tgbridge-deploy-log.md`: коммит, время, бэкапы,
проверки, откат.

## 7. Версии и релизы

- Semver: `MAJOR` — несовместимый контракт/миграция без отката, `MINOR` — новая
  возможность, `PATCH` — исправление.
- Версия живёт в `projects/tgbridge/package.json` и отдаётся в `/health`.
- Релиз: обновить `CHANGELOG.md`, поднять версию, тег `tgbridge-vX.Y.Z`,
  задеплоить, записать в deploy-log.
- Ломающие изменения `state.json` — только с кодом миграции и обратной проекцией
  на один релиз.

## 8. Что делать в новой сессии (короткий чек-лист)

1. Прочитать `AGENTS.md`, `projects/tgbridge/CONTEXT.md`, `ROADMAP.md`, этот файл.
2. `git branch --show-current`; создать свою `feat/fix`-ветку от `origin/main`.
3. `cd projects/tgbridge && npm run verify` — зафиксировать базу.
4. Взять один пункт из `ROADMAP.md` (этап 2) или issue; не смешивать темы.
5. Сделать изменение + тест; `npm run verify`.
6. Обновить `CHANGELOG.md` и `docs/`; коммит.
7. Показать владельцу дифф и план деплоя; деплой — после «да».
8. Записать деплой в `docs/tgbridge-deploy-log.md`.

Подробный сценарий с командами — `START-HERE.md`.
