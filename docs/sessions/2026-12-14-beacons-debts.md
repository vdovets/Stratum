---
topic: Маячки — статистика по второму мнению
branch: docs/beacons-close-4
branches: [fix/beacons-debts-1, docs/beacons-visible-1, docs/beacons-mechanics-1, docs/beacons-close-1, fix/portal-sync-working-tree-1, feat/beacons-cli-1, docs/beacons-close-2, feat/beacons-math-1, docs/beacons-close-3, feat/beacons-stats-1]
worktree: .worktrees/beacons-stats-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 6 (P2 2, P3 4), навигатор 7 (P2 2, P3 5), методист 3 (P3 3); повтор после rebase: 2 P3 исправлены
prs: [792, 795, 796, 799, 802, 803, 810, 812, 813, 817, 818, 822]
pr: "#822 — влит f617fe2"
status: влито
---
## Цель
Внедрены все пункты второго мнения: версия в знаменателе, кластеризация, иерархическая Beta-Binomial, per-key цена, DiD, документация; PR зелёные.
## Контракт
`beacons.mjs report` считает Beta mean/равнохвостый CI/`P>T`, `T=C_FP/(C_FP+C_FN)` по ключу (`--costs-json`), `expectedLoss/decision/dataQueue`, `n_eff` Кисха, кластеры по сессиям (`designEffect`, детерминированный `clusterBootstrap`), иерархическую Beta-Binomial (эмпирический prior), до/после с exposure и пометкой «не причинный вывод»; знаменатель фильтруется по `answer_version`; `beacons.mjs did --treated K --control K` — DiD с контрольным ключом; авто-действий нет.
## План
1) приёмка до кода — done; 2) lib/CLI новые поля и версия — done; 3) тесты 26/26 — done; 4) документация/математика — done; 5) карточка, стражи, PR #822 — done; 6) портал — portal-sync зелёный/продуктовых правок нет.
## Сделано
- `scripts/lib/beacons.mjs`: версия в знаменателе, `costs.byKey`, `expectedLoss/decision/dataQueue`, `clusterDesignEffect`, детерминированный `clusterBootstrapCI`, `empiricalBetaPrior` + `hierarchical`, `differenceInDifferences`.
- `scripts/beacons.mjs`: `report --costs-json`, `did --treated/--control/--cutoff/--sign`, поля в выводе; `--costs-json` отвергает не-JSON/массив кодом 2.
- `scripts/beacons.test.mjs`: 26/26 — кластеры/DEFF/bootstrap, сжатие иерархического prior, per-key T/expectedLoss/decision, DiD/CLI, version-фильтр, цены. По стражам: decision/dataQueue гейтятся порогами; DEFF с поправкой K/(K−1); DiD проверяет словарь/sign/cutoff; --costs-json проверяет форму по ключу.
- `docs/spiral/beacons.md`, `docs/mathematics.md`, `docs/spiral/README.md`, `docs/spiral/protocol.md`: допущение линейных потерь, равнохвостый CI, смысл `n_eff`, правило двух знаков, пустой ключ, версия в знаменателе, новые поля/CLI; копилка обновлена.
## Проверки
- `node --test scripts/beacons.test.mjs` — 26/26; `links-check` 707, `knowledge-map --check` 271/271, `check-docs-structure` ок, `check-secrets --all` чисто, `portal-sync` продуктовых правок нет; живой прогон report/did на временном журнале — в тестах; PR #822 — 10/10 зелёные; числа: 23:00 МСК; стражи: логик 6, навигатор 7, методист 3.
## Открыто
- долгов заведено: 1 / в очереди: 3 — P3 `recall --blocks` (новый), P3 portal-sync/устаревшая страница, P3 приёмка с ответами до кода (из прошлого витка).
## Сомнения
- Приёмка: `inbox/acceptance/2026-12-14-beacons-stats.md` (8 вопросов, до кода; не редактировать после первого коммита).
- Иерархический prior и cluster bootstrap — черновики L3; DiD — не причинный вывод без проверки параллельных трендов.
- Второе мнение: `inbox/second-opinion-beacons-math-answer.md`, разбор `inbox/second-opinion-beacons-math-analysis.md`.
## Публикация
f617fe2
## Дифф
`scripts/lib/beacons.mjs`, `scripts/beacons.mjs`, `scripts/beacons.test.mjs`, `docs/spiral/beacons.md`, `docs/spiral/README.md`, `docs/spiral/protocol.md`, `docs/mathematics.md`, `docs/backlog.md`, `docs/portal/releases.json`, `docs/sessions/2026-12-14-beacons-debts.md`, `active.md`.
Простыми словами: отчёт маячков теперь честнее считает версии ответа, зависимость наблюдений, разные цены ключей и эффект меры по сравнению с контрольным ключом.
