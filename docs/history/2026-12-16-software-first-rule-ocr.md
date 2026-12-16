# 2026-12-16: правило «сначала софт, ИИ — только для анализа» и OCR

## Что
- Установлен OCR: `tesseract 5.3.0` + языки `rus/eng/osd` в контейнере `dsh` через `scripts/op-guard.sh --name ocr-install-1216` (бэкап dpkg в `inbox/ocr-dpkg.before`, проверка `--version`/`--list-langs`, откат — `bash scripts/install-ocr.sh --rollback`).
- `scripts/install-ocr.sh` (`--check`/`--apply`/`--rollback`) — повторяемая установка через хост/`docker exec`; `infra/dsh/Dockerfile` дополнен `tesseract-ocr tesseract-ocr-rus` для будущей сборки образа.
- Правило R-26 «сначала софт: файлы/картинки/сайты — скрипты/API; ИИ — только для анализа/смысла»:
  - `docs/no-ai-first.md` § «Файлы, картинки, сайты — сначала софт»;
  - `AGENTS.md` (Принцип токена + админ-операции);
  - глобальный `/root/.dsh/AGENTS.md` (бэкап `AGENTS.md.bak-20261216-software-first`);
  - `docs/rules/registry.json` R-26 + `scripts/software-first-check.mjs` + тест; вызов в `scripts/preflight.sh`, `scripts/pr-ready.mjs` и CI workflow.
- `scripts/web-text.mjs` предупреждает про JS-страницы (`scripts`, `jsLikely`; API/браузер вместо догадок модели).
- Карты пересобраны `maps-sync`: инструментов 19, операций 25, правил 26; портал 1.43.3.
- PR: https://github.com/vdovets/Stratum/pull/943 (после мержа — ссылка на merge).

## Где видно
- `node scripts/software-first-check.mjs` → `software-first: правило R-26 на месте (docs, AGENTS, глобальный снимок, реестр, читалки)`.
- `bash scripts/install-ocr.sh --check` → `ocr: tesseract rus+eng на месте`; `node scripts/image-info.mjs файл.png --ocr --json`.
- Портал: вкладка «Инструменты» (19) и «Карта правил» (R-26) — после выкладки 1.43.3.

## Замер
- `image-info --ocr` на тестовом скриншоте: 294 537 байт PNG → 1 667 знаков OCR-текста, 0 токенов модели на извлечение (vision — только для смысла/вёрстки).
- Тесты `scripts/software-first-check.test.mjs`, `scripts/web-text.test.mjs`, `scripts/image-info.test.mjs` — 12/12; проверка правила — 0 токенов.

## Откат
- Правило: revert [PR #943](https://github.com/vdovets/Stratum/pull/943); глобальный AGENTS — из `AGENTS.md.bak-20261216-software-first`.
- OCR: `bash scripts/install-ocr.sh --rollback` (или `apt-get purge` в контейнере); бэкап dpkg — `inbox/ocr-dpkg.before`.
- Портал: выкладка предыдущего коммита; тег `portal-v1.43.3` не переиспользовать.
