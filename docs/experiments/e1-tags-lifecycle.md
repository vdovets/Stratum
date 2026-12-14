# E1.2 — цикл `@stratum/tags` в изолированном профиле

Дата: 2026-12-14. Стенд: `T=/tmp/e1-tags-lifecycle-home`, профиль `web`.
Живой профиль `web` не менялся; `/run/secrets/tags-token` не читался и не печатался.
Модуль — готовый `infra/dsh-tags` 0.1.0, 13/13 тестов. Основание
изолированного прогона — прямое «идем дальше по плану» 14.12; это общее
разрешение на изолированный стенд, не на живой профиль. C-шаги живого
профиля требуют отдельного «да» на каждый шаг.

## S0 — чистая точка

```sh
DSH_HOME=/tmp/e1-tags-lifecycle-home dsh plugin --profile web remove @stratum/tags
# package: only dsh-base + dsh-web-app
sha256sum profiles/web/package.json profiles/web/cordis.patch.yml
```

Хеши S0:

- `package.json` — `207430228a8315c78dd73ee35c0f4ca6a2092121880031863ac15b38ed3ce5a8`;
- `cordis.patch.yml` — `ef189a8c27db6d63930aa3046a3040482e952eafcb7487c644d508e8d461f027`.

## S1 — install

```sh
DSH_HOME=$T dsh plugin --profile web add /workspace/infra/dsh-tags
```

В профиле `@stratum/tags`; patch задаёт безопасный конфиг:

```yaml
- id: stratum-tags
  config:
    endpoint: http://tgbridge:8098
    tokenFile: /tmp/e1-tags-missing-token
    allowWrite: false
```

`dsh --profile web --dump-config` показывает строку `id: stratum-tags` и
`allowWrite: false`; `dsh web --no-open --port 0` работает без предупреждений.
HTTP-проверка через временную куку: `GET /api/stratum-tags/state` → **200**
(ответ моста только на чтение). UI-окно не проверялось.

## S2 — disable

В profile patch добавляется `disabled: true` при сохранённом config.
`--dump-config` показывает `disabled: true`; `dsh web` стартует без ошибок;
`GET /api/stratum-tags/state` → **404**. Пакет и строка остаются в профиле — это не remove.

## Rollback S2 → S1

`disabled: true` убирается; `--dump-config` снова показывает активную строку
с `allowWrite: false`; `dsh web` стартует без ошибок; `GET /api/stratum-tags/state` → **200**.

## Reset S1 → S0

```sh
DSH_HOME=$T dsh plugin --profile web remove @stratum/tags
cp /tmp/e1-tags-s0/cordis.patch.yml $T/profiles/web/cordis.patch.yml
```

`package.json` и `cordis.patch.yml` совпали с S0 по хешам (включая `package.json` без пустой `dependencies`); `--dump-config` больше не содержит `stratum-tags`; `GET /api/stratum-tags/state` → **404**; пакета в `node_modules` нет. `cordis.yml` создаётся первым запуском web и в S0 отсутствует — это отдельный генерируемый файл, не сравнивался.

## Сбой install

```sh
DSH_HOME=$T dsh plugin --profile web add /no/such/tags-package
# exit 1; package.json получил dependencies.tags-package
cp /tmp/e1-tags-s0/package.json $T/profiles/web/package.json
sha256sum ...
```

После сбоя `dsh plugin add` оставил частичную запись `tags-package`; она
восстановлена из снимка S0, хеши совпали. Это ручное восстановление, а не
атомарный откат установщика; открытый дефект установщика — отдельный P2-долг,
не часть E1.3.

## Что это доказывает

Живой модуль проходит install → disable → rollback → reset в отдельном профиле; состояние S0 восстанавливается, а маршрут `/api/stratum-tags/state` даёт 200/404/200/404. E1.2 закрыт. E1.3 (A–D и журнал) и живой профиль — отдельные шаги и отдельное «да».

## Границы

- проверялся host-бандл и HTTP-маршрут с временной кукой; UI-слот не проверялся;
- `dsh web` останавливался по таймауту — это ожидаемое поведение сервера;
- `/run/secrets/tags-token` не читался; `tokenFile` указывал на отсутствующий путь;
- `.plugin-manager` и пустой `pnpm-lock.yaml` — служебный след установщика,
  не плагин.
