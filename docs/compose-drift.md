# Compose drift: repo ↔ live (17.12.2026)

P1-контроль из отчёта «индустриальный стандарт»: compose в репозитории
(`infra/<стек>/docker-compose.yml`) — рабочая копия, live-стек в Portainer —
источник истины; расхождение — долг (`docs/stacks-policy.md`, п. 2).

Скрипт `scripts/compose-drift.mjs` детерминированно (0 токенов ИИ) сверяет
все стеки endpoint 3 через Portainer API.

## Запуск

```bash
node scripts/compose-drift.mjs --check                 # код 1, если есть drift
node scripts/compose-drift.mjs --check --json          # машинный отчёт
node scripts/compose-drift.mjs --check --strict        # + no-repo / no-live
node scripts/compose-drift.mjs --check --stack dsh     # один стек
node scripts/compose-drift.mjs --check --out var/compose-drift.json
```

Токен — `/run/secrets/portainer-token` (переопределяется `PORTAINER_TOKEN_FILE`),
база — `PORTAINER_URL` (по умолчанию `https://infra.offlinenet.io`), endpoint —
`PORTAINER_ENDPOINT` (по умолчанию `3`).

## Что означает статус

- `same` — compose побайтно совпадает.
- `comments-only` — отличается только комментариями/пустыми строками/пробелами
  в конце строк (содержимое одинаково).
- `drift` — структурное расхождение: печатаются только число строк и номер
  первой различающейся строки; **содержимое compose не выводится и не
  сохраняется** (в live бывают literal-секреты; `--out` пишет только отчёт).
- `no-repo` — live-стек без `infra/<имя>/docker-compose.yml`.
- `no-live` — файл в репозитории без live-стека.

Коды возврата: `0` — структурного дрейфа нет (`--strict`: нет и no-repo/no-live);
`1` — есть; `2` — ошибка токена/API/чтения.

## Срез 17.12 (живой прогон, read-only)

`stacks=23 same=1 comments-only=0 drift=15 no-repo=6 no-live=1`.

- `same`: ollama.
- `drift`: btc, counter, dsh, ingress, plane, portal, school, search, search-mcp,
  spiral-site, stratum-mcp, stt, tgbridge, tgbridge-test, x-ui. Первое различие —
  живые лимиты (`mem_limit`/`pids_limit`), добавленные в Portainer волнами
  оптимизации, и правки env/pg-параметров у plane; значения не печатались.
- `no-repo`: beszel, code, infra, monitor, plane-hook, stub.
- `no-live`: auth (`infra/auth/docker-compose.yml` без отдельного live-стека).

Чинить расхождение — отдельными PR: сначала убрать literal-секреты из live
(plane/beszel → secrets/Portainer env), затем перенести живые лимиты в repo
compose и выложить через Portainer с бэкапом (правило подписанных стеков).

## Проверки

- `node --test scripts/compose-drift.test.mjs` — 4/4 (юниты + mock Portainer;
  проверяется, что секреты и содержимое не попадают в stdout).
- Живой `--check` на 17.12 — 23 стека, отчёт выше.
