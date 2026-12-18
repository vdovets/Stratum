# GitHub: одна дверь в `main`

Статус: **принято 2026-12-06**, сессия «Порядок и правила».
Заменяет правило «сессия вливает ветку через `git merge --ff-only` из `/workspace`»:
теперь вливание — только через PR. Причина — в `docs/parallel-sessions.md`
(2026-12-06) и `docs/incidents.md`.

Включено 2026-12-06: ruleset `main` (id `28834692`) — Active, bypass пуст;
PR #83 влит squash-коммитом `eed4dd6`; авто-мерж и авто-удаление веток включены.

06.12 репозиторий ненадолго стал **private** — и GitHub Free отключил rulesets:
`branches/main` → `protected: false`, ruleset отвечал 403 «Upgrade to GitHub Pro
or make this repository public». Владелец вернул **public**; проверено через API:
`protected: true`, ruleset `28834692` Active, bypass пуст, пять обязательных
проверок на месте. Вывод: на Free приватность и защита ветки несовместимы —
либо Pro (4 $/мес), либо public. Закрывать репозиторий без Pro нельзя — защита
пропадёт молча.

## Коротко

- `main` защищён ruleset'ом **без списка обхода**: прямой push не проходит даже
  у владельца. Аварийный доступ — только осознанным выключением ruleset'а.
