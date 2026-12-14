# E0.5 — DSH-спайк

Дата: 2026-12-14. Контур: серверный DSH, профиль `web`; десктоп отдельно.
Цель — не «поверить в DSH», а получить таблицу фактов до E1. Непроверенное
здесь так и называется.

## Версии и контур

| Что | Факт | Статус |
|---|---|---|
| Серверный DSH CLI | `dsh --version` → `0.2.2-rc.5` | ✅ проверено |
| Профиль | `DSH_PROFILE=web`; контейнер `dsh` | ✅ проверено |
| Десктоп | заявлен `0.3.0-rc.1`; из этого контейнера не запускается | ❌ не проверено |
| Пилотный пакет | `docs/experiments/dsh-spike-probe` 0.0.1, host-only | ✅ установлен; снят (откат не проверен) |

## Источники

- установленный пакет DSH `0.2.2-rc.5`: `docs/architecture.md` §Events, `docs/subsystems/approval.md`, `docs/subsystems/credentials.md`;
- официальный репозиторий `github.com/deepseek-ai/deepseek-harness` (ветка `master`), `AGENTS.md` и `README.md` прочитаны 14.12; `package.json` указывает этот репозиторий (`apps/cli`);
- установленный официальный skill `dsh-doc` (база: `/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai/dsh-agent-preset/skills/dsh-doc`) — правила плагинов/бандлов. Сторонние ссылки фактом не считались.

## Таблица осей

| Ось | Что проверено | Вердикт | Где доказательство |
|---|---|---|---|
| Плагины: install | `install_bundle` из локального каталога → `application: applied`, запись `include:stratum-dsh-spike`, `enabled: true`, `fiberPhase: active` | ✅ | `plugin_manager` install + list |
| Плагины: disable / enable | `set_plugin enabled:false` → `enabled: false`, `fiberPhase: null`; обратно → `active` | ✅ | `plugin_manager` set + list |
| Плагины: remove / выгрузка | `remove_bundle` → `application: applied`; запись исчезла, `total` 242 → 241 | ✅ | `plugin_manager` remove + list |
| Плагины: снимок/rollback | в изолированном `DSH_HOME`: `dsh plugin add` → headless печатает `SPIKE_LOADED`; `dsh plugin remove` → пакета нет; `package.json`/`cordis` возвращены к хешам до пробы | ✅ изолированно; живой профиль не трогали | команды ниже |
| События | Три домена DSH; в изолированном `DSH_HOME` получены `session/created` и `session/event`: `permission/preset`, `sandbox/mode`, `approval/policy`, `agent/inbox/spliced`, `turn/start`, `step/start` | ✅ в изолированном headless; живой `web` не проверяли | `docs/experiments/dsh-spike-probe/event-probe.js` |
| Approvals | `ask` без ответчика → `unavailable`; `never` → `rejected`; закрытый словарь `allowed-once/rejected/cancelled/unavailable` | ✅ в изолированном headless; живой UI-запрос не проверяли | `approval-probe.js` + DSH `docs/subsystems/approval.md` |
| Секреты | `credentials` отдаёт `configured/source/writable/masked`, не значение; headless без ключа падает `MISSING_CREDENTIAL`, значение не печатает; в headless сервис `credentials` не активируется (inject ждёт) | 🟡 docs + MISSING_CREDENTIAL; полный `describe`/resolve в web не проверяли | `dsh headless` в temp-home; DSH `docs/subsystems/credentials.md` |
| Hot reload | В `base` включён config-only `dsh-hmr`; headless его отключает; в изолированном `web` правка `cordis.patch.yml` дала `SPIKE_LOADED` (0 → 1) | ✅ config-only в изолированном web; code-HMR и headless — не проверяли | `docs/experiments/dsh-spike-probe/event-probe.js`; DSH `docs/architecture.md` |
| Headless | `dsh --help` показывает `dsh headless "run the tests"`; temp-home стартует, но без ключа `MISSING_CREDENTIAL`; штатный профиль дал `EACCES` на `/root/.dsh/profiles/headless/cordis.yml` | 🟡 CLI есть; end-to-end прогон не подтверждён | команды в этом файле |
| Десктоп | нет доступа из контейнера | ❌ не проверено | — |

## Что именно запускалось

```sh
dsh --version
# 0.2.2-rc.5

node --test docs/experiments/dsh-spike-probe/test/*.test.mjs
# 2/2

# install → disable → enable → remove через plugin_manager
# install: application applied, include:stratum-dsh-spike active
# disable: enabled false, fiberPhase null
# enable:  enabled true,  fiberPhase active
# remove:  application applied, записи больше нет
```

Проба шла в живом профиле `web` без отдельного «да» владельца; пакет снят. Проверка headless:

```sh
dsh headless "Reply with exactly: ok"
# EACCES: /root/.dsh/profiles/headless/cordis.yml

DSH_HOME=/tmp/dsh-spike-home dsh headless "Reply with exactly: ok"
# MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"
```

Первый запуск — операционный дефект профиля `headless` (запись в `/root/.dsh`
недоступна). Второй доказывает, что headless-профиль собирается, но без
credential сервиса модель не вызывает. Секретов в выводе нет; значение не
печаталось.
## Живое событие (изолированный DSH_HOME)

```sh
DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/event-overlay.yml "Reply with exactly: ok"
# SPIKE_LOADED
# SPIKE_EVENT session/created session-…
# SPIKE_EVENT session/event permission/preset {"preset":"workspace-write"}
# SPIKE_EVENT session/event sandbox/mode {"mode":"workspace-write"}
# SPIKE_EVENT session/event approval/policy {"policy":"ask"}
# SPIKE_EVENT session/event agent/inbox/spliced 3
# SPIKE_EVENT session/event turn/start 4
# SPIKE_EVENT session/event step/start 6
# затем MISSING_CREDENTIAL
```

