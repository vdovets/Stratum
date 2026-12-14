---
topic: Портал — 15 мёртвых ссылок и реестр страниц вместо PAGES
branch: portal-deadlinks-1
branches: [portal-registry-1]
worktree: .agents/worktrees/portal-deadlinks-1
pr: —
status: в работе — оба PR готовы к открытию
date: 2026-12-14
guards: —
---
# Портал, 14.12: глагол по мёртвой ссылке и реестр страниц
## Цель и контракт
Цель: у каждой из 15 мёртвых ссылок есть решение, у портала один реестр страниц — из него меню, карта и подвал вместо рукописи `PAGES`.
Контракт: `docs/norma/contract.md` 0.3.0 — N2 закончен, рецизия N3 не начата; готово, когда `norma.mjs` не находит P2-мёртвых и `registry-check`, `test_portal`, `portal-sync --check` зелёные.
Не трогаем: `AGENTS.md` §12, `scripts/norma.mjs`, подблок «Норма», ветки соседних сессий, рецизию без явного «да» владельца.
## План
1) 15 ссылок — PR `portal-deadlinks-1`; 2) реестр `docs/portal/registry.json` единственным источником, версия 1.32.0 — PR `portal-registry-1`; 3) `registry-check` + тест и CI, меню/карта/подвал из реестра;
4) дубли: решения в бэклоге (три слияния делаем, одно закрыто, хаб тестов — с деревом); 5) README, CHANGELOG, бэклог.
## Сделано
Ссылки: P2-мёртвых 0 (было 15), 14 P3 — история, целостность 100. Реестр: 64 страницы, 12 групп; `PAGES = load_pages()`; `portal-lint`/`portal-map-check` читают реестр.
## Проверки
`links-check` чисто (645), `norma.mjs` 21 находка (P1 0), `registry-check` цел (предупреждение «12 групп при бюджете 7»), тесты 19/19, `check-branch` 0/0, `portal-sync --check` — «продуктовых правок нет».
числа: `node scripts/norma.mjs; node --test scripts/registry-check.test.mjs scripts/portal-map-check.test.mjs scripts/portal-lint.test.mjs` · срез 11:50 МСК
## Сомнения
`test_portal.py` и сборка в контейнере без python не прогонялись — CI job `portal` и `plugins`; `docs/prompts/` — живой корпус (P2), исторические P3 не трогали.
## Публикация
нет
## Дифф
PR 1: 13 файлов, +58/−37 (docs); PR 2: реестр + проверки + проводка build.py.
долгов заведено: 1 / в очередь: 0
приёмка: 6 вопросов, написаны до кода реестра, до/после — прогоном; носитель `inbox/acceptance/2026-12-14-portal-registry-1.md`
Простыми словами: пятнадцать пустых ссылок больше не обманывают, а страницы портала теперь перечислены в одном месте, откуда берётся меню.
