---
topic: E6.19 Лог-сторож и клерк
branch: docs/e619-live-21
worktree: .worktrees/e619-live
pr: #1159
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.19: пороги/diff/дедуп, классы A/B/C, sanitize, клерк 2–5k без инструментов, история в UI
долгов заведено: 0 / в очередь: 0
---
# E6.19: Лог-сторож и клерк — 2026-12-21
## Цель и контракт
Закрыть E6.19: `scripts/log-watch.mjs` — regex/коды/пороги + diff с прошлым запуском + state.json (дедуп); «норма — тишина», проблема — notify в Telegram/почту; при аномалии — локальные эмбеддинги (bge-m3) top-3–5 похожих, микровызов LLM 2–5k входа, sanitize(), без инструментов; секреты никогда; классы A/B/C из 0019; Spiral UI показывает алерты/историю; тесты; без полноценной сессии.
## Сделано
1. log-watch.mjs: порог `--threshold` (3 сбоя/день или ≥2 при доле ≥50%), `snapshotRuns`/`diffSnapshots` + `state.lastSnapshot`, diff в отчёте/JSON; дедуп `state.seen` сохранён.
2. Классы A/B/C по 0019 §6: `dataClass` (B — логи, C — секретные строки: token/api_key/secret/password/authorization/bearer, ключи, приватные ключи), `safeLine` обезличивает; C не идёт в промт модели (счётчик скрытых), отчёт/уведомления — только обезличенный текст; сырых секретов нет в state/history.
3. Похожие: top-5 (memory-search bge-m3, локально); клерк — один микровызов 2–5k входа (sanitize + усечение), без инструментов, OpenRouter → DeepSeek → локальный Ollama (--no-local), отказ не отменяет сигналы; норма — тишина; notify TG/почта только при новых сигналах.
4. История алертов: `inbox/reglament/watch-history.jsonl` (ts, сигналы, классы A/B/C, задачи, diff, клерк ok/model/tokens/promptTokens, sent, dry) — только при сигналах, без сырых строк/секретов.
5. Spiral UI 0.10.8: `GET /api/stratum-spiral-home/reglament` → `watch` (lastCheck, seen, lastSnapshot, последние 10 записей истории); блок «Лог-сторож» в «Задачах» → «Регламент → скрипты».
6. Тесты: log-watch 12 (было 9), reglament 5, Spiral UI 100/100; log-watch.test добавлен в CI; docs/tasks/README обновлён (порог/diff/классы/история).
6.1. Выложено 21.12: PR https://github.com/vdovets/Stratum/pull/1159 (squash 603c31bd); рестарт DSH verify ok ts 16:34:10Z (0.10.8, pub 401); GET /reglament: version 0.10.8, watch present/lastCheck 16:27:32Z/seen 107/history 0 (без сырых строк); economy 200 ok; dry-фикстура: anomalies 5, classes B:4 C:1, diff +3/+2, секрет отсутствует в out/history/state, C-строка обезличена; случайный root state.json удалён из репо.
7. Документы: docs/history/2026-12-21-logwatch-clerk.md, docs/portal/plugins.md (секция E6.19, 0.10.8 в PR), docs/dsh-plugins.md (0.10.8), docs/program/plan.json (E6.19 doing; current E6.19, next E6.20).
8. Следующий шаг — E6.20 (см. план; current E6.19 → E6.20 после live).
9. Итог сессии: ИИ/математика — пороги/diff/классы, клерк 2–5k; без ИИ — log-watch, sanitize, дедуп, тесты, история, UI-снимок.
10. Портал: docs/portal/plugins.md — секция «Лог-сторож и клерк» (E6.19, 21.12.2026).
## Проверки
`node --test scripts/log-watch.test.mjs` 12/12; `infra/spiral-home/test/reglament.test.mjs` 5/5; Spiral UI 100/100; живой dry-прогон с фикстурой (temp state): пороги/diff/классы/C-обезличивание; links-check/структура/каталоги/стражи — перед PR.
## Сомнения
A-класс в сторо́же не встречается (логи внутренние B), оставлен в контракте/счётчике; порог 3/день и ≥50% — эвристика (--threshold); diff по окну дней, не с прошлого часа; history пишется и при dry (dry:true); C-строки обезличиваются sanitize и не уходят во внешние модели; локальный memory-search получает только обезличенный запрос. Клерк остаётся микровызовом (не сессия).
## Публикация
603c31bd
## Дифф
scripts/log-watch.mjs, scripts/log-watch.test.mjs, infra/spiral-home/{reglament.mjs,client.js,index.js,package.json,CHANGELOG.md,test/reglament.test.mjs,test/spiral-home.test.mjs,test/finance.test.mjs,test/memory.test.mjs,test/noai.test.mjs,test/state.test.mjs}, .github/workflows/plugins-ci.yml, docs/history/2026-12-21-logwatch-clerk.md, docs/portal/plugins.md, docs/dsh-plugins.md, docs/tasks/README.md, docs/program/plan.json, docs/sessions/2026-12-21-logwatch-clerk.md, docs/scripts/registry.json, docs/sessions/active.md, docs/recon/inventory.json.
## Долги
- нет; проверено: агент 2026-12-21, E6.19 без новых долгов (эвристика порогов/класс A — в сомнениях).
Простыми словами: лог-сторож теперь ловит пороги и diff, классифицирует данные A/B/C, прячет секреты от модели и уведомлений, зовёт клерка одним коротким вызовом без инструментов и пишет историю алертов; Spiral UI показывает последнюю проверку и историю без сырых строк.
Без ИИ: regex/коды/пороги/diff, дедуп, sanitize, классы, история, тесты и снимок UI — скриптами (0 токенов модели); ИИ — только 1–2 предложения клерка при аномалии (2–5k входа).
