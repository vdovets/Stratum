# Матрица аудита стеков и контейнеров

Снимок живого сервера stratum: **2026-12-18**, 23 группы (compose-проекты + standalone
`portainer`) / **43 running-контейнера**. Факты получены `docker ps`/`docker inspect`
(скрипт, 0 токенов ИИ). Правило и бюджет — `docs/expert-gate.md` (R-28).

## Как аудируем (чтобы покрыть всё и не сжечь токены)

1. **Инвентарь (0 токенов):** этот снимок + повторный `docker inspect` (образ/тег,
   порты, привилегии, `docker.sock`, тома, сети, healthcheck, лимиты, restart,
   user, возраст, бэкапы). Сырой снимок — `docs/reports/2026-12-18-stack-inventory.md`;
   воспроизводимый скрипт `node scripts/stack-audit-inventory.mjs [--write]` (read-only по SSH;
   `--write` обновляет снимок `docs/reports/<дата>-stack-inventory.md`; тест `scripts/stack-audit-inventory.test.mjs`).
2. **Кластеры по риску:** C1 сеть/DNS/прокси, C2 доступы/секреты/привилегии,
   C3 данные/бэкапы/БД, C4 обновления/наблюдаемость, C5 LLM/агент/MCP.
   В каждом кластере — все контейнеры; глубоко — Top-N по экспозиции/данным/привилегиям.
3. **Один бриф лучших практик (Интернет) + один узкий sanitized-вопрос Perplexity
   на кластер/решение**, не на каждый контейнер. Второе мнение — `verified:false`,
   файл `inbox/second-opinion-*.md`; бюджет — с резервом T3; по умолчанию одно
   2 мнение на сессию (дополнительные — по «да»/бюджету).
4. **Итог кластера:** единое решение (принять/условия/отложить/отклонить),
   «почему хотелка не очень», риски, альтернативы, откат, PR/бэклог, запись
   в `docs/decisions/`; повтор — по diff/кварталу.

**Батч-план (вторые мнения):** C1 — базовые сетевые/DNS-проверки выполнены
2026-12-18 (`docs/network-dns.md`, `docs/history/2026-12-18-npm-dynamic-dns.md`;
повтор pwm3 ждёт «да»; **обновлено 18.12:** pwm3 применён 16:10:22Z (рестарт DSH 16:10:37Z), см. `docs/history/2026-12-18-prod-actions.md` и PR #1065 https://github.com/vdovets/Stratum/pull/1065; повтор end-to-end ждёт «да»); остаточный C1-хвост (конфиг `ingress`/`x-ui`, статика
`school`/`spiral-site`/`stub`) проверен в C2 18.12; статика остаётся хвостом C4 и для T1 не требует 2 мнения. Далее C2 — аудит выполнен 18.12, второе мнение получено; C3 → C4 → C5: вторые мнения получены 18.12, интернет-брифы/ADR — следующий шаг.
Плюс одно 2 мнение на само правило R-28 (уже получено:
`inbox/second-opinion-2026-12-18-expert-gate.md`).

**Обновлено 18.12 (C2):** read-only аудит доступов/секретов/привилегий выполнен
(`docs/decisions/2026-12-18-c2-access.md`): 43/23, 4 контейнера с `docker.sock`,
0 privileged/`cap_add`, 40/43 root/default, literal secrets hits=0, MCP Bearer 401,
SSH только ключи, fail2ban/auditd active. Второе мнение получено через MCP
`laptop/sensor_ask`: `inbox/second-opinion-2026-12-18-c2-access-answer.md`
(`verified:false`, conversation `64f53ee1-e25a-4d2a-9128-9e88b22dac22`); ADR — `accepted`
с новыми условиями (VPN/mTLS вместо allowlist, proxy вкл. `autoheal`, drift + Docker events,
env→files понижено); live-меры не применялись.

