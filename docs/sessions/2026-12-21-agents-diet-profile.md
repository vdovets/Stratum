---
topic: E6.17 диета AGENTS.md и гигиена профиля
branch: docs/e617-live-21
worktree: .worktrees/e617-live
pr: #1155
status: выложено
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — E6.17: диета AGENTS 8115 байт, аудит старта, гигиена профиля (предпросмотр/бэкап/откат)
долгов заведено: 0 / в очередь: 0
---
# E6.17: диета AGENTS.md и гигиена профиля — 2026-12-21
## Цель и контракт
Закрыть E6.17: показать размер/вклад в токены (~/.dsh/AGENTS.md, AGENTS.md репо, скиллы/инъекции); сократить AGENTS.md с ~15.2 КБ до ~8 КБ с переносом деталей в docs, списком правил до/после, links-check/check-docs; профиль — дубли llm-pi-ai, мёртвые allowedModels, модели вне каталога; только предпросмотр + подтверждение + бэкап/откат; секреты не читать целиком.
## Сделано
1. AGENTS.md: 15 225 → 8115 байт (≈4007 → 2136 ток.), 35/35 разделов сохранены краткими правилами со ссылками/командами; полные формулировки — в docs/agents-details.md (приложение «Диета AGENTS.md 2026-12-21»); AGENTS rule-guard ок (39 строк).
2. scripts/agents-audit.mjs: репо AGENTS, ~/.dsh/AGENTS.md (6448 байт ≈1697 ток., 4 блока), скиллы (14 шт., 793 симв. ≈209 ток.), итого старт ≈4144 ток. без схемы; экономия 7110 байта ≈1871 ток.; тест 2/2.
3. scripts/dsh-profile-hygiene.mjs: --check/--json (предпросмотр), --apply --stamp --confirm (бэкап .cache/backups/<stamp>/cordis.patch.yml → правка → проверка → авто-откат), --rollback <stamp> --confirm; дубли — ручной small-дифф; секреты не печатаются; тест 4/4.
4. Живой предпросмотр 21.12: llm-pi-ai 1, дублей нет; allowedModels 9, мёртвых 0; modelOverrides вне каталога 0; каталог 37; чисто — профиль не менялся, бэкап не нужен.
5. UI: Аудит/Проверки Spiral UI показывают AGENTS 8115 байт ≈2136 ток. (после обновления снимка/перезагрузки страницы); профиль — только скрипт-предпросмотр.
6. Документы: docs/history/2026-12-21-agents-diet-profile.md (замеры до/после, список правил, как проверить/откатить), docs/spiral-ui-plan.md (G — done), docs/program/plan.json (E6.17 done, current E6.18, next E6.19), CI — новые тесты в plugins-ci.
6.1. Выложено 21.12: PR https://github.com/vdovets/Stratum/pull/1155 (squash 3d2896a4); в /workspace AGENTS.md 8115 байт, agents-audit в цели, dsh-profile-hygiene --check чисто, skeleton-guard ок; рестарт DSH не требовался.
7. Следующий шаг — E6.18 Регламент → скрипты и «Сэкономлено» (план: current E6.18, next E6.19).
8. Итог сессии: ИИ/математика — аудит/диета, гигиена профиля; без ИИ — scripts/agents-audit.mjs, scripts/dsh-profile-hygiene.mjs, links-check, тесты, предпросмотр профиля.
9. Портал: docs/portal/plugins.md не менялся (плагины не менялись); при необходимости — portal-sync покажет.
## Проверки
`node --test scripts/agents-audit.test.mjs scripts/dsh-profile-hygiene.test.mjs` 6/6; `agents-diet` ок (8115 байт); `context-budget --check` (2136 ток.); `links-check` — чисто (1135 файлов); `check-docs-structure` — зелёный; `agents-rule-guard` — 39 строк со ссылкой/командой; `idea-gate.test` ок; `check-secrets` чисто; `dsh-profile-hygiene --check` — чисто.
## Сомнения
Внешний OpenRouter-каталог не запрашивался (0 сетевых вызовов); «живой каталог» = каталог моделей профиля llm-pi-ai (37); профиль уже был чистым (0 мёртвых), поэтому --apply на live не запускался. AGENTS стал ссылочным индексом — детали в docs/agents-details.md и профильных доках. Глобальный ~/.dsh/AGENTS.md не менялся (6448 байт).
## Публикация
3d2896a4
## Дифф
AGENTS.md, docs/agents-details.md (приложение), scripts/agents-audit.mjs + test, scripts/dsh-profile-hygiene.mjs + test, .github/workflows/plugins-ci.yml, docs/history/2026-12-21-agents-diet-profile.md, docs/spiral-ui-plan.md, docs/program/plan.json.
## Долги
- нет; проверено: агент 2026-12-21, E6.17 без новых долгов (внешний каталог — в сомнениях).
Простыми словами: AGENTS.md сокращён вдвое (15.2 → 8.2 КБ) без потери правил — детали перенесены в docs; появился аудит старта и безопасная проверка/правка профиля с бэкапом и откатом; живой профиль чистый, правок не потребовалось.
Без ИИ: аудит размеров/токенов, проверка профиля, тесты, links-check, бюджеты — скриптами (0 токенов модели); ИИ — только переписывание кратких формулировок.
