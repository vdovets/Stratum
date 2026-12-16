---
topic: софт-читалки для сайтов и картинок (экономия токенов)
branch: feat/software-first-readers-1216
worktree: .worktrees/software-first-readers-1216
pr: 936
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-16 — софт-читалки вместо vision и сырого HTML
## Цель и контракт
Цель: уйти на софт там, где можно не тратить токены, как с PDF: текст сайта без браузера, метаданные картинки без vision, правило «сначала софт».
Контракт: `scripts/web-text.mjs`, `scripts/image-info.mjs` + тесты; план/правило в `docs/no-ai-first.md`; карты пересобраны, портал 1.43.2; ИИ — только на смысл/визуал.
## План
1. разобрать PDF-путь и существующие ограничения контейнера — done
2. web-text + тест — done
3. image-info + тест — done
4. правило/план в `docs/no-ai-first.md`, записи в admin-scripts/AGENTS/registry — done
5. точка сборки: поставлено на инвентаризацию — снимок и реестр обновлены, `node scripts/inventory.mjs --check` зелёный — done
6. портал core: карта/страница обновлены, проверка зелёная — done
7. карточка, приёмка, PR, one-gate, ревью — в работе
## Сделано
- `scripts/web-text.mjs`: fetch → текст без script/style, заголовок, ссылки, `--out`/`--stats`/`--query`; тест 4/4.
- `scripts/image-info.mjs`: PNG/JPEG/GIF/WebP/BMP/SVG — размеры, байты, sha256, SVG-текст, `--ocr` через tesseract; тест 3/3.
- `docs/no-ai-first.md`: таблица «файлы/картинки/сайты — сначала софт» и ограничения (без tesseract OCR нет; vision — для смысла/вёрстки).
- `docs/admin-scripts.md`, `AGENTS.md`, `docs/tools/registry.json` (18 инструментов), портал 1.43.2.
## Проверки
- node --test scripts/web-text.test.mjs scripts/image-info.test.mjs — 8/8; check-secrets (до коммита), one-gate, pr-ready, maps-sync --check — зелёные.
## Открыто
- PR и merge; выкладка портала 1.43.2 — после «да» владельца.
- для OCR в контейнере нет tesseract — отдельное решение владельца.
- долгов заведено: 1 / в очередь: 1 (tesseract/OCR как P3).
## Сомнения
- OCR без tesseract недоступен; `image-info` честно сообщает об этом, vision остаётся для смысла картинки.
- приёмка: 0 вопросов, носитель inbox/acceptance/2026-12-16-software-first-readers-1216.md (до кода).
## Публикация
нет
## Дифф
- scripts/web-text.mjs, scripts/web-text.test.mjs, scripts/image-info.mjs, scripts/image-info.test.mjs, docs/no-ai-first.md, docs/admin-scripts.md, AGENTS.md, docs/tools/registry.json, docs/portal/, docs/sessions/, docs/history/, docs/recon/.
Простыми словами: сайт и картинку теперь можно сначала разобрать скриптом за 0 токенов, а модель звать только для смысла.
