---
topic: E2.1 — бандл и semver @stratum/tags
branch: docs/e2-bundle-semver-1
worktree: .worktrees/e2-bundle-semver-1
date: 2026-12-14
guards: не запускались
status: влито
---
## Цель
Подтвердить, что существующий @stratum/tags — бандл с semver и циклом install/remove;
не переписывать готовое, зафиксировать доказательство для E2.1.
## Контракт
Только проверка и документ; код пакета, живой профиль и мост не меняем.
## План
1) manifest/package — done; 2) isolated add/remove 0.1.1 — done;
3) документ/план/карта — done; 4) PR/закрытие — в работе.
## Сделано
`infra/dsh-tags` 0.1.1: `dsh.bundle.patch=./cordis.patch.yml`, dependencies нет; изолированный `DSH_HOME=/tmp/e2-tags-home` add/remove 0.1.1 прошли (exit 0).
## Проверки
`dsh plugin add/remove` изолированно — 0/0; живой профиль не трогали; тесты пакета 20/20 ранее.
## Открыто
E2.2 адаптер; живой профиль — отдельное «да».
## Сомнения
Повторный install/remove 0.1.1 подтверждает упаковку, но не заменяет E1.2 lifecycle disable/rollback; тот уже закрыт.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e2-bundle-semver.md; после: 5/5
## Публикация
3e4ba1c
## Отчёт
Стражи: по карточке (короткая docs-проверка, без кода).
долгов заведено: 0 / в очередь: 0
## Дифф
`docs/experiments/e2-bundle-semver.md`, plan/log, recon, knowledge-map, карточка.
Простыми словами: проверили, что уже готовый модуль ставится и снимается как бандл, и не стали писать второй такой же.
