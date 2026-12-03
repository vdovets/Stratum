# Мини-ПК для BTC-ноды: цены и сравнение (2026-11-30)

- Дата: 2026-11-30, Москва.
- Задача: выбрать mini-PC N100/N150 для BTC-ноды в стойке, 24/7.
- Важно: цены меняются; это срез на дату, не оферта.

## 1. Что проверяли

| Площадка | Результат |
|---|---|
| Ozon | **заблокировано антиботом** (403/редирект, «нет соединения») |
| Wildberries | **заблокировано** (498, «проверяем браузер») |
| Яндекс Маркет | **капча** (SmartCaptcha) |
| Bee-link.ru (офиц. РФ) | доступно, цены получены |
| mini-pk.ru (ресейлер) | доступно, цена «от» |
| Regard | доступно, но EQ12 нет — есть EQi12 |
| GMKtec EU | доступно, EUR |

Поэтому ниже — **проверенные** цены, а не выдуманные «средние по рынку».
Для Ozon/WB/Я.Маркета даны ссылки: цены нужно смотреть в браузере (антибот
не пускает сервер).

## 2. Проверенные цены

| Модель / конфигурация | Где | Цена | Комментарий |
|---|---|---:|---|
| **Beelink EQ12 N100 8/500** | [bee-link.ru](https://bee-link.ru/eq12-pro) | **39 500 ₽** | офиц. РФ, 2×2.5GbE, M.2 2280 + 2.5" SATA |
| **Beelink EQ12 N100 16/500** | [bee-link.ru](https://bee-link.ru/eq12-pro) | **43 000 ₽** | **рекомендуемый минимум** под ноду |
| Beelink EQ12 Pro i3-N305 16/500 | [bee-link.ru](https://bee-link.ru/eq12-pro) | 48 000 ₽ | 8 ядер, больше тепла/потребления; для ноды избыточно |
| Beelink EQ12 / Pro | [mini-pk.ru](https://mini-pk.ru/products/beelink-eq12--pro) | от **37 500 ₽** | цена «от», вариант надо уточнять |
| Beelink EQi12 i3-1220P 16/500 | [Regard](https://www.regard.ru/product/755395/mini-pk-beelink-eqi12-milky-grey-i3-1220p-16gb-500gb-win11p) | 54 960 ₽ | **другая модель**, не EQ12; для сравнения |
| GMKtec NucBox G3 Plus N150 16/512 | [GMKtec EU](https://www.gmktec.com/products/nucbox-g3-plus-enhanced-performance-mini-pc-with-intel-n150-processor) | €179,99–269,99 | дешевле, но гарантия/доставка из ЕС |
| Samsung 990 EVO Plus 2 ТБ | [Regard](https://www.regard.ru/catalog?search=Samsung%20990%20EVO%20Plus%202TB) | 35 430 ₽ | TLC, 5 лет; под цепь+индексы |
| WD Black SN7100 2 ТБ | Regard | 38 990 ₽ | быстрее, дороже |
| WD Black SN850X 2 ТБ | Regard | 50 880 ₽ | избыточно для ноды |

### Итог под ноду

- **EQ12 16/500 (43 000 ₽) + Samsung 990 EVO Plus 2 ТБ (35 430 ₽) = 78 430 ₽**
  + UPS 5–8 тыс. ₽.
- Если 2 ТБ SSD уже есть — только 43 000 ₽.
- EQ12 Pro не нужен: N100 спокойно тянет Bitcoin Core + Electrs + mempool.space.

## 3. Ссылки для ручной проверки Ozon/WB/Я.Маркет

- Ozon: <https://www.ozon.ru/search/?text=beelink%20eq12>
- Wildberries: <https://www.wildberries.ru/catalog/0/search.aspx?search=beelink%20eq12>
- Яндекс Маркет: <https://market.yandex.ru/search?text=beelink%20eq12>
- Avito (б/у): <https://www.avito.ru/moskva/tovary_dlya_kompyutera?q=beelink+eq12>

Если пришлёшь скриншоты выдачи — сравню позиции и продавцов.

## 4. Чек-лист перед оплатой

- [ ] 16 ГБ RAM (не 8), DDR5/DDR4 — не критично.
- [ ] M.2 2280 NVMe, поддержка 2 ТБ; не eMMC и не только 2242.
- [ ] 2×2.5GbE Intel i225/i226 (у EQ12 — да).
- [ ] BIOS: auto power-on после потери питания.
- [ ] Официальная гарантия продавца (1 год), чек.
- [ ] 2 ТБ SSD: TLC, TBW ≥ 600 ТБ, 5 лет гарантии.
- [ ] UPS 650–1000 ВА.
- [ ] Проверить, что Windows не нужна (нода на Linux; лицензия не нужна).

## 5. Почему EQ12

- N100 (6 Вт) — достаточно для полной ноды; 16 ГБ — для Electrs/mempool.
- 2×2.5GbE — запас и отдельный сегмент.
- M.2 2280 + 2.5" SATA — можно поставить 2 ТБ NVMe и оставить место под бэкап.
- WOL и auto-power — важно для стойки.
- Официальный магазин в РФ — гарантия и возврат.

## 6. Что не брать

- «N100 16GB/2TB» с eMMC/без бренда и без гарантии.
- 8 ГБ RAM (Electrs/mempool будут страдать).
- Один M.2 2242 без запаса.
- Realtek 1GbE, если можно взять Intel 2.5GbE.
- Б/у SFF без проверки SSD и БП.
