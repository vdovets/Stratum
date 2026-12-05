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
- прод: бот 1.6.6 (54 команды), контейнер tgbridge;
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

## Доступ к my.telegram.org: VPN и письмо в поддержку

- **VPN не нужен.** Ошибка «Too many attempts» — ограничение на аккаунт, а не на IP
  (так отвечает my.telegram.org при частых попытках создать приложение). Смена IP
  через VPN обычно не помогает, а иногда добавляет проверок. Действия: подождать
  24 часа и попробовать снова, один раз — из обычного браузера в приватном окне,
  с уже подтверждённым номером.
- Если ограничение держится дольше — письмо в поддержку (английский, с номера
  телефона аккаунта, без секретов). Шаблон:

```
Subject: Cannot create a Telegram app in my.telegram.org ("Too many attempts")

Hello,

I am trying to create a developer application at https://my.telegram.org/apps
for my own account (+<номер в международном формате>) to use the Telegram API
for a personal Telegram bot. The page returns "Too many attempts, please try
again later" for several days.

I am not automating requests and I only need one application for a single
self-hosted bot. Could you lift the restriction or tell me how long I should
wait? My account is active and the phone number is verified.

Thank you.
```

Ответ в поддержку — на `sms@telegram.org` / `support@telegram.org`; **номер
телефона — единственное, что стоит указать**, токены и коды не отправлять.

## Ссылки

- [testing-handoff.md](testing-handoff.md) — где что лежит и следующие шаги.
- [testing-platform.md](testing-platform.md) — слои L1–L5 и статус.
- [tgbridge-test-plan.md](tgbridge-test-plan.md) — сами проверки.
- [l4-manual-checks.md](l4-manual-checks.md) — ручной прогон без Telethon.
- [infra/tgbridge-test/README.md](../infra/tgbridge-test/README.md) — тестовый стек.

## Письмо в поддержку Telegram (готовый текст)

Куда: форма <https://telegram.org/support> (проверена 2026-12-05, отдаёт 200) —
поле «Your email», «Description». Письмо уходит в поддержку Telegram; официально
называемый адрес поддержки — `support@telegram.org`, писать с того же аккаунта,
на который зарегистрирован `@vdovets_test`.

Что писать (копировать целиком):

~~~
Subject: Cannot create a Telegram app (api_id) — "Too many attempts"

Hello,

I am a developer building a personal Telegram bot on my own server. I need an
api_id / api_hash for a client application so that my automation can log in as
my test account.

My test account (phone number is attached to this message) is not tied to any
app yet. On https://my.telegram.org/apps the form "About the app" is filled in
correctly (App title: Stratum_test_bot, Short name: stratumtgbridge, Platform:
Other), but pressing "Create application" always answers:

  Too many attempts. Please try again later.

This has been going on for several days, with different browsers and with the
mobile data connection. I have not created any application before, so I believe
the restriction is not related to me.

Could you please check the limitation on my account and allow creating one
application? I only need it for a single personal bot that talks to my own
server; I do not plan to distribute it.

App title: Stratum_test_bot
Short name: stratumtgbridge
Platform: Other (Linux server, Python/Telethon client)
Purpose: E2E tests of my own Telegram bridge; no bulk messaging, no scraping.

Thank you.

Account: @vdovets_test
~~~

Если форма отвечает ошибкой — письмо на `support@telegram.org` с той же темой и
текстом, приложив скриншот формы. Ответ Telegram — обычно 3–6 рабочих дней.
Пока ключей нет, L4 не блокирует остальное: ручной прогон идёт по
[tgbridge-manual-run.md](tgbridge-manual-run.md).
