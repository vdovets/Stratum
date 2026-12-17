# Spiral UI в сайдбаре — выкладка 17.12.2026

Основание: решение владельца (Spiral OS / Spiral UI, слоган «Математика внутри»),
PR #968 (https://github.com/vdovets/Stratum/pull/968, merge `81b69c7d`).

## Что сделано

- `@stratum/pwa-brand` 0.4.0: `client.js` перекрывает `sidebar.brand.mark` и
  `sidebar.brand.name` с priority `-10` (знак `/favicon.svg`, имя **Spiral UI**,
  слоган **«Математика внутри»**); серверная часть/иконки/манифест без изменений.
- Профиль `web` ссылается на `link:/workspace/infra/dsh-pwa`, поэтому live-цель
  обновлена копированием из смерженного дерева с бэкапом:
  `/opt/stacks/dsh/home/profile-backups/20261217-pwa-brand-040/dsh-pwa`.
  (Скрипт `dsh-restart-dsh.sh` откатывает только `plugins-live`, не link-цель.)
- DSH перезапущен; в boot-графе сервер отдаёт бандл `@stratum/pwa-brand`, в нём
  проверены строки `Spiral UI` и `Математика внутри` (HTTP 200, 1567 байт).
- Попутно исправлена причина сбоя автопродолжения после перезагрузки хоста:
  `prompt-session.mjs` брал старый IP контейнера `172.20.0.27`; теперь IP
  динамический (PR #969, `scripts/prompt-session.mjs`).

## Как увидеть

- **Перезагрузите страницу** `agents.offlinenet.io` (или PWA): клиентский бандл
  подхватывается при загрузке страницы. В развёрнутом сайдбаре — знак-планета,
  «Spiral UI» и мелко «Математика внутри».
- Проверка без браузера: в boot-графе есть бандл `@stratum/pwa-brand` со строками
  выше (проверено 17.12).

## Откат

```bash
cp -a /opt/stacks/dsh/home/profile-backups/20261217-pwa-brand-040/dsh-pwa/. /srv/stratum/volume/infra/dsh-pwa/
# затем рестарт DSH (scripts/dsh-restart-dsh.sh) и перезагрузка страницы
```
