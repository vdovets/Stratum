---
topic: правило «сначала софт, ИИ — только для анализа» и OCR
branch: feat/software-first-rule-ocr-1216
worktree: .worktrees/software-first-rule-ocr-1216
pr: —
status: в работе
date: 2026-12-16
guards: логик 1, навигатор 1, методист 1
---
# Сессия 2026-12-16 — правило «сначала софт» и OCR
## Цель и контракт
Цель: утвердить и закрепить правило «сначала софт, ИИ — только для анализа», поставить OCR и закрыть JS-предупреждение.
Контракт: tesseract в контейнере через op-guard (бэкап → проверка → откат); правило R-26 в docs/AGENTS/глобальном AGENTS/registry, страж `software-first-check`; 0 токенов на извлечение.
## План
1. окружение и способ установки OCR — done
2. OCR установлен через op-guard и проверен — done
3. правило R-26 + страж + preflight — done
4. JS-предупреждение в web-text, Dockerfile — done
5. точка сборки: снимки/реестр/инвентаризация обновлены, проверка зелёная; ревью-находки P1 исправлены — done
6. портал core: карты/страницы 1.43.3 обновлены, проверка зелёная — done
7. карточка, приёмка, PR, one-gate, ревью — в работе
## Сделано
- OCR: tesseract 5.3.0 (rus/eng/osd) через `scripts/op-guard.sh`; `scripts/install-ocr.sh`; `infra/dsh/Dockerfile` с пакетами OCR.
- Правило R-26: `docs/no-ai-first.md`, `AGENTS.md`, глобальный AGENTS и снимок (бэкап), `docs/rules/registry.json`, `scripts/software-first-check.mjs` + тест, вызов в `scripts/preflight.sh`, `scripts/pr-ready.mjs` и CI.
- `scripts/web-text.mjs` предупреждает про JS-страницы; тесты 12/12.
- `docs/admin-scripts.md`, `docs/tools/registry.json` (19), карты через maps-sync, CHANGELOG/build 1.43.3.
## Проверки
- check-secrets (до коммита), one-gate, pr-ready, maps-sync --check — после сборки снимков.
## Открыто
- PR/merge; выкладка портала 1.43.3; пересборка образа DSH с OCR (новый тег + Portainer) — P3.
- долгов заведено: 1 / в очередь: 1.
## Сомнения
- Машинного запрета на vision/read_image нет: правило и страж проверяют запись/инструменты; runtime-блокировка — отдельный плагин.
- приёмка: 0 вопросов, носитель inbox/acceptance/2026-12-16-software-first-rule-ocr-1216.md (до кода).
## Публикация
нет
## Дифф
- scripts/software-first-check.*, scripts/install-ocr.sh, scripts/web-text.*, scripts/preflight.sh, infra/dsh/Dockerfile, docs/no-ai-first.md, docs/admin-scripts.md, AGENTS.md, docs/rules/registry.json, docs/portal/, docs/tools/registry.json, docs/sessions/, docs/history/, docs/recon/.
Простыми словами: ИИ теперь зовём только для анализа, а факты из файлов, картинок и сайтов достают скрипты; OCR поставить удалось.
