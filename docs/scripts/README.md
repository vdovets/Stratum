# Скрипты: каталог и выключатели (16.12.2026)

Одна вкладка портала — **DSH → Скрипты** (`/scripts.html`): все файлы `scripts/`
с видом и назначением и выключатели для операционных скриптов.

## Как устроено

| Часть | Источник / точка входа | Что делает |
|---|---|---|
| Каталог | `scripts/scripts-catalog.mjs --check` / `--write`; `docs/scripts/registry.json` | сканирует `scripts/`, `infra/reglament/*.service`, `docs/scripts/switches.json`; пишет реестр |
| Выключатели (ручные) | `docs/scripts/switches.json` | админ-операции и уведомления: `id`, `kind`, `title`, `entry` |
| Выключатели (таймеры) | `infra/reglament/*.service` → `id: timer:<задача>` | автоматически из `run.sh <id> '<команда>'` |
| Живое состояние | `var/script-switches.json` (`{ "switches": { "<id>": false } }`) | читают портал, `infra/reglament/run.sh`, `scripts/lib/script-switch.mjs` |
| API | tgbridge `/scripts/state`, `/scripts/toggle` | GET состояния; POST `{id, enabled}` только с `x-stratum-scripts: 1` и своим Origin |
| Страница | `docs/portal/scripts_page.py`; nginx-маршруты `/scripts/state`, `/scripts/toggle` | каталог, фильтр, кнопки вкл/выкл |

## Что значит «выкл»

- **Таймер** (`id: timer:<id>`): `infra/reglament/run.sh` видит `false` и выходит 0, не вызывая `docker exec`. Таймеры-стражи (`agents-diet`, `log-watch`, `cross-test`) выключателя не получают.
- **Админ-операция** (`script:install-ocr`, `script:deploy-tgbridge`, `script:portainer-backup`): скрипт вызывает
  `scripts/lib/script-switch.mjs <id>` и выходит 2 с сообщением «выключено владельцем».
- **Уведомление** (`script:recon-tg`, `script:recon-mail`, `script:github-mail`, `script:journal-digest`): импортирует `isEnabled`, при `false` выходит 0 с пояснением в stderr.
- **Тесты, стражи, помощники** (`*.test.*`, `scripts/lib`, `scripts/git-hooks`): выключателя нет,
  всегда включены — каталог это показывает явно.

## Правила

- Новый операционный скрипт → строка в `docs/scripts/switches.json` (или таймер в `infra/reglament`), вызов проверки в самом скрипте (`scripts/lib/script-switch.mjs` / `isEnabled`) и `node scripts/scripts-catalog.mjs --write`. Без проверки в скрипте кнопка будет, но ничего не выключит.
- `scripts/lib/script-switch.mjs` ищет состояние от корня основного дерева (`git-common-dir`), поэтому запуск из worktree видит тот же флаг, что портал и таймеры.
- Менять состояние вручную в git не нужно: `var/script-switches.json` не версионируется; удаление файла включает всё.
- Выключение таймера не удаляет его лог и историю; повторное включение — той же кнопкой в портале.
- Каталог входит в `maps-sync`; выкладка портала и таймер аналитики пересобирают его автоматически.

## Проверка и откат

```sh
node scripts/scripts-catalog.mjs --check
node --test scripts/scripts-catalog.test.mjs scripts/scripts-switch.test.mjs
node scripts/maps-sync.mjs --check
```

Откат кода — `git revert` PR; состояние — удалить `var/script-switches.json` (все выключатели снова включены);
выкладка — предыдущий `html.bak-<штамп>`.
