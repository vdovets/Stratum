# Память Spiral 2 — пересборка индекса и возврат качества (2026-12-16)

## Что

- Индекс памяти пересобран с нуля по живому `docs/` (main): было 632 файла /
  3388 фрагментов (04:12 UTC), стало **725 файлов / 3653 фрагмента** (19:17 UTC,
  дрейф 0, `bge-m3`, v3, 1500 симв., ~4.1 МБ фрагментов).
- После роста корпуса старый гибрид RRF давал smoke Hit@1 **5/12** (recovery и
  telegram-bridge на rank 4). Ранжирование `scripts/memory-search.mjs` переведено
  на уровень документа: `max(косинус по фрагментам) + 0.15 × min–max BM25(top-2
  фрагментов)` × вес источника; выбран лучший фрагмент файла. 12 smoke-вопросов
  не менялись.
- Замеры записаны в `journal/memory-runs.json`, `journal/memory-runs-expanded.json`
  и `docs/spiral/state.json` (`memory`, `memory_expanded`); таблица на портале
  `docs/portal/memory.md` не обновлена — путь под заявкой соседней сессии (d7d7a719).

## Где видно

| Набор | Hit@1 | Hit@5 | MRR | Токенов | Примечание |
|---|---|---|---|---|---|
| smoke (12) | 8/12 | 12/12 | 0.819 | ~2429 | recovery rank 1, telegram-bridge rank 1, parallel-sessions rank 3 |
| expanded B (30) | 17/30 | 29/30 | 0.767 | ~2484 | было 13/30 и 25/30; промах: реестр контура (rank 0) |

## Как проверить

```bash
node scripts/memory-search.mjs --check            # 725 документов, расхождений 0
node scripts/memory-quality.mjs                   # smoke: Hit@1 8/12, Hit@5 12/12
node scripts/memory-quality.mjs --set expanded    # B: Hit@1 17/30, Hit@5 29/30
node --test scripts/memory-search.test.mjs scripts/memory-quality.test.mjs
```

Приёмка — `inbox/acceptance/2026-12-16-memory-spiral-2.md` (3/3).
Замеры относятся к индексу 725/0 от 19:17 UTC; после них main продолжил расти
(на 19:49 — 730 файлов/3669 фрагментов, дрейф 19 из-за параллельных мержей) —
ночной таймер 04:20 или `node scripts/memory-search.mjs --build --force` догонят.

## Как откатить

- Ранжирование: `git revert` коммита `fix(memory-search): rank documents by vector
  plus top-2 lexical score`; замеры и state вернуть из git.
- Индекс производный: удалить `.cache/memory-index.json` и пересобрать
  `node scripts/memory-search.mjs --build` (ночной таймер 04:20).
