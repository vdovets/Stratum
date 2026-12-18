# 2026-12-18: Spiral UI 0.9.1 и очередь долгов DSH-контейнера

## Что выложено
- Влит PR #1057 (https://github.com/vdovets/Stratum/pull/1057, squash `06e49b38b23db7656926044cc99f5216d4785d77`): «Диспетчерская» этап 1 (порядок 1..N, фильтры «Все/PR/Заявки/Вопросы», «Открыть сессию»/двойной клик по явному id, ручной выбор сессии).
- Тем же днём влиты открытые PR: #1044 (vision-guard: картинки владельца), #932 (порог «Простыми словами»), #1056 (прогон журнала), #541 (plane webhook + маска секретов), #395 (дайджест Plane: проект/slug из notify.json); #839, #840 — на авто-мерже после rebase.
- Живое дерево `/workspace/infra/spiral-home` обновлено с 0.9.0 до **0.9.1**: объединены вкладки живого дерева (Саморазвитие, Блок-схема, Обновления, Журнал изменений и др.) и `origin/main` 0.9.1 (Диспетчерская этап 1, вкладка «Без ИИ»). Тесты `node --test infra/spiral-home/test/*.test.mjs` — 63/63.
- Скрипт выкладки: `scripts/dsh-spiral-home-deploy.sh` (`--check`, `--apply <stamp> <src>`, `--rollback <stamp>`); бэкап `/workspace/.cache/backups/20261218-spiral-home-091/spiral-home`; установка и `diff -rq`/`node --check` сошлись.
- Рестарт DSH выполнен **2026-12-18 14:49:30 UTC** (17:49:30 МСК) отложенным host-скриптом `/workspace/.cache/dsh-restart-resume.sh`: `docker restart dsh` → `prompt-session` с динамическим IP из `/workspace/.cache/prompt-session-resume.mjs` → сессия возвращена промтом 14:49:59 UTC; лог `/workspace/.cache/dsh-restart-resume.log`. PR #839 влит squash `20dd5ef3`.
- После рестарта проверено: `/api/stratum-spiral-home/state` → `ok:true, version:0.9.1`; `/api/stratum-spiral-home/dispatcher` → 200, `ok:true`, 30 работ, `order` 1..N, 1 PR; `/api/stratum-spiral-home/editorial` → 200; контейнер `dsh` — `running`, IP 172.20.0.5; PR #1058 влит squash `ad24768a`.

## Как проверить
- Версия: `curl -s -b "$(cat /workspace/.tmp/dsh-cookie)" https://agents.offlinenet.io/api/stratum-spiral-home/state | node -e '...'` → `version: 0.9.1`; `/api/stratum-spiral-home/dispatcher` → 200, `works` с `order` 1..N, `prs/claims/questions`; `/api/stratum-spiral-home/editorial` → 200.
- UI: в DSH «Spiral UI» → вкладки «Без ИИ» и прежние вкладки живого дерева; в шапке «Диспетчерская» с фильтрами; после рестарта — Ctrl+F5.
- Живое дерево: `node scripts/dsh-spiral-home-deploy.sh --check` → `ok: /workspace/infra/spiral-home · версия 0.9.1`.
- Откат: `node scripts/dsh-spiral-home-deploy.sh --rollback 20261218-spiral-home-091` (или `bash`), затем рестарт DSH; бэкап прежнего 0.9.0 в `/workspace/.cache/backups/20261218-spiral-home-091/spiral-home`.

## Открытые долги
- Вкладки живого дерева (selfdev/scheme/updates) не в `origin/main` — отдельный PR, иначе следующий деплой из main их потеряет.
- Портал `portal-v1.46.x` не выложен (нужно отдельное «да»); #840 влит (`89bdc964`), #839 влит squash `20dd5ef3`.
- pwm3-образ и активация плагинов — отдельно, тихое окно/«да» (ledger 449/471/343/344).