**Вторые мнения C3–C5 получены 18.12 (MCP `sensor_ask`, `verified:false`):**
- C3 (`inbox/second-opinion-2026-12-18-c3-backup-answer.md`): nightly `BACKUP_PATHS` не берёт `/var/lib/docker/volumes` напрямую, но разовый полный payload 17.12 (`docker-volumes.tar.gz` + `plane-db.dump`, `docs/history/2026-12-17-full-backup.md`) в `/srv/stratum/volume` входит в restic (снимок `220b4a9e`); restore-drill — 3 файла, включая SQLite `counter.db`, без Postgres/MinIO; приоритет — регулярные логические дампы, MinIO mirror, restore test, off-host/append-only ключи; TimescaleDB и live-копии БД не crash-consistent.
- C4 (`inbox/second-opinion-2026-12-18-c4-updates-answer.md`): мониторинг на том же хосте
  слеп при падении хоста; нужен внешний heartbeat и отдельный канал; обновления — по экспозиции,
  не по счётчику Trivy; pin by digest; autoheal опасен для stateful; healthcheck 13/43 (inventory),
  CPU 6/43 и pids 7/43 — ad-hoc `docker inspect` 18.12 (в inventory-скрипт не входит).
- C5 (`inbox/second-opinion-2026-12-18-c5-agent-answer.md`): главный риск — blast radius
  агента/ботов/общего workspace и памяти; env→file для ключа — косметика; нужны least-privilege
  MCP-токены, key-injecting proxy, egress allowlist, non-root/read-only; тестовый бот без лимита RAM.
