# 2026-12-18: «Диспетчерская» и «Редакция» в Spiral UI — живой контур

## Что выложено
- Влит PR #1052 (https://github.com/vdovets/Stratum/pull/1052, squash `edcc09295352d981a0a146836fa03f753afe8617`): кнопка «Диспетчерская» в шапке Spiral UI с выпадающим реестром работ и квот (0 токенов ИИ, `session-dispatcher --inventory/--advice`) и вкладка «Редакция» — очередь статей `journal/topics-backlog.md` (тема №97).
- В живое дерево `/workspace/infra/spiral-home` перенесены только файлы фичи. Дерево — **не** `origin/main`: там дополнительные вкладки живого UI, их из git не перезаписывали:
  - `dispatcher.mjs` — read-only снимок диспетчера (квоты WIP, карточки, долги, работы из `--advice`, вопросы, отчёт, очередь редакции);
  - `index.js` — read-only маршруты `GET /api/stratum-spiral-home/dispatcher` (кэш 60 с, `?refresh=1`) и `GET /api/stratum-spiral-home/editorial`;
  - `client.js` — кнопка «Диспетчерская» в шапке (выпадающий реестр `#spiral-dispatcher-registry`) и вкладка «Редакция» (`data-spiral-editorial`).
- Бэкап до выкладки: `/workspace/.cache/backups/20261218-spiral-dispatcher/spiral-home` (в нём нет `dispatcher.mjs`, старые `client.js` и `index.js`).
- Рестарт DSH: контейнер `dsh` перезапущен 2026-12-18 11:45:12 UTC (14:45 МСК) после выкладки 11:42 UTC. Лог `/workspace/.cache/dsh-restart-20261218.log`: `мост: active 0, queued 0`, `сессии с ходом: 0`. Проверка идёт уже в новой сессии после рестарта.

## Как проверить
- API с cookie (cookie не печатать): `curl -s -o /dev/null -w '%{http_code}' -b "$(cat /workspace/.tmp/dsh-cookie)" https://agents.offlinenet.io/api/stratum-spiral-home/dispatcher` → 200; `/editorial` → 200.
- `/dispatcher`: `ok:true`, `limits` {openPrs: 2, activeClaims: 3, openQuestions: 5}, квоты, 30 работ, 0 вопросов; источник — `session-dispatcher --inventory/--advice`, 0 токенов ИИ.
- `/editorial`: `ok:true`, `total: 14`, `queued: 7`, `published: 7`, тема №97 «Диспетчерская: как 20 открытых сессий превратились в очередь работ и квоты» (`status: ждёт`).
- UI: отданный бандл `@stratum/spiral-home/client.js` содержит «Диспетчерская» (кнопка `aria-controls="spiral-dispatcher-registry"`) и «Редакция» (`data-spiral-editorial`); данные — из двух маршрутов выше.
- Браузер: в DSH нажать «Spiral UI» в сайдбаре и обновить страницу (Ctrl+F5) — открытая вкладка после рестарта держит старый `client.js`; в шапке кнопка «Диспетчерская» раскрывает выпадающий реестр работ/квот (0 токенов ИИ), вкладка «Редакция» — 14 тем, тема №97 в очереди («ждёт»).
- Механика до мержа не дублировалась: `session-dispatcher.test.mjs` 13/13, тесты плагина 50/50, host smoke `/dispatcher` ok 6.1 c, `/editorial` 14 тем (7/7), тема №97 на месте.
- Проверено: 2026-12-18 11:50–11:51 UTC — оба `curl` → 200, разбор JSON (тема №97, 14 тем), строки в отданном бандле; старт контейнера — 11:45:12 UTC (`/proc/1`).

## Откат
- Вернуть живое дерево из бэкапа и убрать добавленный файл: `rm -f /workspace/infra/spiral-home/dispatcher.mjs && cp -a /workspace/.cache/backups/20261218-spiral-dispatcher/spiral-home/. /workspace/infra/spiral-home/`.
- Перезапустить DSH в тихом окне: `node scripts/dsh-restart-guard.mjs --own-session` (проверка), затем `node scripts/dsh-restart-guard.mjs --apply --own-session`; из отдельной сессии — без `--own-session`.
- Не делать `git checkout`/`git reset` для `/workspace/infra/spiral-home`: это живое дерево с дополнительными вкладками, а не `origin/main`.
- После отката: `/dispatcher` и `/editorial` не отвечают (маршруты сняты), кнопки «Диспетчерская» и вкладки «Редакция» в Spiral UI нет; прежние вкладки и файлы на месте.
- В git откат фичи — `git revert edcc0929` (источник правды — PR #1052; ветка удалена).

## После мержа и долги
- Портал: в этом PR обновлён источник `docs/portal/plugins.md` (`portal-sync --check` зелёный); живая страница `core.offlinenet.io/plugins.html` пересобирается из `main` (`python3 docs/portal/build.py` + `scripts/deploy-tgbridge.sh --portal-only`) — выкладка после мержа, отдельно с «да» владельца.
- Выкладку и рестарт 11:42–11:45 UTC сделала предыдущая сессия; явного следа «да» и готового скрипта выкладки/отката для `/workspace/infra/spiral-home` в журнале нет — долги в `inbox/duty/ledger.md`; откат выше — ручной.
- В живом дереве 0.9.0 нет вкладки «Без ИИ» (дополнительные вкладки живого UI; кнопка «Проверить без ИИ» — во вкладке «Экономия») — долг ledger, дерево не перезаписывали.
