---
wish: "поднять DSH Liveshare relay dsh-liveshare-relay 0.1.0 на сервере"
tier: T3
triggers: [сеть/прокси/DNS, доступ/секреты/безопасность, плагины/прод, рестарт/откат]
date: 2027-01-02
status: accepted
---

# Хотелка: поднять DSH Liveshare relay dsh-liveshare-relay 0.1.0 на сервере

Уровень: **T3** (сеть/домен/прокси, доступы/секреты, плагин в профиле, рестарт DSH).

## Факты

- DSH 0.2.2-rc.5 установлен в `/usr/local/lib/node_modules/@deepseek-ai/dsh`; официальный пакет `@deepseek-ai/dsh-experimental-liveshare@0.2.2-rc.5` — только owner-часть (Share-диалог и шлюз к Relay). Отдельный Relay-сервер в поставку не входит (README: «The separately deployed Liveshare server … not part of this package»). В профиле web бандл не включён, HMR-строки в профиле нет → нужен рестарт.
- Сторонний Relay: npm `dsh-liveshare-relay@0.1.0` (MIT, github `TecFancy/dsh-liveshare-relay`, создан/обновлён 21.11.2026, 0 звёзд, 2 форка, 2 открытых issue про DSH 0.3.0-rc.5). Зависимость — `@deepseek-ai/dsh-experimental-liveshare-protocol@0.2.2-rc.5` (точное совпадение с нашим DSH). Node >= 24 (в контейнере dsh — v24.22.3, на хосте есть образ `node:24-alpine`). Встроенный `node:sqlite`.
- Аудит исходников (скрипт-скан): исходящая сеть — только WebSocket-туннель владельца к своему relay; `child_process`/`eval`/`new Function` нет (только `db.exec` SQL); пароли — scrypt, credential/session-токены в SQLite хешированы; PKCE S256, коды одноразовые; `/__liveshare/owner-authorize` требует owner-сессию + CSRF. В `docs/protocol-gaps.md` автора помечены **unverified**: audit schema, повторный claim, поля формы owner-authorize, нормализация ownerProviderId/ownerTenantId; context/health проверены на DSH 0.2.2-rc.5.
- Relay отдаёт identity `providerId: 'relay'`, `tenantId: 'default'`, `subjectId` из users.yaml → конфиг DSH: ownerIdentityProvider=relay, ownerIdentityTenant=default, ownerIdentitySubject=<subjectId владельца>.
- Инфраструктура: сеть `proxy_net` (external), NPM-хост создаётся `scripts/npm-host.cjs`, сертификат Let's Encrypt — `scripts/npm-cert.mjs` (запуск в контейнере `npm` по ssh+docker). DNS `*.offlinenet.io` — reg.ru с 2FA владельца; wildcard нет; резервные имена (`gate.offlinenet.io` и др.) уже указывают на 82.23.177.216; `liveshare.offlinenet.io` пока не резолвится.
- SSH к хосту из контейнера — `ssh -i /run/secrets/ssh/id_ed25519_stratum -p 2222 agent@82.23.177.216`; стеки — `scripts/portainer-stack.mjs`.

## Источники

- npm `dsh-liveshare-relay@0.1.0` (README, package.json): https://registry.npmjs.org/dsh-liveshare-relay
- GitHub `TecFancy/dsh-liveshare-relay` (issues, метаданные): https://github.com/TecFancy/dsh-liveshare-relay
- Установленный `@deepseek-ai/dsh-experimental-liveshare@0.2.2-rc.5` README и `docs/subsystems/web-server.md` (локально).

## Второе мнение

- MCP Perplexity `laptop/sensor_ask` дважды: «сенсор не ответил (HTTP —)» → бриф `inbox/second-opinion-liveshare-relay-2027-01-02.md` подготовлен для владельца, `verified:false` до ответа.
- Владелец дал явное «делаем» (override: риски и откат записаны в этом ADR).

## Решение

- **Принять с условиями**: отдельный стек `liveshare-relay` в Portainer (node:24-alpine, только `proxy_net`, порт наружу не публикуется), секреты — файлы в `/srv/stratum/volume/secrets/liveshare-relay` (600), данные SQLite — `/srv/stratum/volume/var/liveshare-relay/data`; NPM-хост + сертификат для отдельного имени; включить `liveshare-share-host` в профиль web и перезапустить DSH по guard-скрипту; после — проверить: анонимный `/__liveshare/owner-authorize` → 401, создание share в Share-диалоге, ссылка у viewer-аккаунта (режим `view`).
- Условия: не трогать резервные DNS-имена без согласия владельца; для нового имени `liveshare.offlinenet.io` нужна A-запись в reg.ru (владелец); лимиты ресурсов контейнера; откат готов.

## Почему хотелка не очень

- Официального Relay в поставке нет: «профессиональный» LiveShare здесь = собственная эксплуатация стороннего relay (0 звёзд, часть протокола unverified), обновлять его надо синхронно с DSH (owner/viewer/relay версии должны совпадать). `view` не строго чтение: наблюдатель может слать промпт в сессию (инструменты в read-only песочнице, но `run_code` не ограничен, вложения разрешены), а разрешённые плагинные методы — без песочницы.

## Что может быть (риски)

- Неполнота протокола → share не создастся/не откроется; отладка может занять время.
- Утечка сессий: в выводах команд бывают секреты; доступ — только по логину наблюдателя (users.yaml, отдельные пароли, PKCE); ограничить share `selected`/кругу лиц; relay может только читать сессии, которые владелец шарит.
- Компрометация relay = точка входа в сессии: изоляция (только proxy_net, no-new-privileges, mem_limit, app ro, секреты ro), логирование.
- Рестарт DSH рвёт текущую сессию — делать последним после бэкапа/коммитов, авто-откат по health-проверке.

## Альтернативы

- Экспорт Markdown/ZIP из UI (0 инфраструктуры, статичный снимок) — «почитать сейчас».
- Свой read-only маршрут (плагин + случайный токен) — меньше внешних зависимостей, но свой код.
- Ждать официальный Relay/поднять DSH 0.4 (в npm уже 0.4.0-rc.2) — обновление DSH отдельный T3.

## Откат

- Профиль: убрать `@deepseek-ai/dsh-experimental-liveshare` из `dsh.profile.bundles` и `LIVESHARE_*` из `.env` из бэкапа `/opt/stacks/dsh/home/profile-backups/<stamp>/`, рестарт по guard-скрипту.
- Стек: `node scripts/portainer-stack.mjs delete liveshare-relay --backup <dir>` (или остановить), данные/секреты удалить вручную; NPM-хост и сертификат — снять в UI NPM/API; DNS-запись удалить при желании.

## Стоимость

- Эксплуатация — 0 токенов модели (скрипты/API); сейчас — этот ход; без ИИ: установка пакета, генерация секрета и хешей паролей, deploy стека, NPM API, бэкапы — скриптами.
