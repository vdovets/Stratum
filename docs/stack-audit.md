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
`school`/`spiral-site`/`stub`) входит в очередь C2/C4 и для T1 не требует
2 мнения. Далее C2 → C3 → C4 → C5: **4 узких вопроса 2 мнения**, а не 43.
Плюс одно 2 мнение на само правило R-28 (уже получено:
`inbox/second-opinion-2026-12-18-expert-gate.md`).

## Матрица

| Группа | Контейнеры | Кластер | Риск | Статус на 2026-12-18 |
|---|---|---|---|---|
| `(none)` | `portainer` (1) | C2 | T3 (control plane) | в очереди C2 |
| `beszel` | `beszel-agent`, `beszel` (2) | C4 (+C2 агент) | T2 | в очереди C4 |
| `btc` | `btc-dashboard`, `collector`, `db` (3) | C3+C4 | T3 (данные/бэкап) | в очереди C3 |
| `code` | `code` (1) | C2 | T3 (IDE/токены/тома) | в очереди C2 |
| `counter` | `counter` (1) | C4+C3 | T2 | в очереди C4 |
| `dsh` | `dsh`, `laptop-proxy`, `memory-index`, `spiral-gateway` (4) | C5 (+C1/C2) | T3 (агент/сеть/секреты) | сеть/DNS проверена 18.12; C5 в очереди |
| `infra` | `autoheal`, `npm` (2) | C1+C4 | T3 (NPM/прокси, autoheal) | NPM 23/23 resolve (PR #1048), `--check` ok; autoheal — C4 |
| `ingress` | `ingress` (1) | C1 | T3 (вход) | сеть/DNS проверена 18.12; конфиг — C1 очередь |
| `monitor` | `dozzle`, `kuma` (2) | C4 (+C2 логи) | T2/T3 | в очереди C4 |
| `ollama` | `ollama` (1) | C5 | T2/T3 (модели/ресурсы) | в очереди C5 |
| `plane` | `admin`, `api`, `beat-worker`, `live`, `migrator`, `plane-db`, `plane-minio`, `plane-mq`, `plane-redis`, `proxy`, `space`, `web`, `worker` (13) | C3+C2+C1 | T3 (БД/бэкапы/доступы) | сеть/DNS проверена (proxy по именам, Caddy); C3/C2 в очереди |
| `plane-hook` | `plane-hook` (1) | C2 (+C5) | T3 (вебхук-секрет) | в очереди C2 |
| `portal` | `portal` (1) | C1 | T2 | nginx 6/6 динамический resolver — проверено 18.12 |
| `school` | `school` (1) | C1 | T1/T2 | в очереди C1 |
| `search` | `search` (1) | C5 | T2 | в очереди C5 |
| `search-mcp` | `search-mcp` (1) | C5+C2 | T2/T3 (MCP/сеть) | в очереди C5 |
| `spiral-site` | `spiral-site` (1) | C1 | T1 | в очереди C1 |
| `stratum-mcp` | `stratum-mcp` (1) | C5+C2 | T3 (MCP/доступы) | в очереди C5 |
| `stt` | `stt` (1) | C5 | T2 | в очереди C5 |
| `stub` | `stub` (1) | C1 | T1 | в очереди C1 |
| `tgbridge` | `tgbridge` (1) | C2+C5 | T3 (бот/токены) | в очереди C5 |
| `tgbridge-test` | `tgbridge-test` (1) | C2+C5 | T3 (тест-стенд) | в очереди C5 |
| `x-ui` | `x-ui` (1) | C2+C1 | T3 (VPN/доступ) | в очереди C2 |

Итого: 23 группы, 43 контейнера; все покрыты кластерами C1–C5.
C1: базовые сетевые/DNS-проверки выполнены 2026-12-18 — NPM 23/23, портал 6/6,
Caddy/Node по именам, env без внутренних IP, сеть `proxy_net` — `proxy-net-ensure.sh`
(11/11, live `ok`, `managed=false containers=27` на момент проверки). Остаточные
C1-пункты (конфиг `ingress`, статика `school`/`spiral-site`/`stub`, доступ `x-ui`)
— в очереди C2/C4, без отдельного 2 мнения для T1.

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

1. C2 (доступы/секреты/привилегии) — 1 интернет-бриф + 1 второе мнение; сюда же хвост C1 `ingress`/`x-ui`.
2. C3 (данные/бэкапы/БД) — 1+1.
3. C4 (обновления/наблюдаемость) — 1+1; сюда же T1-статика `school`/`spiral-site`/`stub` (без 2 мнения).
4. C5 (LLM/агент/MCP) — 1+1.
5. Повтор pwm3 end-to-end (сеть/DNS) — после «да» владельца; **обновлено 18.12:** pwm3 применён (16:10:22Z, рестарт 16:10:37Z), сам повтор end-to-end ещё ждёт «да».

Без отдельного «да»/бюджета в одной сессии — не больше одного второго мнения;
4 кластера можно пройти за 4 захода (или батчем по «да»). Экономия: факты
скриптами, кэш решений (TTL 60–90 дней), один вопрос на кластер, без 43
отдельных Perplexity-запросов.
