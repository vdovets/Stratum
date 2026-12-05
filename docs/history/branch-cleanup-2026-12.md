# Чистка веток и деревьев — декабрь 2026

Дата: **2026-12-06**. Сессия «Порядок и правила», ветка `chore/order`.
Причина: 46 веток без уникальной работы (squash-мержи выглядят «не влитыми»),
10 рабочих деревьев и 2 лишних ref `pr/54`; часть сессий попадала в одни и те же
ветки. Правила, из которых это выросло — `docs/parallel-sessions.md`
(дополнение 2026-12-06) и `docs/github-rules.md`.

## Что было

| Объект | До чистки |
|---|---|
| Локальные ветки | 35 (вкл. `main`) |
| Ветки на `origin` | 47 (+ `main`) |
| Рабочие деревья | 11 (вкл. `/workspace`) |
| Теги | 9 (не трогали) |
| `refs/remotes/pr/*` | 2 |

Проверка «уникальности» — по содержимому, а не по флагу: для каждой ветки
сравнивались блобы файлов с историей `main` и заголовок tip-коммита с
squash-мержами. Ветки с уникальной работой в чистку не попали.

## Что удалено

| Группа | Сколько | Доказательство «влито» |
|---|---|---|
| Полностью влитые (`ahead = 0`) | 13 | tip — предок `main` |
| Squash-мержи (#55–#82) | 16 | одинаковый заголовок + файлы в `main` |
| Только на `origin` | 14 | squash/прямые коммиты в `main` |
| Итого веток: локальных / на origin | 29 / 43 | — |
| Рабочие деревья | 6 | ветка влита, дерево чистое |
| `refs/remotes/pr/54`, `pr/54-merge` | 2 | артефакты старого PR |

Полные списки — в отчёте сессии `docs/sessions/2026-12-06-order.md`; коротко:

- релизы/бэкап: `backup/control-2026-12-05`, `chore/tgbridge-1.7.0`, `1.7.1`;
- документы бота: семь `docs/tgbridge-*` (PR #55, #57–#59, #66, #68, #69);
- `feat/*`: `btc-dashboard`, `debts`, `dsh-tails`, `dsh-tail2`, `dsh5`, `log-noise`,
  `portal-fullwidth`, `secret-guard`, `tgbridge-attachments`, `-bindings-buttons`,
  `-bot-map`, `-help-complete`, `-session-links`, `-usage-context`, `-vet`;
- `fix/*`: `tgbridge-mirror-429`, `-reconcile-noise`, `-render-dedup`;
- origin-only: `chore/preflight-and-state` (#79), `chore/tgbridge-1.7.3` (#76),
  `docs/handover-dsh-development`, `docs/journal-2026-12-02`, `docs/parallel-rules`
  (#81), `docs/run-skip-list` (#78), `docs/tgbridge-run-2026-12-05` (#77),
  `docs/tgbridge-test-run-2026-12-05` (#72), `feat/control-panel`, `feat/journal-v2`,
  `fix/control-idle-hint` (#75), `fix/control-slot-priority` (#70),
  `fix/role-owner-priority` (#71), `fix/tgbridge-fallback-rebind` (#80),
  `fix/tgbridge-vet-audit` (#74), `fix/tgbridge-watcher-noise` (#73).

Удалены деревья: `.worktrees/debts`, `dsh-tails`, `dsh5`, `log-noise`, `main`,
`secret-guard`. Дерево `.worktrees/main` стояло на `docs/testing-handoff` — само
имя путало: это было не `main`.

## Что оставлено и почему

| Ветка | Почему |
|---|---|
| `feat/journal-automation` | 32 коммита, 62 файла; открытый PR #31; не влита |
| `feat/portal-cabinets` | 11 коммитов, 25 файлов; открытый PR #54 |
| `docs/portal-dsh-login` | 1 коммит, 36 строк; 06.12 — PR #85, авто-мерж |
| `feat/crypto-collector` | 38 новых файлов; 06.12 — тег `backup/crypto-collector-20261206`, ветка удалена |
| `feat/approval-explain` | фикс инцидента 05.12 закоммичен 06.12 в PR #84 + тест слота; дерево убрать после мержа |

Деревья оставлены: `.worktrees/journal`, `.worktrees/portal`,
`.worktrees/portal-login`, `.worktrees/approval-explain` (грязное — не трогали).

## Как восстановить

- Влитые по коммитам: `git branch <имя> <sha>` — sha есть в истории `main`.
- Squash-мержи: содержимое в `main`; исходную цепочку коммитов GitHub отдаёт
  кнопкой **Restore branch** на странице PR (пока PR и его ref доступны).
- Дерево: `git worktree add .worktrees/<имя> <ветка>`.
- `pr/54`-ref: не нужен, PR #54 жив на GitHub.

## Состояние после

- Локально: `main`, `chore/housekeeping`, `feat/journal-automation`,
  `feat/portal-cabinets`, `docs/portal-dsh-login`, `feat/approval-explain`
  (ветка `feat/crypto-collector` заменена тегом).
- На `origin`: 5 — `main`, три ветки с работой, `docs/portal-dsh-login`
  (+ `chore/order` после push).
- Деревьев: 6 (вкл. `/workspace`).

Проверка:

```sh
git branch
git ls-remote --heads origin
git worktree list
```

## 2026-12-06, та же ночь — влиты #54 и #31

- `feat/portal-cabinets` (PR #54) — пересоздана от `origin/main` (`5ca10b1`),
  один squash-коммит `70e4101`; дерево `.worktrees/portal` и локальная ветка убраны.
- `feat/journal-automation` (PR #31) — то же от `70e4101`, коммит `f555e32`;
  `.worktrees/journal` убран.
- `docs/portal-plan-link` (#88) — ссылка с `/map.html` на GitHub заменена путём
  `docs/tgbridge-test-plan.md`; влита squash `7972bd6`.
- На `origin` осталось две ветки: `main` и припаркованная `feat/crypto-collector`
  (не трогали — это парковка по решению 06.12).
- Рабочее дерево одно — `/workspace`.

Ветки пересоздавались, а не ребейзились по коммитам: конфликты решались один раз
на сведённом диффе (`git merge --squash <старый tip>` от свежего `origin/main`).
Squash-мерж всё равно оставляет один коммит, поэтому истории PR это не стоит
ничего. В #54 это дало перенумерацию `DC-10…DC-15` → `DC-12…DC-17` (номера
заняты запиской о plugin-vet и `github-rules.md`) и раздел `PL-01…PL-10` в
матрице: `recon --static` теперь требует строку в матрице для каждого объекта
реестра.
