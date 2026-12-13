# Карта программы: как обновлять

Источник статусов — `plan.json`. Источник фактов исполнения — `var/spiral/events.jsonl`.
Журнал переходов — `log.jsonl`. Портал только отображает; руками HTML не правим.

## Команды

```sh
node scripts/program.mjs next                  # что делать дальше
node scripts/program.mjs log --limit 20        # последние переходы
node scripts/program.mjs check                 # схема, доказательства, журнал
node scripts/program.mjs set E0.6 doing \
  --note "начал перенос журнала в var/spiral" --evidence docs/spiral/events.md
```

Правила:

- `done` без `--evidence` запрещён; доказательство — путь в репозитории или URL.
- `waived` — только решение владельца; причина обязательна в `--note`.
- Статусы: `todo`, `doing`, `blocked`, `done`, `waived`.
- `plan.json` не переписывается руками; `log.jsonl` — append-only.
- `program-check` в CI: повтор id, неизвестный статус, `done` без доказательства,
  мёртвый путь, битый журнал, устаревший `updated`.
- Событие само не закрывает пункт: статус ставит сессия/владелец, событие — доказательство.

## Слои правды

| Слой | Что хранит | Кто меняет |
|---|---|---|
| `plan.json` | этапы, пункты, статусы, ворота | `program.mjs set` |
| `log.jsonl` | почему статус изменился | `program.mjs set` |
| `var/spiral/events.jsonl` | факты исполнения | `emit()` / CLI |
| `docs/` | доказательства и тексты | сессия |
| портал | отображение | сборка из JSON/log/events |

## Связь с сессиями

- Карта заявок (`scripts/session-claim.mjs`) — кто какой путь держит.
- `docs/backlog.md` — долги; чужую строку не правим, хозяин — та сессия.
- `inbox/duty/ledger.md` — очередь вне git; не вечный носитель.
