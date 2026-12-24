---
topic: release-tag: версия портала из origin/main при выкладке --portal-only
branch: fix/portal-release-version-103
worktree: .worktrees/portal-release-version-103
pr: #1268
status: влито
state: archived
last-touched: 2026-12-24
date: 2026-12-24
guards: логик 5, навигатор 5, методист 3
приёмка: 0 вопросов — release-tag принимает --version; deploy-tgbridge для портала передаёт версию из PBUILD (origin/main), а не из рабочего дерева; тесты release-tag 8/8
долгов заведено: 0 / в очереди: 87 (ledger, вне git)
---
# release-tag: версия портала из origin/main — 2026-12-24
## Цель и контракт
Долг 304: `deploy-tgbridge.sh --portal-only` собирает портал из `origin/main` (`build-from-main.sh`), но `release-tag --project portal` читает `VERSION` из рабочего дерева `$ROOT` — при устаревшем/грязном `/workspace` берётся старая версия и тег молча пропускается. Контракт: у `release-tag.mjs` появляется `--version <v>` (переопределяет `projectVersion`); деплой портала передаёт `PORTAL_VERSION` из `$PBUILD`; без `--version` поведение прежнее.
## План
- [x] `scripts/release-tag.mjs`: `releaseStatus(..., versionOverride)` и CLI `--version`.
- [x] `scripts/deploy-tgbridge.sh`: `--version "$PORTAL_VERSION"` для `--project portal` (check и apply).
- [x] Тест в `scripts/release-tag.test.mjs`: 8/8.
- [x] `bash -n`, `check-session-card`, `check-secrets`.
- [ ] PR и проверки; долг 304 закрыть после мержа.
Портал: меняются скрипты тегов/деплоя; отдельная страница не нужна.
## Сделано
- Версия для тега портала берётся из дерева сборки origin/main, а не из возможно устаревшего /workspace.
## Сомнения
- Для tgbridge `release-tag` по-прежнему читает `projects/tgbridge/package.json` из `$ROOT`; в этом долге просили только портал — tgbridge стоит проверить отдельно.
## Проверки
- `node --test scripts/release-tag.test.mjs` (8/8); `node --check`; `bash -n`.
## Публикация
3fd4e409
## Дифф
scripts/release-tag.mjs; scripts/release-tag.test.mjs; scripts/deploy-tgbridge.sh; карточка; закрытие карточки ai-proxy (влита ранее).
## Долги
- нет
проверено: 2026-12-24, тесты release-tag 8/8; прод не тронут
Простыми словами: при выкладке «только портал» тег версии мог ставиться по старой копии /workspace вместо свежей сборки из origin/main; теперь скрипт явно передаёт версию из собранного дерева, и тег ставится правильный.
Без ИИ: тесты 8/8, bash -n, check-session-card, check-secrets — скриптами; ИИ — только код и тексты.
