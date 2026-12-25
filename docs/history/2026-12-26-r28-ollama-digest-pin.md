# R-28 C4: digest-pin Ollama — 2026-12-26

- Что: образ `ollama/ollama:latest` закреплён по digest `ollama/ollama@sha256:d7edb5650ebf7affccf385e66c64dd65c73bb4d49b8d56f9d1250f5873ffcc06` в `infra/ollama/docker-compose.yml` (живой контейнер уже работал на этом digest; версия/образ не менялись).
- Окно: владелец разрешил окна R-28/DNS по одному с бэкапом и откатом; бэкап стека — `node scripts/portainer-stack.mjs export ollama` → `inbox/backups/20261226-ollama-digest-pin/compose.yml` (идентичен репозиторию до правки), `env-names.txt` пуст; PR #1316 (merge `6e168e5e`).
- Деплой: `node scripts/portainer-stack.mjs deploy ollama infra/ollama/docker-compose.yml` → стек ollama обновлён (id 21).
- Проверка: `docker inspect ollama` → image/config `ollama/ollama@sha256:d7edb565...`, state running; `curl http://172.20.0.1:11434/api/tags` → JSON с моделями (в т.ч. `qwen2.5:1.5b-instruct`); digest контейнера совпал.
- Откат: вернуть в `infra/ollama/docker-compose.yml` `image: ollama/ollama:latest` (или восстановить `inbox/backups/20261226-ollama-digest-pin/compose.yml`) и выполнить `node scripts/portainer-stack.mjs deploy ollama infra/ollama/docker-compose.yml`.
- Остаток R-28 C2–C5 (строка ledger 568): digest-pin Plane (следующее окно), socket proxy, Docker event alerts + drift, внешний heartbeat, least-privilege MCP-токены, key-injecting proxy, egress allowlist, non-root/workspace separation.
