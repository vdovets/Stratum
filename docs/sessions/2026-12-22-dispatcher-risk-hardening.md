---
topic: Диспетчерская: P2-защита удаления, батчей, гонок, каталога и свежести
branch: docs/e6-27-close
worktree: .worktrees/e6-27-close
pr: #1185
status: выложено
state: archived
last-touched: 2026-12-22
date: 2026-12-22
guards: логик 3, навигатор 3, методист 3
приёмка: 0 вопросов — удаление только архивных/закрытых с dry-run/confirm/аудитом, лимит батча 100, отчёт блокеров, порционный каталог и свежесть очереди; live-verify
долгов заведено: 0 / в очереди: 0
---
# Диспетчерская: защита от рисков — 2026-12-22
## Цель и контракт
Закрыть P2-риски из ledger: (1) удаление только архивных и не открытых, с предпросмотром, подтверждением и аудитом; (2) лимит пакетных операций и отчёт по каждому id; (3) проверка активности/живой сессии перед удалением; (4) порционный каталог (по 120) с «Показать ещё»; (5) свежесть очереди: автообновление раз в минуту и индикатор «устарел». API и данные не ломаются.
## Сделано
- Host `session-history-purge`: `dryRun:true` возвращает `eligible/blockers`; без `confirm:true` отказ; удаление только архивных (или pending-cleanup), не открытых, без активной работы; лимит 100; аудит JSONL `storages/spiral-dispatcher-audit.jsonl`.
- Клиент: `previewPurge`, запрет удаления неархивных (кнопка disabled + сообщение), `MAX_BATCH_SELECTION=100`, отчёт блокеров; `visibleLimit=120` + кнопка «Показать ещё»; очередь обновляется каждые 60с, показывает «обновлено» и «устарел» (`data-spiral-dispatcher-freshness/stale/updated`).
- Версия `@stratum/spiral-dispatcher` 0.1.3; ru/en-строки через `uiText`; тесты 119/119.
## Проверки
- `node --test infra/spiral-home/test/*.test.mjs infra/dsh-spiral-dispatcher/test/*.test.mjs` — 119/119; новый тест host: purge blocked/dryRun/confirm/audit; live verify ok 22.12 07:10:36Z.
## Сомнения
Блокировка гонок на уровне файлового fallback остаётся best-effort: мутации идут через host API, но полноценный lock/lease между процессами DSH не вводился. Остальные локали (ja/ko/fr/de/it/es/pt) по-прежнему неполные; комментарии в коде на китайском.
## Публикация
c780dc69
## Дифф
infra/dsh-spiral-dispatcher/{lib/index.js,lib/client.js,package.json,CHANGELOG.md,test/*}; docs/{history/2026-12-22-dispatcher-risk-hardening.md,portal/plugins.md,dsh-plugins.md,spiral-ui-plan.md,program/plan.json,sessions/*}; inbox/duty/ledger.md.
## Долги
- нет; проверено: агент 2026-12-22, тесты 119/119; P2-риски из ledger закрыты частично (lock/lease — отдельно).

## Change record
- id: 2026-12-22-dispatcher-risk-hardening · branch: feat/dispatcher-risk-hardening-28 · pr: #1185 · status: done — Диспетчерская 0.1.3: P2-защита удаления, батчей, каталога и свежести очереди; live verify ok

Простыми словами: удалить сессию теперь можно только архивную и закрытую, после предпросмотра и подтверждения; за раз не больше 100; большие списки показываются порциями, а очередь сама обновляется и предупреждает, если данные устарели.
Без ИИ: проверки/аудит/тесты — скриптами; ИИ — только формулировки и выбор порогов (100/120/60с).
