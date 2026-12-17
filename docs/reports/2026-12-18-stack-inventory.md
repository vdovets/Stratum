# Сырой инвентарь running-контейнеров (2026-12-18, stratum)

Команда: `docker ps` + `docker inspect` (sudo), только выбранные поля; env/секреты не выводятся.
Всего: 43 контейнеров, 23 групп.

| Группа | Контейнеры |
|---|---|
| `(none)` | portainer |
| `beszel` | beszel, beszel-agent |
| `btc` | btc-collector, btc-dashboard, btc-db |
| `code` | code |
| `counter` | counter |
| `dsh` | dsh, dsh-laptop-proxy-1, memory-index, spiral-gateway |
| `infra` | autoheal, npm |
| `ingress` | ingress |
| `monitor` | dozzle, kuma |
| `ollama` | ollama |
| `plane` | plane-admin-1, plane-api-1, plane-beat-worker-1, plane-live-1, plane-migrator-1, plane-plane-db-1, plane-plane-minio-1, plane-plane-mq-1, plane-plane-redis-1, plane-proxy-1, plane-space-1, plane-web-1, plane-worker-1 |
| `plane-hook` | plane-hook |
| `portal` | portal |
| `school` | school |
| `search` | search |
| `search-mcp` | search-mcp |
| `spiral-site` | spiral-site |
| `stratum-mcp` | stratum-mcp |
| `stt` | stt |
| `stub` | stub |
| `tgbridge` | tgbridge |
| `tgbridge-test` | tgbridge-test |
| `x-ui` | x-ui |

