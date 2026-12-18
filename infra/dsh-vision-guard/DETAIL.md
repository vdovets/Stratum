# @stratum/vision-guard — детали

Host-барьер vision в DSH. Сначала софт: OCR (`node scripts/image-info.mjs --ocr`), PDF/сайты — скриптами; vision/read_image — только при явном allow владельца. Картинка владельца в чате (`role: 'user'`) — это запрос к модели: проходит к модели; `allowUserImages: false` — строгий OCR-барьер.

## Что делает
- `tools.definitions` скрывает `read_image`; `tools.guard` запрещает его вызов и запись агентом в `var/token-tweaks.json` / `*/vision-guard.json`.
- `agent/pre-step` заменяет новые image-блоки не из сообщений пользователя (до записи в журнал) на текст «сначала OCR/скрипты»; image-блоки в сообщениях `user` остаются и уходят модели. История сессии не переписывается (DSH-запрос — чистая функция журнала).
- Allow: `/root/.dsh/vision-guard.json` (`{allow:true, until?}`), маршрут `POST /api/stratum-vision-guard/allow` с маркером `x-stratum-vision-guard: 1`, конфиг `allow: true`, или галка `visionGuard` в `@stratum/token-tweaks` (снята — vision разрешён). Состояние — `GET /api/stratum-vision-guard/state`.

## Проверка и откат
- `node --test infra/dsh-vision-guard/test/*.test.mjs`.
- `scripts/dsh-install-plugins.sh <штамп> dsh-vision-guard` (бэкап/`diff -rq`), рестарт DSH в тихое окно.
- Откат: вернуть профиль/удалить каталог `plugins-live/dsh-vision-guard`, `--rollback <штамп> dsh-token-tweaks`; образ — прежний тег.
