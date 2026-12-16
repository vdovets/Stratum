# 2026-12-16: вкладка «Скрипты», каталог всех скриптов и выключатели

## Что
- Новая страница портала **DSH → Скрипты** (`/scripts.html`): каталог всех 321 файлов
  `scripts/` (вид, группа, назначение) с фильтром и выключателями операционных скриптов.
- Реестр `docs/scripts/registry.json` генерирует `scripts/scripts-catalog.mjs`
  (`--check`/`--write`); он входит в `maps-sync` (4/4). Источник выключателей —
  `docs/scripts/switches.json` + таймеры `infra/reglament/*.service` (24 выключателя).
- Выключатели реальные (состояние `var/script-switches.json`):
  - таймеры: `infra/reglament/run.sh` при `false` выходит 0 и не вызывает `docker exec`;
  - админ-операции: `scripts/install-ocr.sh`, `scripts/deploy-tgbridge.sh`, `scripts/portainer-backup.mjs` — код 2 и сообщение;
  - уведомления: `scripts/recon-tg.mjs`, `scripts/recon-mail.mjs`, `scripts/github-mail.mjs`, `scripts/journal-digest.sh` — выходят 0 с пояснением в stderr;
  - тесты, стражи и помощники (`*.test.*`, `scripts/lib`, `scripts/git-hooks`, `agents-diet`, `log-watch`, `cross-test`) — всегда включены.
- API моста: `GET /scripts/state`, `POST /scripts/toggle` (маркер `x-stratum-scripts: 1` и свой Origin);
  nginx-маршруты `/scripts/state`, `/scripts/toggle`; страница `docs/portal/scripts_page.py`.
- Глобальное правило владельца обновлено (бэкап `/opt/stacks/dsh/home/AGENTS.md.bak-20261216-vision-rule`):
  OCR через tesseract, JS-страница — API/браузер, `read_image`/vision — только для визуального вывода.
  Снимок — `docs/agents-global.md`; страж R-26 проверяет `read_image`/`tesseract`.

## Где видно
- Портал: **DSH → Скрипты**; вкладка «Инструменты» — 21 инструмент, каталог админ-скриптов — 28 операций.
- `node scripts/scripts-catalog.mjs --check` → `scripts-catalog: 321 скриптов, 24 выключателей, реестр актуален`.
- `node --test scripts/scripts-catalog.test.mjs scripts/scripts-switch.test.mjs projects/tgbridge/test/scripts-api.test.js`.
- `bash scripts/install-ocr.sh --check` (если выключатель включён).

## Откат
- Код/страница: `git revert` PR; портал — предыдущий `html.bak-<штамп>`.
- Глобальный AGENTS — из `AGENTS.md.bak-20261216-vision-rule`.
- Выключатели: удалить `var/script-switches.json` (все снова включены).
- nginx/стек портала: вернуть прежний `infra/portal/nginx.conf` и пересоздать `portal` (см. `infra/portal/README.md`).
