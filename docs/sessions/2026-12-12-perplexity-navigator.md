---
topic: Сессия 2026-12-12: Навигатор по Perplexity
branch: docs/perplexity-portal-4, docs/perplexity-portal-5, docs/perplexity-practice-1, docs/perplexity-practice-2
worktree: не зафиксировано
pr: —
status: архив
date: 2026-12-12
guards: логик 5, навигатор 5, методист 2
legacy: true
---
# Сессия 2026-12-12: Навигатор по Perplexity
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
# Сессия 2026-12-12: Навигатор по Perplexity

Тема: разбор «Навигатора по Perplexity» (PDF на 12.12.2026), затем — задействовать
лимит Computer из тарифа и выложить страницу про это на портале.

## Ветки и PR

| Ветка | PR | Что |
|---|---|---|
| `docs/perplexity-navigator-1` | #450 | разбор навигатора (`DC-72`), два MCP-сервера в `stratum-mcp.md`, скилл `second-opinion` |
| `docs/perplexity-navigator-1` | #451 | запись в историю |
| `docs/perplexity-navigator-3` | #452 | правка строки `DC-72` в матрице, находки стражей в бэклог |
| `docs/perplexity-navigator-4` | #454 | официальные страницы двух MCP-серверов |
| `docs/perplexity-navigator-5` | #455 | карточки Методиста |
| `docs/perplexity-computer-1` | #458 | `docs/perplexity-computer.md` (`DC-73`), страница `/perplexity.html` (`PR-51`, портал 1.17.0) |
| `docs/perplexity-portal-2` | #459 | запись выкладки, статус `PR-51` |
| `docs/perplexity-portal-3` | — | портал 1.18.1: бюджет кредитов, фраза про API MCP, allow моста |

## Что решено

- Решения не меняются: API MCP (`perplexity_ask`) платный и отклонён; интеграция —
  наш мост как коннектор у Perplexity.
- Computer из DSH пока не зовётся: нужен OAuth 2.1 (PKCE, браузерный вход), у клиента
  DSH — статический Bearer. OAuth-мост — P2 в бэклоге.
- Сейчас тариф используется с телефона: Computer → наш мост.

## Открыто

- OAuth-мост к Computer MCP (цена 1–2 сессии, риск allowlist redirect).
- Страница портала проверяется только после входа (Access List, 401 без логина).

## Проверки

CI каждого PR — 8/8; `links-check` и `check-secrets` чисто; выкладка портала —
`deploy-tgbridge.sh --portal-only`, бэкапы `html.bak-20261212-122851` (1.17.0) и
следующий — для 1.18.1.
