# @stratum/vision-guard

## 0.1.0 — 2026-12-17
- Host-плагин runtime-барьера vision: скрывает `read_image` из схемы, запрещает
  вызов через `tools.guard`, заменяет image-блоки в `agent/pre-step` на
  OCR-подсказку; allow — конфигом, файлом или маршрутом с маркером; галка
  `visionGuard` в `@stratum/token-tweaks` 0.2.4.
- Тесты: `node --test test/*.test.mjs`.