Плагин получил живое событие до попытки модельного вызова; живой профиль `web` не менялся. `session/event` приходит как `(session, event)`, а не одним аргументом. Headless в этом профиле оставил политику `ask`, а не `never`; ответчика не было. В изолированном прогоне подтверждены оба исхода: `ask` без ответчика → `unavailable`, `never` → `rejected` (см. раздел Approvals). Ворота E0.5.2 закрыты: снимок/rollback проверен изолированно. E1 всё равно не начинаем: открыты канарейка и headless-модель; config-only hot reload проверен в изолированном web.

## Снимок и откат (изолированный headless)

```sh
sha256sum /tmp/dsh-spike-home/profiles/headless/{package.json,cordis.patch.yml,cordis.yml}
DSH_HOME=/tmp/dsh-spike-home dsh plugin --profile headless add docs/experiments/dsh-spike-probe
DSH_HOME=/tmp/dsh-spike-home dsh headless "Reply with exactly: ok"  # SPIKE_LOADED + MISSING_CREDENTIAL
DSH_HOME=/tmp/dsh-spike-home dsh plugin --profile headless remove @stratum/dsh-spike
```

После remove пакет в `node_modules` не найден; `cordis.patch.yml` и `cordis.yml` совпали по хешу. `dsh plugin remove` убрал пустую `dependencies` из `package.json`; после ручной нормализации до исходного вида хеш `package.json` тоже совпал. `pnpm-lock.yaml` остаётся пустым (импортёр `{}`), а `.plugin-manager` — журнал, не пакет. Это снимок **изолированного** профиля; живой `web` в этой проверке не менялся.

## Approvals (изолированный headless)

```sh
DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/approval-overlay.yml "Reply with exactly: ok"
# SPIKE_APPROVAL outcome=unavailable

SPIKE_APPROVAL_POLICY=never DSH_HOME=/tmp/dsh-spike-home dsh headless --patch docs/experiments/dsh-spike-probe/approval-overlay.yml "Reply with exactly: ok"
# SPIKE_APPROVAL policy=never
# SPIKE_APPROVAL outcome=rejected
```

Запрос делается из `setTimeout`: синхронный `approval.request` внутри
`session/event` падает на защите от повторного append
(`session append cannot reenter while another append is being published`).
Это ограничение важно для адаптера: обработчик события не должен сам
синхронно дописывать в сессию. Живой UI-диалог одобрения не проверялся.

## Канарейка версии

Пин: `0.2.2-rc.5`. Ручная канарейка:

```sh
node scripts/dsh-spike-canary.mjs
# canary ok: DSH 0.2.2-rc.5; event probe loaded; session/created observed
```

Скрипт проверяет версию, поднимает изолированный `DSH_HOME`, загружает `event-probe.js` через `--patch` и требует `SPIKE_LOADED` + `session/created`; ожидаемый `MISSING_CREDENTIAL` не считается провалом. Ночное расписание добавлено в `.github/workflows/dsh-canary.yml` (`cron: 30 2 * * *`, Node 24, пин `@deepseek-ai/dsh@0.2.2-rc.5`). Первый ночной запуск будет после мержа PR; до зелёного прогона E0.5.4 остаётся `doing`. Обновлять DSH только после зелёного прогона.

## Секреты: граница пробы

В headless-профиле `credentials` не активируется: плагин с `inject: ["credentials"]` остаётся `pending`, а обращение к `ctx.credentials` без inject падает `cannot get property "credentials" without inject`. Поэтому подтверждён только отказ без ключа (`MISSING_CREDENTIAL`) и отсутствие значения в выводе; `describe`/resolve в веб-профиле не проверялись.

## Hot reload (изолированный web)

```sh
printf '[]\n' > /tmp/dsh-spike-web-home/profiles/web/cordis.patch.yml
DSH_HOME=/tmp/dsh-spike-web-home dsh web --no-open --port 0
# дождаться строки URL; затем записать insert с event-probe.js
# до правки: SPIKE_LOADED не встречается; после правки: 1
```

Это **config-only** hot reload: DSH перечитывает слой профиля и монтирует
`event-probe` без рестарта. Код плагина и headless HMR не проверялись.
Живой профиль `web` не менялся.

## Что это значит для E1

**E0.5 не закрыт; E1 не начинаем.** Плагинный цикл install → enable → disable → remove на сервере подтверждён; этого достаточно для будущего server-first пилота, но ворота этапа ещё открыты. Пока нельзя:

- desktop-ветка не проверена — E1 не должен обещать десктоп;
- события, approvals и config-only hot reload подтверждены в изолированном контуре; code-HMR не проверяли;
- headless не готов к автоматическому прогону без credential-политики;
- профиль `headless` требует отдельного разбора `EACCES`, иначе CI/автозапуск
  останется «по докам».

Ворота E1: E0.5 закрыт целиком (официальные источники, снимок/rollback, отказ в доступе, канарейка), затем пилот ставится/снимается на сервере; откат должен возвращать профиль в исходное состояние и быть проверен снимком. Десктоп и headless — отдельные ворота.

## Откат спайка

Пробный бандл `@stratum/dsh-spike` снят из профиля; `plugin_manager` запись исчезла. Снимок профиля до/после не сравнивался — откат **не проверен**. В `docs/experiments/dsh-spike-probe` он остаётся как воспроизводимый тест, не продукт.
Удалить: `plugin_manager remove_bundle @stratum/dsh-spike` (если появится снова).
