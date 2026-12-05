# Portainer: 2FA, бэкап и восстановление

Обновлено: 2026-12-05. Здесь — что реально можно включить, что уже сделано и как
вернуть Portainer, если он перестанет подниматься. Portainer — «сердце»: через него
управляются все стеки, и compose-файлы стеков лежат **внутри его тома**, не на диске.

## 2FA: важная поправка к прежней записи

Прежняя запись в бэклоге и мой устный совет говорили «бесплатная BE на 3 ноды →
My Account → Security → 2FA». **Это неверно, проверено на нашей установке.**

Чем проверено (2026-12-05):

1. Собранный интерфейс, который отдаёт наш Portainer 2.45.4 (`main.js` + `vendor.js`),
   не содержит ни одной строки `2fa`, `two-factor`, `twoFactor`, `TOTP`, `MFA`.
2. Документация Portainer: в списке функций Business Edition — RBAC, LDAP/OAuth/AD,
   аудит; двухфакторной аутентификации нет.
3. Мейнтейнер Portainer в issue #3475 (<https://github.com/portainer/portainer/issues/3475>)
   прямо пишет: 2FA «есть через внешнее расширение аутентификации в паре с OAuth»,
   то есть собственного TOTP у Portainer нет ни в CE, ни в BE.

**Вывод.** Google Authenticator на входе в Portainer получается только через
внешний провайдер, который умеет TOTP. Два рабочих варианта:

| Вариант | Как работает | Что нужно | Плюсы / минусы |
|---|---|---|---|
| **Authelia впереди** (recommended) | NPM → Authelia (forward-auth, TOTP-приложение) → Portainer | стек `auth`, пользовательский `access_control`, маршрут в NPM | бесплатно, тот же Google Authenticator, работает и на другие сервисы; добавляет один контейнер и точку отказа |
| BE + SSO через Authelia | Authelia как OIDC-провайдер, BE `authentication` → OAuth | бесплатная BE-лицензия на 3 ноды + Authelia | централизованный вход и RBAC; всё равно нужен Authelia, плюс смена образа |

Так что «2FA в Portainer» = **шлюз Authelia** (`gate.offlinenet.io`, раздел
«Двухфакторный шлюз» в бэклоге). Без него — только пароль. Решение за владельцем.

## Что сделано сегодня: бэкап Portainer

Нужен независимо от 2FA — это восстановимость «сердца».

- Скрипт: `scripts/portainer-backup.mjs` (снимок через Docker API, без остановки сервиса).
- Что в снимке: `portainer.db` (bbolt), сертификаты, `certs/`, `chisel/` и **все
  `data/compose/<id>/docker-compose.yml`** — файлы 14 стеков.
- Где лежит: `/workspace/backups/portainer/portainer-data-<дата>.tar.gz` (600),
  рядом `inspect.json` — образ, порты, монтирования, политика рестарта.
- Глубина: 7 последних снимков (`--keep N` меняет).
- Попадает в офсайт: `/workspace` = `/srv/stratum/volume`, а он в ночном restic
  (`docs/offsite-backup.md`), значит копия уедет на Яндекс Диск.
- Проверка снимка: размер ~69 КиБ, внутри `data/portainer.db` (512 КиБ, заголовок
  bbolt `ED0CDAED`) и 69 compose-файлов.

Запуск ещё раз (одна строка):

```
node scripts/portainer-backup.mjs
```

Автоматизация (не включена, нужно ваше «да»): таймер `stratum-portainer-backup.timer`
на 03:00, за минуту до общего бэкапа — тогда снимок всегда свежий в офсайте.

## Как поднять Portainer из снимка

1. **Остановить контейнер** (иначе база в работе):
   `docker stop portainer`.
2. **Восстановить том.** Снимок содержит каталог `data/`, том монтируется в `/data`:
   `docker run --rm -v portainer_data:/data -v /workspace/backups/portainer:/b:ro alpine sh -c 'cd / && tar xzf /b/<файл>.tar.gz'`
3. **Поднять тем же контейнером.** Параметры — в `inspect.json` рядом со снимком
   (образ `portainer/portainer-ce:2.45.4`, порты, `proxy_net`, `restart=always`,
   монтирование порт 9443/9000 и `portainer_data:/data`).
4. **Проверить:** вход в `https://infra.offlinenet.io`, в списке — 20 контейнеров и
   14 стеков (`Stacks`), `local` окружение `Up`.
5. Если не поднялось — тот же снимок плюс `docker logs portainer`.

## Проверка «на живом» без остановки

`node scripts/portainer-backup.mjs` печатает размер снимка, число compose-файлов и
образ; ошибка «в архиве нет data/portainer.db» означает, что снимок не записан.

## Откат / удаление

- Снимки — данные, не код: `rm /workspace/backups/portainer/*.tar.gz`.
- Скрипт убрать из репозитория: `git revert <commit>`.

## Что осталось за владельцем

1. Решить: делаем **Authelia** для Portainer (2FA через Google Authenticator) или нет.
2. Если делаем — «да» на: контейнер `auth`, маршрут в NPM, и только потом рестарт
   Portainer (он не обязателен: forward-auth работает через NPM).
3. BE-лицензию брать не нужно ради 2FA; она полезна только ради RBAC/SSO — отдельным решением.
