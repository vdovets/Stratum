# Бренд вкладки Plane через NPM

Пиктограмма и заголовок `plane.offlinenet.io` — наши, без изменений внутри контейнера
Plane. Сделано 2026-12-09 по просьбе владельца.

## Почему на прокси, а не внутри Plane

Plane отдаёт статику из Caddy внутри контейнера `plane-web-1`, и имена файлов содержат
хеши сборки:

| Файл в контейнере | Что это |
|---|---|
| `/usr/share/caddy/html/assets/favicon-32x32-cfWXc3P9.png` | 32×32 |
| `/usr/share/caddy/html/assets/favicon-16x16-B_Opgp1K.png` | 16×16 |
| `/usr/share/caddy/html/assets/favicon-DJlV-mcI.ico` | ico |
| `/usr/share/caddy/html/assets/icon-180x180-ArenqHjH.png` | apple-touch 180 |
| `/usr/share/caddy/html/index.html` | здесь `<title>Plane | Simple, …</title>` |

При обновлении образа хеши меняются, монтирование перестало бы совпадать. Подмена на
прокси переживает обновления, а откат — снятие двух полей в NPM.

## Что именно правится

Скрипт `scripts/npm-brand-plane.cjs` (запускается внутри контейнера `npm`) правит
proxy-host `plane.offlinenet.io` (id 17):

- **Advanced** — `proxy_set_header Accept-Encoding "";` и четыре `sub_filter`:
  заголовок → «Стратум · Планер», три `<link rel="icon">` → наш `/favicon.svg`,
  `/favicon-32.png` и `/apple-touch-icon.png`; ссылка 16×16 убирается;
- **Custom locations** — три `location =` с `alias` на `/data/custom/plane/*`
  внутри контейнера `npm`, отдаются с `Cache-Control: public, max-age=3600`.

Файлы знака кладутся в контейнер один раз:

```bash
sudo docker exec npm mkdir -p /data/custom/plane
sudo docker cp infra/pwa/assets/favicon.svg npm:/data/custom/plane/favicon.svg
sudo docker cp infra/pwa/assets/favicon-32.png npm:/data/custom/plane/favicon-32.png
sudo docker cp infra/pwa/assets/apple-touch-icon.png npm:/data/custom/plane/apple-touch-icon.png
sudo docker cp scripts/npm-brand-plane.cjs npm:/tmp/
sudo docker exec npm node /tmp/npm-brand-plane.cjs
```

## Проверка

```bash
curl -s https://plane.offlinenet.io/ | grep -o '<title>[^<]*</title>'
curl -s https://plane.offlinenet.io/ | grep -o '<link rel="icon"[^>]*>' | head -3
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' https://plane.offlinenet.io/favicon.svg
```

Ожидается `Стратум · Планер`, ссылки на `/favicon.svg` и `/favicon-32.png`,
`200 image/svg+xml`.

## Откат

`sudo docker exec npm node /tmp/npm-brand-plane.cjs --revert` — снимает Advanced и
locations, возвращая заводскую подпись Plane. Файлы в `/data/custom/plane` остаются
(безвредны); каталог можно удалить вручную.

## Ограничение

`sub_filter` подменяет текст в HTML-ответе. Если Plane переименует разметку или
заголовок, подмены перестанут совпадать — сайт продолжит работать, вернётся заводская
иконка. Это безопасный отказ: диагностика — сравнить строки в `npm-brand-plane.cjs`
с `curl -s https://plane.offlinenet.io/ | head -40`.
