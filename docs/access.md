# Доступы: что где лежит

Только карта. Значений паролей и ключей здесь нет и быть не должно.

## Сервер

| Что | Где |
|---|---|
| SSH (владелец) | `ssh -p 2222 -i ~/.ssh/id_ed25519_hostkey_de agent@82.23.177.216` |
| Приватный ключ владельца | ноутбук `~/.ssh/id_ed25519_hostkey_de` |
| SSH (агент) | `ops/ssh/id_ed25519_stratum` (gitignored); авторизован в `agent@stratum` 2026-11-30, проверено |
| Резервная копия | Яндекс Диск `stratum-backups/keys/` (7z, зашифрован) |
| Пароль restic | `/root/.restic-pass` (600) + менеджер паролей |
| Токен Диска (REST) | `/root/yandex-token` (600) |
| WebDAV Диска | `/opt/stacks/dsh/secrets/yandex-webdav` (600) |

## Агент

| Что | Где |
|---|---|
| API-токен Portainer | `/opt/stacks/dsh/secrets/portainer-token` → в контейнере `/run/secrets/portainer-token` (ro) |
| Разовые команды в контейнерах | `scripts/ct-exec.mjs` (через Portainer API) |
| Остальные секреты стека | `/opt/stacks/dsh/secrets/*` → `/run/secrets/*` (ro) |

Модель доступа и её границы — [decisions/0002-agent-access.md](decisions/0002-agent-access.md).
Вход в аккаунт DeepSeek, рабочие области и архив веб-интерфейса — [dsh-web.md](dsh-web.md).

## Сервисы на сервере

| Сервис | Адрес | Доступ |
|---|---|---|
| Portainer | `infra.offlinenet.io` (CE 2.45.4) | учётная запись владельца; 2FA — только BE или шлюз, см. `docs/backlog.md` |
| NPM | `nginx.offlinenet.io` | владелец: `vdovets@gmail.com` |
| Kuma | `status.offlinenet.io` | `Stratum_admin` |
| Beszel | `beszel.offlinenet.io` | владелец |
| Dozzle | `logs.offlinenet.io` | Access List `Stratum_admin` |
| Портал | `core.offlinenet.io` | Access List `Stratum_admin` |
| Агент DSH | `agents.offlinenet.io` | токен в логах контейнера |
| Code Server | `code.offlinenet.io` | пароль в `.env` стека |
| SearXNG | `searxng.offlinenet.io` | Access List `Stratum_admin` |
| BTC dashboard | `btc.offlinenet.io` | Access List `Stratum_admin` |
| Counter | `counter.offlinenet.io` | публичный, без Access List |

Пароль Access List и админские пароли — в менеджере паролей владельца.

## Секреты на сервере

| Файл | Что |
|---|---|
| `/opt/stacks/dsh/secrets/deepseek.env` | ключ DeepSeek |
| `/opt/stacks/dsh/secrets/portainer-token` | API-токен Portainer |
| `/opt/stacks/dsh/secrets/kuma-credentials` | учётка Kuma (обновлена 03.12, вход 200) |
| `/opt/stacks/dsh/secrets/kuma-api-key` | API-ключ Kuma (проверен 05.12: `/metrics` и `/api/status-page` → 200) |
| `/opt/stacks/dsh/secrets/ssh/` | ключи агента (SSH на stratum, GitHub); в `dsh` видны как `/run/secrets/ssh/…` |
| `/opt/stacks/dsh/secrets/restic-password` | копия пароля restic |
| `/opt/stacks/dsh/secrets/yandex-webdav` | WebDAV Диска |
| `/opt/stacks/tgbridge/secrets/bridge.env` | токен бота, chat id, токен алертов |
| Env стека `dsh` / `tgbridge` | `GEMINI_API_KEY` (ключ Gemini; хранится в переменных Portainer) |
| `/root/yandex-token`, `/root/.restic-pass` | токен Диска, пароль restic |

## Почтовые каналы

| Что | Где лежит |
|---|---|
| SMTP Яндекса (stratum@) | `/opt/stacks/dsh/secrets/yandex-smtp` (600) |
| Пароль приложения «Stratum_mail» | менеджер паролей владельца |
| Ящик alert@offlinenet.io | reg.ru; пароль у владельца |
| Сборщик почты | настройки Яндекс Почты (IMAP imap.hosting.reg.ru:993) |

## Внешние сервисы

| Сервис | Что |
|---|---|
| Яндекс 360 | почта, Диск, календарь; MCP-токены в профилях агента |
| GitHub | `vdovets/Stratum`, доступ по deploy key `/root/.ssh/github_deploy` |
| reg.ru | хостинг `offlinenet.*`, FTP `u3518569_Stratum`; **вход в панель с 2FA (Google Authenticator)** — включена владельцем, подтверждено 2026-12-06 |
| Hostkey | VPS, снапшоты, SMS-2FA |
| Orangewebsite | домены `stratum.is`, `stratumuniverse.com`, `stratumworld.com` |
| DeepSeek Platform | API-ключи моделей |
| Google AI Studio | ключ Gemini (Env стеков `dsh` и `tgbridge`) |
| Telegram | бот `@stratumagent_bot`, группа, канал; токен — `bridge.env` |

## Правила

1. Пароли не в чат, не в git, не в документы.
2. Каждый секрет — в менеджере паролей владельца.
3. Резервная копия секретов — только зашифрованной на Диске.
4. Секрет, попавший в чат, считается скомпрометированным.
