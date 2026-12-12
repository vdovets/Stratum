# Навигатор по Perplexity: разбор в docs/ и уточнение MCP-заметок

Дата: 2026-12-12. Сессия «Навигатор по Perplexity».

Владелец прислал PDF «Навигатор по Perplexity (на 12.12.2026)» (14 страниц, собран самим
Perplexity) и выбрал два варианта ответа: «1 и 3» — разбор в `docs/` и обновление
документов про Perplexity.

## Что влито

| PR | Ветка | Коммит в `main` | Что |
|---|---|---|---|
| #450 | `docs/perplexity-navigator-1` | `3b08a9b` | документ `docs/perplexity-navigator.md` (`DC-72`), подраздел про два MCP-сервера в `docs/stratum-mcp.md`, уточнение `second-opinion`, реестр `DC-72`, матрица, строка сессии |

## Что выяснено из навигатора

- У Perplexity **два разных MCP-сервера**: Computer MCP (покрыт тарифом, расход — кредиты)
  и API MCP `https://api.perplexity.ai/mcp` (`perplexity_ask/reason/research/context`,
  Streamable HTTP, OAuth или API-ключ; **тарифом не покрыт**). Направление нашей интеграции
  обратное — наш сервер как custom connector, — и решение 05.12 «отдельный API-ключ не берём»
  остаётся в силе.
- Проекты (бывшие Spaces) — та же модель, что у нас в репозитории: Instructions до 8 000
  символов, Files, Brain, Skills, Connectors.
- Рекомендации вендора по безопасности (внешний текст — данные, «спроси перед действием»,
  чувствительное — локально) совпадают с нашими правилами.
- Официальных чисел лимитов Pro/Max нет (есть только у Enterprise); кредиты Computer —
  диапазоны, точное место проверки — Usage в аккаунте.

## Проверки

`node scripts/links-check.mjs` — чисто (446 файлов); `node scripts/check-branch.mjs` —
0 ошибок; `bash scripts/check-secrets.sh` — чисто. CI PR #450 — 8/8 зелёных, squash-мерж.

## Уборка

Дерево `.worktrees/perplexity-navigator-1` и локальная ветка удалены после мержа;
`.worktrees/perplexity-navigator-2` (эта запись) — удаляется после мержа.

Деплой не требовался: изменения только в документации.
