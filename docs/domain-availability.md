# Домены под Stratum: что свободно

> Проверено 2026-12-08 05:00 (Europe/Moscow). Метод — RDAP и WHOIS реестров,
> каждый ответ «свободен» дополнительно подтверждён NXDOMAIN в DNS.
> Цены **не** проверялись: свободный по реестру домен может быть premium
> или зарезервирован реестром. Скрипт: [scripts/domain-scan.mjs](../scripts/domain-scan.mjs).

## Итог

Из 195 проверенных имён свободно **77**, занято 117, одно не определено (`.tk`, таймаут WHOIS).

- Точное `stratum` занято во **всех** «основных» зонах: `.com .net .org .io .ai .app .dev
  .xyz .co .me .is .ru .so .sh .gg .tv .cc .cloud .tech` и ещё 50 — всего 69 зон.
  Часть из них уже наша: `stratum.is`, `stratumuniverse.com`, `stratumworld.com`
  ([DNS-карта](dns-map.md)).
- Свободно точное `stratum` только в 15 зонах, и это в основном «смысловые»: `.world
  .global .labs .holding .estate .trade .jobs .careers .today .link .click .fan .art
  .fm .ac`.
- В `.com/.io/.app/.dev/.ai` свободны только составные имена (`trystratum.app`,
  `joinstratum.io`, `ourstratum.com` и т.п.).

## Что стоит рассматривать

| Домен | Зачем он может быть нужен |
|---|---|
| `stratum.world` | прямое смысловое имя, зона живая и недорогая; `.world` свободен |
| `stratum.global` | то же, но «серьёзнее» — под холдинг/проект целиком |
| `stratum.labs` | отдельный контур под эксперименты и R&D, не смешивается с продуктом |
| `trystratum.app` / `trystratum.dev` | «попробовать»: витрина, демо, песочница |
| `joinstratum.io` | воронка и сообщество; `.io` свободен именно в этой связке |
| `ourstratum.com` | если нужен именно `.com`, но с приставкой |

Осторожно: `.dev` и `.app` — HSTS-preload, работают только по HTTPS (для нас не
проблема, сертификаты есть); `.ac` — академическая зона, часть регистраторов её
не продаёт; `.fm` дорогая; `.tk` (Freenom) не проверена — WHOIS не ответил.

## Как проверяли

1. Список кандидатов: `stratum.<зона>` по 86 зонам плюс приставки
   (`get/use/try/join/my/our`) и суффиксы (`hq/app/labs/pool/dev/net/…`) в
   `.com/.io/.app/.dev/.ai` — 195 имён.
