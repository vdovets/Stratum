# NPM upstream keepalive — выкладка 17.12.2026

Основание: handoff 17.12 (P1), владелец дал «да» на прод и окно; PR #957
(https://github.com/vdovets/Stratum/pull/957) и фикс #958
(https://github.com/vdovets/Stratum/pull/958, merge `dd1ffa10`).

## Что изменено

- 23/23 `proxy_host` конфига NPM переведены на статические upstream-группы
  `stratum_up_<id>` с `keepalive 32`; Connection — через
  `map $http_upgrade $stratum_connection_upgrade`; upstream-группы лежат в
  `/data/nginx/custom/upstreams.conf`, подключаются из `custom/http_top.conf`.
- Первая попытка `--apply` упала на `proxy_http_version is duplicate` —
  сработал авто-откат (бэкап `20261217T084806Z-npm-upstream`); исправлено
  guard-ом в `scripts/npm-upstream-keepalive.sh` (PR #958).
- Успешное применение: `--apply --keepalive 32`, бэкап
  `20261217T085020Z-npm-upstream`, `nginx -t` + reload ok.

## Где видно / проверка

- `--check`: `total=23 patched=23 dynamic=0`, `upstreams.conf` и include на месте.
- `docker exec npm nginx -t` — успешно; контейнер `npm` Up/healthy.
- Smoke до: `HTTP=401 0.013s`, `SSE_BYTES=38406`; после:
  `HTTP=401 0.054s`, `SSE_BYTES=38406` (SSE не сломан; одна выборка —
  вывод о приросте латентности не делаем).
- Живые страницы портала/агента открываются (401 у agents — ожидаемая
  авторизация).

## Как откатить

```bash
bash scripts/npm-upstream-keepalive.sh --rollback /srv/stratum/volume/inbox/backups/20261217T085020Z-npm-upstream
# или: bash inbox/backups/20261217T085020Z-npm-upstream/rollback.sh
```
Восстанавливает `proxy_host/*.conf`, `http_top.conf`, удаляет `upstreams.conf`,
`nginx -t` + reload. После правок хостов в UI NPM — снова `--check`/`--apply`.
