# Плагины из интернета — правила стража, два плагина, скиллы

Дата: **2026-12-06**. Две ветки, два PR: [#117](https://github.com/vdovets/Stratum/pull/117)
(правила стража + разбор плагинов) → squash `b7aaf88`;
[#121](https://github.com/vdovets/Stratum/pull/121) (проектные скиллы + запись
о установке) → squash в `main`.

## Что сделано

| Что | Где |
|---|---|
| Разбор ролика Миллер (17 плагинов), обзор наборов скиллов Claude, сверка настроек rc.5 | `docs/dsh-plugins.md` |
| Каталог необратимых шагов и защищённые пути `write`/`edit` (`@stratum/control` 0.5.0) | `infra/dsh-control`, `docs/control-and-safety.md` §25 |
| Установка `dsh-diff-approval` 0.37.6 и `dsh-trust-check` 0.2.8 | профиль `web`, запись — `docs/dsh-plugins.md`, `docs/control-and-safety.md` §26 |
| `skill-filesystem` включён, четыре скилла `.agents/skills` | `docs/skills.md`, `docs/recon` (DC-20) |

## Проверки

- `infra/dsh-control`: 47 тестов, 0 падений (13 новых в `test/guard-catalog.test.mjs`).
- CI PR #117: `verify`, `plugins`, `static`, `secrets`, `build`, `title` — зелёные.
- После установки: веб отдаёт 401 без токена, в `/root/.dsh/web.log` нет
  «Failed to load plugins»; каталог скиллов сессии показал `preflight`,
  `plugin-audit`, `recon`, `deploy-check` без перезапуска (провайдер подхватил файлы).

## Уборка

| Шаг | Результат |
|---|---|
| Ветки `feat/plugin-guard-1`, `feat/project-skills-1` | влиты squash-мержами, удалены |
| Деревья `.worktrees/plugin-guard`, `.worktrees/project-skills` | удалены |
| `docs/sessions/active.md` | строка не заводилась: тема закрыта в тот же день, запись — здесь |
| Эта запись | `docs/history/plugin-line-2026-12-06.md` |

## Что осталось

- Перезапуск контейнера `dsh` — host-половина `@stratum/control` 0.5.0 вступит
  в силу (правила каталога). Проверка: `plugin-ready` версии 0.5.0 в
  `docs/audit/<месяц>.jsonl` и карточка на `curl … | sh` в полном доступе.
- Скиллы `/code-review` и `web-design-guidelines` — взять как текст (в бэклоге).

## Продолжение: ещё два скилла (06.12, `feat/review-skills-1`)

- `code-review` — две оси (правила проекта и задача), два субагента параллельно;
  перенесено текстом из `mattpocock/skills`.
- `ui-review` — чек-лист интерфейса под статические страницы; сжато из
  Web Interface Guidelines (`vercel-labs/agent-skills`).
- `docs/skills.md` и строки `DC-20` обновлены: 6 скиллов.

## Уборка (продолжение, после PR #122 и #124)

| Шаг | Результат |
|---|---|
| PR [#121](https://github.com/vdovets/Stratum/pull/121), [#122](https://github.com/vdovets/Stratum/pull/122), [#124](https://github.com/vdovets/Stratum/pull/124) | влиты squash-мержами |
| Ветки `feat/project-skills-1`, `docs/cleanup-plugin-line`, `feat/review-skills-1` | удалены |
| Деревья `.worktrees/project-skills`, `.worktrees/plugin-line-docs`, `.worktrees/review-skills` | удалены |
| Каталог скиллов после мержа | 6 скиллов, `/ui-review` и `/code-review` загружаются |

## Итог по перезапуску 06.12

`plugin-ready` в `docs/audit/2026-12.jsonl` — версия **0.5.0** (было 0.4.1):
host-половина `@stratum/control` с новыми правилами поднялась. Веб — 401 без токена,
`/root/.dsh/web.log` без ошибок, мост `/health` — `{"ok":true,...}`.

## Уборка (третья, после PR #125)

| Шаг | Результат |
|---|---|
| PR [#125](https://github.com/vdovets/Stratum/pull/125) | влит squash-мержем |
| Ветка `docs/history-cleanup-2`, дерево `.worktrees/history-2` | удалены |
| Правило ревью и промт среза | PR с `AGENTS.md` «Ревью — часть PR» и `docs/prompts/portal-ui-sweep.md` |