**Интернет-брифы C3–C5 (18.12):** C3 — PostgreSQL 15 PITR (https://www.postgresql.org/docs/15/continuous-archiving.html): WAL + base backup для PITR, pg_dump — логический и не часть continuous archiving; C4 — Docker image pull (https://docs.docker.com/reference/cli/docker/image/pull/) + OWASP Docker cheat sheet: pin by digest/immutable, healthcheck/limits; C5 — OWASP LLM01 (https://genai.owasp.org/llmrisk/llm01-prompt-injection/) + MCP Security Best Practices (https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices): prompt injection и scope minimization/token passthrough.
Основание 4 мнений: «да» владельца 18.12 («получи сам 2 мнение на все да»), бюджет T3 с резервом.

**Обновлено 18.12 (C3–C5, исполнение по «на все да, на все автомерж»):** ADR-lite приняты,
статус `accepted`: `docs/decisions/2026-12-18-c3-backup.md` (логические дампы Plane/BTC, MinIO
mirror, restore-тест в scratch-базы, ежемесячный drill; остаток — off-host/append-only ключи),
`docs/decisions/2026-12-18-c4-updates.md` (внешний heartbeat — отложено с триггером, digest-pin —
отдельным окном, autoheal действует только по метке `autoheal` — меток нет, инвентарь расширен),
`docs/decisions/2026-12-18-c5-agent.md` (least-privilege токены, key-injecting proxy, egress,
non-root, разделение workspace — отдельными PR/окнами; лимит памяти тест-бота — в compose).
C2: публичные NPM-хосты Portainer (`infra.offlinenet.io`) и code-server (`code.offlinenet.io`)
выключены 18.12 через API NPM (`scripts/npm-admin-exposure.sh --apply`), но **откачены 21.12 по решению владельца** (`--rollback /srv/stratum/volume/inbox/backups/20261218T193232Z-npm-admin-exposure`): доступ как было — `infra` 200, `code` 302, `core` 401; умолчания `PORTAINER_URL` в скриптах возвращены на `https://infra.offlinenet.io` (внутри docker-сети остаётся `http://portainer:9000`). Инвентарь (`stack-audit-inventory`) показывает лимиты, RO, сети,
имена env-ключей и named volumes с покрытием restic.

## Матрица

| Группа | Контейнеры | Кластер | Риск | Статус на 2026-12-18 |
|---|---|---|---|---|
| `(none)` | `portainer` (1) | C2 | T3 (control plane) | C2 проверен 18.12: `docker.sock` (root-equiv), публичный UI password-only без MFA; мера — VPN-only/mTLS (allowlist не второй фактор) |
| `beszel` | `beszel-agent`, `beszel` (2) | C4 (+C2 агент) | T2 | C2: agent с `docker.sock` и env `KEY`/`TOKEN`; C4 в очереди |
| `btc` | `btc-dashboard`, `collector`, `db` (3) | C3+C4 | T3 (данные/бэкап) | C2 проверен: `collector`/`dashboard` non-root, `db` root, секреты файлами 600; C3/C4 в очереди |
| `code` | `code` (1) | C2 | T3 (IDE/токены/тома) | C2 проверен 18.12: non-root 1000, env `PASSWORD`, публичный UI password-only без MFA; мера — VPN-only/mTLS (allowlist не второй фактор) |
| `counter` | `counter` (1) | C4+C3 | T2 | C2 проверен: секрет файлом, публичный сервис; C3/C4 в очереди |
| `dsh` | `dsh`, `laptop-proxy`, `memory-index`, `spiral-gateway` (4) | C5 (+C1/C2) | T3 (агент/сеть/секреты) | C1 сеть/DNS 18.12; C2: секреты файлами/часть env (`DEEPSEEK_API_KEY`), права 600; C5 в очереди |
| `infra` | `autoheal`, `npm` (2) | C1+C4 | T3 (NPM/прокси, autoheal) | C2: NPM 2FA/access list, `autoheal` с `docker.sock`; NPM 23/23 resolve (PR #1048); C4 — `autoheal` в очереди |
| `ingress` | `ingress` (1) | C1 | T3 (вход) | C1 сеть 18.12; C2: HMAC-ключи файлом, подпись обязательна; очередь закрыта |
| `monitor` | `dozzle`, `kuma` (2) | C4 (+C2 логи) | T2/T3 | C2: `dozzle` с `docker.sock` + access list, `kuma` 2FA; C4 в очереди |
| `ollama` | `ollama` (1) | C5 | T2/T3 (модели/ресурсы) | C2/C5: порт на bridge-gateway (не публичный), без auth; C5 в очереди |
| `plane` | `admin`, `api`, `beat-worker`, `live`, `migrator`, `plane-db`, `plane-minio`, `plane-mq`, `plane-redis`, `proxy`, `space`, `web`, `worker` (13) | C3+C2+C1 | T3 (БД/бэкапы/доступы) | C1 сеть 18.12; C2: env-секреты в Portainer, изоляция `plane_default`, свой auth на публичном входе; C3/C5 в очереди |
| `plane-hook` | `plane-hook` (1) | C2 (+C5) | T3 (вебхук-секрет) | C2 проверен 18.12: `HOOK_SECRET_FILE`, файлы `/run/secrets`; C5 в очереди |
| `portal` | `portal` (1) | C1 | T2 | C1 nginx 6/6 18.12; C2: статика, `core` за access list, docs публичный по назначению |
| `school` | `school` (1) | C1 | T1/T2 | C2: статика, за access list; C1/C4 хвост |
| `search` | `search` (1) | C5 | T2 | C2: `SEARXNG_SECRET` env, за access list; C5 в очереди |
| `search-mcp` | `search-mcp` (1) | C5+C2 | T2/T3 (MCP/сеть) | C2: без env-секретов, сеть `proxy_net`; C5 в очереди |
| `spiral-site` | `spiral-site` (1) | C1 | T1 | C2: статика без секретов; C1/C4 хвост |
| `stratum-mcp` | `stratum-mcp` (1) | C5+C2 | T3 (MCP/доступы) | C2: `tokens.json` 600, Bearer 401, клиент `perplexity` ограничен; C5 в очереди |
| `stt` | `stt` (1) | C5 | T2 | C2: без секретов, внутри `proxy_net`; C5 в очереди |
| `stub` | `stub` (1) | C1 | T1 | C2: статика без секретов; C1/C4 хвост |
| `tgbridge` | `tgbridge` (1) | C2+C5 | T3 (бот/токены) | C2: секреты файлами, `/root/.dsh`, без `docker.sock`; C5 в очереди |
| `tgbridge-test` | `tgbridge-test` (1) | C2+C5 | T3 (тест-стенд) | C2: секреты файлами, тестовый стенд; C5 в очереди |
| `x-ui` | `x-ui` (1) | C2+C1 | T3 (VPN/доступ) | C2/C1 проверен 18.12: админка только loopback, 8443 — VPN inbound по назначению; UFW не граница для Docker |

Итого: 23 группы, 43 контейнера; все покрыты кластерами C1–C5.
C1: базовые сетевые/DNS-проверки выполнены 2026-12-18 — NPM 23/23, портал 6/6,
Caddy/Node по именам, env без внутренних IP, сеть `proxy_net` — `proxy-net-ensure.sh`
(11/11, live `ok`, `managed=false containers=27` на момент проверки). Остаточные
C1-пункты (конфиг `ingress`, статика `school`/`spiral-site`/`stub`, доступ `x-ui`)
проверены в C2 18.12 (ingress HMAC, x-ui loopback/VPN); статика — хвост C4,
без отдельного 2 мнения для T1.

## Что уже даёт каждый кластер (чек-лист)

- **C1 сеть/DNS/прокси:** динамический resolve (`zone+resolve` в NPM,
  переменная+resolver в portal nginx, имена в Caddy/env); явный IPAM сети;
  повторы/health-check у Caddy, keepalive/ретраи Node/Go; проверка после
  пересоздания контейнера; внешние порты/UFW. Основа — `docs/network-dns.md`.
- **C2 доступы/секреты/привилегии:** кто слушает `0.0.0.0`, админки (Portainer,
  code, x-ui, NPM, Plane), `docker.sock`/privileged/cap_add, секреты в env,
  токены ботов/MCP, права томов, бэкап конфигов, MFA/сеть доступа.
- **C3 данные/бэкапы/БД:** Plane DB/MinIO/Redis/MQ, btc-db, тома `school/portal/counter`,
  бэкапы и тест восстановления, ретенция, миграции Plane, пароли/шифрование,
  диск/размеры, откат.
- **C4 обновления/наблюдаемость:** pinned образы/теги, healthcheck, restart
  policy, лимиты CPU/RAM, autoheal, логи (Dozzle) без секретов, алерты Kuma/Beszel,
  обновления через staging/бэкап, синтетические проверки.
- **C5 LLM/агент/MCP:** DSH/плагины/пресеты (аудит до установки, `docs/dsh-plugins.md`),
  ollama/STT, MCP-серверы (сеть/права/секреты), tgbridge(-test), memory-index,
  spiral-gateway, бюджет токенов/квоты, egress, ресурсы.

## Очередь и бюджет

1. C2 (доступы/секреты/привилегии) — факты/интернет-бриф/ADR 18.12; второе мнение получено `inbox/second-opinion-2026-12-18-c2-access-answer.md`; ADR — `accepted` с новыми условиями, live-меры — отдельными PR/окнами.
2. C3 (данные/бэкапы/БД) — ADR-lite принят (`docs/decisions/2026-12-18-c3-backup.md`), контур дампов/зеркала/restore-теста применён 18.12: таймеры `plane-db-dump` (03:00) и `plane-minio-mirror` (03:05) enabled/active, `restore-drill` PASS (Plane 110 таблиц, BTC 5, MinIO 4/4) — `docs/history/2026-12-18-r28-close.md`, `docs/reports/restore-drill-2026-12-18.md`.
3. C4 (обновления/наблюдаемость) — ADR-lite принят (`docs/decisions/2026-12-18-c4-updates.md`); внешний heartbeat — отложено с триггером (нет внешнего канала), digest-pin — отдельным окном, autoheal не трогает stateful (меток `autoheal` нет); T1-статика `school`/`spiral-site`/`stub` — хвост.
4. C5 (LLM/агент/MCP) — ADR-lite принят (`docs/decisions/2026-12-18-c5-agent.md`); лимит памяти тест-бота (`mem_limit: 1g`) — в compose; least-privilege MCP-токены, key-injecting proxy, egress allowlist, non-root/workspace separation — отдельными PR/окнами.
5. Повтор pwm3 end-to-end (сеть/DNS) — после «да» владельца; **обновлено 18.12:** pwm3 применён (16:10:22Z, рестарт 16:10:37Z), сам повтор end-to-end ещё ждёт «да».

Без отдельного «да»/бюджета в одной сессии — не больше одного второго мнения;
4 кластера можно пройти за 4 захода (или батчем по «да»). Экономия: факты
скриптами, кэш решений (TTL 60–90 дней), один вопрос на кластер, без 43
отдельных Perplexity-запросов.
