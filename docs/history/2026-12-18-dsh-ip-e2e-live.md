# 2026-12-18 — живой e2e смены IP dsh (строка 475)

## Что сделано
- По «да» владельца (18.12.2026 21:12 МСК) в тихое окно (страж: мост 0/0, чужих сессий нет) запущен `scripts/dsh-ip-e2e.sh --apply`: бэкап `inbox/backups/20261218T185232Z-dsh-ip-e2e-wkXtrV/` (old-ip `172.20.0.5`, inspect.json, rollback.sh; права 600/700, без env).
- Проверки до запуска: `--check` — `state=running ip=172.20.0.5 target=172.20.0.50 subnet=172.20.0.0/24 free=yes`; `npm-upstream-keepalive.sh --check` — 23/23 (`resolver_timeout 2s`, resolver только 127.0.0.11); `portainer-stack.mjs export dsh` — compose в `.cache/portainer-export-dsh-20261218T1820Z/`.
- Сценарий 18:52:32Z–18:53:33Z: `docker network disconnect/connect --ip 172.20.0.50` → `docker restart dsh` → прямой 401 на `172.20.0.50` (через 7 проверок, ~23 с) → публичный `https://agents.offlinenet.io/` 401 без reload NPM → возврат на `172.20.0.5` + restart → прямой 401 (через 6 проверок, ~19 с) → публичный 401 → промт в сессию `session-f0191002-4850-4664-83f7-b94d489e3f14` дослан (`promptSent:true`).
- Статус: `.cache/dsh-e2e-ip-status.json` → `ok:true`, `oldIp:172.20.0.5`, `newIp:172.20.0.50`, `ipChanged:true`, `reverted:true`, `finalIp:172.20.0.5`, `publicFinal:401`.

## Где видно
- `.cache/dsh-e2e-ip-status.json`, `.cache/dsh-e2e-ip.log`, `.cache/dsh-ip-e2e-watch.log`; план — `docs/network-dns.md` § «План полного e2e смены IP dsh».

## Как проверить
- `ssh agent@82.23.177.216 -p 2222 'sudo -n docker inspect dsh --format "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}"'` → `172.20.0.5`.
- `curl -s -o /dev/null -w '%{http_code}\n' https://agents.offlinenet.io/` → 401.
- `cat .cache/dsh-e2e-ip-status.json` → `ipChanged:true`, `reverted:true`.

## Откат
- Уже выполнен автоматический возврат на прежний IP `172.20.0.5` (прод в исходном состоянии, публичный 401). Ручной откат — `bash scripts/dsh-ip-e2e.sh --rollback inbox/backups/20261218T185232Z-dsh-ip-e2e-wkXtrV/` или `<бэкап>/rollback.sh`.
- Остаток строки 475: Caddy `lb_try_duration`/health, Node/Go ретраи, синтетический мониторинг 502 и периодический аудит дрейфа, gateway IP/ufw — отдельно.
