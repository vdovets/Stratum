# ИИ-разгрузка галками, статья часть 2 и handoff (16.12.2026)

## Что добавлено
- `@stratum/token-tweaks` 0.2.0: вторая вкладка «ИИ-разгрузка» — мастер + галки `localAiHandoff`, `localAiDebts`, `localAiFacts`, `localAiExplain`, `localAiReport`. По умолчанию задачи выключены; мастер включён. `ai.mjs`: qwen2.5:1.5b, таймаут 12 с, детерминированный фолбэк; `POST /api/stratum-token-tweaks/ai/run`; `scripts/local-ai-tasks.mjs`.
- `@stratum/session-handoff` 0.2.0: галка `localAiHandoff` включает необязательный черновик «Что сделано» (таймаут 8 с), при сбое — прежний детерминированный handoff.
- `scripts/token-tweaks-ab.mjs` читает `localAiExplain` из `var/token-tweaks.json`; `--local-ai` остаётся явным флагом.
- Второе мнение Perplexity — долг в `inbox/duty/ledger.md`; статья №96 — в `journal/topics-backlog.md`.

## Проверка/откат
- `node --test` семи пакетов — 30/30; `infra/dsh-*` — 236 pass; полный гейт `node scripts/one-gate.mjs` — 10/10 ok; `local-ai-tasks` — 3/3.
- Галка выключает задачу → детерминированный фолбэк; откат плагина — бэкап профиля и снятие вкладки.
