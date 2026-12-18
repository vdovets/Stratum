# Барьер vision и образ DSH с OCR — 17.12.2026

## Что сделано
- `@stratum/vision-guard` 0.1.0 — host-плагин runtime-барьера:
  - `tools.definitions` скрывает `read_image` из схемы модели, `tools.guard` запрещает
    его вызов (прятал схему — не прячет вызов);
  - хук `agent/pre-step` заменяет каждый image-блок в **новых** сообщениях шага до записи
    в журнал на текст «изображение не передано: сначала OCR/скрипты» (`scripts/image-info.mjs --ocr`,
    `scripts/pdf-text.mjs`, `scripts/web-text.mjs`); поля решения и вход не мутируются.
    **История не переписывается:** DSH собирает запрос как чистую функцию журнала, поэтому
    старые image-блоки возобновлённой сессии могут уйти в модель — для гарантии нужна
    новая/очищенная сессия;
  - allow — явно: `config.allow: true`, файл `/root/.dsh/vision-guard.json` (вне workspace)
    (`{allow:true, until?}`) или `POST /api/stratum-vision-guard/allow` с JSON и
    маркером `x-stratum-vision-guard: 1`; состояние — `GET /api/stratum-vision-guard/state`.
  Маркер — защита от случайного CSRF, не аутентификация; маршрут закрыт входом DSH.
  **Граница доверия:** барьер против случайного vision, не песочница против модели с
  записью в workspace (`var/token-tweaks.json` — твик владельца; долг в ledger).
- `@stratum/token-tweaks` 0.2.4 — галка «Барьер vision (read_image)» (`visionGuard`,
  по умолчанию включена) в `var/token-tweaks.json`: снятая галка разрешает
  vision/read_image; правило «твик с галкой» соблюдено. Плагин читает её на каждом шаге.
- Образ `stratum/dsh:0.2.2-rc.5-pwm3` собран из `infra/dsh/Dockerfile` (там tesseract):
  проверено `docker run --rm --entrypoint sh ...` — tesseract 5.3.0, языки `eng osd rus`,
  `dsh 0.2.2-rc.5`, `pnpm 11.29.0`. В `infra/dsh/docker-compose.yml` целевые теги
  переведены на pwm3; живой стек/контейнер не пересоздавались.
- Тесты: `node --test infra/dsh-vision-guard/test/*.test.mjs` — 5/5;
  `node --test infra/dsh-token-tweaks/test/*.test.mjs` — 8/8; `one-gate` — зелёный.

## Где видно
- После рестарта DSH в тихое окно: галка «Барьер vision (read_image)» в сайдбаре
  «Экономия»; `GET /api/stratum-vision-guard/state` (`active`, `source`, `tweak`);
  `read_image` отсутствует в схеме и запрещён; новые картинки в шаге заменяются текстом
  до записи в журнал (старые image-блоки истории не переписываются).
- Staging 17.12: файлы в `/opt/stacks/dsh/home/plugins-live/{dsh-token-tweaks,dsh-vision-guard}`
  (`scripts/dsh-install-plugins.sh 20261217-vision-guard-010 ...`, бэкап
  `profile-backups/20261217-vision-guard-010`; после правок ревью — дозаливка штампом
  `20261217-vision-guard-011`, бэкап `profile-backups/20261217-vision-guard-011`); профиль `web` — зависимость
  `link:/root/.dsh/plugins-live/dsh-vision-guard`, симлинк в `node_modules/@stratum/`
  и `dsh.profile.bundles` (бэкап `profiles/web/package.json.bak-20261217-vision-guard`);
  `dsh --profile web --dump-config` показывает `id: stratum-vision-guard`.
  **Активация в живом DSH — только после рестарта в тихое окно** (долг в ledger;
  текущая сессия не рестартует DSH). До рестарта живой процесс работает на старых
  модулях: барьер и галка ещё не применены.

**Ограничение установки:** инструмент `plugin_manager` в этой сессии недоступен, поэтому профиль подключён через `op-guard` (бэкап `package.json`, `dump-config`-проверка, откат) и `dsh-install-plugins.sh`; это осознанное отступление от `install_bundle` (долг P3 в ledger).

## Проверка
- Тесты плагинов и token-tweaks (см. выше); `dump-config` — строка
  `stratum-vision-guard`; сборка/`:profile` компилируются в одном Node-процессе
  (unit-тесты с фейковым ctx); образ pwm3 — `tesseract --version`, `dsh --version`.
- После рестарта (тихое окно): `GET /api/stratum-vision-guard/state` → `active:true`,
  `source:default`, `tweak:true`; галка `visionGuard` в «Экономия»; новый шаг с
  картинкой не содержит image-блока; `read_image` отсутствует в списке инструментов.

## Откат
- Снять барьер: галка `visionGuard` (или `/root/.dsh/vision-guard.json` `{allow:true}`, или
  `POST /allow` с маркером) — действует со следующего шага/запроса без рестарта;
  полностью выключить — `enabled: false` в конфиге плагина.
- Откат staging: восстановить `profiles/web/package.json` из
  `package.json.bak-20261217-vision-guard`, удалить симлинк
  `node_modules/@stratum/vision-guard` и каталог `plugins-live/dsh-vision-guard`, вернуть
  token-tweaks: `scripts/dsh-install-plugins.sh --rollback 20261217-vision-guard-010 dsh-token-tweaks`
  (бэкапа нового vision-плагина нет — его каталог удаляется вручную); рестарт DSH в тихое окно.
- Образ: оставить/вернуть тег `stratum/dsh:0.2.2-rc.5-pwm2` в compose и Portainer;
  pwm3 не применялся к живому контейнеру, откат сводится к возврату тега. **Обновлено 18.12:** pwm3 применён 16:10:22Z (рестарт 16:10:37Z; см. `docs/history/2026-12-18-prod-actions.md`, PR #1065 https://github.com/vdovets/Stratum/pull/1065).

## Портал
- Страница «Плагины» (`docs/portal/plugins.md`) дополнена разделом о барьере/галке/образе; версия портала — 1.44.2 (CHANGELOG, claims); сборка и `test_portal` проверяются на хосте, выкладка `--portal-only` — после мержа PR.

## Долги
- Рестарт DSH (тихое окно, `node scripts/dsh-restart-guard.mjs --apply`) и затем
  применение образа pwm3 в стеке/Portainer; проверить state и галку — запись в ledger.
