---
topic: DNS/IP-устойчивость стеков — аудит, сеть, исследование, статья
branch: fix/network-dns-guard-1218
worktree: .worktrees/network-dns-guard-1218
pr: —
status: в работе
date: 2026-12-18
guards: логик 8, навигатор 5, методист 8 — P1 нет; P2 исправлены
---
# Сессия 2026-12-18 — DNS/IP-устойчивость и инцидент NPM
## Цель и контракт
Цель: пройти все стеки/контейнеры, защитить от смены IP/подсети, исследовать практики, получить 2 мнение и описать инцидент. Контракт: NPM 23/23 resolve, портал 6/6 динамический, Caddy/Node по именам, сеть proxy_net — скрипт проверки/создания с явным IPAM (проверка вручную, автозапуск в бэклоге); тесты 11/11; рекомендации и статья в docs.
## Сделано
- `scripts/proxy-net-ensure.sh` + тест 11/11: fail-closed, метка владения, `--check`/`--apply`/`--rollback` с явным IPAM (172.20.0.0/24, gw .1); живая ручная сеть `managed=false` — откат отказывает; `scripts/npm-dynamic-dns-test.mjs` для повтора live-теста; CI-шаг в `plugins-ci.yml`.
- `docs/network-dns.md`: механика Docker DNS/Nginx/Caddy, аудит всех контейнеров/стеков, чек-лист, рекомендации; `docs/history/2026-12-18-npm-dynamic-dns.md` — статья об инциденте.
- Второе мнение Perplexity (`verified:false`): `inbox/second-opinion-2026-12-18-dns.md`.
## Проверки
- `node --test scripts/proxy-net-ensure.test.mjs` — 11/11; `bash -n`.
- Live: `bash scripts/proxy-net-ensure.sh --check` ok, `--status` managed=false containers=27, `--apply` «изменений нет», `--rollback` отказывает; NPM `--check` 23/23; portal nginx 6/6 динамический; Caddy по именам; env-аудит без внутренних IP.
- Изолированный live-тест NPM: `{"a":"A","b":"B","ok":true}` (смена DNS без reload); повтор — `docker exec -i npm node --input-type=module - < scripts/npm-dynamic-dns-test.mjs`.
## Сомнения
- `resolve`+`zone` требует Nginx ≥1.27.3; в NPM openresty/1.31.8.1 — ок, перепроверять после обновления образа.
- Caddy/Node/Go по именам, но keep-alive пулы/ретраи не менялись — бэклог; автозапуск проверки сети/дрейфа — тоже бэклог.
- приёмка: 0 вопросов, до кода; запрос владельца: аудит всех стеков + сеть + интернет-исследование + 2 мнение + статья.
## Публикация
нет
## Дифф
- `scripts/proxy-net-ensure.sh`, `.test.mjs`, `scripts/npm-dynamic-dns-test.mjs`, `docs/network-dns.md`, `docs/history/2026-12-18-npm-dynamic-dns.md`, `docs/admin-scripts.md`, `.github/workflows/plugins-ci.yml`, `docs/portal/tools.md`, `docs/knowledge-map.md`, `docs/scripts/registry.json`, `docs/recon/inventory*`, `docs/sessions/active.md`, карточка, ledger.
## Открыто
- долгов заведено: 1 / в очереди: 1 (pwm3 end-to-end; рекомендации в ledger).
Без ИИ: аудит, `docker inspect/network/getent/nginx -T`, тесты, `--check`, изолированный тест, PR-проверки — скриптами; ИИ — синтез, исследование и статья.
Простыми словами: Nginx теперь сам переспрашивает Docker DNS, сеть проверяется скриптом с явным IPAM (автозапуск в бэклоге), все стеки проверены и описаны.
