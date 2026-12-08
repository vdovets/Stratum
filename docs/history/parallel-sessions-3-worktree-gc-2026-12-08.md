# «Параллельные сессии 3»: уборка деревьев одной командой (2026-12-08)

| Шаг | Результат |
|---|---|
| `scripts/worktree-gc.mjs` | dry-run по умолчанию: что убрал бы и почему; `--apply` удаляет |
| Критерий «влито» | ветки нет на `origin` **и** она была запушена (или её вершина в `main`, или PR merged) |
| Защита | `.agents/worktrees/*`, грязные деревья, ветки на `origin`, закрытый без мержа PR — остаются |
| `--list` | только кандидаты; preflight вызывает его как предупреждение, не удаляет |
| След | `docs/history/worktree-gc-<YYYY-MM>.md`, строка на дерево |
| Тесты | `scripts/worktree-gc.test.mjs`: dry-run, `--apply`, `--list`, грязное дерево |

## Зачем

Squash-мерж не виден в `git branch --merged`, поэтому влитые деревья копились
(`.worktrees/topics-1` и другие). Теперь уборка — команда с доказательством
«влито» и списком «почему оставил».

## Как проверить

```bash
node --test scripts/worktree-gc.test.mjs
node scripts/worktree-gc.mjs --list --no-network   # кандидаты в этом репозитории
node scripts/worktree-gc.mjs                       # dry-run с причинами
```

## Где видно

- команды и тесты — в разделах выше этого файла;
- для проверки: `node --test scripts/worktree-gc.test.mjs` и `node scripts/worktree-gc.mjs --help`;
- правила — в `docs/parallel-sessions.md` и `docs/branch-guard.md` (ссылки в тексте PR).

## Откат

- revert squash-коммита PR: файлы скрипта и тестов возвращаются в прежнее состояние;
  процессные правила в `docs/` остаются текстом и ни на что не влияют.
