# История: research inbox `/inbox`, аудиты плагинов и Share Sheet (сессия «Perplexity MCP 2»)

Дата: 2026-12-07. Сессия — продолжение «Perplexity MCP — мост Stratum»; состояние —
[2026-12-07-perplexity-mcp-2.md](../sessions/2026-12-07-perplexity-mcp-2.md).

## Что сделано

- **`/inbox <url>` в боте (мост 1.15.0)** — слайс 2 research inbox: публичный текст
  статьи или субтитры YouTube (ru → en) → экстрактивная выжимка 3–6 пунктов
  с таймкодами `[м:сс]`/абзацами → JSON-заметка в `projects/crypto/data/research/`
  (gitignored). Поля §3.1, `summary_source: stratum`, `summary_kind: extractive`,
  `verified: false`, `raw_text` + срок 12 месяцев. Честный отказ без текста;
  приватные адреса (SSRF) и share-ссылки Perplexity не читаются. Тесты —
  `test/inbox.test.js` (9), полигон; весь набор 419/419. PR #168 — **мерж за
  владельцем**; деплой бота — после «да».
- **Аудит четырёх плагинов** (`docs/dsh-plugins.md`, раздел 2026-12-07): `dsh-find-plugin`
  0.4.0 — LOW, `dsh-context` 0.91.0 — REVIEW, `dsh-fast` 0.2.33 — LOW,
  `dsh-codex-port` 0.4.25 — REVIEW. Ничего не устанавливалось.
- **Share Sheet на iPhone** (`docs/share-sheet-ios.md`, DC-24): расширения Telegram
  нет, Web Share Target на iOS не работает; штатный путь — «копировать ссылку» → `/inbox`.
- **Мост:** P0 закрыт фактами — Kuma-монитор 21, аудит `client=perplexity`; бандл
  `include:stratum-mcp` активен; health 200, без токена 401.
- **1С-ERP MCP → DSH снят** владельцем 2026-12-07 (решение в `docs/backlog.md`,
  план §10, итоги прошлой сессии).

## PR

| PR | Что | Состояние |
|---|---|---|
| #168 | feat: `/inbox`, слайс 2 (13 файлов) | открыт, checks зелёные, ждёт владельца |
| #169 | docs: 1С снята, состояние сессии | влит squash |
| #170 | docs: аудиты плагинов + Share Sheet (DC-24) | влит; **при красном `links`** (см. ниже) |
| #171 | fix: живые ссылки в share-sheet-ios.md | влит |
| #173 | docs: P0/P2 в бэклоге, статусы сессии | влит |

## Найдено и исправлено

- PR #170 влился авто-мержем при **красном** job `links`: в наборе обязательных
  проверок ruleset `main` только `verify`, `plugins`, `static`, `secrets`, `title`,
  а `links` и `build` — нет. Ссылки починил отдельным PR #171; предложение
  владельцу — добавить `links` в обязательные (ruleset — `.github/`, только владелец).

## Уборка

- Удалены деревья и ветки: `.worktrees/mcp-2-docs` (`docs/mcp-2-1`),
  `.worktrees/docs-p2` (`docs/mcp-2-p2-1`), `.worktrees/fix-links` (`chore/links-sheet-1`) —
  все PR влиты. Осталось `.worktrees/inbox-2` (`feat/inbox-slice-2-1`) до мержа PR #168.
- Ветка `docs/perplexity-mcp-2-start` в `.agents/worktrees/stratum-mcp-7` — от прошлой
  сессии; снимает её хозяин темы.
