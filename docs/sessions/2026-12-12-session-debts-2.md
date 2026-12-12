---
topic: Долги сессий и аналитика 2 — пять проверок и карта портала
branch: fix/cards-publish-1 + fix/ci-cards-list-1 + fix/cards-worktree-field-1 + fix/ci-main-base-step-1 + fix/analytics-fresh-1 + docs/portal-map-knowledge-1
worktree: .worktrees/cards-publish-1 … .worktrees/portal-map-km-1 (шесть)
pr: —
status: в работе
date: 2026-12-12
guards: pending
---
# Сессия 2026-12-12 — долги сессий и аналитика 2
## Цель и контракт
Цель: шесть долгов прошлой сессии закрыты, каждый — своим PR.
Контракт: готово, когда шесть проверок из бэклога проходят на влитом `main`; в карточках других сессий — только дописанное поле `worktree:`, старые карточки не переписаны, снимок аналитики не пересобирался.
## План
1) мина переноса карточек — done; 2) выбор карточек в CI — done; 3) поле `worktree` — done; 4) мёртвый шаг CI — done; 5) свежесть снимка — done; 6) строка `/knowledge.html` — done.
## Сделано
- `scripts/cards-skeleton.mjs`: `publication()` пишет sha или «нет», а не номер PR; карточка по скелету не переносится; `--dir` для теста.
- `scripts/check-session-card.mjs`: `--all` и точные имена вместо `grep -v -e`; `worktree` в обязательных полях.
- `scripts/analytics-fresh.mjs`: отказ на будущую дату (`2099`) и на мусорный `--max-hours`.
- `.github/workflows/plugins-ci.yml`: шаг карточек — `--all`, шаг «База main» удалён, шаг теста переноса добавлен.
- `docs/portal-map.md`: пять строк; `docs/backlog.md`: шесть закрытых долгов и три новых.
## Проверки
- `node --test scripts/cards-skeleton.test.mjs` — 5/5; `node scripts/cards-skeleton.mjs` — «0 из 97».
- `node --test scripts/check-session-card.test.mjs` — 11/11 в ветке CI, 8/8 в ветке worktree, 12/12 после слияния; `--all` — 97 карточек.
- `node --test scripts/analytics-fresh.test.mjs` — 7/7; `node scripts/links-check.mjs` — чисто.
- `bash scripts/check-secrets.sh` в каждой ветке — чисто; `node scripts/sessions-index.mjs --check` — сходится.
## Открыто
- PR шести веток открываются после стражей; номера PR и sha мержа ставит `session-close.mjs` после мержа, руками шапку не правим.
- Мерж: три правки в `.github/` — владелец, остальные три — авто-мержем.
## Сомнения
- Три чужие карточки (`ingress-guard`, `ingress-receiver`, `topic-guard`) дополнены строкой `worktree:`, поэтому строки их сессий в `active.md` сменили «—» на «не зафиксировано» — это результат генератора, а не правка чужих строк.
- «Публикация» — sha ветки карты портала: у шести веток общий sha не существует, одно поле на шесть веток — упрощение протокола §3.
- приёмка: 6 критериев — строки «Проверка:» из постановки, сформулированы до кода предыдущей сессией; прогон — после кода.
## Публикация
a9ab59e

Это последний содержательный коммит ветки `docs/portal-map-knowledge-1` — карточка и бэклог идут поверх него; остальные пять веток — `git log --oneline origin/main..origin/<ветка>`.
## Дифф
- `scripts/cards-skeleton.mjs` + тест, `scripts/check-session-card.mjs` + тест, `scripts/analytics-fresh.mjs` + тест, `.github/workflows/plugins-ci.yml`, три карточки сессий, `docs/portal-map.md`, `docs/backlog.md`, `docs/sessions/active.md`, эта карточка.
Простыми словами: пять тихих проверок снова ловят ошибку, а карта портала снова показывает все страницы.
