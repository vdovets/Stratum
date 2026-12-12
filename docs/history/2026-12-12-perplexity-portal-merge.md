# Perplexity Computer: документ и страница портала

Дата: 2026-12-12. Сессия «Навигатор по Perplexity», продолжение.

Владелец: «каждый месяц у нас есть лимит, входящий в тариф… это по сути второй агент
внутри Perplexity — давай задействуем… дай примеры сценариев… тут только вопрос
безопасности» и «не забывай вести наш портал, выкладывать в своём разделе».

## Что влито

| PR | Ветка | Коммит в `main` | Что |
|---|---|---|---|
| #458 | `docs/perplexity-computer-1` | `0ca17da` | документ `docs/perplexity-computer.md` (`DC-73`), страница `/perplexity.html` (`PR-51`, портал 1.17.0), провал потом исправлен: ссылка `/mcp.html` → `mcp.html` |

## Что выяснено (официальная документация Computer MCP)

- Адрес `https://www.perplexity.ai/rest/computer/mcp`, Streamable HTTP.
- Вход — **OAuth 2.1 + PKCE** (scope `asi:query`), API-ключ не принимается; redirect —
  только `localhost`/`127.0.0.1` или allowlist. Поэтому клиент DSH (статический Bearer)
  **пока не может** звать Computer напрямую.
- `usage_get` — остаток кредитов (только чтение); `incognito` — без памяти и публикации,
  24 часа; без MCP Tasks вызов ждёт до 2 минут, статус — `read_thread`.
- Направление «телефон → Computer → наш мост» работает уже: коннектор `stratum` подключён.

## Выкладка

`scripts/deploy-tgbridge.sh --portal-only`: сборка на хосте, 51 страница, `v1.17.0`,
коммит `0ca17da`, бэкап статики `html.bak-20261212-122851` (UTC, 15:28 МСК). Файл на хосте
`/opt/stacks/portal/html/perplexity.html` — 10 109 байт, в подвале `v1.17.0`;
`https://core.offlinenet.io/perplexity.html` за Access List — без логина 401 (так и надо).
Выкладка — по указанию владельца от 12.12: «не забывай вести наш портал, всё там
выкладывать».

Вторая выкладка — 1.18.1, 2026-12-12 16:01 МСК, бэкап `html.bak-20261212-130131`:
блок бюджета на `/perplexity.html`, фраза про API MCP на `/second-opinion.html`.
`ui-review` по собранным страницам — 0 дефектов.

## Проверки

CI PR #458: портал собрался и `test_portal` прошёл (первая попытка упала на ссылке
`/mcp.html` — поправлено на относительную). `links-check` — чисто; `check-secrets` — чисто.

## Уборка

Деревья `.worktrees/perplexity-computer-1` и `.worktrees/perplexity-portal-2` удалены,
ветки тоже.

## Что дальше

OAuth-мост к Computer MCP — P2 в бэклоге (цена, риск allowlist, проверка через
`usage_get` из DSH). Пока тариф используется только с телефона.
