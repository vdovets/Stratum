---
topic: "S-2026-12-0124: паритет compose по всем ключам + R-30"
branch: docs/compose-parity-close-1
branches: [fix/compose-parity-guard-1]
worktree: .worktrees/dsh-compose-parity-1
pr: "#1079"
date: 2026-12-19
last-touched: 2026-12-19
status: влито
state: archived
session: session-e8a742e2-cb2a-47b4-9489-2003f9fcd06a
guards: логик 4, навигатор 6, методист 5
приёмка: 0 вопросов — долг из промта следующей сессии 18.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-19 — S-2026-12-0124: паритет compose по всем ключам
## Цель и контракт
Принять урок S-2026-12-0124 правилом и проверкой: тест паритета по всем ключам сервисов compose, R-30, запись в реестре опыта. Готово, когда проверки зелёные, PR влит; живой стек не трогаем.
## План
1. Preflight, факты, выбор долга 2 — done
2. Тест эталона всех строк + R-30 + stacks-policy + реестр опыта — done
3. Инцидент, карточка, история, проверки, ревью, стражи, PR #1079 — done (влит `dfd76705`)
4. Итог сессии: ИИ/математика — сделано без ИИ — done
5. Портал: rules-map, tools.md, portal-sync — done
## Сделано
- `infra/dsh/test/compose.test.mjs` — 6-й тест: эталон всех исполняемых строк compose (`compose.golden.json`, без комментариев); `docs/rules/registry.json` — R-30.
- `docs/portal/rules.md`/`tools.md` пересобраны/обновлены; `docs/stacks-policy.md` — п.7; `docs/experience/registry.json` — compose-service-parity.
- `docs/spiral/incidents/2026-12.jsonl` — S-2026-12-0124 закрыт; `docs/history/2026-12-19-compose-parity-guard.md` — что/проверка/откат.
## Проверки
- `node --test infra/dsh/test/compose.test.mjs` — 6/6; rules-check/experience/card — 0 ошибок; `node scripts/portal-sync.mjs --check` — зелёный.
## Сомнения
- Нет: урок закрыт проверкой; выкладка портала — долг 1 после «да», PR и уборка — после проверок.
## Публикация
dfd76705
## Дифф
- `infra/dsh/test/compose.test.mjs`, `compose.golden.json`, `docs/rules/registry.json`, `docs/portal/rules.md`, `docs/stacks-policy.md`, `docs/experience/registry.json`, `docs/spiral/incidents/2026-12.jsonl`, `docs/portal/tools.md`, карточка, история.
## Долги
- нет — проверено: сессия 2026-12-19, S-2026-12-0124 закрыт тестом и R-30
Простыми словами: тест ловит пропажу любой строки сервиса в compose, урок записан правилом R-30.
Без ИИ: тесты, проверки, карты и инвентарь собраны готовыми скриптами; ИИ — только суждение и формулировки.
