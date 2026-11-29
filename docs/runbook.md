# Runbook: типовые операции

## Добавить новый сервис (7 шагов)

1. Определи домен: свободное имя в `*.offlinenet.io` (см. inventory).
2. Создай каталог: `/opt/stacks/<имя>/` с `docker-compose.yml`, `.env`, `README.md`.
3. В compose: `restart: unless-stopped`, `logging` 10 МБ × 3, `security_opt: no-new-privileges`,
   `networks: [proxy_net]`, **без `ports:`**.
4. Portainer → Stacks → Add stack → вставить compose → Deploy.
5. NPM → Proxy Host: домен, схема `http`, имя контейнера, внутренний порт;
   Websockets (если нужно), Block Common Exploits, сертификат Let's Encrypt, Force SSL.
6. Kuma → Add monitor (HTTP, при необходимости accepted 401), тег `infra`.
7. Записать в `docs/inventory.md` и закоммитить.

## Обновить образ

1. Зафиксировать текущий тег в inventory.
2. Изменить тег в compose → Portainer → Update the stack (без Prune).
3. Проверить: `docker ps`, страница сервиса, логи в Dozzle.
4. При проблеме — вернуть прежний тег и обновить стек снова.

## Откат сервиса

- NPM: сертификаты и хосты живут в томе `/opt/stacks/infra/npm` — снапшот тома = откат прокси.
- Kuma: база `kuma.db` в `/opt/stacks/monitor/kuma`.
- Portainer: том `portainer_data`.
- Всё остальное — бэкап restic.

## Восстановление из бэкапа

```sh
export RESTIC_PASSWORD_FILE=/root/.restic-pass
export RESTIC_REPOSITORY=/opt/backups/restic
restic snapshots
restic restore latest --target /tmp/restore
```

Дальше скопировать нужные файлы из `/tmp/restore/opt/stacks/...` на место.
Регламент проверок бэкапа — [backup-checks.md](backup-checks.md).

## Диагностика

```sh
docker ps -a                      # состояние контейнеров
docker logs <имя> --tail 50       # логи
sudo ufw status                   # файрвол
sudo fail2ban-client status       # баны
systemctl list-timers             # таймеры (бэкап)
df -h; free -h                    # диск и память
```

## Правила

- Снапшот — только с остановленными контейнерами, после проверять, что ВМ поднялась.
- Секреты в чат и в репозиторий не попадают.
- Перед изменениями в проде — бэкап или снапшот.
