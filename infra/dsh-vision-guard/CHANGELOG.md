# @stratum/vision-guard

## 0.1.1 — 2026-12-17
- Защита состояния: `tools.guard` запрещает агенту `write`/`edit`/`apply_patch` и изменяющие bash-команды по `var/token-tweaks.json` и `*/vision-guard.json`; allow-файл — `/root/.dsh/vision-guard.json`.
- `DETAIL.md` и `LICENSE` в пакете; замер схемы `read_image`: 349 символов ≈ 88 токенов (оценка chars/4).

## 0.1.0 — 2026-12-17
- Host-плагин runtime-барьера vision: скрывает `read_image` из схемы, запрещает
  вызов через `tools.guard`, заменяет image-блоки в `agent/pre-step` на
  OCR-подсказку; allow — конфигом, файлом или маршрутом с маркером; галка
  `visionGuard` в `@stratum/token-tweaks` 0.2.4.
- Тесты: `node --test test/*.test.mjs`.
