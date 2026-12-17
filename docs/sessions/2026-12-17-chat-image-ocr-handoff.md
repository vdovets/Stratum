---
topic: картинки из чата — вложения владельца проходят к модели
branch: fix/chat-image-ocr-1217
worktree: .agents/worktrees/fix-chat-image-ocr-1217
pr: —
status: в работе
date: 2026-12-17
guards: не запускались (правка плагина; ревью — отдельно)
---
# Сессия 2026-12-17 — картинки из чата и runtime-барьер

## Цель и контракт
Цель: если владелец прикрепил картинку в чате, модель должна её получить; готово, когда тест плагина зелёный и PR готов.
Контракт: `read_image` скрыт/запрещён; user-вложения не вырезаются (`allowUserImages`, по умолчанию `true`); `false` — строгий OCR-барьер.
- приёмка: 0 вопросов, до/после.
## Сделано
- `@stratum/vision-guard` 0.1.2: `stripImageBlocks` пропускает `role: 'user'`; хук `agent/pre-step` передаёт `allowUserImages` из конфига.
- `read_image` и image-блоки не из user-сообщений по-прежнему блокируются.
- README/DETAIL/CHANGELOG, `docs/no-ai-first.md`, `docs/dsh-plugins.md`, история и эта карточка.

## Проверки
- `node --test infra/dsh-vision-guard/test/*.test.mjs` → 7/7.
- `check-secrets.sh`, `software-first-check.mjs`, `links-check.mjs` — зелёные.
- Установка/рестарт DSH не выполнялись (нужны «да» и тихое окно).
## Открыто
- PR, ревью, установка в `plugins-live`, рестарт и проверка на живом шаге.
- Синхронизировать глобальный AGENTS/`docs/agents-global.md` после мержа.
- долгов заведено: 2 / в очередь: 2

## Сомнения
- Unit-тесты не заменяют живой шаг; до установки/рестарта работает 0.1.1.

## Публикация
нет

## Дифф
- `infra/dsh-vision-guard/{index.js,package.json,cordis.patch.yml,README.md,DETAIL.md,CHANGELOG.md,test/}`,
  `docs/no-ai-first.md`, `docs/dsh-plugins.md`, `docs/portal/plugins.md`, `docs/history/2026-12-17-chat-image-ocr-handoff.md`, `docs/sessions/2026-12-17-chat-image-ocr-handoff.md`.

Простыми словами: картинка владельца из чата теперь не вырезается барьером — модель её видит; `read_image` и чужие image-блоки по-прежнему под барьером.
