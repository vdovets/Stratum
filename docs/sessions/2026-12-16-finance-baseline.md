---
topic: Точка отсчёта расходов DSH — 16.12.2026
branch: docs/finance-baseline-1216
worktree: .agents/worktrees/docs/finance-baseline-1216
session: session-bc91c1d2-a975-4f36-8ee6-0feff842d906
prs: []
pr: "#905 — влит 1d762773 (https://github.com/vdovets/Stratum/pull/905)"
status: влито
date: 2026-12-16
guards: логик 5, навигатор 8, методист 3
---
# Сессия 2026-12-16 — точка отсчёта расходов
## Цель и контракт
Цель: зафиксировать базовую точку расходов токенов 16.12.2026 в репозитории.
Контракт: `docs/finance-baseline.md` + `docs/finance-baseline.json` с фиксированным окном, запись в карте знаний и `finance-plugin.md`.
## План
1. Контекст, preflight, поиск места — done
2. Файл точки отсчёта и запись в карте — done
3. Проверки: JSON, ссылки, секреты, карта — done
4. PR ([#905](https://github.com/vdovets/Stratum/pull/905)), merge 1d762773, уборка — done
5. Портал: продуктовых правок нет — done
## Сделано
- `docs/finance-baseline.json` (`finance-baseline/1`): окно 00:00–08:07 МСК, 27 сессий, 416 745 050 токенов, $5,43 peak / $2,72 off-peak; корневые, субагенты, полная история и метрики ROI.
- `docs/finance-baseline.md`, `docs/finance-plugin.md`, `docs/backlog.md`, карта знаний: как считано, правила «до/после», ссылка на снимок, долги P2/P3.
## Проверки
- `check-session-card` — скелет на месте; JSON parse — ok; `knowledge-map --check` — 284/284; `--accept` — 18/20; `links-check` — 752 файлов, чисто; `portal-sync --check` — продуктовых правок нет; `check-secrets.sh` — чисто; `inventory --check` — актуально.
## Открыто
- P2/P3 стражей: воспроизводимый `--check` и портал/claim — 2 строки в `docs/backlog.md`.
- долгов заведено: 2 / в очередь: 0.
## Сомнения
- Baseline жёстко до 05:07:00Z; в чате был срез 08:06–08:07, поэтому числа baseline — по строгой отсечке.
- приёмка: 0 вопросов, до/после.
## Публикация
1d762773
## Дифф
- docs/finance-baseline.md, docs/finance-baseline.json, docs/finance-plugin.md, docs/knowledge-map.md, docs/backlog.md, docs/sessions/2026-12-16-finance-baseline.md, docs/sessions/active.md, docs/recon/inventory.json, docs/recon/inventory-report.md.

Простыми словами: сохранили точку отсчёта расходов, чтобы следующая правка подплагинов имела фиксированное «до» для честного «после».
