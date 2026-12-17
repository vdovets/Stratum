# @stratum/vision-guard 0.1.2

Runtime-барьер vision в DSH: `read_image` и image-блоки не из сообщений
пользователя не попадают к модели, пока владелец не разрешит это явно.
Картинка, которую владелец прикрепил в чате, — это его запрос: такие
image-блоки проходят к модели. Для агентского чтения картинок из файлов —
сначала софт: OCR/скрипты; vision/read_image — только для визуального вывода
(правило R-26, `docs/no-ai-first.md`).

- `tools.definitions` скрывает `read_image` из схемы модели; `ctx.tools.guard`
  запрещает его вызов как второй барьер (прятал схему — не прячет вызов).
- Хук `agent/pre-step` заменяет каждый image-блок в **новых** сообщениях шага
  (до записи в журнал) на текстовый барьер с подсказкой: `node scripts/image-info.mjs --ocr <файл>`
  (tesseract), `scripts/pdf-text.mjs`, `scripts/web-text.mjs`; **кроме сообщений
  пользователя (`role: 'user'`)**: вложения владельца в чате остаются image-блоком
  и уходят модели. Поля решения (`kind`, `startsRequestSeries` и др.) сохраняются;
  вход не мутируется.
- **История не переписывается:** image-блоки, уже записанные в журнал сессии до
  включения барьера (или при allow), остаются в `session.deriveMessages()` и могут
  уйти в модель: DSH требует, чтобы запрос был чистой функцией журнала. Для гарантии
  по старым картинкам — новая/очищенная сессия; барьер закрывает новые вложения и
  `read_image`.
- **Allow явно:** `config.allow: true`, файл `/root/.dsh/vision-guard.json` (вне workspace; в тестах/конфиге можно переопределить `allowFile`)
  (`{"allow":true}` или `{"allow":true,"until":"2026-12-31T23:59:59Z"}`) либо
  маршрут `POST /api/stratum-vision-guard/allow` с JSON `{allow, until?}` и
  маркером `x-stratum-vision-guard: 1`. Просмотр —
  `GET /api/stratum-vision-guard/state` (`active`, `source`, `tweak`, `until`).
- **Галка владельца:** `@stratum/token-tweaks` 0.2.4+ читает ключ
  `visionGuard` из `var/token-tweaks.json` (по умолчанию `true`; снятая галка
  разрешает vision/read_image без правки конфига плагина).
- **Защита состояния (0.1.1):** пока барьер активен, `tools.guard` запрещает агенту
  `write`/`edit`/`apply_patch` и изменяющие bash-команды по `var/token-tweaks.json` и
  `*/vision-guard.json`; allow-файл — `/root/.dsh/vision-guard.json` (вне workspace).
- `config.enabled: false` отключает барьер; `tools` — список имён (по умолчанию
  `["read_image"]`); `allowFile` — путь файла относительно `root`.
- `allowUserImages: false` — строгий режим: image-блоки заменяются текстом и в
  сообщениях пользователя (по умолчанию `true` — вложения владельца проходят модели).
- Сети, модели и секретов нет; всё синхронно/локально.

## Ограничения

- Барьер работает на стороне DSH Host и вступает в силу после установки бандла
  в профиль и рестарта DSH (или HMR, если его даст загрузчик). Он не удаляет
  картинки из журнала сессии и не делает OCR сам — не пускает в модель `read_image`
  и image-блоки не из сообщений пользователя; вложения владельца в чате проходят
  к модели (или заменяются текстом при `allowUserImages: false`); старые картинки
  в журнале остаются (см. «История не переписывается»).
- Правило в AGENTS.md остаётся правилом; барьер — техническая страховка от
  случайного `read_image`/vision, а не замена правилу.

## Установка и откат

- Файлы — в `plugins-live` скриптом `scripts/dsh-install-plugins.sh <штамп> dsh-vision-guard`
  (бэкап и строгий `diff -rq`); бандл подключается в профиль `web` зависимостью
  `link:/root/.dsh/plugins-live/dsh-vision-guard` + симлинк в
  `profiles/web/node_modules/@stratum/vision-guard`; рестарт DSH — в тихое окно
  `node scripts/dsh-restart-guard.mjs --apply`.
- Откат: `scripts/dsh-install-plugins.sh --rollback <штамп> dsh-vision-guard`,
  убрать зависимость/симлинк профиля; рестарт. Тесты:
  `node --test infra/dsh-vision-guard/test/*.test.mjs`.