| Группа | Сервис | Контейнер | Образ | Статус | Health | Restart | Priv | docker.sock | User | Порты (host->container) | Сети |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `(none)` | `portainer` | `portainer` | `portainer/portainer-ce:2.45.5` | running | - | unless-stopped | нет | да | - | `8000/tcp,9000/tcp,9443/tcp` | `/var/run/docker.sock` |
| `beszel` | `beszel` | `beszel` | `henrygd/beszel:0.21.2` | running | - | unless-stopped | нет | нет | - | `8090/tcp` | `-` |
| `beszel` | `beszel-agent` | `beszel-agent` | `henrygd/beszel-agent:0.21.2` | running | - | unless-stopped | нет | да | - | `-` | `/var/run/docker.sock` |
| `btc` | `btc-dashboard` | `btc-dashboard` | `stratum/btc-dashboard:0.2.1` | running | healthy | unless-stopped | нет | нет | node | `8099/tcp` | `-` |
| `btc` | `collector` | `btc-collector` | `stratum/btc-collector:0.1.2` | running | healthy | unless-stopped | нет | нет | node | `8080/tcp` | `-` |
| `btc` | `db` | `btc-db` | `timescale/timescaledb:2.31.2-pg17` | running | healthy | unless-stopped | нет | нет | - | `5432/tcp` | `-` |
| `code` | `code` | `code` | `codercom/code-server:4.146.0` | running | - | unless-stopped | нет | нет | 1000 | `8080/tcp` | `-` |
| `counter` | `counter` | `counter` | `python:3.13-slim` | running | healthy | unless-stopped | нет | нет | - | `-` | `-` |
| `dsh` | `dsh` | `dsh` | `stratum/dsh:0.2.2-rc.5-pwm2` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `dsh` | `laptop-proxy` | `dsh-laptop-proxy-1` | `node:22-alpine` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `dsh` | `memory-index` | `memory-index` | `stratum/dsh:0.2.2-rc.5-pwm2` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `dsh` | `spiral-gateway` | `spiral-gateway` | `stratum/dsh:0.2.2-rc.5-pwm2` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `infra` | `autoheal` | `autoheal` | `willfarrell/autoheal:1.2.0` | running | healthy | unless-stopped | нет | да | - | `-` | `/var/run/docker.sock` |
| `infra` | `npm` | `npm` | `jc21/nginx-proxy-manager:2.17.1` | running | healthy | unless-stopped | нет | нет | - | `0.0.0.0:443->443/tcp,0.0.0.0:80->80/tcp,81/tcp,:::443->443/tcp,:::80->80/tcp` | `-` |
| `ingress` | `ingress` | `ingress` | `node:22-alpine` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `monitor` | `dozzle` | `dozzle` | `amir20/dozzle:v8.14.12` | running | - | unless-stopped | нет | да | - | `8080/tcp` | `/var/run/docker.sock` |
| `monitor` | `kuma` | `kuma` | `louislam/uptime-kuma:2.5.12` | running | healthy | unless-stopped | нет | нет | - | `3001/tcp` | `-` |
| `ollama` | `ollama` | `ollama` | `ollama/ollama:latest` | running | - | unless-stopped | нет | нет | - | `172.20.0.1:11434->11434/tcp` | `-` |
| `plane` | `admin` | `plane-admin-1` | `makeplane/plane-admin:stable` | running | healthy | unless-stopped | нет | нет | - | `2019/tcp,3000/tcp,443/tcp,443/udp,80/tcp` | `-` |
| `plane` | `api` | `plane-api-1` | `makeplane/plane-backend:stable` | running | - | unless-stopped | нет | нет | - | `8000/tcp` | `-` |
| `plane` | `beat-worker` | `plane-beat-worker-1` | `makeplane/plane-backend:stable` | running | - | unless-stopped | нет | нет | - | `8000/tcp` | `-` |
| `plane` | `live` | `plane-live-1` | `makeplane/plane-live:stable` | running | - | unless-stopped | нет | нет | - | `3000/tcp` | `-` |
| `plane` | `migrator` | `plane-migrator-1` | `makeplane/plane-backend:stable` | running | - | unless-stopped | нет | нет | - | `8000/tcp` | `-` |
| `plane` | `plane-db` | `plane-plane-db-1` | `postgres:15.7-alpine` | running | - | unless-stopped | нет | нет | - | `5432/tcp` | `-` |
| `plane` | `plane-minio` | `plane-plane-minio-1` | `docker.io/pgsty/silo:RELEASE.2026-09-16T00-00-00Z` | running | - | unless-stopped | нет | нет | - | `9000/tcp` | `-` |
| `plane` | `plane-mq` | `plane-plane-mq-1` | `rabbitmq:3.13.6-management-alpine` | running | - | unless-stopped | нет | нет | - | `15671/tcp,15672/tcp,15691/tcp,15692/tcp,25672/tcp,4369/tcp,5671/tcp,5672/tcp` | `-` |
| `plane` | `plane-redis` | `plane-plane-redis-1` | `valkey/valkey:7.2.11-alpine` | running | - | unless-stopped | нет | нет | - | `6379/tcp` | `-` |
| `plane` | `proxy` | `plane-proxy-1` | `makeplane/plane-proxy:stable` | running | - | unless-stopped | нет | нет | - | `2019/tcp,443/tcp,443/udp,80/tcp` | `-` |
| `plane` | `space` | `plane-space-1` | `makeplane/plane-space:stable` | running | healthy | unless-stopped | нет | нет | - | `3000/tcp` | `-` |
| `plane` | `web` | `plane-web-1` | `makeplane/plane-frontend:stable` | running | healthy | unless-stopped | нет | нет | - | `2019/tcp,3000/tcp,443/tcp,443/udp,80/tcp` | `-` |
| `plane` | `worker` | `plane-worker-1` | `makeplane/plane-backend:stable` | running | - | unless-stopped | нет | нет | - | `8000/tcp` | `-` |
| `plane-hook` | `plane-hook` | `plane-hook` | `node:22-alpine` | running | healthy | unless-stopped | нет | нет | - | `-` | `-` |
| `portal` | `portal` | `portal` | `nginx:1.27-alpine` | running | - | unless-stopped | нет | нет | - | `80/tcp` | `-` |
| `school` | `school` | `school` | `nginx:1.27-alpine` | running | - | unless-stopped | нет | нет | - | `80/tcp` | `-` |
| `search` | `search` | `search` | `searxng/searxng@sha256:7d1e975e820c560e7779ed6b6e60d813027211b43114f2cc2b41ce4b065f5f23` | running | - | unless-stopped | нет | нет | - | `8080/tcp` | `-` |
| `search-mcp` | `search-mcp` | `search-mcp` | `node:22-alpine` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `spiral-site` | `spiral-site` | `spiral-site` | `nginx:1.27-alpine` | running | - | unless-stopped | нет | нет | - | `80/tcp` | `-` |
| `stratum-mcp` | `stratum-mcp` | `stratum-mcp` | `node:24-alpine` | running | healthy | unless-stopped | нет | нет | - | `-` | `-` |
| `stt` | `stt` | `stt` | `onerahmet/openai-whisper-asr-webservice@sha256:fd36d1c44e4509720b0c4c578e62b62d72b76be194a79a680958b2a548d4070b` | running | healthy | unless-stopped | нет | нет | - | `9000/tcp` | `-` |
| `stub` | `stub` | `stub` | `nginx:1.27-alpine` | running | - | unless-stopped | нет | нет | - | `80/tcp` | `-` |
| `tgbridge` | `tgbridge` | `tgbridge` | `stratum/dsh:0.2.2-rc.5-pwm` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `tgbridge-test` | `tgbridge-test` | `tgbridge-test` | `stratum/dsh:0.2.2-rc.5-pwm` | running | - | unless-stopped | нет | нет | - | `-` | `-` |
| `x-ui` | `x-ui` | `x-ui` | `ghcr.io/mhsanaei/3x-ui:v3.12.0@sha256:5c7afa4188dcc2220b3f8a19993b0a8c8f9ff1804803259d3dad2595bc7c9ed5` | running | - | unless-stopped | нет | нет | - | `0.0.0.0:8443->8443/tcp,127.0.0.1:2053->2053/tcp,:::8443->8443/tcp` | `-` |
