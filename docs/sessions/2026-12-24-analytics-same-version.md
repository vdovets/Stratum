---
topic: analytics-refresh: снимок портала без бампа VERSION (--allow-same-version)
branch: fix/analytics-same-version-104
worktree: .worktrees/analytics-same-version-104
pr: #1269
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — analytics-refresh-run.sh больше не бампает VERSION/CHANGELOG портала, выкладка идёт с --portal-only --allow-same-version; тест-страж добавлен
долгов заведено: 0 / в очереди: 86 (ledger, вне git)
---
# analytics-refresh без бампа VERSION — 2026-12-24
## Цель и контракт
Долг 301: ежедневный снимок аналитики вынуждает бампать `VERSION` портала, иначе `deploy-tgbridge.sh` пропускает портал как уже выложенный. Контракт: `analytics-refresh-run.sh` не трогает `VERSION`/`CHANGELOG` портала, после мержа выкладывает свежий снимок через `deploy-tgbridge.sh --portal-only --allow-same-version`; тег портала не двигается (как в `--allow-same-version`).
## План
- [x] `scripts/analytics-refresh-run.sh`: убран блок patch-бампа VERSION/CHANGELOG; текст PR/карточки/диффа поправлен; вызов деплоя с `--allow-same-version`.
- [x] Тест-страж `scripts/analytics-refresh-run.test.mjs` (1/1).
- [x] `bash -n`, `check-session-card`, `check-secrets`, `sessions-index`, `inventory`, `maps-sync`.
- [ ] PR и проверки; долг 301 закрыть после мержа.
Портал: скрипт регламента; отдельная страница не нужна.
## Сделано
- Снимок аналитики обновляется без нового номера версии портала; версия и тег остаются прежними, содержимое портала обновляется.
## Сомнения
- Тег `portal-v<версия>` не указывает на коммит последнего снимка (тот же компромисс, что в L250); журнал выкладок пишет фактический commit.
## Проверки
- `bash -n scripts/analytics-refresh-run.sh`; `node --test scripts/analytics-refresh-run.test.mjs` (1/1).
## Публикация
7e693be2
## Дифф
scripts/analytics-refresh-run.sh; scripts/analytics-refresh-run.test.mjs; карточка; закрытие карточек ai-proxy и portal-same-version (влиты ранее).
## Долги
- нет
проверено: 2026-12-24, тест 1/1 и bash -n; прод не тронут
Простыми словами: ежедневный автоснимок аналитики раньше каждый раз поднимал версию портала; теперь он выкладывает свежие данные под той же версией через флаг --allow-same-version, а номер версии и тег не меняются.
Без ИИ: тест 1/1, bash -n, check-session-card, check-secrets, maps-sync — скриптами; ИИ — только код и тексты.
