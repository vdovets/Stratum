---
topic: Маячки — математика: внедрение и копилка знаний
branch: docs/beacons-close-3
branches: [fix/beacons-debts-1, docs/beacons-visible-1, docs/beacons-mechanics-1, docs/beacons-close-1, fix/portal-sync-working-tree-1, feat/beacons-cli-1, docs/beacons-close-2, feat/beacons-math-1]
worktree: .worktrees/beacons-math-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 5, навигатор 5, методист 2
prs: [792, 795, 796, 799, 802, 803, 810, 812, 813, 817]
pr: "#817 — влит 502b6fc"
status: влито
---
## Цель
Внедрены Beta-оценка, цена ошибки, n_eff, κ и до/после; остальная математика — в копилке знаний; PR зелёные.
## Контракт
`beacons.mjs report` показывает Wilson + Beta(0.5,0.5) mean/CI/`P>T`, `T=C_FP/(C_FP+C_FN)` (CLI `--cost-fp/--cost-fn`), `n_eff`, до/после с exposure и пометкой «не причинный вывод»; `kappa` считает Cohen κ; копилка — в `docs/mathematics.md`; авто-действий нет.
## План
1) приёмка до кода — done; 2) lib/CLI Beta, порог, n_eff, effect exposure, kappa — done; 3) тесты 20/20 — done; 4) `docs/mathematics.md` + README/protocol — done; 5) карточка, стражи, PR #817 — done; 6) портал — portal-sync зелёный/продуктовых правок нет.
## Сделано
- `scripts/lib/beacons.mjs`: `betaCdf`, `betaQuantile`, `betaPosterior`, `betaProbabilityAbove`, `cohensKappa`; `buildReport` — Beta-поля, `costThreshold`, `nEff`, `effect.opportunities`, пометка «не причинный вывод»; кандидат теперь `Beta mean ≥ T`, цены валидируются как конечные ≥0.
- `scripts/beacons.mjs`: `report --cost-fp/--cost-fn` (код 2 на abc/-1/Infinity/пусто), `kappa --a/--b`, Beta/цена/n_eff в выводе; `scripts/beacons.test.mjs` — 20/20 (эталонные quantile Beta, kappa mixed/pe=1, цены, n_eff, exposure).
- Копилка знаний — `docs/mathematics.md` §4 (таблица методов: иерархическая Beta-Binomial, SPRT, CUSUM, BOCPD, overdispersion, BH/FDR, EVPI, power, forgetting, survival, Thompson, BKT/HMM, Dirichlet); ссылки в `beacons.md` и `README.md`, `protocol.md` — `kappa`.
## Проверки
- `node --test scripts/beacons.test.mjs` — 20/20; PR #817 — 10/10 проверок зелёные; `links-check` чисто (701), `knowledge-map --check` 271/271, `check-docs-structure` ок; `check-secrets --all` чисто; `portal-sync --check --base origin/main` — продуктовых правок нет; живой прогон `report --cost-fp 1 --cost-fn 10`: Beta same 0.500 [0.061..0.939], T=0.091, n_eff 2.0; `kappa` 0.400; числа: 20:15 МСК; стражи: логик 5, навигатор 5, методист 2.
## Открыто
- долгов заведено: 2 / в очередь: 2 — P3 portal-sync/устаревшая страница портала и P3 приёмка с ответами до кода.
## Сомнения
- Beta prior 0.5/0.5 и цены по умолчанию 1/1 — черновик; реальные цены задаёт владелец; копилка в `docs/mathematics.md` (отдельный файл убран, чтобы не пересекаться по `docs/knowledge-map.md` с соседней заявкой).
- приёмка: 8 вопросов, до кода — `inbox/acceptance/2026-12-14-beacons-math.md`.
## Публикация
502b6fc
## Дифф
`scripts/lib/beacons.mjs`, `scripts/beacons.mjs`, `scripts/beacons.test.mjs`, `docs/spiral/beacons.md`, `docs/spiral/README.md`, `docs/spiral/protocol.md`, `docs/mathematics.md`, `docs/backlog.md`, `docs/sessions/2026-12-14-beacons-debts.md`, `active.md`.
Простыми словами: команда маячков теперь показывает байесовскую оценку, цену ошибки, эффективный размер выборки и согласие разметки, а остальные формулы записаны в копилку знаний.
