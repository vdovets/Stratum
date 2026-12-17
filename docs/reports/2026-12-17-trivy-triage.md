# Trivy triage — 17.12.2026

Источник: еженедельный скан `/var/lib/stratum/trivy-report.md` (17.12.2026T09:36Z),
`node scripts/trivy-triage.mjs --top 12`.

- Образов: **31**; ошибок: 0.
- HIGH/CRITICAL: **3362** (CRITICAL=74, HIGH=3288), с доступным FixedVersion: **2613**.
- Группы по fixable: upstream 1815 (11 образов), base 482 (10), custom 190 (4),
  pinned-stable 126 (6).

| Место | Образ | fixable | CRITICAL | HIGH | класс |
|---:|---|---:|---:|---:|---|
| 1 | `louislam/uptime-kuma:2.5.12` | 1123 | 22 | 1287 | upstream |
| 2 | `jc21/nginx-proxy-manager:2.17.1` | 351 | 6 | 494 | upstream |
| 3 | `codercom/code-server:4.146.0` | 151 | 4 | 238 | upstream |
| 4 | `postgres:15.7-alpine` | 98 | 7 | 91 | base |
| 5 | `nginx:1.27-alpine` | 80 | 3 | 77 | base |
| 6 | `stratum/dsh:0.2.2-rc.5-pwm2` | 76 | 3 | 179 | custom |
| 7 | `timescale/timescaledb:2.31.2-pg17` | 65 | 1 | 64 | base |
| 8 | `rabbitmq:3.13.6-management-alpine` | 62 | 4 | 58 | base |
| 9 | `amir20/dozzle:v8.14.12` | 58 | 2 | 60 | upstream |
| 10 | `stratum/dsh:0.2.2-rc.5-pwm` | 54 | 3 | 157 | custom |
| 11 | `willfarrell/autoheal:1.2.0` | 45 | 8 | 37 | upstream |
| 12 | `valkey/valkey:7.2.11-alpine` | 45 | 3 | 42 | base |

## Что делать

1. **Upstream:** проверять новые stable-теги и обновлять по одному через
   PR → Portainer → `node scripts/canary-smoke.mjs` → откат из бэкапа.
   Быстрая проверка Docker Hub: `nginx-proxy-manager:2.17.1` и `beszel:0.21.2`
   уже latest; у `uptime-kuma` верхний тег `3.0.0-beta.4` — beta не ставим.
2. **Base:** обновлять базовые теги и пересобирать зависящие custom-образы
   (node/nginx/postgres/rabbitmq/valkey/timescaledb).
3. **Custom:** `stratum/*` пересобрать из свежих баз; 4 образа дают 190 fixable.
4. **Pinned stable (`makeplane/*:stable`):** проверять upstream-релизы и
   обновлять стек Plane только с бэкапом/проверкой S3 и API.

Массовое обновление в этом заходе не выполнялось: нет подтверждённых
безопасных новых stable-тегов для топ-образов, а base/custom требуют
пересборки и staging/canary. Повторный разбор: `node scripts/trivy-triage.mjs`.
