# 2026-12-16: софт-читалки для сайтов и картинок

## Что
- `scripts/web-text.mjs` — текст веб-страницы без браузера и модели: очистка HTML/script/style, заголовок, ссылки, `--out`, `--stats`, `--query`.
- `scripts/image-info.mjs` — метаданные картинки без vision: формат, размеры, байты, sha256 для PNG/JPEG/GIF/WebP/BMP/SVG; SVG-текст; `--ocr` через tesseract, если установлен.
- `docs/no-ai-first.md` — раздел «Файлы, картинки, сайты — сначала софт»: как с PDF, модель — только на смысл/визуал.
- Записи в `docs/admin-scripts.md`, `AGENTS.md`, `docs/tools/registry.json`; карты пересобраны `maps-sync`; портал 1.43.2.

## Где видно (после выкладки портала 1.43.2)
- `node scripts/web-text.mjs <url> --out inbox/web/page.txt --stats`
- `node scripts/image-info.mjs файл.png --json`
- вкладка «Инструменты» портала: 18 инструментов.

## Как проверить
- `node --test scripts/web-text.test.mjs scripts/image-info.test.mjs`
- `node scripts/maps-sync.mjs --check`
- `node scripts/one-gate.mjs`

## Замер
- Тесты 8/8, ~0.2 с, 0 токенов модели; сайт сохраняется текстом, а не HTML/скриншотом; картинка — метаданными, а не vision-вызовом (vision — только для смысла/вёрстки). Полный замер расхода сессии — `node scripts/token-report.mjs`; на фикстуре HTML сжимается в текст без script/style.
- OCR в контейнере недоступен без tesseract — честная ошибка `--ocr`; установка tesseract — отдельная админ-операция с решением владельца.

## Откат
- `git revert` PR; ручные `--write` карт остаются; портал — выкладка предыдущего коммита.
