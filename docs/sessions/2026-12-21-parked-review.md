---
topic: Разбор 14 parked-карточек Диспетчерской (21.12)
branch: —
worktree: —
status: архив
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: не запускались
приёмка: 0 вопросов — разбор карточек, приёмка не требуется
долгов заведено: 0 / в очередь: 0
---
# Разбор parked-карточек — 2026-12-21
## Цель и контракт
Закрыть выполненные/устаревшие parked-карточки, живые перепланировать с триггером; контракт: живые не удаляем, карточки помечаем.
## Итог (14 → 3 живых)
Закрыты (11; у 6 старых карточек — только `status: архив`, у 5 новых — `state: archived`): dolgi-next (устарел), memory-presets (сделано: пресеты/память/портал/рестарт), vpn-handoff (x-ui+XRDP 17.12, docs/history/2026-12-17-vpn-xray-xrdp.md), c3-backup-gap (C3 18.12: дампы/restore PASS, ledger 567).
r28-next (C2–C5 18.12; C2 откат 21.12; остаток ledger 568), spiral-dispatcher-stage2 (этап 1 выложен; этап 2 — бэклог P3), close-archive-rule (PR #1127).
journal-schedule (schedule/list: target уже kind new), plan-next (устарел → spiral-reconnect-next), spiral-handoff (фиксация выполнена), ui-menu-handoff (0.9.6/рестарт 0.10.2; 8443/Trivy ledger 465).
Живые: memory-spiral-2 (Hit@1 на живом индексе перемерить после rebuild; триггер — следующий rebuild), counters-next (P2 475 безопасная часть --check/офлайн из e4767336; триггер — отдельная сессия).
spiral-e622-removal (4 обёртки + красное окно, триггер — «да» владельца; затем E6.13 per-session).
## Проверки
`node scripts/check-session-card.mjs --all`; `node scripts/sessions-index.mjs --check`; `node scripts/inventory.mjs --check`.
## Сомнения
14 parked в Диспетчерской = 13 файлов из main + untracked `ui-menu-handoff.md` (перенесён в PR); C3/VPN/R-28 закрыты по docs/history и ledger, а не по handoff 21.12.
## Публикация
нет
## Дифф
docs/sessions/*.md (11 закрыты), docs/backlog.md (P3 этап 2 Диспетчерской).
## Долги
- нет; проверено: агент 2026-12-21 по ledger/history.
Простыми словами: 11 старых карточек закрыты, 3 живые — с понятным триггером.
Без ИИ: разбор и проверки — скриптами; ИИ — только формулировки.
