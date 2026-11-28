# Передача контекста (handover)

Обновлено: 2026-11-27, вечер.

## Сервер

- Hostkey, Германия. IP `82.23.177.216`. 6 vCore / 12 ГБ / 160 ГБ.
- Ubuntu 26.04.1 LTS, hostname `stratum`.
- Вход: `ssh -p 2222 -i C:\Users\vdove\.ssh\id_ed25519_hostkey_de agent@82.23.177.216`
- Парольный вход выключен, root только по ключу, ufw (2222/80/443), fail2ban, auto-upgrades, swap 4 ГБ.
- Снапшот Hostkey: 27.11.2026 23:05, 11 ГБ.

## Что уже работает

- Docker 29.10.1 + compose 5.8.1, сеть `proxy_net`, Portainer 2.45.4.
- Стек `infra`: NPM 2.17.1 + autoheal 1.2.0.
- Стек `monitor`: Kuma 2.5.12 (SQLite) + Dozzle v8.14.12.
- Стек `code`: code-server 4.146.0 (пароль в `/opt/stacks/code/.env`).
- Домены: nginx, infra, status, core, code — все на `*.offlinenet.io` через NPM с Let's Encrypt.

## Правила

1. Всё через стеки Portainer, не через `docker run`.
2. Файлы стеков: `/opt/stacks/<имя>/docker-compose.yml` с комментариями, `.env` рядом.
3. Порты наружу — только NPM.
4. Версии фиксированные.
5. Секреты в чат не отправляем (сервисные пароли — по необходимости, с ротацией).

## Как управлять стеками

Portainer API (токен у владельца): `https://infra.offlinenet.io/api/...`, заголовок `X-API-Key`.
Создание: `POST /api/stacks/create/standalone/string?endpointId=3`, тело `{Name, StackFileContent, Env}`.
Обновление: `PUT /api/stacks/{id}?endpointId=3`.

## Инструменты владельца

- nic.ru: домены и DNS (API есть).
- reg.ru: DNS `offlinenet.io`, почта `alert@` / `security@`, шаред-хостинг.
- Яндекс 360: MCP-серверы (Диск, Календарь, Почта, Телемост) — не подключены.
- Telegram — планируется бот и каналы.

## Обновление 2026-11-29

- Агент DSH задеплоен на сервер: стек `dsh`, образ `stratum/dsh:0.2.2-rc.5`,
  данные в `/opt/stacks/dsh/home`, рабочая папка `/srv/stratum/volume`.
- Вход: `https://agents.offlinenet.io/` (токен в ссылке меняется при рестарте).
- Выгрузка логов сессии в API отключена патчем профиля.
- API-ключ агента хранится в контейнере (`.credentials.yaml`), в compose не выносится.
- Telegram MCP (`telegram-mcp-bot`) снят: пакет запускает два поллера и ловит 409.
  Решение — отдельный сервис-мост, один поллер.
