---
topic: Хвосты DSH N — токены, статьи, локальный ИИ
branch: feat/dsh-n-tails-1216
worktree: .worktrees/dsh-n-tails-1216
pr: "#904 — влит 4fe1af19"
status: влито
date: 2026-12-16
guards: логик 5, навигатор 8, методист 1
---
# Сессия 2026-12-16 — хвосты DSH N
## Цель и контракт
Цель: замерить пресет minimum, выложить слоган журнала, выпустить темы №90–93 по графику, удалить stratum-mcp, добавить local-ai фолбэк.
Контракт: замер записан, сайт показывает слоган, №90 опубликован, №91–93 в очереди с черновиками, бандл снят, тесты и портал-синк зелёные; не трогаем чужие worktrees, `docs/sessions/active.md` в `/workspace` (в ветке — только сгенерированная строка своей карточки), `git reset --hard`, секреты.
## План
1. Контекст, ledger, история, policy, PROMPT, журнал — done
2. Замер minimum в новой сессии — done (40 инструментов, ≈7,3k)
3. Журнал: слоган, пост №90, анонс, черновики №91–93 — done
4. stratum-mcp снят, log-watch фолбэк local-ai — done
5. Проверки, стражи, портал — pending
## Сделано
- Сессия `agentPreset: minimum`: 40 инструментов, ≈7 320 токенов; расхождение с `preset-report` — долг.
- Журнал: слоган «Математика внутри», пост №90, анонс message 77; черновики №91–93 в `journal/drafts/`.
- `plugin_manager remove_bundle @stratum/dsh-stratum-mcp` — applied.
- `scripts/log-watch.mjs`: OpenRouter → DeepSeek → local Ollama → без ИИ, `--no-local`; тест `clerkChain`.
- Портал: `docs/portal/plugins.md`, `CHANGELOG` 1.41.1, `build.py` VERSION 1.41.1; история и карточка.
## Проверки
- `node --test scripts/log-watch.test.mjs scripts/local-ai.test.mjs` — 9/9; live: `/` слоган=1, `kingdom-of-scripts-1` RU/EN 200, OG 200, feed/sitemap 200.
- `links-check`, `check-secrets`, `inventory --check`, `knowledge-map --check` — зелёные; `portal-sync --check --base origin/main` = 0.
- `journal-check` не гоняли: live J-19 ждёт мержа #903 (finance-tab в ветке, не в main) — не регрессия ветки.
## Открыто
- №91–93 — следующие слоты 0:00/12:00 (черновики готовы); выкладка портала 1.41.1 ждёт «да» владельца.
- долгов заведено: 3 / в очередь: 3 (бюджет витка — 0021).
## Сомнения
- Живой замер minimum выше оценки каталога (профиль несёт больше базовых плагинов); причина — долг на сверку.
- приёмка: 5 вопросов, критерии в `inbox/acceptance/2026-12-16-dsh-n-tails.md`.
## Публикация
нет
## Дифф
- `scripts/log-watch*.mjs`, `docs/`, `journal/entries`, `journal/drafts`, `journal/editorial-log.md`, `journal/topics-backlog.md`.
Простыми словами: пресет измерен честно, журнал получил слоган и новый пост, лишний MCP-бандл убран, а сторож логов не остаётся без подсказки, если облачные ключи молчат.
