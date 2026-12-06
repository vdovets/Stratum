# Крипто: BTC-проект

Что это: собственный сбор рыночных данных по BTC — минутные свечи, деривативы,
ончейн и текст — с дашбордом и (позже) ручными сигналами. Не торговый робот:
решение принимает владелец, система только показывает.

## Что уже работает (06.12.2026)

| Что | Где |
|---|---|
| Стек `btc` | Portainer: `btc-dashboard`, `btc-db` (TimescaleDB), `btc-collector` |
| Дашборд | https://btc.offlinenet.io (Access List) |
| Том данных | `/opt/stacks/btc/{data,pgdata}` |
| Дампы базы | `btc-db-dump.timer`, ежедневно 03:10, до 7 последних |
| Мониторы | Kuma: BTC dashboard, BTC collector |
| Схема | `infra/btc/docker-compose.yml` |

## Документы

Вся аналитика — в каталоге `projects/crypto/docs/`: дорожная карта, архитектура,
матрица источников, рынок, цены TradingView, BTC-нода. Читать по порядку —
https://github.com/vdovets/Stratum/blob/main/projects/crypto/docs/README.md

| Документ | Когда читать |
|---|---|
| `review-gemini.md` | если нужен контекст решений |
| `research.md` | если нужно проверить утверждение по источнику |
| `roadmap.md` | если нужен план и календарь |
| `architecture.md` | если нужна техника |
| `crypto-map.md` | если нужна блок-схема блока |
| `product-plan.md` | когда строим сайт и продукт |

## Что дальше

Открытые пункты — в [бэклоге](backlog.html), раздел «[Crypto Project]»:
TradingView (вебхуки, тарифы), восстановление `btc-db` из дампа, своя BTC-нода,
макро-данные, субдомены. Каждая фаза — отдельная сессия и отдельное «да».
