# Локальная мини-ИИ: таймауты после замера (16.12.2026)

## Что изменено
- `@stratum/token-tweaks` 0.2.1: `AI_TIMEOUT_MS = 30000`, `AI_NUM_PREDICT = 120`; маршрут `/ai/run`, CLI и текст вкладки — 30 с; handoff — 12 с.
- `@stratum/session-handoff` 0.2.1: `polishHandoff`/`makeHandoff` — 12 с, `num_predict` 80.
- `scripts/local-ai-tasks.mjs` и `scripts/token-tweaks-ab.mjs` — таймаут 30 с; галка `localAiExplain` как раньше.
- `docs/agents-global.md` — снапшот сведён с живым `/root/.dsh/AGENTS.md` (строка про авто-красное окно, 2 559 байт).
- Портал: `docs/portal/plugins.md` обновлён, версия 1.42.7 (выкладка — после «да» владельца).

## Замеры до (qwen2.5:1.5b на CPU, 16.12)
Латентность замерена с повышенным таймаутом 45–60 с, чтобы увидеть реальное время; рабочие дефолты до правки — 12 с (handoff 8 с), поэтому в проде был фолбэк.
| Задача | Настройки | Время | Итог до |
|---|---|---|---|
| explain (250 симв.) | 180 ток. / 12 с | 36 с (на 180 ток.) | фолбэк |
| explain | 100 ток. | 16,1 с | фолбэк |
| handoff | 100 ток. / 8 с | 9,2 с | фолбэк |

## После (те же задачи, новые лимиты)
- explain 80 ток. / 30 с — 9,9 с, `localAi:true`; 100 ток. — 11,6 с (было 16,1 с — разброс CPU), `localAi:true`; 120 ток. — 18,6 с, `localAi:true`.
- handoff 80 ток. / 12 с — 4,5 с, `ok:true`.
- A/B `--days 14`: после точки 5 сессий, длинных 1 из 10 нужных; локальная ИИ оборвалась по таймауту (`This operation was aborted`).
- `probe --tools` / `--call sensor_usage` через `laptop-proxy:8412`: мост отвечает, 4 инструмента; квота: Pro Search 200, Deep Research 20.
- `spiral-guards /facts`: 200, `ok:true` (до синхронизации /workspace был `ok:false`).

## Проверка/откат
- Тесты: `node --test infra/dsh-token-tweaks/test/*.test.mjs infra/dsh-session-handoff/test/*.test.mjs scripts/local-ai-tasks.test.mjs scripts/token-tweaks-ab.test.mjs` — 22/22.
- `node scripts/one-gate.mjs` — 10/10 ok (3,2 с); семь пакетов — 33/33.
- После выкладки и рестарта: `/api/stratum-token-tweaks/state` → version 0.2.1; `node scripts/local-ai-tasks.mjs explain ...` → `localAi:true` за ≤30 с; A/B → черновик без abort.
- Откат: `git revert` коммита PR, вернуть файлы плагинов из бэкапа `profile-backups/20261216-local-ai-tweaks` и перезапустить DSH (как после выкладки); галки не менялись.

## Синхронизация и долги
- `/workspace` синхронизирован `git pull --ff-only` до b11666c8; чужие грязные файлы сохранены в `inbox/workspace-dirty-20261216/`.
- Второе мнение: сенсор на ноутбуке отвечает; документ `inbox/second-opinion-global-opt.md` отправляет владелец, ответ — в `inbox/`.
- A/B: ждём ≥10 длинных сессий после 2026-12-16T13:00Z (сейчас после точки 5 сессий, длинных 1).
