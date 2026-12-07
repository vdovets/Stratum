# `@stratum/pwa-brand` — иконка и имя «Стратум» для PWA

Плагин DSH, который делает из веб-интерфейса агента приложение «Стратум»: своё имя
на домашнем экране, своя иконка (планета в космосе), свой `theme_color` вместо
штатного «DeepSeek Harness / DSH».

## Что подменяется

| Путь | Штатно в DSH | С плагином |
|---|---|---|
| `/manifest.webmanifest` | `name: DeepSeek Harness`, `short_name: DSH`, белые цвета | `name`/`short_name` «Стратум», `theme_color: #0d1631`, `background_color: #0b1226` |
| `/apple-touch-icon.png` | логотип DSH, 180×180 | планета, 180×180, непрозрачный фон |
| `/icon-192.png`, `/icon-512.png` | логотип DSH | планета в скруглённом квадрате, `purpose: any` |
| `/icon-maskable-512.png` | логотип DSH | планета на фоне во весь квадрат, рисунок в безопасной зоне 80 %, `purpose: maskable` |
| `/icon-monochrome-512.png` | — | силуэт для themed icons Android 13+ (`purpose: monochrome`), обычная иконка не меняется |
| `/apple-splash-<w>-<h>.png` + `apple-touch-startup-image` | белый экран при запуске | 10 тёмных экранов под размеры iPhone, фон `#0b1226` совпадает с манифестом |
| `/favicon.ico`, `/favicon.svg` | `favicon.svg`/`favicon-dark.svg` DSH | наш знак: планета с кольцом, одна на светлую и тёмную тему |
| `<meta name="apple-mobile-web-app-title">` в index.html | `DSH` | `Стратум` |
| `<link rel="icon">` в index.html | две ссылки DSH (light/dark) | две наши: `/favicon.svg` и `/favicon.ico` |
| `<link rel="apple-touch-startup-image">` в index.html | нет | 10 ссылок с media по размерам и dpr |

DSH не патчится: плагин регистрирует **точные маршруты** в `webServer` (они сильнее
fallback-места, которое отдаёт `dist/`), а метку и иконки правит на отрисовке index.html
через `tapIndex`. При обновлении DSH всё остаётся на месте; если DSH переименует
иконки в манифесте — плагин продолжит отдавать свои по старым путям, а тест
`test/brand.test.mjs` покажет расхождение манифеста и маршрутов.

## Установка

```sh
# штатный установщик DSH, из профиля web
plugin_manager install_bundle /workspace/infra/dsh-pwa
```

Проверка после установки (без cookie — ассеты публичные):

```sh
curl -s https://agents.offlinenet.io/manifest.webmanifest | head -3
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://agents.offlinenet.io/icon-192.png
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://agents.offlinenet.io/apple-touch-icon.png
curl -s https://agents.offlinenet.io/ | grep -o 'apple-mobile-web-app-title" content="[^"]*"'
```

Ожидается «Стратум» в манифесте и в метке, `200 image/png` у иконок.
Подробности проверки на iPhone — `docs/pwa-ios.md` в корне репозитория.

## Откат

```sh
plugin_manager remove_bundle @stratum/pwa-brand
```

Иконка и имя возвращаются к штатным DSH на следующем открытии приложения.
Уже добавленную на домашний экран иконку iOS не меняет — её надо удалить и добавить заново.

## Ассеты

`assets/` — сгенерированные файлы, руками не правятся:

```sh
bash scripts/build-brand-icons.sh
```
Исходники — `infra/pwa/stratum-icon.svg` (полный) и `infra/pwa/stratum-mark.svg`
(упрощённый знак для 16–32 px). Скрипт перезаписывает манифест, PNG и favicon.

## Чего плагин не делает

- Не трогает `<title>` страницы: заголовок вкладки DSH ставит сам при загрузке
  (`<название сессии> — DeepSeek Harness`). Если понадобится «Стратум» и в заголовке —
  это отдельное решение, а не побочный эффект иконки.
- Не добавляет service worker: push-уведомлений на iOS по-прежнему нет
  (см. `docs/pwa-ios.md`).
- Не знает секретов, не ходит в сеть, не пишет на диск.

## Тесты

```sh
cd infra/dsh-pwa && npm test
```

Десять проверок: подмена и вставка метки, замена иконок вкладки, экраны запуска,
состав манифеста (включая monochrome), размеры PNG из IHDR, типы favicon,
маршруты и ответы `200 / HEAD / 304`, падение на битом каталоге ассетов.
