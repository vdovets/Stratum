# Клиенты для Open WebUI: что ещё есть и что выбрать

Обновлено: 2026-12-12. Статус: **исследование, ничего не устанавливаем**. Связано:
[open-mobileui.md](open-mobileui.md) (оценка приложения, с которого начали),
[iphone-in-contour.md](iphone-in-contour.md), [pwa-ios.md](pwa-ios.md),
[backlog.md](backlog.md).

## Коротко

Приложений к Open WebUI больше, чем одно. Я нашёл четыре разумных варианта плюс
официальный путь через PWA. **Лучший для нас — Conduit**: он закрывает ровно те три
претензии, что были к Open MobileUI (ключ в Keychain, никакой чужой инфраструктуры в
пути данных, плюс встроенный Tailscale), и умеет подключаться **напрямую к
OpenAI-совместимому API** — то есть к DeepSeek — даже без сервера Open WebUI.

## Сравнение

| Клиент | Платформы | Лицензия | Сообщество | Чем хорош | Чем платим |
|---|---|---|---|---|---|
| **PWA** ([официально](https://docs.openwebui.com/getting-started/open-webui-as-app)) | любой браузер, iPhone/Android/десктоп | — | — | Ноль установки, всегда свежая версия сервера, ничего не хранит лишнего | Нет нативных пушей, офлайна и виджетов; вкладка «как приложение» |
| **Conduit** ([cogwheel0/conduit](https://github.com/cogwheel0/conduit)) | iOS, Android, **macOS/Windows/Linux** | GPL-3.0 | 2606★, 301 форк, живой (коммит 12.12.2026) | Ключи в **Keychain/Keystore**; **встроенный Tailscale** (своя приватная сеть без открытых портов); подключается к Open WebUI, **LibreChat, OpenAI-совместимым API, Ollama** и Hermes; виджеты, CallKit-звонки, Mermaid/Chart.js, заметки, каналы; пуш — **опционально, E2E, релей открыт и self-hostable**; ни одного SDK аналитики | Пуш идёт через релей автора (по умолчанию выключен); Flutter — крупная сборка |
| **Open Relay** ([Ichigo3766/Open-Relay](https://github.com/Ichigo3766/Open-Relay)) | iPhone, **iPad**, Watch | GPL-3.0 | 331★, 49 форков, последний push 12.10.2026 | 100% SwiftUI; **офлайн-озвучка и распознавание речи на устройстве** (MLX, ~250 МБ); iPad как первый класс; папки, каналы, базы знаний `#`, память, автоматизации, `openui://` для Shortcuts | **Интеграция с терминалом** (ИИ с доступом к командам — отдельный риск); 2 месяца без коммитов; сборка только из Xcode |
| **Open MobileUI** ([RonasIT/open-webui-react-native](https://github.com/RonasIT/open-webui-react-native)) | iPhone, Android | GPL-3.0 | 52★ | Простой, лёгкий, русский из коробки | Токен с зашитым ключом, OTA-обновления, `ai.ronas.cloud` как резерв (см. [open-mobileui.md](open-mobileui.md)) |
| **Open WebUI Desktop** ([open-webui/desktop](https://github.com/open-webui/desktop)) | macOS, Windows, Linux | AGPL-3.0 | 3362★ | Официальный десктоп-клиент | Не мобильный; AGPL строже |

## Почему Conduit мне нравится больше

Три пункта — это ровно те P2, что были у Open MobileUI, и они закрыты:

1. **Хранение.** `flutter_secure_storage` — Keychain на iOS, Keystore на Android
   (`lib/platform/flutter_secure_key_value_store.dart`, ключи Tailscale — там же).
   Никакого статического ключа «mobile» в коде.
2. **Инфраструктура автора вне пути данных.** В приложении нет ни Sentry, ни
   аналитики: в `pubspec.yaml` их просто нет, а в коде — только примеры хостов из
   тестов. Пуш — единственное, что идёт через чужой сервер, и он **выключен, пока вы
   его не включите**, шифруется на вашем сервере ключом, который не покидает телефон,
   а релей лежит в `relay/` и поднимается у себя
   ([threat model](https://github.com/cogwheel0/conduit/blob/main/docs/push/THREAT_MODEL.md)).
3. **Tailscale внутри.** Приватная сеть без открытых портов — для нашего контура это
   лучше, чем выставлять сервер в интернет; телеметрия Tailscale в сборке отключена.

Плюс два бонуса, которых нет у остальных: **десктопная версия** (один клиент на
телефон и ноутбук) и **прямое подключение к OpenAI-совместимому API**. Второе важно:
нам не обязательно сначала ставить сервер Open WebUI — Conduit можно навести на
DeepSeek и получить «модель в кармане» сегодня, а сервер добавить потом.

## Где Conduit слабее

- Пуш через релей автора (хоть и E2E) — если не нужен, просто не включаем; на Android
  есть UnifiedPush и свой серверный плагин `openwebui_conduit_push.py`.
- Нет нативной офлайн-озвучки, как у Open Relay: голос — через сервер.
- 95 открытых issues — цена популярности; читать перед установкой.

## Open Relay: когда он лучше

Если нужен именно **iPad** и работа в самолёте: офлайн TTS/STT на устройстве, нативные
жесты, Watch. Но интеграция с терминалом — это ИИ с доступом к файлам и командам, а
проект молчит два месяца; ставить — только с ясным пониманием, к какому серверу он
подключён.

## Что я бы сделал

1. **Сейчас:** Conduit из App Store, подключить напрямую к OpenAI-совместимому API
   (DeepSeek) — проверить сценарий «модель в кармане» без сервера и без новых стеков.
2. **Когда появится сервер Open WebUI** — то же приложение переключить на него, пуш
   оставить выключенным, Tailscale включить, если сервер не хочется выставлять наружу.
3. **Open MobileUI** держать как запасной: он проще всех, но с оговорками из
   [open-mobileui.md](open-mobileui.md).

## Как проверить самому

```bash
git clone --depth 1 https://github.com/cogwheel0/conduit /tmp/conduit
grep -n "secure_storage\|hive_ce\|drift" /tmp/conduit/pubspec.yaml      # Keychain/Keystore, локальная БД
grep -rn "sentry\|posthog\|firebase_analytics" /tmp/conduit/lib           # пусто
sed -n '1,40p' /tmp/conduit/docs/push/THREAT_MODEL.md                    # что видит релей

git clone --depth 1 https://github.com/Ichigo3766/Open-Relay /tmp/openrelay
grep -rn "Terminal" /tmp/openrelay/README.md | head                       # доступ ИИ к командам
```

Ожидаемо: в Conduit нет телеметрии и есть `flutter_secure_storage`; у Open Relay
терминал — заявленная функция, а не случайность.

## Чего не проверяли

Магазинные сборки не разбирали (исходники и бинарь могут расходиться), трафик с
телефона не снимали, релей Conduit не поднимали. Оценка — по коду и документации.

Объект в контуре не появился: строка в реестр — только за документ, `DC-78`.
