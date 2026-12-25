---
topic: Реестр P-04 и самоподдержка контура 25.12
branch: feat/recon-status-classification-132
worktree: /workspace/.worktrees/recon-classify-132
pr: —
status: готово
state: archived
last-touched: 2026-12-25
date: 2026-12-25
guards: pending
приёмка: 0 вопросов — решение владельца «да и все»: P-04, 8+15, контур и ключ
долгов заведено: 1 / в очереди: 0
---
# Реестр P-04 и самоподдержка контура — 25.12
## Цель и контракт
Закрыть L267/P-04: разобрать 8 реальных расхождений и 15 ghosts, внедрить плановые/waived статусы в recon-run, закрепить механизмы самоподдержки контура и назвать ключ.
Готово: реальных ghosts 0, тесты/CI зелёные, механизмы работают без ИИ; бот 1.33.7 — отдельный деплой-долг, не маскируется.
## План
- [x] 8+15 и P-04: registry/matrix, статусы, поиск по префиксу, xrdp-хост-сервис, тесты.
- [x] Механизмы: база инвентаря, автоснимки gh-pr, contour-keeper, живые проверки портала/плагинов.
Портал: только данные сверки и живые проверки; продуктовых правок нет.
## Сделано
- recon-run: `➖/⏳/⏸` — плановые/waived; ST-16 не затенён PL-28; добавлены ST-25, CR-19/20, DT-19, NW-04/05; DM-34/36 обновлены; xrdp — по systemctl.
- Итог: 366 объектов, 93 проверки, реальных ghosts 0, плановых 13; gap один — версия бота 1.33.6→1.33.7.
- Автоматика: inventory пишет базу origin/main; gh-pr обновляет снимки перед PR; contour-keeper встроен в github-cycle; verify-stratum-live проверяет ledger; portal-pulse проверяет внутренние страницы, включая portal-loop/vscode.
- Документ контура: `docs/contour.md`.
## Сомнения
- Бот 1.33.7 не выкладывался (нужен spiral-notes/решение владельца); ключ, вероятно, отдельный PAT для vdovets/spiral-map с contents:write (старый PAT после инцидента 24.12 ждёт ротации).
## Проверки
- Тесты recon-classify/inventory/contour-keeper/gh-pr/portal-live/portal-pulse/verify; recon-run --static/--report; pr-ready; portal-sync; check-secrets; portal tests.
## Публикация
нет
## Дифф
- registry.md, matrix.md; recon-run.mjs, lib/recon-classify.mjs; inventory.mjs, gh-pr.mjs, contour-keeper.mjs, portal-pulse.mjs, portal-live-check.mjs, verify-stratum-live.mjs, github-cycle-run.sh; docs/contour.md, admin-scripts.md, improvements.json, tasks/registry.json.
## Долги
- Перенесён: деплой tgbridge 1.33.7 (E6.10) — отдельная строка ledger, см. docs/sessions/2026-12-25-recon-statuses-automation.md.
- Перенесён: L267 закрыт решением владельца, L663 (ключ E4) — docs/sessions/2026-12-25-recon-statuses-automation.md.
Простыми словами: реестр честно считает план отдельно от поломок, а снимки и контур сами проверяются таймерами без ИИ.
Без ИИ: сверка, снимки, PR, проверки и таймеры — скрипты; ИИ — только решения и текст.
