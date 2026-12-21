# Spiral UI: плагин персонального GenUI-тира

## 0.1.0 — 2026-12-21
- Персональный GenUI-тир (Off/Mini/Standard/Plus/inherit) для выбранной сессии: хранилище `var/spiral/genui-sessions.json`, аудит `var/spiral/genui-sessions.jsonl`, маршруты `GET /api/stratum-genui-session/state` и `POST /api/stratum-genui-session/set` (требует `confirm: true`).
- Хук `system-prompt/assemble` подменяет/убирает секцию `genui:cards` только для сессии с персональным тиром; рендерер `dsh-genui` не меняется. Тексты тиров извлекаются из установленного `dsh-genui` (apply с фиктивным ctx); при недоступности — глобальный тир (Off всегда работает). Наследование от родительской сессии для субагентов.
