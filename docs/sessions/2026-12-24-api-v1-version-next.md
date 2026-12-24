---
topic: session-folders 0.1.2 — контракт version и порядок program.mjs next
branch: fix/api-v1-version-next-82
worktree: .worktrees/api-v1-version-next-82
pr: —
status: в работе
state: active
last-touched: 2026-12-24
date: 2026-12-24
guards: pending
приёмка: 0 вопросов — version в /state и /action = версия плагина 0.1.2, storeVersion 1; nextLine выбирает doing раньше todo; E4/доки без ложных блокеров; live не трогаем до «да»
долгов заведено: 0 / в очереди: 106 (ledger, вне git)
---
# session-folders 0.1.2 — контракт version и порядок program.mjs next — 2026-12-24
## Цель и контракт
Цель: починить контракт версии session-folders и порядок `program.mjs next`; синхронизировать E4 и таблицу F/I с фактами. Контракт: `version` = версия плагина, `storeVersion` = версия хранилища; `node scripts/program.mjs next` показывает идущую работу E4.1.
## Сделано
- `infra/dsh-session-folders/index.js`: state/action отдают `version` = VERSION (0.1.2), `storeVersion` = STORE_VERSION (1); VERSION экспортирован; package.json, api/manifest.json, api/openapi.json → 0.1.2; CHANGELOG.
- `infra/dsh-session-folders/test/contract.test.mjs`: 3 теста — VERSION == package/manifest/openapi, state и action не затирают version; итого 17/17. `scripts/api-manifest-versions.test.mjs` — все 7 манифестов сверяются с package.json; в `dsh-spiral-dispatcher/api/openapi.json` добавлены `openapi`/`info` (0.2.5).
- `scripts/program.mjs`: nextLine — doing → plan.next → первый открытый пункт; `scripts/program-next.test.mjs` 5 тестов; вывод `E4.1 · Отдельный репозиторий · doing`.
- `docs/program/plan.json`, `docs/e4-map.md`: репозиторий vdovets/spiral-map создан и пуст (GitHub API 200), блокер — доступ на запись; `docs/spiral-ui-plan.md` F/I → done.
- Портал: `docs/portal/plugins.md` (пункт 0.1.2 «в PR») и `docs/dsh-plugins.md` обновлены в PR.
## Сомнения
- 0.1.2 меняет `version:1` на `version:0.1.2` у `/api/stratum-folders/state`; клиент плагина `version` не читает; live не менялся.
- `inbox/duty/ledger.md` (вне git) — 106 открытых строк: 76 P2, 23 P3, 3 P1, 4 без приоритета; дубли portal-pulse; чистка — отдельным заходом.
- Live-выкладка 0.1.2 — только после мержа и «да» владельца: `dsh-install-plugins.sh` + рестарт DSH с guard.
## Проверки
- Тесты: session-folders 17/17, program-next 5/5, program-check и контракт манифестов — всего 27/27; `program.mjs check` чисто; `pr-ready --scope=own`, `portal-sync --check`, `check-session-card`, `check-secrets.sh`.
## Публикация
нет
## Дифф
infra/dsh-session-folders/{index.js,package.json,CHANGELOG.md,test/contract.test.mjs,api/manifest.json,api/openapi.json}; scripts/program.mjs; scripts/program-next.test.mjs; docs/{program/plan.json,e4-map.md,spiral-ui-plan.md,portal/plugins.md,dsh-plugins.md}; карточка.
## Долги
- нет
проверено: 2026-12-24, тесты (17/17 + 9/9) и program check; live — после «да»
Простыми словами: починили две вещи: API папок снова честно показывает версию плагина, а «следующий шаг» плана показывает активную работу, а не старый todo; факты E4 обновлены.
Без ИИ: тесты, program check, GitHub API-проба и разбор ledger — скриптами; ИИ — только тексты и правки.
