---
topic: Долги маячков — гейт приёмки по времени файла
branch: fix/beacons-debts-1
worktree: .worktrees/beacons-debts-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 4, навигатор 5, методист 2
prs: []
pr: —
status: в работе
---
## Цель
Долги маячков закрыты: гейт приёмки судит по времени файла, карточка и бэклог поправлены, PR зелёный.
## Контракт
Готово, когда `mtime > firstCommitMs` даёт ошибку в `checkAcceptance`, тест и строка `protocol.md` на месте, карточка маячков говорит «3 / 3», P3 в очереди; не трогаем `docs/spiral/charter.md` без «да» владельца, PR #688 не пересоздаём.
## План
1) ждать мержа PR #688 — done (`0522921`); 2) приёмка до кода — done; 3) P2 гейт + тест — done; 4) карточка и бэклог — done; 5) стражи — done, проверки и ревью — in-progress; 6) портал — done (`portal-sync`: продуктовых правок нет).
## Сделано
- PR #688 доведён до мержа (конфликты с `main` разобраны, PR тот же; `docs/spiral/beacons.md` в `main` — `0522921`).
- `scripts/lib/acceptance.mjs`: `mtime > firstCommitMs` — ошибка по времени файла (S-2026-12-0094); тест в `scripts/acceptance.test.mjs`, строка в `docs/spiral/protocol.md`.
- `docs/sessions/2026-12-14-beacons.md`: «долгов заведено: 3 / в очередь: 3»; `docs/backlog.md`: P2-S-0094 закрыт, P3-видимость и P3-устав в очереди.
## Проверки
- `node --test scripts/acceptance.test.mjs` — 9/9; `node --test scripts/gh-pr.test.mjs` — 24/24; `links-check` — чисто (688 файлов); `check-secrets --all` — чисто; `portal-sync --check --base origin/main` — продуктовых правок нет; `knowledge-map --check` — 265/265; `check-session-card` — зелёный; `spiral-journal-check` — 106 записей; стражи: логик 4, навигатор 5, методист 2.
## Открыто
- P3 «Маячки не видны» — в очереди, ждёт первых живых наблюдений.
- P3 «Маячки не вписаны в §Память» — строка в уставе только после явного «да» владельца.
- долгов заведено: 3 / в очередь: 3 (долги маячков; стражи завели S-2026-12-0107, S-2026-12-0108; бюджет витка — 0021).
## Сомнения
- PR #688 пришлось перебазировать и разбирать конфликты с `main`, иначе он не вливался.
- приёмка: 8 вопросов, написаны до кода — `inbox/acceptance/2026-12-14-beacons-debts.md`.
- code-review (Standards + Spec): находка про условную ветку `mtime` исправлена, — время файла теперь безусловная ошибка.
## Публикация
нет
## Дифф
`scripts/lib/acceptance.mjs`, `scripts/acceptance.test.mjs`, `scripts/gh-pr.test.mjs` (фикстура приёмки с mtime до первого коммита), `docs/spiral/protocol.md`, `docs/backlog.md`, `docs/spiral/incidents/2026-12.jsonl` (S-0094 fixed + S-0107/S-0108), карточка маячков, новая карточка и `active.md`.
Простыми словами: приёмка теперь проверяется по времени файла, а не по красивой формулировке в карточке.
