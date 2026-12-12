---
topic: Недельный отчёт «Круг» — тема в Telegram и расписание
branch: feat/circle-weekly-1
worktree: .worktrees/circle-weekly
pr: —
status: в работе
date: 2026-12-13
guards: pending
---
# Сессия 2026-12-13 — «следи» стало недельным отчётом
## Цель и контракт
Цель: метрика круга сама приходит в Telegram раз в неделю, без ручного прогона.
Контракт: готово, когда отчёт уходит в тему «Круг» одной командой и расписание ссылается на файл; расчёт метрики не меняем.
## План
1) `--tg` в метрике — done; 2) тема «Круг» и конфиг — done; 3) задание расписания файлом — done; 4) тест и PR — done; 5) расписание — done.
## Сделано
- `scripts/circle-metric.mjs`: `telegramText()` и `--tg` (токен из `/run/secrets/tgbridge.env`, чат и тема — `docs/spiral/notify.json`), `--dry` для просмотра текста.
- Тема Telegram «Круг» создана ботом, thread `10502`, записана в `docs/spiral/notify.json` с оговоркой, как пересоздать.
- `docs/spiral/circle-weekly.md` — задание расписания (протокол §7 п.5: ссылка на файл, не копия текста).
- Расписание: понедельник 09:00 МСК, `new_once`, тема «Круг».
## Проверки
- `node --test scripts/circle-metric.test.mjs` → 8/8 (добавлен тест `telegramText`).
- `node scripts/circle-metric.mjs --tg --dry` → текст сообщения без отправки.
- Живой прогон `--tg` → «отправлено в тему 10502 · message 10503».
- `node scripts/links-check.mjs`, `node scripts/knowledge-map.mjs --check` — чистые.
## Открыто
- Тема «Круг» новая и пустая намеренно: туда идут только недельные сводки.
- Если владелец захочет другой темы — правится `docs/spiral/notify.json`, код не трогаем.
- долгов заведено: 1 в работу (отчёт по расписанию) / 0 в очередь.
## Сомнения
- Тема Telegram — новая сущность в чате; создана по «да» владельца на недельный отчёт, откат — удалить тему и расписание.
- Расписание не дублирует preflight: preflight показывает метрику локально, отчёт — раз в неделю в Telegram.
- приёмка: 4 вопроса, носитель — `inbox/acceptance/2026-12-13-circle-weekly.md`, написаны после кода.
## Публикация
нет
## Дифф
- `scripts/circle-metric.mjs`, `scripts/circle-metric.test.mjs`, `docs/spiral/notify.json`, `docs/spiral/circle-weekly.md`, `docs/backlog.md`, `docs/sessions/active.md`, эта карточка.
Простыми словами: каждую неделю сводка «круг» сама приходит в отдельную тему, и вам не нужно спрашивать, топчемся ли мы.
