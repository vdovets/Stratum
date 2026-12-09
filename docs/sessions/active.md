# Активные сессии

Одна строка на сессию. Свою строку правит только её сессия; при конфликте —
rebase и обе строки сохранить (`docs/parallel-sessions.md`, п. 11).
Одновременно не больше двух строк; 2026-12-07 владелец открыл ещё сессии по отдельным
промтам — строки снимаются своими сессиями после мержа.

| Тема | Ветка | Дерево | PR | Статус | Обновлено |
|---|---|---|---|---|---|
| tgbridge: группы и инструменты Telegram | `feat/tgbridge-groups-1` + `feat/tgbridge-telegram-tools-1` | `.agents/worktrees/tgbridge-groups-1`, `.agents/worktrees/feat/tgbridge-telegram-tools-1` | #307, #309 | ждёт ревью | 2026-12-09 |
| Perplexity MCP 2 — мост Stratum | `feat/inbox-slice-2-1` (слайс 2) + `docs/mcp-2-1` (аудиты, Share Sheet) | `.worktrees/inbox-2`, `.worktrees/mcp-2-docs` | #168 (слайс 2, ждёт владельца), #169 влит, #170 (аудиты, Share Sheet) | P0 закрыт фактами (стек 15, NPM 15, серт 17, health 200, аудит client=perplexity, Kuma 21); слайс 2 в PR #168, 1С снята; аудиты 4 плагинов и Share Sheet в #170; дальше P2 (портал, нагрузка, ротация, бэкап) и деплой бота 1.15.0 после «да» | 2026-12-07 |

## Как заполнять

- Ветка — та, что создана этой сессией (`feat|fix|chore|docs/…`), не чужая.
- Дерево — `.worktrees/<тема>`; после мержа строку удалить.
- PR — номер и ссылка, как только открыт.
- Статус: `в работе`, `ждёт ревью`, `влито`, `припарковано`.

<!-- sessions:start -->
> Сгенерировано `node scripts/sessions-index.mjs` из `docs/sessions/*.md`.
> Правьте **файл своей сессии** (шапку `---`), а не этот файл: индекс перезаписывается.

| Тема | Ветка | Дерево | PR | Статус | Обновлено |
|---|---|---|---|---|---|
| Планер — интеграция Plane 2 (HTTPS, агент, webhook, дайджест) | `feat/plane-integration-2` | `.worktrees/plane-2` | #301 | в работе | 2026-12-09 |
| Параллельные сессии 3 — претензии, мерж, уборка | `feat/parallel-sessions-3` | `.worktrees/parallel-sessions-3` | #204, #205, #206, #208, #210, #211 | в работе | 2026-12-08 |
| Система задач: Битрикс24 или своё | `docs/bitrix24-crm-2` | `.worktrees/bitrix24-crm-1` | #226 | ждёт ревью | 2026-12-08 |
| Perplexity MCP 2 — мост Stratum | `feat/inbox-slice-2-1 + docs/mcp-2-1` | `.worktrees/inbox-2 + .worktrees/mcp-2-docs` | #168, #170 | ждёт ревью | 2026-12-07 |
| tgbridge — группы по проектам (задание 4) | `feat/tgbridge-groups-1` | `.agents/worktrees/tgbridge-groups-1` | #307 (groups), #309 (tools) — влиты squash 2026-12-09 | влито и выложено (1.20.0) | 2026-12-09 |
| Триплекс — этап 6 (живой прогон S1–S11) | `docs/triplex-6-close` | `.worktrees/triplex-6-close` | #194, #195, #197, #198, #200, #201, #202, #203, #212 — влиты | прогон закрыт 09.12 (хвост проверен в сессии «Триплекс 7») | 2026-12-08 |
<!-- sessions:end -->
