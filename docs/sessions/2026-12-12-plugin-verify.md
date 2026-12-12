---
topic: Проверка имён плагинов — scripts/plugin-verify.mjs
branch: feat/plugin-verify-14
worktree: не зафиксировано
pr: —
status: скрипт и тесты готовы, ждёт мержа владельцем (.github)
date: 2026-12-12
guards: не прогонялись
legacy: true
---
# Проверка имён плагинов — scripts/plugin-verify.mjs
## Цель и контракт
Карточка велась до скелета: цель и контракт отдельно не записаны, факты — в архиве ниже.
## Проверки
Отдельно не зафиксированы; что запускалось — видно в архиве.
## Сомнения
нет
## Публикация
нет
## Дифф
см. архив ниже
приёмка: не проводилась (карточка до скелета)
Простыми словами: карточка перенесена в скелет, исходный текст сохранён ниже без правок.
## Архив (до скелета)
# Сессия 2026-12-12 — маленькое дело из находки стража

Владелец решил: плагины не ставим; MCP-кандидаты обсуждаем; карточку стража про
ручную проверку имён — делаем.

## Сделано

- `scripts/plugin-verify.mjs`: имя → вердикт (OK/MISSING/PLACEHOLDER/TINY), версия,
  дата, загрузки/нед, ★, дата пуша; `--json`, `--catalog`, `--token`; код 1 при MISSING.
- `scripts/plugin-verify.test.mjs`: 8 тестов на чистые функции (скоупы, версии,
  вердикты, заглушки, таблица). Шаг добавлен в `.github/workflows/plugins-ci.yml`.
- Решение «ничего не ставим» и раздел про скрипт — в `docs/dsh-plugins.md`.

## Проверки

- `node --test scripts/plugin-verify.test.mjs` — 8/8.
- Живой прогон: `dsh-market` MISSING, `dsh-dcp` PLACEHOLDER, `@aiwayds/dsh-dcp` OK.
- links-check — чисто; check-secrets — чисто; sessions-index — пересобран.

## Открыто

- PR мержит владелец: в диффе `.github/workflows/plugins-ci.yml` (правило 12).
- MCP-кандидаты (`@playwright/mcp`, docker, ssh, filesystem) — обсуждение, решения нет.

## Дифф

- `scripts/plugin-verify.mjs`, `scripts/plugin-verify.test.mjs`,
  `.github/workflows/plugins-ci.yml` (+4), `docs/dsh-plugins.md`, карточка, `active.md`.
