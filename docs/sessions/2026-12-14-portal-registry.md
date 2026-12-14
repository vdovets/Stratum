---
topic: Портал (реестр, дерево, слияния) + Норма N3 (рецизия)
branch: docs/portal-n3-debt-1
branches: [docs/portal-deadlinks-1, feat/portal-registry-1, feat/portal-tree-1, feat/portal-merge-releases-1, feat/portal-merge-resources-1, feat/portal-merge-debts-1, docs/portal-history-1, docs/portal-close-1, feat/norma-n3-1, fix/portal-norma-text-1]
worktree: .agents/worktrees/portal-n3-debt-1
pr: —
prs: [739, 740, 749, 750, 751, 752, 757, 762, 768, 773]
status: всё влито; портал 1.37.1 выложен (тег portal-v1.37.1)
date: 2026-12-14
guards: логик 6 / навигатор 6 / методист 5 (раунд N3 14:38)
---
# Портал 14.12 + Норма N3: рецизия по «да» владельца
## Цель и контракт
Цель: 15 мёртвых ссылок решены; реестр страниц вместо PAGES; N3 — рецизия находок «Нормы» с откатом.
Контракт: `docs/norma/contract.md` 0.4.0 — N3 сделан (рецизия), N4 не начата.
Готово: портал выложен 1.32.0–1.36.0; `norma.mjs` P2 0 (было 3), no-review 0 (было 7), свежесть 72→100.
Не трогаем: `AGENTS.md` §12, подблок «Норма», ветки соседних сессий.
## План
1) 15 ссылок — #739; 2) реестр страниц — #740; 3) дерево 7 корней — #749; 4) слияния — #750–752; 5) история 1.36.0 — #757; 6) закрытие карточки — #762; 7) N3 — этот PR.
## Сделано
Долг закрыт: подблок «Норма» на `/spiral.html` — про N3 (`cut --package <id> --apply`, откат `restore --batch <id>`), версия портала 1.37.1; в бэклог — строка о приёмке N3 после кода (P3).
N3: `scripts/lib/norma-cut.mjs` (dangling → подпись без верхнего каталога, все вхождения; no-review/expired → дата в заголовок); `cut --package <id> [--apply]` — файлы, коммит, ledger, события; `restore --batch <id>` — git checkout из restored_from.
Срезы: 3 dangling P2 (`docs/experiments/dsh-spike.md`; батчи ...34042 и ...35069); 7 no-review (`AGENTS.md`; батч ...34353).
## Проверки
`node scripts/norma.mjs` 14 находок (P1 0, P2 0, P3 14); тесты «Нормы» 28/28; `links-check` чисто; `check-branch` 0/0; `portal-sync --check` — «продуктовых правок нет»; репетиция `restore` (git и по журналу) — строки вернулись.
## Сомнения
PR правит `AGENTS.md` — авто-мерж выключался, мерж был за владельцем. 14 P3 dangling не резались. Долг `/spiral.html` закрыт: 1.37.1 выложен; приёмка N3 после кода — строка P3 в бэклоге.
## Публикация
fe2590e
## Дифф
Код: `scripts/lib/norma-cut.mjs`, `scripts/norma.mjs`, тесты; доки: контракт 0.4.0, события, история `docs/history/norma-n3-2026-12-14.md`.
долгов заведено: 1 / в очередь: 0
приёмка: 6 вопросов реестра — до кода (до/после прогоном); N3 — вопросы после кода (долг): P2 0, `norma.cut` в журнале, `restore` из ledger; носитель `inbox/acceptance/2026-12-14-portal-registry-1.md`
Простыми словами: «Норма» научилась срезать мёртвые ссылки и разделы без даты по слову владельца и умеет откатить срез.
