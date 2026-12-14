# E2.1 — бандл и semver существующего `@stratum/tags`

Дата: 2026-12-14. Основание: «идем дальше» и правило использовать готовое, не
переписывать с нуля. Живой профиль `web` не менялся.

## Что уже есть

`infra/dsh-tags/package.json`:

- name `@stratum/tags`, version `0.1.1`;
- `dsh.bundle.patch` → `./cordis.patch.yml`;
- `dsh.client` → `web`, `inject: @deepseek-ai/dsh-client-ui-conversation`;
- `dependencies` нет; пакет — один бандл с хост- и клиент-половинами;
- 20 тестов (`node --test infra/dsh-tags/test/*.test.mjs`).

## Изолированный install/remove 0.1.1

```sh
DSH_HOME=/tmp/e2-tags-home dsh plugin --profile web add /workspace/infra/dsh-tags
# + @stratum/tags 0.1.1 <- ../../../../workspace/infra/dsh-tags; exit 0
DSH_HOME=/tmp/e2-tags-home dsh plugin --profile web remove @stratum/tags
# - @stratum/tags 0.1.1; exit 0
```

После remove `package.json` профиля без `dependencies` (пустой объект). Это
подтверждает упаковку и цикл add/remove; полный disable/rollback/reset 0.1.0
уже доказан E1.2 (`docs/experiments/e1-tags-lifecycle.md`), повторять его для
E2.1 не нужно. Живой профиль — отдельное «да».

## Semver и границы

Поддерживаемая версия DSH — `0.2.2-rc.5`; desktop не проверен (`unverified`),
headless end-to-end — нет. Адаптер v1 — E2.2: один слой, через который модули
видят версию, плагины, события, approvals и секреты. Уже готовые бандлы
(`infra/dsh-*`) не переписываем.

## Вывод

E2.1 закрыт использованием существующего бандла: `dsh.bundle.patch` и semver
налицо, install/remove 0.1.1 в изолированном профиле прошли. Следующий шаг —
E2.2 (адаптер v1), а не новая упаковка.
