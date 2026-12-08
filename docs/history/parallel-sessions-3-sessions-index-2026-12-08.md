# «Параллельные сессии 3»: один писатель `active.md` (2026-12-08)

| Шаг | Результат |
|---|---|
| Шапка сессии | `docs/sessions/*.md` начинаются с `---`: `topic`, `branch`, `worktree`, `pr`, `status`, `date` |
| `scripts/sessions-index.mjs` | собирает таблицу `active.md` между маркерами `<!-- sessions:start/end -->` |
| `--check` | ловит ручную правку и расхождение; в CI-job `versions` каждый PR |
| «влито» | строка снимается сама — файл сессии остаётся историей |
| Миграция | шапки добавлены триплексу-6 и Perplexity MCP 2; старые файлы без шапки — «история, не в индексе» |

## Зачем

`active.md` правили руками все сессии сразу: за 07.12 это дважды дало конфликт
rebase. Теперь каждая сессия правит шапку своего файла, таблица — производная,
а `--check` в CI не даёт ей разойтись.

## Как проверить

```bash
node --test scripts/sessions-index.test.mjs
node scripts/sessions-index.mjs --check
```

## Где видно

- команды и тесты — в разделах выше этого файла;
- для проверки: `node --test scripts/sessions-index.test.mjs` и `node scripts/sessions-index.mjs --help`;
- правила — в `docs/parallel-sessions.md` и `docs/branch-guard.md` (ссылки в тексте PR).

## Откат

- revert squash-коммита PR: файлы скрипта и тестов возвращаются в прежнее состояние;
  процессные правила в `docs/` остаются текстом и ни на что не влияют.
