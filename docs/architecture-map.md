# Карта проекта Stratum

Обновлено: 2026-11-27.

## Схема

```mermaid
flowchart TB
    U[Интернет] -->|80 / 443| NPM[Nginx Proxy Manager<br/>nginx.offlinenet.io]
    NPM -->|прокси| PA[Portainer<br/>infra.offlinenet.io]
    NPM -->|прокси| KU[Uptime Kuma<br/>status.offlinenet.io]
    NPM -->|Access List| DZ[Dozzle<br/>core.offlinenet.io]
    NPM -->|прокси| CS[VS Code Server<br/>code.offlinenet.io]
    NPM -->|прокси| FUT[Будущие сервисы<br/>n8n / grafana / sql / gate]

    subgraph HOST[Сервер stratum — Ubuntu 26.04, 6 vCPU / 12 ГБ / 160 ГБ]
        subgraph NET[сеть proxy_net]
            NPM
            PA
            KU
            DZ
            CS
            FUT
        end
        subgraph ST_INFRA[стек infra]
            NPM
            AH[autoheal]
        end
        subgraph ST_MON[стек monitor]
            KU
            DZ
        end
        subgraph ST_CODE[стек code]
            CS
        end
    end

    SSH[SSH 2222<br/>только ключ] --> HOST
    GIT[(git-репозиторий<br/>C:\dev\it-project)] -.->|исходники стеков| ST_INFRA
```

## Точки входа

| Адрес | Сервис | Доступ |
|---|---|---|
| `nginx.offlinenet.io` | NPM, админка прокси | логин NPM |
| `infra.offlinenet.io` | Portainer | логин Portainer |
| `status.offlinenet.io` | Uptime Kuma | логин Kuma |
| `core.offlinenet.io` | Dozzle, логи контейнеров | Access List (basic auth) |
| `code.offlinenet.io` | VS Code Server | пароль |
| `82.23.177.216:2222` | SSH | ключ `id_ed25519_hostkey_de` |

Закрыто снаружи: 22, 81, 9443 и все порты приложений — они доступны только внутри `proxy_net`.

## Стеки и версии

| Стек | Контейнеры | Образы |
|---|---|---|
| `infra` | npm, autoheal | `jc21/nginx-proxy-manager:2.17.1`, `willfarrell/autoheal:1.2.0` |
| `monitor` | kuma, dozzle | `louislam/uptime-kuma:2.5.12`, `amir20/dozzle:v8.14.12` |
| `code` | code | `codercom/code-server:4.146.0` |
| вне стеков | portainer | `portainer/portainer-ce:2.45.4` |

Файлы: `/opt/stacks/<имя>/docker-compose.yml`, данные рядом (`data`, `projects`).

## Агент и бот (дуплекс)

```
Telegram ⇄ бот tgbridge (тонкий клиент)
              │ HTTP /api + WS /api/remote.mux (cookie)
              ▼
        процесс dsh web — агенты, сессии, инструменты
              ▲
              │ тот же канал
        браузер владельца (agents.offlinenet.io)
```

- Тема Telegram = сессия DSH. Бот не запускает свой процесс: он клиент того же
  процесса, что обслуживает веб-интерфейс, поэтому ответы видны с обеих сторон.
- Токен запуска бот берёт из логов контейнера `dsh` с момента старта (Docker `since`).
- Здоровье моста — `GET http://tgbridge:8098/health`, монитор Kuma «Telegram bot».
- Роли: `ALLOWED_USERS` = `id` (владелец) или `id:viewer` (только чтение).
- Действия на сервере — только владельцу и только через подтверждение кнопкой.
- Подробности — `docs/telegram-bridge.md`, решение — `docs/decisions/0003-bot-thin-client.md`.

## Поиск и речь

| Сервис | Адрес | Что |
|---|---|---|
| SearXNG | `searxng.offlinenet.io` (Access List) | свой метапоиск, JSON-API включён, порт наружу не публикуется |
| whisper (стек `stt`) | `http://stt:9000/asr` | распознавание речи для голосовых бота, модель `small`, русский |
| search-mcp | `http://search-mcp:8080/mcp` | MCP-инструмент `search` для агента; история — `/history` |
| История поиска | `https://searxng.offlinenet.io/history` | общие запросы агента и бота (Access List) |

## Правила дома

1. Порты наружу публикует только NPM (80/443). Остальные — нет.
2. Версии фиксированные, `latest` не используем.
3. `restart: unless-stopped`, ротация логов 10 МБ × 3, `no-new-privileges`.
4. Секреты — в `.env` рядом со стеком, не в compose.
5. Каждый стек — запись в этой карте и в Portainer.

## Домены

| Домен | Где DNS | Что |
|---|---|---|
| `offlinenet.io` | reg.ru | основной: сайт и почта на шаред-хостинге 31.31.196.78 |
| `*.offlinenet.io` | reg.ru | A-записи на 82.23.177.216 — наш сервер |
| `stratum.is` | другой хостинг | резервный парадный домен |

Не трогаем: MX, SPF, DKIM, DMARC, `mail`, `smtp`, `pop`, корень и `www`.

## Что дальше

- алерты Kuma (SMTP `alert@offlinenet.io` → `security@offlinenet.io`)
- Telegram-бот для проекта
- DSH на сервере (агент 24/7)
- `gate` — Authelia как единая авторизация
- портал-карта на `core.offlinenet.io`
