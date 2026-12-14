---
topic: E1.2 — цикл dsh-tags
branch: feat/e1-tags-lifecycle-1
worktree: .worktrees/e1-tags-lifecycle-1
date: 2026-12-14
guards: логик 8, навигатор 10, методист 6
status: влито
---
## Цель
Провести @stratum/tags через install → disable → rollback → reset в чистом
изолированном web-профиле и доказать, что состояние восстанавливается.
## Контракт
Живой профиль `web` не трогаем. Стенд — временный `DSH_HOME`; `allowWrite:false`,
`tokenFile` — несуществующий путь. Секреты не читаются и не печатаются.
## План
1) S0 и install — done; 2) disable/rollback — done; 3) reset и сверка S0 — done;
4) запись/PR/стражи — в работе.
## Сделано
S0 → install → disable (`disabled:true`) → rollback → reset: HTTP-маршрут `/api/stratum-tags/state` дал 200/404/200/404; `package.json`/`cordis.patch.yml` совпали с S0 по хешам; живой профиль не тронут.
`docs/experiments/e1-tags-lifecycle.md` — команды и результаты; `@stratum/tags` 13/13 тестов.
## Проверки
`dsh plugin add/remove`, `dsh --dump-config`, `dsh web`; HTTP `/api/stratum-tags/state` 200/404/200/404;
`node --test infra/dsh-tags/test/*.test.mjs` 13/13; `program-check`; `links-check`.
## Открыто
закрыто: PR #763 влит 1461cee; E1.2 закрыт; E1.3 A–D/журнал — следующий; живой профиль — отдельное «да».
## Сомнения
`disabled: true` в profile patch не должен терять config; проверить dump-config.
## Приёмка
приёмка: 5 вопросов, до кода — inbox/acceptance/2026-12-14-e1-tags-lifecycle.md; после: 5/5
## Публикация
1461cee
долгов заведено: 0 / в очередь: 0
## Дифф
`docs/experiments/e1-tags-lifecycle.md`, `docs/e1-pilot.md`, `docs/program/plan.json`, `docs/program/log.jsonl`, `docs/recon/registry.md`, `docs/recon/matrix.md`, `docs/knowledge-map.md`, карточка/active.
Простыми словами: проверяем включение и откат готового модуля в отдельном профиле.
