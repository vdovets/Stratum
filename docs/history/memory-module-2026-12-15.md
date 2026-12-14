# Память Spiral: модуль (2026-12-15)

Что влито: [#809](https://github.com/vdovets/Stratum/pull/809) — P1 (контракты,
правило в AGENTS.md, свежесть при запросе, вес history/archive, сверка
`model`/`chunkChars`); [#829](https://github.com/vdovets/Stratum/pull/829) — P2
(Kuma «Свежесть памяти», недельный `memory-quality --update-state`); [#830](https://github.com/vdovets/Stratum/pull/830)
— покрытие `AGENTS.md`/`infra`/`projects` и кэш чанка; [#832](https://github.com/vdovets/Stratum/pull/832)
— P3 (BM25 + русский стеммер + RRF, дедуп по файлу, набор 30+3).

## Что стало видно

- `memory-search --query` при отставшем индексе предупреждает и возвращает код 4
  (`--allow-stale` снимает код); `--json` несёт `stale`; `--check`/`--stats`
  называют причину несовместимости. Проверено на живом отставшем индексе
  (15.12: 157 нет, 74 устарело).
- Качество на 12 smoke-вопросах: **Hit@1 8/12, Hit@5 12/12, MRR 0.794, ~2229
  токенов**; `docs/parallel-sessions.md` — в топ-3. В `journal/memory-runs.json`
  три прогона: 4/10 → 4/10 → 8/12 (базовая линия, повтор, P3). Замер снят на
  индексе 451 файла (`builtAt 2026-12-14T04:07Z`) — до пересборки покрытия;
  после `--build` его нужно повторить.
- Расширенный набор B (30 положительных + 3 отрицательных) — отдельная линия:
  на индексе до пересборки Hit@1 13/30, Hit@5 25/30, MRR 0.607; после
  инкрементального `--build` его нужно перемерить.
- Kuma: монитор **«Свежесть памяти» id 31** (push, интервал 7200 с, канал
  «Telegram · тема Алерты»), часовой таймер `memory-freshness.timer` включён на
  хосте; ручной прогон 2026-12-14 21:49 UTC дал `up: индекс собран 17 ч назад`,
  статус в Kuma — UP, `msg=age-17h`. Push-URL — `/etc/stratum/kuma-memory-fresh.push`
  (600). DOWN-ветка старше 36 ч покрыта 8 тестами без сети.
- Покрытие индекса расширено на `AGENTS.md`, `infra/**/*.md`,
  `projects/*/docs/**/*.md`; неизменённые фрагменты переиспользуют векторы.
- В `AGENTS.md` есть правило: сначала `knowledge-map --query` и
  `memory-search --query`, потом читать источник; `--stats`/`--check`.

## Проверка Q4 (сценарий старта)

Новый агент-сценарий (`memory-start-scenario`, 15.12) прочитал `AGENTS.md` §
«Память проекта», первыми выполнил `knowledge-map --query` и `memory-search --query`
по вопросу «правила веток и версий перед PR» (`docs/branch-guard.md` — 3-й в
выдаче), затем открыл первоисточник; `--stats`/`--check` в правиле есть.
Оговорка: общий чекаут `/workspace` отставал от `origin/main` на 11 коммитов —
правило видно в рабочем дереве/после обновления чекаута; его нужно подтянуть.

## Грабли

- `memory-search` и `memory-quality` пока используют старый индекс: после
  расширения покрытия нужен инкрементальный `--build` (ночной таймер или вручную);
  до него цифры набора B — на старом корпусе.
- Kuma-монитор требует 2FA: код вводится через `scripts/ask-secret.sh` и не
  попадает в чат/лог; push-URL копируется в `/etc/stratum/...` без печати.
- `scripts/portal-sync.mjs` всё ещё не считает `scripts/memory-*.mjs` продуктовой
  областью — отдельный долг; страницы памяти обновлены вручную.

## Как проверить

```bash
node --test scripts/memory-search.test.mjs scripts/memory-quality.test.mjs infra/memory-search/freshness.test.mjs
node scripts/memory-quality.mjs
node scripts/memory-search.mjs --query "как синхронизируются параллельные сессии" --top 3
node scripts/kuma-monitor.mjs status 31
systemctl list-timers memory-freshness.timer --no-pager   # на хосте
```

## Откат

- Код и документация — revert соответствующих squash-коммитов (#809, #829, #830, #832).
- Монитор: удалить монитор 31 в Kuma и `/etc/stratum/kuma-memory-fresh.push`;
  таймер: `sudo systemctl disable --now memory-freshness.timer`, удалить юнит/таймер,
  `sudo systemctl daemon-reload`.
- Индекс — производный файл `.cache/memory-index.json`; откат не требует миграции
  данных (после отката кода пересобрать `--build`).
