# Spiral UI 0.9.2: live-вкладки и «Без ИИ» в origin/main (18.12.2026)

## Что сделано
- В `origin/main` перенесено живое дерево Spiral UI (19 вкладок: selfdev, scheme, scripts, economy, checks, updates, history, handoff, claims/notes/events/portal, «Диспетчерская»/«Редакция») и возвращён `noAiSnapshot` в `/api/stratum-spiral-home/state` (R-27, инструмент `session-ai-review`, последний итог сессии). Версия плагина 0.9.2, тесты `infra/spiral-home/test/` — 65/65.
- Выкладка в live: `scripts/dsh-spiral-home-deploy.sh --apply <stamp> <src-dir>` (бэкап в `/workspace/.cache/backups/<stamp>/spiral-home`, проверка diff/syntax, откат `--rollback <stamp>`); активация — после тихого рестарта DSH (`node scripts/dsh-restart-guard.mjs --apply` или host-скрипт).
- Причина: live-дерево было богаче main и не содержало серверный `noAiSnapshot`; следующий деплой из main терял live-вкладки, а вкладка «Без ИИ» получала `noAi:null`.

## Проверка и откат
- `node --test infra/spiral-home/test/*.test.mjs` → 65/65; `node scripts/maps-sync.mjs --check`, `node scripts/portal-sync.mjs --check`.
- Live: `GET /api/stratum-spiral-home/state` → version 0.9.2 + `noAi.rule.id=R-27` (после рестарта DSH).
- Откат: deploy `--rollback <stamp>` + рестарт; PR — revert при необходимости.
