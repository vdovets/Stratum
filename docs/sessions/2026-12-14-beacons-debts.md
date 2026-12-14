---
topic: Маячки — видны в книге, на панели и в §Память
branch: docs/beacons-visible-1
branches: [fix/beacons-debts-1]
worktree: .worktrees/beacons-visible-1
session: session-3eb95055-dfdb-4463-ac32-03c0666e782b
date: 2026-12-14
guards: логик 4, навигатор 5, методист 3
prs: [792, 795]
pr: "#795 — влит be9f221"
status: влито
---
## Цель
Маячки видны в книге, на панели и в §Память; прежний PR #792 учтён, карточка актуальна.
## Контракт
Готово, когда разделы «Маячки» в `docs/spiral/README.md` и `docs/portal/spiral.md`, страница читает `var/spiral/beacons.jsonl`, строка в уставе §7 по «да» владельца, P3-устав закрыт, P3-видимость закрывается после выкладки портала 1.38.0; `main` не пушим.
## План
1) P3 видимость — done (раздел, страница, тест, портал 1.38.0 выложен); 2) P3 устав — done; 3) бэклог — P3-устав и видимость закрыты; 4) карточка и #792 — done; 5) портал 1.38.0 — done (тег `portal-v1.38.0`); 6) стражи — done, ревью — done, PR #795 влит; карточка закрыта.
## Сделано
- PR #792 влит (`336ebf2`): гейт приёмки по mtime; ветка `fix/beacons-debts-1` в `branches`, PR — в `prs`.
- `docs/spiral/README.md`, `docs/portal/spiral.md`: раздел «Маячки» (три оси, два знака, журнал `var/spiral/beacons.jsonl`, пока живых строк нет).
- `docs/spiral/charter.md` §7: строка про журнал маячков, «пяти» → «шести» — по «да» владельца.
- `docs/backlog.md`: P3-устав и P3-видимость закрыты; версия портала 1.38.0 и CHANGELOG; портал выложен (`portal-v1.38.0`).
## Проверки
- `node scripts/links-check.mjs` — чисто; `node scripts/portal-lint.mjs` — чисто; `node scripts/registry-check.mjs --quiet`, `node scripts/portal-map-check.mjs --quiet`, `node scripts/catalog-check.mjs --quiet` — ок; `node scripts/knowledge-map.mjs --check` — 266/266; `node scripts/check-docs-structure.mjs --quiet` — ок; `bash scripts/check-secrets.sh --all` — чисто; `node scripts/portal-sync.mjs --check --base origin/main` — продуктовых правок нет (docs/portal — сама страница; сборку и `test_portal.py`/`test_program_page.py` проверил CI job portal); python в контейнере нет; ui-review: дефектов нет (таблица с thead/scope, пустое состояние текстом); выкладка: `bash scripts/deploy-tgbridge.sh --portal-only` — портал 1.38.0 обновлён, тег `portal-v1.38.0` на `be9f221`, `ssh … grep` — в `spiral.html` «Маячки» (2) и «Журнал маячков»; числа: прогон 16:48 МСК; стражи: логик 4, навигатор 5, методист 3.
## Открыто
- выкладка портала: сделано 14.12 — `portal-v1.38.0` на `be9f221`, `/spiral.html` содержит раздел «Маячки».
- долгов заведено: 3 / в очередь: 3 (долги маячков; бюджет витка — 0021).
## Сомнения
- живых строк маячков ещё нет (CLI — задача `beacons-1`), раздел честно говорит об этом.
- приёмка: 8 вопросов, написаны до кода — `inbox/acceptance/2026-12-14-beacons-visible.md`.
## Публикация
be9f221
## Дифф
`docs/spiral/README.md`, `docs/portal/spiral.md`, `docs/portal/spiral_page.py`, `docs/portal/test_program_page.py`, `docs/portal/build.py`, `docs/portal/CHANGELOG.md`, `docs/portal/releases.json`, `docs/spiral/charter.md`, `docs/backlog.md`, карточка/active.
Простыми словами: маячки теперь описаны в книге и на странице Спирали, а журнал маячков — в списке памяти устава.
