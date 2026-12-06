---
name: plugin-audit
description: Проверить сторонний плагин DSH до установки — статический скан, чтение исходников, вердикт и строка в доке аудита.
whenToUse: Владелец предложил или нашёл плагин; перед установкой; перед обновлением версии.
---

# Аудит плагина

Правило владельца: **без отбора и проверки безопасности плагины не ставим**
(`AGENTS.md`, «Плагины DSH»). Установка — только после «да» в чате и только
штатным установщиком.

## Шаг 1. Артефакт и живость

```sh
curl -s https://registry.npmjs.org/<пакет> | node -e 'const j=JSON.parse(require("fs").readFileSync(0));console.log(j["dist-tags"]?.latest, j.time?.modified)'
node scripts/plugin-audit.mjs <пакет>              # npm-пакет
node scripts/plugin-audit.mjs <url-репозитория>    # git, только если npm-версии нет
```

Смотрим дату последнего релиза, а не звёзды. Нет npm-версии — вердикт по умолчанию
«нет». Анонимный репозиторий с одним коммитом — «нет».

## Шаг 2. Манифест

В распакованном пакете читаем `package.json`: `scripts` (`postinstall`/`prepare`),
`dependencies`, `dsh.bundle`, `engines`; и `cordis.patch.yml` — какие строки плагин
вставляет в профиль.

## Шаг 3. Исходники

Ищем руками, даже если скрипт дал LOW:

- сеть: `fetch`, `http`/`https`, WebSocket, обращение к реестру/модели;
- процессы: `child_process`, `spawn`, `exec`;
- динамический код: `eval`, `new Function`, `vm`;
- секреты и домашние каталоги: `.env`, `.ssh`, `.aws`, `secrets/`, `$HOME`;
- запись вне workspace;
- обфускацию и base64-блоки;
- HTTP-маршруты (`ctx.http`, `route`, `/api/...`) и их защиту — loopback или
  `trusted-host`; «маршрут без проверки доступа» — открытая дверь, не ставим.

Вердикт HIGH от `plugin-audit.mjs` — не приговор: часто это собранные в бандл
библиотеки (shiki, marked, schemastery). Каждое совпадение объясняем одной строкой.

## Шаг 4. Вердикт и запись

Одна строка в таблицу аудита `docs/dsh-plugins.md`: пакет, версия, вердикт
`SAFE/LOW/REVIEW/HIGH`, что именно проверили и что нашли. Без записи установки нет.

## Шаг 5. Установка и откат

```sh
# после «да» владельца, по одному пакету, с фиксацией версии
plugin_manager install_bundle <пакет>@<версия>
```

После — проверить веб (`agents.offlinenet.io`), бота (`/health`) и отсутствие ошибок
в `/root/.dsh/web.log`. Откат: `plugin_manager remove_bundle <пакет>` и перезапуск DSH.
