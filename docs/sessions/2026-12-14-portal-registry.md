---
topic: Портал (реестр, дерево, слияния) + Норма N3 (рецизия)
branch: feat/norma-n3-1
branches: [docs/portal-deadlinks-1, feat/portal-registry-1, feat/portal-tree-1, feat/portal-merge-releases-1, feat/portal-merge-resources-1, feat/portal-merge-debts-1, docs/portal-history-1, docs/portal-close-1]
worktree: .agents/worktrees/norma-n3-1
pr: —
prs: [739, 740, 749, 750, 751, 752, 757, 762]
status: портал 1.36.0 выложен; N3 рецизия сделана — PR идёт
date: 2026-12-14
guards: логик 5 / навигатор 4 / методист 7 (раунд портала 14:25)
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
N3: `scripts/lib/norma-cut.mjs` (dangling → подпись без верхнего каталога, все вхождения; no-review/expired → дата в заголовок); `cut --package <id> [--apply]` — файлы, коммит, ledger, события; `restore --batch <id>` — git checkout из restored_from.
Срезы: 3 dangling P2 (`docs/experiments/dsh-spike.md`; батчи ...34042 и ...35069); 7 no-review (`AGENTS.md`; батч ...34353).
## Проверки
`node scripts/norma.mjs` 14 находок (P1 0, P2 0, P3 14); тесты «Нормы» 25/25; `links-check` чисто; `check-branch` 0/0; `portal-sync --check` — «продуктовых правок нет».
## Сомнения
PR правит `AGENTS.md` (даты разделов) — опасный путь, авто-мерж выключается, мержит владелец. 14 P3 dangling в истории/сессиях/отчётах не резались — прошлое не трогаем.
## Публикация
нет
## Дифф
Код: `scripts/lib/norma-cut.mjs`, `scripts/norma.mjs`, тесты; доки: контракт 0.4.0, события, история `docs/history/norma-n3-2026-12-14.md`.
долгов заведено: 1 / в очередь: 0
приёмка: 6 вопросов (реестр) + N3: P2 0, `norma.cut` в журнале, `restore` из ledger; носитель `inbox/acceptance/2026-12-14-portal-registry-1.md`
Простыми словами: «Норма» научилась срезать мёртвые ссылки и разделы без даты по слову владельца и умеет откатить срез.