- Мерж — **squash**, сообщение = заголовок PR (Conventional Commits).
- Обязательные проверки: `verify` (tgbridge), `plugins` (слоты), `static`
  (кросс-тест), `secrets` (секреты), `title` (заголовок PR), а с 08.12 — ещё
  `links` (живые ссылки), `build` (портал) и `versions` (версии/T-ID/числа).
  До этого PR вливались с красным `links` (#170, #183).
- Head-ветка удаляется после мержа автоматически; дерево и локальную ветку
  убирает сессия.
- PR открывает агент (`node scripts/gh-pr.mjs`), авто-мерж включается по умолчанию
  для всех веток, кроме «опасных» путей: `.github/`, `infra/`, `AGENTS.md`,
  `scripts/deploy-*`, `secrets/` — их мержит владелец (решение 09.12).

## Настройки репозитория

**Settings → General → Pull Requests** (один раз):

| Настройка | Значение | Зачем |
|---|---|---|
| Allow squash merging | ✅ | squash-коммит = заголовок PR |
| Allow merge commits | ❌ | никаких merge-коммитов в `main` |
| Allow rebase merging | ❌ | один способ мержа |
| Automatically delete head branches | ✅ | не копить ветки после PR |
| Allow auto-merge | ✅ | `docs/chore/journal` мержатся без клика |

Авто-мерж и rulesets в приватных репозиториях требуют Pro/Team; этот
репозиторий публичный, поэтому доступны на Free. Merge queue недоступен: он для
публичных репозиториев организаций, а `vdovets/Stratum` — личный аккаунт.
Вместо него — «ветка должна быть впереди `main`» + squash.

## Ruleset `main`

**Settings → Rules → Rulesets → New branch ruleset**:

| Поле | Значение |
|---|---|
| Name | `main` |
| Enforcement status | **Active** |
| Target branches | Include default branch (`~DEFAULT_BRANCH`) |
| Bypass list | **пусто** |
| Restrict deletions | ✅ |
| Block force pushes | ✅ |
| Require a pull request before merging | ✅ |
| — Required approvals | **0** |
| — Dismiss stale approvals | ❌ (нечего отзывать) |
| — Require review from Code Owners | ❌ (см. ниже) |
| — Require conversation resolution | ✅ |
| Require status checks to pass | ✅ |
| — Checks | `verify`, `plugins`, `static`, `secrets`, `title`, `links`, `build`, `versions` |
| — Require branches to be up to date | ✅ |
| Require linear history | ✅ |

С 2026-12-08 ruleset требует все восемь проверок (в том числе `links`, `build`,
`versions`) — это зафиксировано в настройках и здесь; обновлено после PR #170,
который влился с красным `links`.

Почему ruleset, а не classic branch protection: у ruleset'а один явный список
обхода на все правила, а classic по умолчанию не применяется к админам — именно
поэтому прямой push агента проходил с «Bypassed rule violations». После включения
ruleset'а classic-правило для `main` (если оно есть) удалить, чтобы не было двух
источников сообщений.

Решение владельца (2026-12-08): **approvals = 0**, Code Owners не обязательны.
В репозитории один человек, сам себя одобрить он не может — обязательное ревью
заблокировало бы все PR. Ревью остаётся процессом (`code-review` скиллом), а не
кнопкой; `CODEOWNERS` — карта хозяев и адресат уведомлений.

Порог деревьев в аудите GH-07 — **6** (`MAX_TREES` в `scripts/github-audit.mjs`,
предупреждение, не блокировка): 3–4 сессии + журнал + запас.

## Как включить (UI, один раз)

1. Settings → General → Pull Requests: включить авто-мерж и авто-удаление
   веток, оставить только squash.
2. Settings → Rules → Rulesets → New branch ruleset — заполнить по таблице выше.
3. Settings → Branches: если есть classic-правило для `main` — удалить.
4. Открыть любой PR: должны появиться обязательные проверки, кнопка Merge
   доступна только после зелёного.

## Как проверить

- `git push origin main` из любого дерева должен падать (`GH013`, «protected
  branch»). Проверять только на пустом коммите в отдельной ветке, не на `main`.
- В PR видно «Required» у проверок; кнопка Squash and merge неактивна, пока
  они не зелёные.
- `https://github.com/vdovets/Stratum/settings/rules` — ruleset `main`, Active,
  bypass пуст.

## Ежедневный аудит порядка

Раз в день ровно то же самое проверяет машина (одиннадцать правил GH-01…GH-11): `node scripts/github-audit.mjs`
(без аргументов — отчёт в stdout, код 2 при ошибках). С `--tg` отчёт уходит в
Telegram — тема «GitHub» (конфиг `docs/github/notify.json`), а при любой ошибке
ещё и алерт в «Алерты». Задание DSH — ежедневно 09:30 МСК.

Проверки дополняет цикл: `scripts/pr-update-all.mjs` догоняет `behind` у PR
с авто-мержем через `update-branch` (без мержа и force-push), а каждый прогон
цикла ищет несостыковки и предлагает улучшения — карта, симуляция, очередь
предложений и решения владельца — [github/loop.md](github/loop.md).

| ID | Что проверяет | Провал означает |
|---|---|---|
| GH-01 | репозиторий public, default `main` | закрыли репозиторий — на Free защита пропала |
| GH-02 | `branches/main → protected:true` | правила не применяются |
| GH-03 | ruleset `main`: active, bypass пуст, squash-only, linear history, 8 проверок | кто-то ослабил правила |
| GH-04 | только squash, авто-мерж, автоудаление head | испортили настройки мержа |
| GH-05 | открытые PR: нет конфликтов, заголовок = Conventional Commit, у `docs`/`chore`/`journal` есть авто-мерж | PR завис или манержит руками |
| GH-06 | ветки без PR старше 48 ч (кроме `feat/crypto-collector` — парковка) | брошенная ветка |
| GH-07 | `/workspace` на `main`, чисто, 0/0, деревьев ≤ 6 (3–4 сессии + журнал + запас) | грязная сборка, расхождение или забытые деревья |
| GH-08 | последний коммит `main` — все 8 проверок зелёные | в `main` влито красное |
| GH-09 | `scripts/check-secrets.sh --all` чисто | секрет в репозитории |
| GH-10 | дубли версий/T-ID среди открытых PR; тег `tgbridge-v<версия>` есть и для `package.json`, и для версии из `CHANGELOG.md` | две сессии взяли одно число, релиз выложили без тега (как 1.6.6) |
| GH-11 | PR с авто-мержем в `behind` дольше 1 ч; открытые PR без движения > 24 ч | отставание копится или PR завис до 36-часового порога |

Что делать при `❌`: смотреть номер проверки, поднимать соответствующую настройку
или ветку по разделам выше и записывать случай в `docs/incidents.md`, если это
было ослабление правил. Проверки GH-05…GH-07, GH-10 и GH-11 — предупреждения (`⚠️`), они не
включают алерт, но видны в отчёте.

Отключить/переставить время — правкой задачи `schedule_edit` (заголовок
«Ежедневный аудит порядка в GitHub»). Запуск вручную:
`node scripts/github-audit.mjs --tg`.

## Как откатить

1. Settings → Rules → `main` → Enforcement: **Disabled** (или удалить ruleset).
2. Сделать аварийный push/мерж.
3. Вернуть **Active** и записать случай в `docs/incidents.md`.

Отключать ruleset «на минуту» без записи нельзя: это и есть обход, от которого
уходим.

## PR-поток сессии

```sh
git push -u origin <ветка>
node scripts/gh-pr.mjs            # PR; авто-мерж, если нет опасных путей
node scripts/gh-pr.mjs --auto     # авто-мерж даже для опасных путей (осознанно)
node scripts/gh-pr.mjs --no-auto  # оставить мерж владельцу
```

### PR отстал от `main` — `--update`

Когда на `main` уже влили чужой PR и GitHub пишет «This branch is out-of-date»
(`mergeable_state=behind`), ветку не пересоздают и PR не закрывают:

```sh
node scripts/gh-pr.mjs --update          # fetch + решение по mergeable_state + rebase/push --force-with-lease + авто-мерж
node scripts/gh-pr.mjs --update --wait   # то же и ждать проверки (итог в коде возврата)
```

- Решение — по `mergeable_state` открытого PR: `behind` — rebase и push;
  `clean`/`unstable` — база на месте, push не делается; `dirty`/`draft`/`blocked`/
  `unknown` или API недоступен — проверка по ancestry, как без токена.
  Если rebase не изменил голову, push пропускается.
- После rebase скрипт пересобирает зависимые от `main`/тегов снимки
  (`docs/sessions/active.md`, `docs/portal/releases.json`,
  `docs/recon/inventory.json` и `inventory-report.md`, карты портала и
  `docs/scripts/registry.json` через `maps-sync`) и коммитит их одним
  `chore: refresh snapshots after rebase` до push; свежие снимки — не трогает.
  Если скрипт снимков или коммит упал — push не выполняется, код 1; локально
  остаётся уже сделанный rebase до исправления.
- Конфликт — остановка с кодом 1 и списком файлов; **ни пуша, ни мержа**,
  rebase отменяется (`--abort`) — дерево остаётся чистым.
- Force-push — только своей ветки и только с `--force-with-lease` (владелец
  разрешил 08.12): чужая голова не перезаписывается.
- Скрипт **никогда не мержит**; `--wait` только возвращает итог проверок.
- Треды PR при rebase не теряются — они «устаревают» (правило —
  [parallel-sessions.md](parallel-sessions.md)).

Скрипт берёт токен из `secrets/gh-token` (gitignored, 600) и не печатает его;
единственный автоматический коммит — `chore: refresh snapshots after rebase` при
`--update` (см. выше). Если токена нет — печатает ссылку `compare/main...<ветка>`;
PR тогда открывает владелец.

Правила мержа:

| Что | Кто мержит |
|---|---|
| `docs/`, `chore/`, `journal/`, `feat/`, `fix/` без опасных путей | авто-мерж после зелёного; «behind» догоняет `pr-update-all` |
| `.github/`, `infra/`, `AGENTS.md`, `scripts/deploy-*`, `secrets/` | всегда владелец |

### Обсуждения PR не теряются

- Ту же правку обновляют в **старом** PR: `node scripts/gh-pr.mjs --update`
  (rebase + `--force-with-lease`), затем авто-мерж включается заново. Треды
  остаются в PR — они «устаревают», но не исчезают.
- Закрывать PR и открывать новый «с нуля» нельзя. Если пришлось (не та база,
  потерянный тред) — в теле нового PR ссылка на старый и перенос незакрытых
  тредов; ветку не переименовывать.
- `gh-pr.mjs` останавливается, если на ветке уже был закрытый PR: пересоздание —
  только с `--recreate` и осознанно (правило —
  [parallel-sessions.md](parallel-sessions.md), п. 20–21).

После мержа: GitHub удаляет head-ветку; сессия делает `git pull --ff-only`
в `/workspace`, удаляет `.worktrees/<тема>` и локальную ветку.

## Токен

`secrets/gh-token` — fine-grained PAT владельца, права: Contents R/W,
Pull requests R/W, Checks R, Metadata R. Используется только
`scripts/gh-pr.mjs`. Значение не печатать, не коммитить, не вставлять в чат;
при подозрении на утечку — отозвать и записать инцидент.

`secrets/gh-repos-token` — отдельный fine-grained PAT только на `Stratum_bot`
и `Stratum_ai`: Contents R/W (README) и Administration R/W (описание, homepage).
Этим токеном агент оформляет резервные репозитории; к `Stratum` он доступа не
имеет. Общее правило то же: значение не печатать, не коммитить, не вставлять
в чат.

## Чего этот документ не делает

- Не настраивает deploy: деплой по-прежнему после «да» и только из чистого
  `/workspace` на `main`.
- Не заменяет `scripts/check-secrets.sh`: хук проверяет staged, CI — весь
  отслеживаемый репозиторий.
- Не отменяет правило «одна тема — одна сессия»: PR — лишь способ вливания.
