# Журнал: offlinenet.tech

Что это: публичный бортжурнал проекта — история и смысл для внешнего мира, без
внутренних адресов и схем. Внутренняя часть (эта панель) на журнал не ссылается.

## Страницы

| Страница | Что |
|---|---|
| `/` и `/en/` | лента записей, календарь, поиск, теги |
| `/posts/<slug>.html` и `/en/posts/<slug>.html` | запись + английская пара |
| `/map.html` и `/en/map.html` | карта читателей по агрегатам счётчика |
| `/start.html` | «с чего начать» |
| `/search.html`, `/series.html`, `/series/<slug>.html` | поиск и серии |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt` | машинные входы |

Двуязычие — правило: новая запись без английской пары не публикуется (исключение —
срочная новость: EN в тот же день).

## Как собирается и выкладывается

- Источники — `journal/entries/*.md` (RU) и `journal/entries/en/*.md` (EN).
- Сборка — `journal/build.py` (статика, без зависимостей); деплой — `journal/deploy.py`
  по FTP на шаред-хостинг reg.ru.
- Счётчик посещений — стек `counter` (`counter.offlinenet.io`), GeoIP обновляется
  таймером раз в месяц.
- Снимок статуса Kuma (`status-kuma.json`) и технические данные справа собираются
  при сборке; выдуманных чисел нет.

## Проверки

Полигон журнала — [тесты журнала](journal-tests.html) и [находки](journal-findings.html).
Документы — https://github.com/vdovets/Stratum/blob/main/docs/journal.md,
журнал деплоев — https://github.com/vdovets/Stratum/blob/main/docs/journal-deploy-log.md.
