---
topic: E6 — портал и сайт Spiral: зафиксировать текущее
branch: docs/spiral-portal-site-1
worktree: .worktrees/spiral-portal-site-1
date: 2026-12-14
guards: не запускались
status: в работе
---
## Цель
Зафиксировать в портале и на сайте Spiral, что уже работает, что в работе и что дальше; без выдачи плана за факт.
## Контракт
Только docs/portal/spiral.md и infra/spiral-site/html (RU/EN/history); живые данные/код не меняем.
## План
1) портал/сайт — done; 2) PR — в работе.
## Сделано
Страница портала «Спираль»: блок «Что уже работает и что дальше»; сайт: секция «Сейчас» (RU/EN) и запись истории 14.12.
## Проверки
`node scripts/links-check.mjs`, `node scripts/program-check.mjs`; PR-гейты.
## Открыто
2 мнение по embedding control; живые цифры/токены только после метрик.
## Сомнения
Сайт — отдельная витрина; отметили in progress, не «работает».
## Приёмка
приёмка: 5 вопросов? docs-правка; проверка фактов в PR.
## Публикация
нет
долгов заведено: 0 / в очередь: 0
## Дифф
docs/portal/spiral.md, infra/spiral-site/html/index.html, en/index.html, history.html, карточка.
Простыми словами: записали, что уже работает и что в работе, на портале и сайте Spiral.
