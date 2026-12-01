# START-HERE: новая сессия по tgbridge

Короткая инструкция, что открыть и в каком порядке, чтобы новая сессия агента
вошла в контекст без пересказа из чата.

## Что прочитать (по порядку)

1. `AGENTS.md` — правила workspace: ветки, секреты, деплой только после «да».
2. `projects/tgbridge/CONTEXT.md` — где мы сейчас и что дальше.
3. `projects/tgbridge/ROADMAP.md` — этапы и чек-лист этапа 2.
4. `projects/tgbridge/CONTRIBUTING.md` — как вести ветку, PR, релиз.
5. `docs/telegram-bridge-rebind.md` — модель привязок и B1–B12.
6. `docs/tgbridge-deploy-log.md` — что задеплоено, где бэкапы, как откатить.

## Первые команды

```bash
cd /workspace/.worktrees/bindings      # или свой worktree
git branch --show-current              # не main и не чужая ветка
git fetch origin 2>/dev/null || true    # если есть доступ
git worktree add ../bindings-<тема> -b feat/tgbridge-<тема> origin/main
cd ../bindings-<тема>/projects/tgbridge
npm run verify                         # база должна быть зелёной
```

Если GitHub недоступен, работать от локального `origin/main` (он же база PR #1/#2)
и не пушить. Ветку назвать по теме, не переиспользовать чужую.

## Шаг разработки

1. Взять **один** пункт из `ROADMAP.md` → этап 2 (или issue).
2. Сформулировать инвариант: «что должно быть верно всегда». Пример:
   «ответ ассистента из веба приходит в тему ровно один раз».
3. Сначала тест, который падает; потом код.
4. `npm run verify` — зелёный.
5. `CHANGELOG.md` → `[Unreleased]`; при решении — ADR.
6. Коммит по Conventional Commits.
7. Показать владельцу: дифф, риски, план деплоя и отката.

## Шаблон запроса для новой сессии

Скопировать в чат:

> Проект tgbridge. Прочитай AGENTS.md, projects/tgbridge/CONTEXT.md,
> ROADMAP.md, CONTRIBUTING.md, docs/telegram-bridge-rebind.md и
> docs/tgbridge-deploy-log.md. Работай в отдельном worktree, ветка
> feat/tgbridge-<тема>. Сначала npm run verify. Возьми пункт этапа 2:
> <пункт>. Сделай тест и код, обнови CHANGELOG и docs, покажи дифф.
> Деплой — только после моего «да».

## Чего не делать

- Не пушить в `main` и не переключать чужое рабочее дерево.
- Не менять `state.json` руками и не коммитить секреты.
- Не деплоить без «да»; не смешивать рефакторинг и поведение в одном PR.
- Не «улучшать» команды без теста и записи в docs.