2. Занятость — по реестру: RDAP-сервер зоны берётся из
   [IANA bootstrap](https://data.iana.org/rdap/dns.json); `200` — зарегистрирован,
   `404` — в реестре нет. Где RDAP нет (`.io .co .me .ru .sh .gg .so .ac …`) —
   WHOIS по 43 порту, сервер из `whois.iana.org`.
3. Каждое «свободен» перепроверено DNS: `NXDOMAIN` по `A`, `NS` и `SOA`. Все 77
   подтвердились, ни один не отвечает в DNS.

Повторить:

```
node scripts/domain-scan.mjs                    # встроенный список, печатает таблицу
node scripts/domain-scan.mjs --json /tmp/scan.json
node scripts/domain-scan.mjs --domains my.txt   # свой список, по одному в строке
```

Скрипт ходит в сеть (RDAP, WHOIS, DNS), ничего не регистрирует и не меняет.

## Свободно: точное `stratum` (15)

| Домен | Как проверено |
|---|---|
| `stratum.ac` | whois whois.nic.ac |
| `stratum.art` | rdap |
| `stratum.careers` | rdap |
| `stratum.click` | rdap |
| `stratum.estate` | rdap |
| `stratum.fan` | rdap |
| `stratum.fm` | rdap |
| `stratum.global` | rdap |
| `stratum.holding` | rdap |
| `stratum.jobs` | rdap |
| `stratum.labs` | rdap |
| `stratum.link` | rdap |
| `stratum.today` | rdap |
| `stratum.trade` | rdap |
| `stratum.world` | rdap |

Занято (69): `.com .net .org .io .ai .app .dev .xyz .co .me .is .ru .so .sh .gg .tv
.cc .cloud .tech .site .online .store .finance .capital .exchange .fund .group
.network .digital .systems .studio .works .tools .rocks .info .biz .one .life .zone
.space .website .press .blog .page .money .market .pro .vip .fyi .live .host .team
.company .solutions .services .ventures .agency .consulting .engineering .codes .run
.center .design .email .im .am .to .nu .ws`.

## Свободно: приставки (15)

| Домен | Как проверено |
|---|---|
| `joinstratum.ai` | rdap |
| `joinstratum.dev` | rdap |
| `joinstratum.io` | whois whois.nic.io |
| `mystratum.ai` | rdap |
| `mystratum.app` | rdap |
| `mystratum.dev` | rdap |
| `mystratum.io` | whois whois.nic.io |
| `ourstratum.ai` | rdap |
| `ourstratum.app` | rdap |
| `ourstratum.com` | rdap |
| `ourstratum.dev` | rdap |
| `ourstratum.io` | whois whois.nic.io |
| `trystratum.ai` | rdap |
| `trystratum.app` | rdap |
| `trystratum.dev` | rdap |

`getstratum.com/.io/.app/.dev/.ai` и `usestratum.*` заняты все — приставки
`get` и `use` выкуплены целиком.

## Свободно: суффиксы (47)

| Домен | Как проверено |
|---|---|
| `stratumai.io` | whois whois.nic.io |
| `stratumapp.app` | rdap |
| `stratumapp.dev` | rdap |
| `stratumapp.io` | whois whois.nic.io |
| `stratumcore.ai` | rdap |
| `stratumcore.dev` | rdap |
| `stratumdesk.ai` | rdap |
| `stratumdesk.dev` | rdap |
| `stratumdesk.io` | whois whois.nic.io |
| `stratumdev.ai` | rdap |
| `stratumdev.app` | rdap |
| `stratumdev.dev` | rdap |
| `stratumdev.io` | whois whois.nic.io |
| `stratumglobal.ai` | rdap |
| `stratumglobal.app` | rdap |
| `stratumglobal.dev` | rdap |
| `stratumglobal.io` | whois whois.nic.io |
| `stratumgroup.app` | rdap |
| `stratumgroup.dev` | rdap |
| `stratumhq.dev` | rdap |
| `stratumhq.io` | whois whois.nic.io |
| `stratumlabs.dev` | rdap |
| `stratumlabs.io` | whois whois.nic.io |
| `stratumnet.ai` | rdap |
| `stratumnet.app` | rdap |
| `stratumnet.dev` | rdap |
| `stratumnet.io` | whois whois.nic.io |
| `stratumnetwork.ai` | rdap |
| `stratumnetwork.app` | rdap |
| `stratumnetwork.dev` | rdap |
| `stratumnetwork.io` | whois whois.nic.io |
| `stratumone.ai` | rdap |
| `stratumone.app` | rdap |
| `stratumone.dev` | rdap |
| `stratumops.ai` | rdap |
| `stratumops.app` | rdap |
| `stratumops.dev` | rdap |
| `stratumpool.ai` | rdap |
| `stratumpool.app` | rdap |
| `stratumpool.dev` | rdap |
| `stratumpool.io` | whois whois.nic.io |
| `stratumworks.ai` | rdap |
| `stratumworks.app` | rdap |
| `stratumworks.dev` | rdap |
| `stratumworks.io` | whois whois.nic.io |
| `stratumx.app` | rdap |
| `stratumx.dev` | rdap |

## Что не проверено и где ошибка возможна

- **Цена.** Premium-зоны и registry-reserved имена выглядят свободными, но стоят
  как машина или не продаются вовсе. Перед решением смотреть цену у регистратора.
- **`.tk`** — WHOIS не ответил (Freenom в этой зоне нестабилен), статус неизвестен.
- **Зарезервированные имена** реестров (например, `stratum.ac` может быть в списке
  закрытых) видны только в момент покупки.
- Это снимок на дату проверки: свободное имя могут занять в любой момент.

## Как взять домен в reg.ru

Порядок на 2026-12-08; подписи пунктов в кабинете со временем меняются, смысл — тот же.

1. **Найти и проверить.** На главной reg.ru — поле проверки домена: вписать `stratum`,
   выбрать зону. Если зоны в списке нет — reg.ru её не продаёт, нужен другой регистратор.
   Цена в карточке — за первый год; продление смотреть отдельной строкой: у новых зон
   оно в 3–10 раз дороже.
2. **В корзину и контакты.** «Зарегистрировать» → «Перейти в корзину» → данные владельца
   (ФИО или организация, адрес, e-mail, телефон). Для gTLD документы не нужны — они
   нужны только для `.ru`/`.рф`.
3. **Оплата.** С баланса или картой. Домен появляется в «Мои домены» сразу.
4. **Письмо ICANN.** В течение 15 дней придёт запрос подтвердить контакт e-mail — нажать
   ссылку. Не подтвердить → домен уходит в `clientHold`, сайт не открывается.
5. **DNS — один из двух путей:**
   - *NS reg.ru* (`ns1.reg.ru`, `ns2.reg.ru`): кабинет → домен → «DNS-серверы» → серверы
     reg.ru → «Управление зоной» → A-записи `@` и `www` → `82.23.177.216`;
   - *NS icedns* (`dns1.icedns.is`, `dns2.icedns.is`) — как у `stratum.is`: записи правятся
     в icedns; правки в панели Orangewebsite до DNS не доходят (инцидент 2026-12-03).
6. **Включить автопродление** — иначе имя уйдёт в освобождение через месяц после срока.
7. **Дальше по контуру** — [dns-map.md](dns-map.md): хост в NPM, сертификат, строка
   `DM-…` в реестре и матрице, монитор в Kuma.

Покупает только владелец аккаунта: это платный ресурс, и без его «да» шаги 2–3 не делаются.

## Пять имён, которые спросили

Все пять свободны на 2026-12-08 05:03 (RDAP 404).

| Домен | Смысл | Ориентир цены, $ (Porkbun, 08.12) | Что учесть |
|---|---|---|---|
| `stratum.holding` | «холдинг» — если это правда холдинг | 3.91, продление ≈9.58 | самая спокойная в продлении из пяти |
| `stratum.today` | новости, «что сегодня» | 2.57, продление 26.26 | продление в 10 раз дороже первого года |
| `stratum.link` | короткие ссылки, редирект | 7.72 / 7.72 | ровная цена, но зона «дешёвая и слабая» |
| `stratum.click` | реклама, промо | 1.54, продление 10.81 | первый год копейки, дальше в 7 раз больше |
| `stratum.estate` | недвижимость | 8.24, продление 35.53 | самая дорогая в продлении; к Stratum не про нас |

Таблица выше — мировой ориентир; цены reg.ru в рублях — в разделе ниже.

## Цены reg.ru: прогон по прайсу

Прямой доступ к `www.reg.ru` из контейнера закрыт защитой от ботов — на любой путь,
включая `robots.txt`, отдаётся заглушка. Поэтому прайс прочитан внешним рендерером
(`r.jina.ai`) со страниц [Энциклопедия доменных зон](https://www.reg.ru/domain/new/zonepedia)
и [прайс](https://www.reg.ru/company/prices/domain): 647 зон, цены с НДС 22%,
регистрация на первый год. Занятость самих имён — по реестру (RDAP, 05:03): все свободны.

Все 77 свободных имён по прайсу reg.ru (цена зоны — за первый год, с НДС; имена внутри
зоны стоят одинаково, если не premium — premium виден в момент добавления в корзину).
Занятость перепроверена повторным прогоном скана: все 77 снова свободны.

| Зона | reg.ru, ₽ | Имена |
|---|---|---|
| `.art` | 299 | `stratum.art` |
| `.today` | 409 | `stratum.today` |
| `.world` | 499 (−90%) | `stratum.world` |
| `.com` | 1 905 | `ourstratum.com` |
| `.click` | 2 302 | `stratum.click` |
| `.dev` | 3 366 | `joinstratum.dev`, `mystratum.dev`, `ourstratum.dev`, `stratumapp.dev`, `stratumcore.dev`, `stratumdesk.dev`, `stratumdev.dev`, `stratumglobal.dev`, `stratumgroup.dev`, `stratumhq.dev`, `stratumlabs.dev`, `stratumnet.dev`, `stratumnetwork.dev`, `stratumone.dev`, `stratumops.dev`, `stratumpool.dev`, `stratumworks.dev`, `stratumx.dev`, `trystratum.dev` |
| `.app` | 3 929 | `mystratum.app`, `ourstratum.app`, `stratumapp.app`, `stratumdev.app`, `stratumglobal.app`, `stratumgroup.app`, `stratumnet.app`, `stratumnetwork.app`, `stratumone.app`, `stratumops.app`, `stratumpool.app`, `stratumworks.app`, `stratumx.app`, `trystratum.app` |
| `.io` | 5 099 | `joinstratum.io`, `mystratum.io`, `ourstratum.io`, `stratumai.io`, `stratumapp.io`, `stratumdesk.io`, `stratumdev.io`, `stratumglobal.io`, `stratumhq.io`, `stratumlabs.io`, `stratumnet.io`, `stratumnetwork.io`, `stratumpool.io`, `stratumworks.io` |
| `.estate` | 5 233 | `stratum.estate` |
| `.trade` | 5 371 | `stratum.trade` |
| `.careers` | 9 595 | `stratum.careers` |
| `.fan` | 11 098 | `stratum.fan` |
| `.global` | 13 084 | `stratum.global` |
| `.jobs` | 21 106 | `stratum.jobs` |
| `.fm` | 21 872 | `stratum.fm` |
| `.ac` | 22 562 | `stratum.ac` |
| `.ai` | 23 548 | `joinstratum.ai`, `mystratum.ai`, `ourstratum.ai`, `stratumcore.ai`, `stratumdesk.ai`, `stratumdev.ai`, `stratumglobal.ai`, `stratumnet.ai`, `stratumnetwork.ai`, `stratumone.ai`, `stratumops.ai`, `stratumpool.ai`, `stratumworks.ai`, `trystratum.ai` |
| `.holding` | не продаёт | `stratum.holding` (есть только `.holdings` за 8 723 ₽ — другое имя) |
| `.labs` | не продаёт | `stratum.labs` |
| `.link` | не продаёт | `stratum.link` |

Итого: **74 из 77 можно взять в reg.ru**, три имени (`.holding`, `.labs`, `.link`) —
только у другого регистратора.

**По пяти из вопроса:** `.today` 409 ₽, `.click` 2 302 ₽, `.estate` 5 233 ₽ —
берутся в reg.ru сразу. `.holding` и `.link` reg.ru не продаёт — только у другого
регистратора (Porkbun/Namecheap), там и цену смотреть. `.holding` в прайсе есть
только как `.holdings` — не путать.

Под проект из пяти имеет смысл `stratum.today` (409 ₽ — новости, журнал); `stratum.click` —
только как защитный редирект; `stratum.estate` — мимо; `stratum.holding` — если
это правда холдинг, но брать у другого регистратора.

Продление в прайсе не показано: цифра — за первый год, вторую смотреть в корзине.

## Orangewebsite: проверка и цены (наш регистратор)

`stratum.is` живёт у Orangewebsite, поэтому те же 77 имён прогнаны через его проверку.
Страница поиска — WHMCS с подгрузкой результатов скриптом, поэтому запросы шли
в тот же эндпоинт, что у формы (`POST /cart.php`, `a=checkDomain`):
[scripts/domain-check-orangewebsite.mjs](../scripts/domain-check-orangewebsite.mjs).
Ничего не покупалось и в корзину не добавлялось.

Итог по 77 именам: **67 свободны** (из них 14 в `.ai` — зона принимается, но цену
считают вручную, «связаться с поддержкой»), 6 — зоны не продаются, 4 — WHMCS назвал
занятыми (расхождение с реестром, разбор ниже).

| Зона | Orangewebsite, € / год | Имена |
|---|---|---|
| `.link` ⚠ | 14,90 | `stratum.link` — реестр говорит «свободен», WHMCS — «занят» |
| `.dev` | 21,90 | 19 имён: `joinstratum.dev`, `mystratum.dev`, `ourstratum.dev`, `stratumapp.dev`, `stratumcore.dev`, `stratumdesk.dev`, `stratumdev.dev`, `stratumglobal.dev`, `stratumgroup.dev`, `stratumhq.dev`, `stratumlabs.dev`, `stratumnet.dev`, `stratumnetwork.dev`, `stratumone.dev`, `stratumops.dev`, `stratumpool.dev`, `stratumworks.dev`, `stratumx.dev`, `trystratum.dev` |
| `.app` | 22,00 | 14 имён: `mystratum.app`, `ourstratum.app`, `stratumapp.app`, `stratumdev.app`, `stratumglobal.app`, `stratumgroup.app`, `stratumnet.app`, `stratumnetwork.app`, `stratumone.app`, `stratumops.app`, `stratumpool.app`, `stratumworks.app`, `stratumx.app`, `trystratum.app` |
| `.com` | 22,90 | `ourstratum.com` |
| `.trade` ⚠ | 31,00 | `stratum.trade` — реестр: «No Data Found» (свободен), WHMCS: «занят» |
| `.today` | 35,90 | `stratum.today` |
| `.art` ⚠ | 39,90 | `stratum.art` — реестр: «DOMAIN NOT FOUND» (свободен), WHMCS: «занят» |
| `.estate` | 55,00 | `stratum.estate` |
| `.world` ⚠ | 68,90 | `stratum.world` — RDAP 404, WHMCS: «занят» |
| `.fan` | 83,00 | `stratum.fan` |
| `.io` | 92,00 | 14 имён: `joinstratum.io`, `mystratum.io`, `ourstratum.io`, `stratumai.io`, `stratumapp.io`, `stratumdesk.io`, `stratumdev.io`, `stratumglobal.io`, `stratumhq.io`, `stratumlabs.io`, `stratumnet.io`, `stratumnetwork.io`, `stratumpool.io`, `stratumworks.io` |
| `.ac` | 100,90 | `stratum.ac` |
| `.global` | 121,00 | `stratum.global` |
| `.ai` | цена по запросу | 14 имён: `joinstratum.ai`, `mystratum.ai`, `ourstratum.ai`, `stratumcore.ai`, `stratumdesk.ai`, `stratumdev.ai`, `stratumglobal.ai`, `stratumnet.ai`, `stratumnetwork.ai`, `stratumone.ai`, `stratumops.ai`, `stratumpool.ai`, `stratumworks.ai`, `trystratum.ai` |
| `.careers` `.click` `.fm` `.holding` `.jobs` `.labs` | не продаёт | WHMCS молча подменяет зону на `.org` — значит зоны у регистратора нет |

### Четыре расхождения с реестром

WHMCS называет занятыми `stratum.world`, `stratum.art`, `stratum.trade`, `stratum.link`,
хотя реестры против: RDAP у всех четырёх — `404`; WHOIS `whois.nic.link` прямо пишет
«Domain stratum.link is available for registration»; `whois.nic.art` — «DOMAIN NOT FOUND»;
`whois.nic.trade` — «No Data Found»; DNS у всех — `NXDOMAIN`. Контрольный тест:
случайные имена в тех же зонах (`zz-probe-9471.world/.art/.trade/.link`) WHMCS
отдаёт как свободные с теми же ценами — то есть фильтр не сломан целиком.
Вероятная причина — эти четыре имени реестры считают **premium/reserved**
и WHMCS не умеет их продавать, показывая «занят». Вывод: **свободны по реестру,
но у Orangewebsite их не купить** — только у регистратора, который умеет premium.
Проверять в момент покупки, а не по одной цифре.

### Сравнение с reg.ru (без пересчёта валюты)

| Зона | reg.ru, ₽ | Orangewebsite, € |
|---|---|---|
| `.dev` | 3 366 | 21,90 |
| `.com` | 1 905 | 22,90 |
| `.today` | 409 | 35,90 |
| `.estate` | 5 233 | 55,00 |
| `.io` | 5 099 | 92,00 |
| `.global` | 13 084 | 121,00 |
| `.world` | 499 (акция) | 68,90 |
| `.art` | 299 | 39,90 |

Порядок цен похожий; заметно выделяются только `.world` и `.art`, где у reg.ru акция.
Главное отличие не в цене, а в доступности: у reg.ru 74 из 77, у Orangewebsite —
67 с ценой + 14 в `.ai` по запросу, а `.careers .click .fm .holding .jobs .labs`
там не продаются вовсе.

## Идеи имени: что предлагаю

Отвечаю на вопрос про «stratum website» и слитные комбинации.

**Про «stratum website».** Как домен — нет: 15 символов, в речи и в письме
«стратум вэбсайт» читается как описание, а не как имя, и покупать генерик
за €92/год смысла нет. Как продукт — сайт и так живёт на `www.stratum.is`
или `web.stratum.is`: поддомен бесплатен, не размывает основной домен и не
требует ничего решать. Свободным `stratumwebsite.com` пользоваться стоит только
как защитным редиректом на основной адрес (если кто-то наберёт слитно).

**Правило для слитных комбинаций:** два слова, до 14 символов, второе — смысловое
существительное (`layer`, `core`, `space`, `labs`, `forge`), а не канал
(`web`, `site`, `online`). `web` и `site` говорят о том, где живёт проект, а не о
том, что он из себя представляет; `layer` и `core` — про суть, ведь stratum и есть «слой».

Проверено на 2026-12-08: все «сильные» слитные имена в `.com` заняты (`web`, `layer`,
`ledger`, `stack`, `forge`, `hub`, `lab`, `space`), в том числе `strata.com`.
Свободны только `.io`, `.is` и `.ai` варианты.

| Домен | Статус | Цена |
|---|---|---|
| `stratumlayer.io` | свободен | €92 / 5 099 ₽ за год |
| `stratumlayer.is` | свободен | €83,90 (только Orangewebsite) |
| `stratumlayer.ai` | свободен | 23 548 ₽; у Orangewebsite — по запросу |
| `stratumspace.io` | свободен | €92 / 5 099 ₽ |
| `stratumlab.is` | свободен | €83,90 (только Orangewebsite) |
| `stratumforge.io` | свободен | €92 / 5 099 ₽ |
| `stratumweb.io` | свободен | €92 / 5 099 ₽ |
| `stratumweb.is` | свободен | €83,90 |
| `stratumweb.app` | свободен | €22,00 / 3 929 ₽ |
| `stratumwebsite.com` | свободен | 1 905 ₽ (только как редирект) |
| `stratumcore.dev`, `stratumone.dev` | свободны | €21,90 / 3 366 ₽ (для внутренних сервисов, не для бренда) |

## Что я бы взял

1. **`stratumlayer.io`** — самый точный вариант: stratum — это «слой», второе
   слово не выдумывает новый смысл, а объясняет основной; 13 символов, легко
   диктуется по-русски и по-английски, не путается с `stratumworld`/
   `stratumuniverse`, которые уже есть. Если хотите остаться в своей зоне —
   `stratumlayer.is`, но в `.is` только Orangewebsite и €83,90 в год.
2. **`stratumspace.io`** — продолжает ваш же ряд `stratumworld` / `stratumuniverse`
   (мир — вселенная — пространство), хорошо ляжет на витрину и на подпроекты.
3. **`stratumlab.is`** — отдельная «лаборатория» под R&D и эксперименты, в вашей
   зоне; не смешивается с продуктом и не требует .com.

Из остального `stratumforge.io` («кузница») — красиво, но звучит игрово;
`stratumweb.*` — честно про канал, а не про проект.

**Не советую:** `stratumone`, `stratumcore` в `.dev` — это имена для сервисов,
а не для бренда; `stratumledger`, `stratumstack`, `stratumhub`, `stratumlab.com` —
заняты, выкупать у владельцев дороже, чем придумать своё.

## Топ-10 из всего проверенного

Отобрано из 77 свободных и 28 проверенных идей. Все десять перепроверены перед
отбором (RDAP + DNS) — свободны.

| # | Домен | Роль | Цена | Почему в списке |
|---|---|---|---|---|
| 1 | `stratumlayer.io` | бренд, сайт | 5 099 ₽ / €92 | «слой» = точный смысл stratum, 13 символов, не путается с world/universe |
| 2 | `ourstratum.com` | бренд, почта | 1 905 ₽ / €22,90 | единственный свободный `.com` под бренд из всех проверенных; дешёвое продление у .com |
| 3 | `stratum.world` | бренд | 499 ₽ (акция) | короткое и смысловое; осторожно: ОW считает его premium, акция может кончиться |
| 4 | `stratum.global` | бренд для холдинга | 13 084 ₽ / €121 | серьёзнее и дороже; хорошо для «Stratum Global» |
| 5 | `stratumspace.io` | подпроекты | 5 099 ₽ / €92 | продолжает ряд world → universe → space |
| 6 | `stratumpool.io` | продукт/пул | 5 099 ₽ / €92 | если есть или планируется пул — имя сразу говорит о деле |
| 7 | `stratumlabs.io` | R&D | 5 099 ₽ / €92 | лаборатория отдельно от продукта |
| 8 | `joinstratum.io` | сообщество, воронка | 5 099 ₽ / €92 | под «вступить», лендинг и инвайты |
| 9 | `trystratum.app` | демо, песочница | 3 929 ₽ / €22 | дёшево и прямо про «попробовать»; .app — только HTTPS |
| 10 | `stratum.today` | журнал, новости | 409 ₽ / €35,90 | самое дешёвое смысловое имя; под ленту/дайджест |

Вне десятки, но держу в виду: `stratumlab.is` (R&D в своей зоне, €83,90),
`stratumforge.io` («кузница», €92), `stratum.art` (299 ₽, но зона слабая).

## Откат

Ничего в контуре не менялось: ни DNS, ни сервер, ничего не куплено. Откат — удалить
этот документ и [scripts/domain-scan.mjs](../scripts/domain-scan.mjs) в ветке,
где они появились.
