---
topic: session-folders 0.1.2 — контракт version и порядок program.mjs next
branch: fix/api-v1-version-next-82
worktree: .worktrees/api-v1-version-next-82
pr: #1255
status: выложено
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — version в /state и /action = версия плагина 0.1.2, storeVersion 1; nextLine выбирает doing раньше todo; E4/доки без ложных блокеров; live не трогаем до «да»
долгов заведено: 0 / в очереди: 106 (ledger, вне git)
---
# session-folders 0.1.2 — контракт version и порядок program.mjs next — 2026-12-24
## Цель и контракт
Цель: починить контракт версии session-folders и порядок `program.mjs next`; синхронизировать E4 и таблицу F/I с фактами. Контракт: `version` = версия плагина, `storeVersion` = версия хранилища; `node scripts/program.mjs next` показывает идущую работу E4.1.
## План
- [x] version session-folders + контракт-тесты; 0.1.2.
- [x] program.mjs next + тест; E4/plan/spiral-ui-plan.
- [x] Проверки: тесты 35/35, inventory --check, pr-ready, стражи; CI 10/10 зелёные.
- [x] PR #1255 влит (b827dc12); live 0.1.2: рестарт 20261224-session-folders-012, verify ok 15:57:08Z.
- [x] Портал: docs/portal/plugins.md и dsh-plugins.md обновлены в ветке (страница — после «да»).
## Сделано
- `infra/dsh-session-folders/index.js`: state/action отдают `version` = VERSION (0.1.2), `storeVersion` = STORE_VERSION (1); VERSION экспортирован; package.json, api/manifest.json, api/openapi.json → 0.1.2; CHANGELOG.
- Контракт-тесты: `infra/dsh-session-folders/test/contract.test.mjs` (3) и `scripts/api-manifest-versions.test.mjs` — VERSION/package/manifest/openapi совпадают у всех 7; в `dsh-spiral-dispatcher/api/openapi.json` добавлены `openapi`/`info` (0.2.5).
- `scripts/program.mjs`: nextLine — doing → plan.next → первый открытый пункт (doing в закрытом этапе пропускается); `scripts/program-next.test.mjs` 6 тестов; вывод `E4.1 · Отдельный репозиторий · doing`.
- `docs/program/plan.json` + `docs/program/log.jsonl`, `docs/e4-map.md`: репозиторий vdovets/spiral-map создан и пуст (GitHub API 200, URL в e4-map), блокер — доступ на запись; `docs/spiral-ui-plan.md` F/I → done; инвентарь обновлён; `guard-facts` planHasPortal понимает `- [x]`/`- [ ]` (+2 кейса в тест); два P3 Методиста — в docs/backlog.md.
## Сомнения
- 0.1.2 меняет `version:1` на `version:0.1.2` у `/api/stratum-folders/state`; клиент плагина `version` не читает; live 0.1.2 проверен после рестарта; ledger — 106 открытых строк (76 P2, 23 P3, 3 P1, 4 без приоритета), дубли portal-pulse — чистка отдельным заходом.
## Проверки
- Тесты 35/35; `program.mjs check`, `inventory --check`, `portal-sync --check`, `check-session-card`, `check-secrets.sh`, `pr-ready --scope=own`, CI PR #1255 10/10; live: `verify ok` 15:57:08Z, `/api/stratum/v1/plugins` → `session-folders:0.1.2`, `/api/stratum/v1/session-folders/state` → 200 `version:0.1.2`, `storeVersion:1`, folders 2.
## Публикация
b827dc12
## Дифф
infra/dsh-session-folders/{index.js,package.json,CHANGELOG.md,test/contract.test.mjs,api/manifest.json,api/openapi.json}; scripts/{program.mjs,program-next.test.mjs,api-manifest-versions.test.mjs,guard-facts.mjs,guard-facts.test.mjs}; docs/{program/plan.json,program/log.jsonl,e4-map.md,spiral-ui-plan.md,portal/plugins.md,dsh-plugins.md,backlog.md,recon/inventory.json,recon/inventory-report.md}; карточка.
## Долги
- нет
проверено: 2026-12-24, тесты 35/35, program check, inventory --check, CI 10/10; live 15:57:08Z (verify ok и live-пробы)
Простыми словами: починили две вещи: API папок снова честно показывает версию плагина, а «следующий шаг» плана показывает активную работу, а не старый todo; факты E4 обновлены.
Без ИИ: тесты, program check, inventory, GitHub API-проба и разбор ledger — скриптами; ИИ — только тексты и правки.
