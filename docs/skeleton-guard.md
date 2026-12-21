---
title: Защита скелета агента
updated: 2026-12-21
---

# Защита скелета: правила, скилы, плагины

«Скелет» — то, без чего агент снова начнёт ломаться молча: правила/скилы DSH,
версии плагинов, живой профиль и бюджет контекста. Защита — один детерминированный
гейт (0 ИИ, 0 сети, 0 токенов модели), который запускается в `preflight.sh` и
`pr-ready.mjs` (значит, и в `gh-pr.mjs` до открытия PR).

## Команда

`node scripts/skeleton-guard.mjs [--root <dir>] [--json]` — код 0 только если все
пять проверок зелёные:

| Проверка | Что ловит |
|---|---|
| `required_files` | пропавшие AGENTS.md, skills-check, goal-plan-check, context-budget, goal-plan/zodchy/no-ai-first скилы, docs/plan-and-goal.md, docs/agents-details.md |
| `plan_contract` | исчезновение канона плана («Итог сессии: ИИ/математика» и «Портал: …») хоть в одном из 5 источников правил; «точка сборки» + «Проверки» в `docs/inventory-system.md` |
| `skills` | дубль ключа, `: ` без кавычек, `name != каталог`, `description > 100`, нет name/description — тем же `skills-check.mjs` |
| `plugin_versions` | `package.json != VERSION в index.js` или `!= верх CHANGELOG.md`; критичные плагины без обоих маркеров |
| `context_budget` | `context-budget.mjs --check`: описание скила > 100 симв., каталог > 800 симв. и прочие ошибки бюджета |

Отдельно: `node scripts/plugin-versions.mjs --live` сверяет `~/.dsh/plugins-live/<плагин>`
с `infra/<плагин>` (дрейф staging-копий); запускать после staging/рестарта.

## Живой профиль защищён от агента

`@stratum/control` (0.8.3) требует явного разрешения владельца на `write`/`edit` в
любом режиме для `.dsh/plugins-live/`, `.dsh/profiles/` и `.dsh/AGENTS.md` —
живые плагины, профиль и глобальные правила меняются только скриптом
(`scripts/dsh-install-plugins.sh`, `scripts/agents-global-sync.sh`) и по «да».

## Что это не лечит (долги)

Свернуть плагины-обёртки в Spiral UI, синхронизировать plugins-live с infra и
перезапустить DSH в тихое окно, один источник версий в docs, строгий YAML-парсер,
уточнение классификатора окна, baseline по пресету — список в `docs/backlog.md` (21.12).
Пока плагины не застейджены и DSH не перезапущен, живой процесс работает на старых
модулях: `plugin-versions --live` покажет дрейф.

## Проверки

- `node scripts/skeleton-guard.mjs` — `скелет: ок (5 проверок)`.
- `node --test scripts/skeleton-guard.test.mjs scripts/plugin-versions.test.mjs`.
