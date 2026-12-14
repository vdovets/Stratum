---
topic: Портал — 15 мёртвых ссылок и реестр страниц вместо PAGES
branch: docs/portal-history-1
worktree: .agents/worktrees/portal-history-1
pr: —
prs: [739, 740, 749, 750, 751, 752]
branches: [docs/portal-deadlinks-1, feat/portal-registry-1, feat/portal-tree-1, feat/portal-merge-releases-1, feat/portal-merge-resources-1, feat/portal-merge-debts-1]
status: выложено 1.36.0 — запись истории в PR
date: 2026-12-14
guards: логик 6 / навигатор 8 / методист 9
---
# Портал, 14.12: глагол по мёртвой ссылке и реестр страниц
## Цель и контракт
Цель: у каждой из 15 мёртвых ссылок есть решение, у портала один реестр страниц — из него меню и карта вместо рукописи `PAGES`.
Контракт: `docs/norma/contract.md` 0.3.0 — N2 закончен, рецизия N3 не начата; готово, когда `norma.mjs` не находит P2-мёртвых и `registry-check`, `test_portal`, `portal-sync --check` зелёные.
Не трогаем: `AGENTS.md` §12, `scripts/norma.mjs`, подблок «Норма», ветки соседних сессий, рецизию без явного «да» владельца.
## План
1) 15 ссылок — PR #739 (влит); 2) реестр страниц единственным источником (ветка `feat/portal-registry-1`), версия 1.32.0; 3) `registry-check` + тест и CI, меню/карта/подвал из реестра;
4) дубли: решения в бэклоге (три слияния делаем, одно закрыто, хаб тестов — с деревом); 5) README, CHANGELOG, бэклог.
## Сделано
Ссылки: P2-мёртвых 0 (было 15), 14 P3 — история, целостность 100. Реестр: 64 страницы; `PAGES = load_pages()`; дерево 7 корней, папки «Тесты» и «Программа»; 8-й корень — ошибка; портал 1.32.0 выложен (тег `portal-v1.32.0`).
## Проверки
`links-check` чисто (646), `norma.mjs` 21 находка (P1 0), `registry-check` цел (предупреждение «12 групп при бюджете 7»), node --test: 19/19, `check-branch` 0/0, `portal-sync --check` — «продуктовых правок нет»; CI PR #740: 10/10 зелёные (portal: сборка + `test_portal.py`).
числа: `node scripts/norma.mjs; node --test scripts/registry-check.test.mjs scripts/portal-map-check.test.mjs scripts/portal-lint.test.mjs` · срез 11:54 МСК
## Сомнения
Заявку K7 на `build.py`/`CHANGELOG.md` взял только после «да» владельца; конфликт `VERSION` (1.31.0 соседа) разберу при мерже. `test_portal.py` — только CI: python в контейнере нет.
## Публикация
dac87c8
## Дифф
PR 1: 15 файлов, +90/−37 (docs); PR 2: реестр + проверки + проводка `build.py`.
долгов заведено: 1 / в очередь: 0
приёмка: 6 вопросов, написаны до кода реестра, до/после — прогоном; носитель `inbox/acceptance/2026-12-14-portal-registry-1.md`
Простыми словами: пятнадцать пустых ссылок больше не обманывают, а страницы портала теперь перечислены в одном месте, откуда берётся меню.
