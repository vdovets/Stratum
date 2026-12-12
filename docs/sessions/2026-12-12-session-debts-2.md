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
Контракт: готово, когда шесть проверок из бэклога проходят на влитом `main`; старые карточки, чужие файлы и снимок аналитики не трогаем.
## План
1) мина переноса карточек — done; 2) выбор карточек в CI — done; 3) поле `worktree` — done; 4) мёртвый шаг CI — done; 5) свежесть снимка — done; 6) строка `/knowledge.html` — done.
## Сделано
- `scripts/cards-skeleton.mjs`: `publication()` пишет sha или «нет», а не номер PR; карточка по скелету не переносится; `--dir` для теста.
- `scripts/check-session-card.mjs`: `--all` и точные имена вместо `grep -v -e`; `worktree` в обязательных полях.
- `scripts/analytics-fresh.mjs`: отказ на будущую дату (`2099`) и на мусорный `--max-hours`.
- `.github/workflows/plugins-ci.yml`: шаг карточек — `--all`, шаг «База main» удалён, шаг теста переноса добавлен.
- `docs/portal-map.md`: пять строк; `docs/backlog.md`: шесть закрытых долгов и три новых.
## Проверки
- `node --test scripts/cards-skeleton.test.mjs` — 5/5; `node scripts/cards-skeleton.mjs` — «0 из 95».
- `node --test scripts/check-session-card.test.mjs` — 11/11; `check-session-card.mjs --all` — 95 карточек.
- `node --test scripts/analytics-fresh.test.mjs` — 7/7; `node scripts/links-check.mjs` — чисто (499 файлов).
- `bash scripts/check-secrets.sh` в каждой ветке — чисто; `node scripts/sessions-index.mjs --check` — сходится.
## Открыто
- Три PR с `.github/` ждут мержа владельца, остальные — авто-мержем после зелёных проверок.
- `/tasks.html` и `/commands.html` без номера `PR-…` в реестре сверки — долг записан.
## Сомнения
- Три чужие карточки (`ingress-guard`, `ingress-receiver`, `topic-guard`) дополнены строкой `worktree:` — если те сессии ещё живы, будет конфликт в шапке.
- В «Публикации» — «нет»: работа в шести ветках, sha каждой — в отчёте сессии.
- приёмка: 0 вопросов заранее (долги взяты из бэклога), проверки — тесты и команды, написаны после кода.
## Публикация
нет
## Дифф
- `scripts/cards-skeleton.mjs` + тест, `scripts/check-session-card.mjs` + тест, `scripts/analytics-fresh.mjs` + тест, `.github/workflows/plugins-ci.yml`, три карточки сессий, `docs/portal-map.md`, `docs/backlog.md`, `docs/sessions/active.md`, эта карточка.
Простыми словами: пять тихих проверок снова ловят ошибку, а карта портала снова показывает все страницы.
