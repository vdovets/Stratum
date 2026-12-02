# L4: старт в новой сессии

Готовый промт для продолжения и то, что уже подготовлено. Скопировать текст из
блока ниже в новую сессию DSH — этого достаточно, контекст восстанавливается по
репозиторию.

## Промт

~~~
Продолжаем проект tgbridge (Telegram-мост к живому агенту DSH) в workspace /workspace.

Сначала прочитай: AGENTS.md, projects/tgbridge/CONTEXT.md, docs/testing-handoff.md,
docs/testing-platform.md, docs/tgbridge-test-plan.md, docs/l4-start.md.

Состояние на 2026-12-03:
- прод: бот 1.6.5 (53 команды), тег tgbridge-v1.6.5, контейнер tgbridge;
- тестовый контур: стек tgbridge-test в Portainer, бот @stratum_test_bot,
  группа «Stratum test» (-1005910090603), монитор Kuma «Telegram bot (test)»;
- тесты: 209 в npm run verify, включая L2-полигон всех команд; L5 на портале —
  сервер 19/21, безопасность 11/23; карта бота 14/120;
- main защищён: только PR с зелёным verify. Секреты: /workspace/secrets/testbot.env
  (токен тестового бота, TEST_CHAT_ID, ALLOWED_USERS; TG_API_ID и TG_API_HASH пока
  пусты) и /workspace/secrets/gh-token.

Задача сессии — L4, E2E от лица пользователя:
1. TG_API_ID/TG_API_HASH для @vdovets_test. Владелец получает их на my.telegram.org,
   Telegram сейчас отвечает «Too many attempts». Если ключей ещё нет — не блокируйся:
   сделай всё, что можно без них, и оставь готовый к запуску код.
2. Скрипт на Telethon: вход под @vdovets_test, сценарии из docs/tgbridge-test-plan.md,
   отправка команд тестовому боту @stratum_test_bot в тестовой группе, ожидание
   ответов, сверка с ожидаемыми строками, JSON PASS/FAIL для портала.
3. Прод-бота и боевую группу не трогать; Test/Test2 — рабочие сессии, не перепривязывать.
4. Секреты — только из /workspace/secrets; в чат и git не выводить.
5. Ветка feat/..., PR, деплой только после «да»; в main не пушить.

Готово, когда: 10+ сценариев проходят, результат записан в docs/ и на портале
(«Тесты сервера» / «Тесты безопасности» / карта), обновлён docs/l4-start.md.

Если api_id нет: собери раннер и сценарии с dry-run на фейковом транспорте, проверь
разбор ответов, подготовь requirements, и вернись к владельцу за ключами.
~~~

## Что уже подготовлено

- Тестовый стенд работает: `@stratum_test_bot` в группе «Stratum test», свой
  `state.json`, монитор Kuma Up. Тестовый аккаунт `@vdovets_test` (id `9110540524`)
  допущен в `ALLOWED_USERS` тестового стека.
- Секреты: `/workspace/secrets/testbot.env` (600) — токен, `TEST_CHAT_ID`,
  `ALLOWED_USERS`; поля `TG_API_ID`/`TG_API_HASH` пустые, их надо заполнить.
- План сценариев: `docs/tgbridge-test-plan.md` (120 проверок, блоки T-00, A–N).
  Для L4 в первую очередь годятся A (доступ), B (ход и ответ), C (очередь),
  F (вложения), G (голос), L (прочее) — по одной-две проверки на блок.
- Портал: страницы «Тесты сервера» и «Тесты безопасности» собираются из
  `docs/server-test-plan.md` / `docs/security-test-plan.md` и JSON-статусов.
- Ручной чек-лист без Telethon: `docs/l4-manual-checks.md` — то, что владелец может
  прогнать сам из `@vdovets_test` уже сейчас.

## Что нужно от владельца

1. `api_id`/`api_hash` с my.telegram.org для `@vdovets_test` — как только Telegram
   перестанет отвечать «Too many attempts».
2. Подтверждение на отправку сообщений тестовому боту (это будет делать скрипт).
3. «Да» на деплой любых изменений, если они появятся.

## Как не сломать прод

- Работать только с тестовым ботом и тестовой группой; `ALLOWED_CHATS` тестового
  стека — только `-1005910090603`.
- Темп умеренный (Telegram ограничивает частые запросы), паузы между командами,
  никаких массовых рассылок.
- Результаты — JSON в `docs/portal/*` по образцу существующих статусов.

## Ссылки

- [testing-handoff.md](testing-handoff.md) — где что лежит и следующие шаги.
- [testing-platform.md](testing-platform.md) — слои L1–L5 и статус.
- [tgbridge-test-plan.md](tgbridge-test-plan.md) — сами проверки.
- [l4-manual-checks.md](l4-manual-checks.md) — ручной прогон без Telethon.
- [infra/tgbridge-test/README.md](../infra/tgbridge-test/README.md) — тестовый стек.
