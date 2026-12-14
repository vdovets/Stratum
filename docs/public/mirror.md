# Публичное зеркало: что уезжает наружу

Зеркало — витрина, а не резервная копия. Список **явный**: файл, которого здесь
нет, не публикуется, даже если он лежит в `docs/public/`. Собирает
`scripts/mirror-public.sh`, публикует GitHub Action по push в `main`.

## Разрешённый список

| В зеркале | Источник | Зачем |
|---|---|---|
| `README.md` | `docs/public/README.md` | что это и что внутри |
| `LICENSE` | `docs/public/LICENSE` | MIT для файлов зеркала |
| `charter.md` (внутренний) | `docs/public/charter.md` | публичная копия устава |
| `protocol.md` (внутренний) | `docs/public/protocol.md` | публичная копия протокола |
| `skills.md` (внутренний) | `docs/public/skills.md` | каталог навыков |
| `versions.md` (внутренний) | `docs/public/versions.md` | история версий (RU) |
| `versions.en.md` (внутренний) | `docs/public/versions.en.md` | история версий (EN) |
| `assets/logo.svg` | `docs/public/assets/logo.svg` | знак в шапке README |
| `assets/social-preview.png` | `docs/public/assets/social-preview.png` | обложка репозитория (1200×630) |

## Что не уезжает никогда

- `AGENTS.md`, `docs/**` вне `docs/public/`, `docs/sessions/`, `docs/audit/`,
  `docs/history/`, `docs/incidents.md`;
- `.agents/skills/**` целиком (в зеркале только каталог `skills.md`);
- `infra/`, `scripts/`, `projects/`, `journal/`, `inbox/`, `ops/`, `secrets/`;
- всё, что похоже на адрес, ключ или токен. Скрипт перед публикацией ищет IP и
  `/opt/` в собранном дереве и падает, если нашёл.

## Как обновить

```bash
bash scripts/mirror-public.sh --out /tmp/public   # собрать дерево и посмотреть глазами
bash scripts/mirror-public.sh --push              # опубликовать (нужен PAT в окружении)
```

`--push` берёт токен только из `PUBLIC_MIRROR_TOKEN` (секрет репозитория или
`scripts/ask-secret.sh`). Токен не печатается и в файлы не попадает.

**Теги.** Тег приватного репозитория в зеркало не переносится: он указывает на
коммит и тянет за собой всю историю (AGENTS.md, сессии, инфраструктуру).
С 13.12 скрипт сам ставит тег `vX.Y.Z` (версия из первой строки `versions.md`)
на коммит зеркала; существующий тег не двигается. GitHub Release для этого тега
создаётся тем же запуском через API, а затем скрипт добирает Release для всех
старых тегов `vX.Y.Z` (исторические разрывы закрываются сами); повтор — «уже есть».

## Как проверить

```bash
bash scripts/mirror-public.sh --out /tmp/public \
  && find /tmp/public -type f | sort \
  && git ls-remote https://github.com/vdovets/spiral_stratum | head
```

Если секрет не задан, workflow не падает: он пишет notice «зеркало не обновлялось»
и завершается успешно. Так `main` не краснеет из-за отсутствия PAT.

## Настройки репозитория

В Settings публичного репозитория: описание «Публичное зеркало Spiral Stratum:
витрина, устав, протокол, навыки и история версий», сайт `https://spiral.stratum.is/`,
темы `spiral`, `stratum`, `ai-agents`, `infrastructure`, `dsh`, обложка —
`assets/social-preview.png` (1200×630).

Описание, сайт и темы можно поставить скриптом (нужен токен с правом
«Administration: write»): `node scripts/mirror-settings.mjs --apply`. Обложку
через API GitHub поставить нельзя — только в Settings.

## Откат

Зеркало — производное: удалить коммит в публичном репозитории (или вернуть файл
из предыдущего) и поправить список здесь. Приватный репозиторий не меняется.
