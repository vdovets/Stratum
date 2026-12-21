# E6.19 — Лог-сторож и клерк (2026-12-21)

## Что сделано
- `scripts/log-watch.mjs` доработки (без полноценной сессии, 0 токенов на обычный прогон):
  - порог `--threshold` (по умолчанию 3): сигнал по задаче, если сбоев ≥ порога или ≥2 при доле ≥50% за окно `--days` (по умолчанию 1 день); ключ `threshold:<task>:<день>:<сбои>:<всего>` → state.json-дедуп, повтор в тот же день/состояние не шлётся, рост сбоев — новый сигнал;
  - diff с прошлым запуском: `snapshotRuns` + `diffSnapshots` (всего/сбои по задачам), сохраняется `state.lastSnapshot`; diff показывается в отчёте/JSON и при «норма — тишина» (JSON);
  - классы данных по 0019 §6: `dataClass` — A публичное / B внутреннее / C секреты; логи регламента — B, секретные строки (token/api_key/secret/password/authorization/bearer, ключи sk-/ghp-/xoxb-, приватные ключи) — C; `safeLine` обезличивает каждую строку; C-сигналы не попадают в промт модели (только счётчик «C-сигналы скрыты»), отчёт/уведомления печатают только обезличенный текст; сырые секреты не пишутся ни в отчёт, ни в state/history;
  - похожие инциденты: top-3–5 (до 5) через локальный memory-search (bge-m3), `--allow-stale`; клерк — один текстовый микровызов (2–5k входа, `buildClerkPrompt` sanitize + усечение), без инструментов, цепочка OpenRouter → DeepSeek → локальный Ollama (`--no-local` отключает), при отказе сигналы всё равно уходят;
  - «норма — тишина» сохранена: при отсутствии новых сигналов печатается только эта строка (JSON — `silent:true` + diff/snapshot); notify в Telegram/почту только при новых сигналах;
  - история алертов: `inbox/reglament/watch-history.jsonl` — `{ts, anomalies, classes A/B/C, tasks, diff, clerk {ok,model,tokens,promptTokens}, sent, dry}` без сырых строк/секретов (только при сигналах).
- Spiral UI 0.10.8: `GET /api/stratum-spiral-home/reglament` отдаёт `watch` (lastCheck, seen, lastSnapshot, history последних 10 записей без сырых строк/секретов); в «Задачах» → «Регламент → скрипты» блок «Лог-сторож»: последняя проверка, сигналов в памяти, история (сигналы, классы A/B/C, задачи, клерк ok/model/tokens, каналы отправки, dry); норма — тишина.
- Тесты: `scripts/log-watch.test.mjs` 12 (было 9: +классы/safeLine, snapshot/diff/пороги, C не уходит модели/отчёт обезличен/классы); `infra/spiral-home/test/reglament.test.mjs` 5; Spiral UI 100/100; `scripts/log-watch.test.mjs` добавлен в CI (`plugins-ci.yml`).
- Прочее: `scripts/log-watch.mjs` не создаёт постоянную сессию DSH — только systemd-таймер `log-watch.timer` и один микровызов клерка при аномалии; все проверки без модели.

## Как проверить
`node --test scripts/log-watch.test.mjs infra/spiral-home/test/reglament.test.mjs`; `node --test infra/spiral-home/test/*.test.mjs`; живой прогон сторожа без изменения state:
`mkdir -p .cache/e619/logs && printf 'ERROR: test\n' > .cache/e619/logs/demo.log && node scripts/log-watch.mjs --dry --no-clerk --no-local --json --state .cache/e619/state.json --runs .cache/e619/runs.jsonl --logs .cache/e619/logs --days 1` (в JSON — classes A/B/C, diff, snapshot; history — `.cache/e619/watch-history.jsonl`); C-строка (`FAIL token=...`) должна быть обезличена и не попадать в промт клерка.
После выкладки: `GET /api/stratum-spiral-home/reglament` → `watch` с lastCheck/историей (после ближайшего часового прогона таймера или тестового dry-прогона в отдельном state).

## Откат
Код и Spiral UI — revert PR + бэкап Spiral UI 0.10.7 (`.cache/backups/20261221-spiral-home-0108/spiral-home`) и рестарт DSH; `inbox/reglament/watch-history.jsonl` — новый файл (удалить при отказе от истории), `watch-state.json` обратно совместим (seen/lastCheck, новые поля lastSnapshot игнорируются старой версией); секреты не менялись, профиль не менялся.

## Сомнения
Классы A/B/C — по 0019 §6 (A публичное / B внутреннее / C секреты); логи регламента по природе B; A в сторо́же не встречается (класс оставлен в контракте и счётчике). Порог 3 сбоя/день или ≥50% при ≥2 — эвристика, настраивается `--threshold`; diff считается по окну `--days`, а не с прошлого часа (порог/рост за день). `watch-history.jsonl` пишется только при сигналах; dry-прогон тоже добавляет запись (dry:true) — это видно в UI. Секреты в C-строках обезличиваются sanitize() и не отправляются внешним моделям; локальный memory-search получает только обезличенный запрос.

## Выложено 21.12
- PR https://github.com/vdovets/Stratum/pull/1159 влит: squash `603c31bd`; Spiral UI 0.10.8 в live; бэкап 0.10.7 — `.cache/backups/20261221-spiral-home-0108/spiral-home`; рестарт DSH: `.cache/dsh-restart-0108-status.json` → `{"ok":true,"ts":"2026-12-21T16:34:10Z","version":"0.10.8","pub":"401"}`; verify-spiral-0108 ok (spiral 0.10.8, reglament/1, handoff 0.2.5, карточка 36 строк, presets 5, gatewayServers 9, gatewayTools 3, rules 30, skills 14, tasks 35, watchdog 0).
- API: `GET /api/stratum-spiral-home/reglament` 200 — version 0.10.8, schema reglament/1, counts tasks 35/host 32/dsh 3/mechanical 24/candidates 0/dshActive 3; `watch`: present true, lastCheck 2026-12-21T16:27:32.479Z, seen 107, lastSnapshot null, history 0 (норма — тишина; сырых строк/секретов нет); `GET /economy` 200 ok. Весь ответ не содержит сырых секретов.
- Живой dry-прогон с фикстурой в `.cache/e619-live-*` (боевой `inbox/reglament/watch-state.json` не тронут): anomalies 5, classes `{A:0,B:4,C:1}`, diff `{total:3,failed:2}`, threshold 3; C-строка `FAIL token=<redacted:kv-secret>`; `secretInOut/Hist/State=false`. Порог/дедуп/history проверены.
- PR #1159 по ошибке добавил в корень репозитория `state.json` (пустой снимок `{version:1,lastCheck,seen:{},lastSnapshot:{total:0,failed:0}}`, секретов нет) — удалён этим docs-PR; в `.gitignore` добавлен `/state.json`, чтобы случайный запуск без `--state` не попадал в git.
- Откат: восстановить Spiral UI 0.10.7 из `.cache/backups/20261221-spiral-home-0108/spiral-home` и рестарт DSH скриптом; `inbox/reglament/watch-history.jsonl` — новый (можно удалить), `watch-state.json` обратно совместим; профиль не менялся.
