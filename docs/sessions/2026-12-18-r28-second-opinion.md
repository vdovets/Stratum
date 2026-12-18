---
topic: R-28 — вторые мнения C2–C5 через MCP
branch: docs/r28-second-opinion-1220
worktree: .worktrees/r28-second-opinion-1220
pr: "#1097"
status: в работе
state: active
last-touched: 2026-12-18
date: 2026-12-18
guards: логик 5, навигатор 4, методист 4 (P1 0)
---
# Сессия 2026-12-18 — вторые мнения R-28 C2–C5
## Цель и контракт
Цель: получить 4 вторых мнения C2–C5 через MCP и записать ответы; live-меры не менять.
Контракт: ответы в inbox, ADR C2 и матрица/ledger обновлены, проверки зелёные.
## План
1–4. Факты C2–C5 и 4 sanitized-вопроса — done; MCP `sensor_ask` C2–C5 — done.
5–6. Запись и проверки — done; стражи — done.
7. Итог сессии: ИИ/математика — done.
Портал: продуктовых правок нет; `portal-sync --check` — ok.
## Сделано
- 4 ответа: `inbox/second-opinion-2026-12-18-c{2,3,4,5}-*-answer.md` (`verified:false`).
- C2 ADR: status accepted, новые условия; C3–C5 факты и ответы — в `docs/stack-audit.md`.
- C3: nightly не берёт named volumes напрямую; разовый payload 17.12 в restic; restore-drill — 3 файла (SQLite), без Postgres/MinIO.
## Проверки
- ok: `idea-gate`, `check-session-card`, `links-check`, `check-secrets`, `knowledge-map`, `inventory --check`, `sessions-index`, `portal-sync`, `maps-sync`, `pr-ready`; стражи — логик 5/навигатор 4/методист 4 (P1 0).
## Открыто
- C3–C5: интернет-брифы добавлены, ADR-lite — следующий шаг; live-меры — отдельными PR/окнами.
- долгов заведено: 2 / в очередь: C3–C5 + 4 из C2.
## Сомнения
- Ответы `verified:false`; часть фактов C3–C5 не проверялась глубже скриптами.
- приёмка: 0 вопросов, docs-only, до кода не требуется.
## Публикация
нет
## Дифф
- `docs/decisions/2026-12-18-c2-access.md`, `docs/stack-audit.md`, `docs/sessions/2026-12-18-r28-second-opinion.md`, `docs/sessions/active.md`, `docs/recon/inventory.json`, `docs/recon/inventory-report.md`, `inbox/duty/ledger.md`.
## Долги
- перенесён: P1 C3 backup gap + P2 повторимость C3–C5 — docs/sessions/2026-12-18-c3-backup-gap.md.
проверено: агент, 2026-12-18, read-only факты и проверки
Простыми словами: мы получили независимые вторые мнения по четырём направлениям и записали главные риски и новые приоритеты, не меняя живые сервисы.
