# 2026-12-16: страж AGENTS, помощник ритуалов и шаблон моста

## Что
- `scripts/agents-rule-guard.mjs`: diff AGENTS.md против `origin/main`; новая строка правила без ссылки/скрипта — красным; добавлен в one-gate.
- `scripts/session-ritual.mjs`: `--start` — чек-лист, `--check` — карточка ветки, индекс и журнал Спирали.
- `docs/templates/external-bridge.md`: чек-лист одного файла-комбайна; реестр опыта +3 записи.

## Где видно
- Портал 1.42.13, `docs/portal/plugins.md`; `docs/admin-scripts.md`.

## Проверки
- `node --test scripts/agents-rule-guard.test.mjs scripts/session-ritual.test.mjs`; `node scripts/experience.mjs --check`; one-gate (11 проверок).

## Откат
- `git revert` PR; живые сервисы не менялись.
