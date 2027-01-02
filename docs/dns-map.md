# DNS-карта

> Сверено 2026-12-03 по свежему экспорту зоны `offlinenet.io` из reg.ru
> (`var_domain.record`, 48 записей). TTL у всех — 3600.

## Где живёт DNS

| Зона | Регистратор | NS |
|---|---|---|
| `offlinenet.io` | reg.ru | `ns1.hosting.reg.ru`, `ns2.hosting.reg.ru` |
| `stratum.is` | Orangewebsite | `dns1.icedns.is`, `dns2.icedns.is` |
| `stratumuniverse.com` | Orangewebsite | `dns1.icedns.is`, `dns2.icedns.is` |
| `stratumworld.com` | Orangewebsite | `dns1.icedns.is`, `dns2.icedns.is` |

У трёх доменов Orangewebsite A-записи `@` и `www` → `82.23.177.216`; правки в панели
Orangewebsite до DNS не доходят — менять только через icedns (инцидент 2026-12-03).

## Сервисы: A → 82.23.177.216 (12)

| Имя | Куда ведёт | Объект |
|---|---|---|
| `agents.offlinenet.io` | DSH web | `DM-07` |
| `beszel.offlinenet.io` | Beszel | `DM-08` |
| `btc.offlinenet.io` | BTC-дашборд | `DM-10` |
| `code.offlinenet.io` | Code Server | `DM-06` |
| `core.offlinenet.io` | портал | `DM-04` |
| `counter.offlinenet.io` | счётчик | `DM-11` |
| `infra.offlinenet.io` | Portainer | `DM-02` |
| `liveshare.offlinenet.io` | Relay DSH LiveShare | `DM-38` |
| `logs.offlinenet.io` | Dozzle | `DM-05` |
| `nginx.offlinenet.io` | NPM | `DM-01` |
| `searxng.offlinenet.io` | SearXNG | `DM-09` |
| `status.offlinenet.io` | Kuma | `DM-03` |

## Корень, почта, хостинг: A/AAAA → 31.31.196.78 и `2a00:f940:2:2:1:1:0:215`

| Имя | Записи | Зачем |
|---|---|---|
| `offlinenet.io` | A + AAAA | шаред-хостинг reg.ru: корень и почта |
| `www.offlinenet.io` | A + AAAA | то же |
| `mail`, `smtp`, `pop`.offlinenet.io | A + AAAA | почта reg.ru |
| `www.mail.offlinenet.io` | A + AAAA | почта reg.ru |
| `ftp.offlinenet.io` | A + AAAA | FTP хостинга (`u3518569_Stratum`) |

## Почта и защита домена

| Тип | Значение |
|---|---|
| MX | `mx1.hosting.reg.ru` (10), `mx2.hosting.reg.ru` (20) |
| SPF | `v=spf1 ip4:31.31.196.78 ip4:82.23.177.216 a mx include:_spf.hosting.reg.ru ~all` |
| DKIM | селектор `_domainkey`, 2048 бит, reg.ru |
| DMARC | `v=DMARC1; p=none; aspf=r; sp=none` — политика наблюдения, не блокировки |

Правило: MX, SPF, DKIM, DMARC, `mail`, `smtp`, `pop` не трогаем без отдельного решения.

## Резерв без маршрута (12)

A-записи на `82.23.177.216` есть, но NPM-хоста и сертификата нет: TLS отвечает
`unrecognized name` (проверено 2026-12-03). То есть имя резолвится, а сервиса за ним нет.

| Имя | Похоже на |
|---|---|
| `chat.offlinenet.io` | чат / мессенджер |
| `desktop.offlinenet.io` | удалённый рабочий стол |
| `grafana.offlinenet.io` | графики (был в старом плане) |
| `n8n.offlinenet.io` | автоматизация (был в старом плане) |
| `memory.offlinenet.io` | память агента |
| `vpn.offlinenet.io` | VPN |
| `obsidian.offlinenet.io` | заметки |
| `backup.offlinenet.io` | бэкапы |
| `gate.offlinenet.io` | шлюз |
| `hermes.offlinenet.io` | ? |
| `sql.offlinenet.io` | база |
| `term.offlinenet.io` | терминал |

Часть имён — из дорожной карты: `gate` — Authelia (единый вход, `handover.md`),
`n8n` и `grafana` — «будущие сервисы» из старой карты; `vpn`, `obsidian`, `memory`,
`sql` — планы, которых нет ни в одном документе.

Это зарезервированные имена из ранних планов. **Решение владельца 2026-12-04:
оставляем как резерв.** В реестр не заводим, пока за именем нет сервиса; статус —
«резерв без сервиса», чтобы не путать с рабочими.

## Странности (3)

| Запись | Что не так |
|---|---|
| `billing-ping.offlinenet.io` → `127.0.0.1` | локальный адрес в публичной зоне; ни сервиса, ни объяснения. Похоже на проверку «домен жив» у какого-то монитора |
| `offlinenet.ru.offlinenet.io` → `31.31.196.78` | поддомен внутри `offlinenet.io`, к домену `.ru` отношения не имеет. **К удалению.** |
| `offlinenet.online.offlinenet.io` → `31.31.196.78` | то же для `.online`. **К удалению.** |

Про `offlinenet.ru` и `offlinenet.online`: это **поддомены `offlinenet.io`**, а не записи
для доменов `.ru` и `.online`. Редирект в панели работает на уровне HTTP и требует,
чтобы домен был зарегистрирован и его A-запись вела на сервер, — то есть своя зона
у регистратора, а не запись внутри чужой зоны. Редирект на `offlinenet.io` уже работает на уровне самих доменов, эти записи для него
не нужны. **Решение владельца 2026-12-04: убрать обе** — меньше шума в зоне.
Удаляет владелец в панели reg.ru; после удаления здесь станет 46 записей.

## Что делать с новым именем

1. A-запись в reg.ru (или icedns для `stratum.*`).
2. Хост в NPM + сертификат Let's Encrypt.
3. Строка в `registry.md` (`DM-…`) и в `matrix.md` — в том же PR.
4. Проверка: `curl -I https://имя` отвечает, Kuma-монитор создан.

Без шагов 2–3 имя попадает в «резерв без маршрута» — как 12 выше.

## Какие имена свободны

Скан реестров на 2026-12-08: точное `stratum` свободно только в 15 зонах
(`.world .global .labs .holding …`), остальное — составные имена. Полные таблицы
и команда повтора — [domain-availability.md](domain-availability.md).
