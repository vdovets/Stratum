---
topic: UI — DeepSeek-бренд, только Spiral в меню, правила/скилы внутри
branch: feat/ui-menu-rules-1
worktree: .worktrees/ui-menu-rules-1
pr: https://github.com/vdovets/Stratum/pull/1130 (merge 3886048e)
status: влито
state: archived
last-touched: 2026-12-21
date: 2026-12-21
guards: логик 1, навигатор 1, методист 1
приёмка: 0 вопросов, до кода; носитель — handoff 17.12
долгов заведено: 0 / в очередь: 0
---
# Сессия 2026-12-21 — UI: бренд, меню, правила/скилы
## Цель и контракт
Вернуть DeepSeek-лого/надпись, оставить в меню только Spiral UI, добавить внутрь «Правила», «Скилы», «Задачи», скрыть лишние кнопки. Только долги этой сессии.
## Сделано
- `infra/dsh-pwa/client.js` 0.4.1: убран перехват `sidebar.brand.mark/name` — штатные DeepSeek-лого и надпись; PWA-ассеты остались.
- `infra/spiral-home` 0.9.6: `/state` отдаёт `rules`, `skills`, `tasks`; вкладки **«Правила»**, **«Скилы»**, **«Задачи»**; CSS скрывает все кнопки меню панелей кроме «Spiral UI» (и «Ещё»).
- Покрытие меню: «Проверка/Гейт» → вкладка «Проверки», «Переход» → «Переход», «Экономия» → «Экономия», «Плагины» → «Плагины»; добавлены правила/скилы/задачи.
- `infra/spiral-home/test/ui-menu.test.mjs`; тесты Spiral 75/75, pwa 13/13; docs `docs/portal/plugins.md`, `docs/dsh-plugins.md`.
## Проверки
`node --test infra/spiral-home/test/*.test.mjs` (75/75), `infra/dsh-pwa/test/*.test.mjs` (13/13); `check-secrets`, `links-check`, `releases --check`, `inventory --check`, `portal-sync --check`.
## Долги
- 8443 — ручное решение владельца: перенесён в `docs/sessions/2026-12-21-ui-menu-handoff.md` (ledger, 2026-12-21).
- Trivy-обновления образов — отдельным шагом: перенесён в `docs/sessions/2026-12-21-ui-menu-handoff.md` (ledger, 2026-12-21).
## Сомнения
- Меню скрывается CSS `nav [class*="panelEntry"]:not(:has(...))`; при смене разметки DSH селектор поправить. Функции скрытых кнопок доступны во вкладках Spiral UI.
## Приёмка
0 вопросов, до кода; носитель `/root/.dsh/attachments/v1/files/a1/a16e28369ed632c03769ad6e6091bc5ed2389f9107ac417cfc8d70f25ce65388/2026-12-17-server-industrial-standard.md`.
## Публикация
нет
## Дифф
`infra/dsh-pwa/{client.js,package.json,test/client.test.mjs}`, `infra/spiral-home/{index.js,client.js,package.json,CHANGELOG.md,test/*}`, `docs/portal/plugins.md`, `docs/dsh-plugins.md`, карточка.
Простыми словами: в сайдбаре снова лого и надпись DeepSeek; в меню осталась одна кнопка Spiral, а правила, скилы и задачи открываются вкладками внутри — лишние кнопки убраны.
Без ИИ: данные правил/скилов/задач и скрытие кнопок — детерминированный код и тесты; ИИ только текст интерфейса.
