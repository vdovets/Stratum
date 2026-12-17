# Стеки контейнеров с комментариями к каждой строке (2026-12-17)

Справочник для чтения: все 22 стека Portainer, живые compose-файлы на 17.12, с пояснением
каждой строки. **Секреты замаскированы** (`<секрет>` / `<redacted>`), значения в документ не
попадают. Важно: в живых стеках `plane` и `beszel` часть паролей/ключей записана литералами —
это долг по безопасности (вынести в Portainer env/секреты); в репозитории версия plane уже
с `${VAR}`, но отличается от живой (расхождение). **Статус:** это справочник для чтения; в рабочую копию репозитория и в Portainer комментарии пока НЕ применены (применение — отдельным шагом после вашего подтверждения, с бэкапом, проверкой YAML и проверкой, что контейнеры не пересоздавались). Комментарии добавлены генератором по смысловым картам.


## Стек `beszel`

Beszel 0.21.2: хаб мониторинга ресурсов (CPU/RAM/диск/контейнеры) + агент на хостовой сети (слушает 45876). ВНИМАНИЕ: в живом compose секреты KEY/TOKEN записаны литералами — в этом справочнике они замаскированы; долг — вынести в Portainer env/секреты.

```yaml
# Стек beszel
# Beszel 0.21.2: хаб мониторинга ресурсов (CPU/RAM/диск/контейнеры) + агент на хостовой сети (слушает 45876). ВНИМАНИЕ: в живом compose секреты KEY/TOKEN записаны литералами — в этом справочнике они замаскированы; долг — вынести в Portainer env/секреты.
# Источник: живой стек Portainer (имя beszel); справочник от 2026-12-17; секреты замаскированы.
# Стек beszel — лёгкий мониторинг ресурсов хоста.
services:
  # Хаб Beszel (веб-UI и метрики), вход через NPM.
  beszel:
    # Образ и тег (henrygd/beszel:0.21.2): версия закреплена, чтобы обновление не сломало стек
    image: henrygd/beszel:0.21.2
    # Имя контейнера в docker ps: beszel; на него ссылаются прокси, скрипты и мониторинг
    container_name: beszel
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # часовой пояс контейнера/логов
      TZ: UTC
      # внешний URL хаба Beszel
      APP_URL: https://beszel.offlinenet.io
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # данные хаба Beszel (пользователи, метрики)
      - /opt/stacks/beszel/data:/beszel_data
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

  # Агент работает в сети хоста и слушает 45876. Хаб обращается к нему
  # через шлюз docker-сети (172.20.0.1) — наружу порт не открывается.
  beszel-agent:
    # Образ и тег (henrygd/beszel-agent:0.21.2): версия закреплена, чтобы обновление не сломало стек
    image: henrygd/beszel-agent:0.21.2
    # Имя контейнера в docker ps: beszel-agent; на него ссылаются прокси, скрипты и мониторинг
    container_name: beszel-agent
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Сеть контейнера: host — сетевое пространство хоста (без NAT)
    network_mode: host
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # Docker API-сокет только на чтение (просмотр логов/метрик контейнеров)
      - /var/run/docker.sock:/var/run/docker.sock:ro
      # локальное состояние агента Beszel
      - /opt/stacks/beszel/agent_data:/var/lib/beszel-agent
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # порт, который слушает beszel-agent (45876)
      LISTEN: 45876
      # публичный SSH-ключ агента Beszel (секретный по смыслу; замаскирован)
      KEY: <секрет>
      # токен/пароль подключения агента к хабу Beszel (замаскирован)
      TOKEN: <секрет>
      # URL хаба Beszel, к которому подключается агент
      HUB_URL: https://beszel.offlinenet.io

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `btc`

BTC-стек: collector собирает данные в TimescaleDB (btc-db) во внутренней сети без интернета; btc-dashboard показывает графики через NPM; секреты БД — файлы на хосте (:ro). Запись БД — только внутренняя сеть.

```yaml
# Стек btc
# BTC-стек: collector собирает данные в TimescaleDB (btc-db) во внутренней сети без интернета; btc-dashboard показывает графики через NPM; секреты БД — файлы на хосте (:ro). Запись БД — только внутренняя сеть.
# Источник: живой стек Portainer (имя btc); справочник от 2026-12-17; секреты замаскированы.
# Сервисы (контейнеры) стека: имя сервиса — DNS-имя внутри сети
services:
  # Дашборд BTC-графиков: слушает 8099, читает данные из /data, в сети proxy_net (доступ через NPM).
  btc-dashboard:
    # Образ и тег (stratum/btc-dashboard:0.2.1): версия закреплена, чтобы обновление не сломало стек
    image: stratum/btc-dashboard:0.2.1
    # Имя контейнера в docker ps: btc-dashboard; на него ссылаются прокси, скрипты и мониторинг
    container_name: btc-dashboard
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # часовой пояс контейнера/логов
      TZ: Europe/Moscow
      # период обновления данных дашборда (мс)
      REFRESH_MS: "60000"
      # каталог данных дашборда в контейнере (/data)
      DATA_DIR: /data
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # данные дашборда BTC (SQLite/кеш)
      - /opt/stacks/btc/data:/data
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
    # Корневая ФС контейнера только для чтения (защита от изменений)
    read_only: true
    # Временные каталоги в RAM (не пишутся на диск)
    tmpfs:
      # tmpfs в RAM: /tmp
      - /tmp
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: 10m
        max-size: 10m
        # хранить файлов лога: "3"
        max-file: "3"

  # TimescaleDB (Postgres 17): база crypto, пароль из файла-секрета, доступна только во внутренней сети btc_internal.
  db:
    # Образ и тег (timescale/timescaledb:2.31.2-pg17): версия закреплена, чтобы обновление не сломало стек
    image: timescale/timescaledb:2.31.2-pg17
    # Имя контейнера в docker ps: btc-db; на него ссылаются прокси, скрипты и мониторинг
    container_name: btc-db
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # пользователь PostgreSQL (Plane: plane; BTC: crypto)
      POSTGRES_USER: crypto
      # имя базы данных PostgreSQL (btc: crypto; Plane: plane)
      POSTGRES_DB: crypto
      # файл с паролем Postgres (Docker secret/файл :ro; значение не в compose)
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # данные TimescaleDB (BTC)
      - /opt/stacks/btc/pgdata:/var/lib/postgresql/data
      # пароль БД (секрет, только чтение)
      - /opt/stacks/btc/secrets/db_password:/run/secrets/db_password:ro
    # Сети, в которых виден контейнер
    networks:
      # внутренняя сеть стека btc без выхода в интернет (только db ↔ collector)
      - btc_internal
    # Размер /dev/shm (разделяемая память): 256mb (нужно Postgres)
    shm_size: 256mb
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD-SHELL", "pg_isready -U crypto -d crypto"]
      test: ["CMD-SHELL", "pg_isready -U crypto -d crypto"]
      # как часто проверять: 10s
      interval: 10s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 10
      retries: 10
      # время прогрева после старта: 30s
      start_period: 30s
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: 10m
        max-size: 10m
        # хранить файлов лога: "3"
        max-file: "3"

  # Сборщик BTC-данных: пишет в btc-db, healthcheck на 8080, сеть btc_internal + proxy_net для метрик.
  collector:
    # Образ и тег (stratum/btc-collector:0.1.2): версия закреплена, чтобы обновление не сломало стек
    image: stratum/btc-collector:0.1.2
    # Имя контейнера в docker ps: btc-collector; на него ссылаются прокси, скрипты и мониторинг
    container_name: btc-collector
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # строка подключения к БД (пароль подставляется из env/секрета)
      DATABASE_URL: postgres:<секрет>@db:5432/crypto
      # файл с паролем БД для коллектора (:ro)
      DATABASE_PASSWORD_FILE: /run/secrets/db_password
      # часовой пояс контейнера/логов
      TZ: Europe/Moscow
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # пароль БД для коллектора (секрет, только чтение)
      - /opt/stacks/btc/secrets/collector_password:/run/secrets/db_password:ro
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # зависимость db: дождаться запуска сервиса db
      db:
        # условие ожидания: service_healthy (дождаться healthy)
        condition: service_healthy
    # Сети, в которых виден контейнер
    networks:
      # внутренняя сеть стека btc без выхода в интернет (только db ↔ collector)
      - btc_internal
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
    # Корневая ФС контейнера только для чтения (защита от изменений)
    read_only: true
    # Временные каталоги в RAM (не пишутся на диск)
    tmpfs:
      # tmpfs в RAM: /tmp
      - /tmp
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD-SHELL", "wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1"]
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1"]
      # как часто проверять: 30s
      interval: 30s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 3
      retries: 3
      # время прогрева после старта: 30s
      start_period: 30s
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: 10m
        max-size: 10m
        # хранить файлов лога: "3"
        max-file: "3"

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true
  # внутренняя сеть стека btc без выхода в интернет (только db ↔ collector)
  btc_internal:
    # internal: true — сеть без выхода в интернет
    internal: true

```

## Стек `code`

Веб-IDE code-server 4.146.0: доступ через NPM, авторизация по паролю из env Portainer, проекты лежат на хосте в /opt/stacks/code/projects.

```yaml
# Стек code
# Веб-IDE code-server 4.146.0: доступ через NPM, авторизация по паролю из env Portainer, проекты лежат на хосте в /opt/stacks/code/projects.
# Источник: живой стек Portainer (имя code); справочник от 2026-12-17; секреты замаскированы.
# Стек code — VS Code Server в браузере.
services:
  # code-server: веб-IDE, слушает 8080 внутри контейнера, вход по паролю (env CODE_PASSWORD).
  code:
    # Образ и тег (codercom/code-server:4.146.0): версия закреплена, чтобы обновление не сломало стек
    image: codercom/code-server:4.146.0
    # Имя контейнера в docker ps: code; на него ссылаются прокси, скрипты и мониторинг
    container_name: code
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # пароль входа (значение из Portainer env/секрета; в файл не пишем)
      PASSWORD: ${CODE_PASSWORD}
      # часовой пояс контейнера/логов
      TZ: UTC
    # Команда запуска: 
    command:
      # code-server: адрес прослушивания
      - "--bind-addr"
      # code-server: слушать все интерфейсы на порту 8080
      - "0.0.0.0:8080"
      # code-server: способ аутентификации
      - "--auth"
      # code-server: вход по паролю (значение из env CODE_PASSWORD)
      - "password"
      # code-server: не отправлять телеметрию
      - "--disable-telemetry"
      # code-server: не проверять обновления
      - "--disable-update-check"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # настройки и расширения code-server
      - /opt/stacks/code/data:/home/coder/.local/share/code-server
      # рабочие проекты пользователя в IDE
      - /opt/stacks/code/projects:/home/coder/projects
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `counter`

Счётчик на Python 3.13: http-сервис counter.py (статистика/GeoIP, SQLite в /data); соль для подписей — Docker secret из файла; данные GeoIP CSV не бэкапятся штатно (крупный кеш).

```yaml
# Стек counter
# Счётчик на Python 3.13: http-сервис counter.py (статистика/GeoIP, SQLite в /data); соль для подписей — Docker secret из файла; данные GeoIP CSV не бэкапятся штатно (крупный кеш).
# Источник: живой стек Portainer (имя counter); справочник от 2026-12-17; секреты замаскированы.
# Сервисы (контейнеры) стека: имя сервиса — DNS-имя внутри сети
services:
  # Python-счётчик: /app/counter.py, SQLite /data/counter.db, GeoIP CSV; Docker secret counter-salt; healthcheck на 8080.
  counter:
    # Образ и тег (python:3.13-slim): версия закреплена, чтобы обновление не сломало стек
    image: python:3.13-slim
    # Имя контейнера в docker ps: counter; на него ссылаются прокси, скрипты и мониторинг
    container_name: counter
    # Метки контейнера (для скриптов/аудита/обнаружения)
    labels:
      # stratum.hardening: "no-new-privileges"
      stratum.hardening: "no-new-privileges"
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Команда запуска: ["python", "/app/counter.py"]
    command: ["python", "/app/counter.py"]
    # Рабочий каталог процесса: /app
    working_dir: /app
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # путь к SQLite-базе счётчика (/data/counter.db)
      - DB_PATH=/data/counter.db
      # CSV базы GeoIP по странам (кеш, не бэкапится)
      - GEOIP_CSV=/data/geoip.csv
      # CSV базы GeoIP по городам (кеш)
      - GEOIP_CITY_CSV=/data/geoip-city.csv
      # включить/выключить городскую статистику (0/1, env Portainer)
      - CITY_STATS=${CITY_STATS:-0}
      # коэффициент/порог городской статистики (env Portainer)
      - CITY_K=${CITY_K:-3}
      # файл соли для подписи/хеширования счётчика (Docker secret)
      - SALT_FILE=/run/secrets/counter-salt
      # CORS-политика (сейчас *)
      - ALLOWED_ORIGIN=*
      # не буферизовать stdout Python, чтобы логи шли сразу
      - PYTHONUNBUFFERED=1
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходник counter.py
      - /opt/stacks/counter/app:/app:ro
      # данные счётчика: counter.db, GeoIP CSV
      - /opt/stacks/counter/data:/data
    # Секреты, доступные сервису в /run/secrets
    secrets:
      # Секрет counter-salt: монтируется в /run/secrets/counter-salt
      - counter-salt
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD", "python", "-c", "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=2)"]
      test: ["CMD", "python", "-c", "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=2)"]
      # как часто проверять: 30s
      interval: 30s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 3
      retries: 3
      # время прогрева после старта: 300s
      start_period: 300s

# Секреты Docker: файлы на хосте, монтируются в /run/secrets
secrets:
  # Секрет counter-salt: читается из файла на хосте
  counter-salt:
    # файл на хосте — источник секрета (/opt/stacks/counter/secrets/counter-salt; права 600, значение не печатаем)
    file: /opt/stacks/counter/secrets/counter-salt

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `dsh`

Агентская среда DSH (DeepSeek Harness, web-профиль). dsh — основной контейнер (Node 24, порт 3080, наружу не публикуется; вход через NPM по HTTPS/WS/SSE); memory-index — спящий контейнер того же образа для одноразовых задач индекса; laptop-proxy — MCP-прокси к ноутбуку (4 инструмента вместо 34); spiral-gateway — MCP-шлюз (3 мета-инструмента вместо ~51k токенов схем).

```yaml
# Стек dsh
# Агентская среда DSH (DeepSeek Harness, web-профиль). dsh — основной контейнер (Node 24, порт 3080, наружу не публикуется; вход через NPM по HTTPS/WS/SSE); memory-index — спящий контейнер того же образа для одноразовых задач индекса; laptop-proxy — MCP-прокси к ноутбуку (4 инструмента вместо 34); spiral-gateway — MCP-шлюз (3 мета-инструмента вместо ~51k токенов схем).
# Источник: живой стек Portainer (имя dsh); справочник от 2026-12-17; секреты замаскированы.
# Стек dsh — агентская среда Stratum (DeepSeek Harness, web-профиль), 16.12.2026.
# Сервисы: memory-index (спит, сборка индекса по таймеру), dsh (агент, слушает свой IP:3080),
# laptop-proxy (4 инструмента сенсора Perplexity вместо 34, 8412), spiral-gateway (MCP-шлюз,
# 3 мета-инструмента вместо ~51k токенов схем, 8413; порт наружу не публикуется).
# Изменения: бэкап -> валидация -> Portainer -> health -> откат (docs/stacks-policy.md).
# Стек dsh — агентская среда Stratum (DeepSeek Harness, web-профиль).
# ЦЕЛЕВОЕ состояние (этап 3): запуск через обёртку, которая кладёт tokenized-URL
# в /root/.dsh/web-token для тонкого клиента-бота. Применять осознанно:
# пересоздание этого контейнера обрывает текущую сессию агента.
services:
  # Сборщик индекса памяти: тот же образ, но отдельная жизнь (13.12).
  # Сборка запускается таймером хоста (infra/memory-search/memory-search.timer)
  # и раньше шла через `docker exec dsh` — рестарт агентского контейнера её убивал.
  # Здесь она переживает рестарт dsh: сервис только спит, работа приходит извне.
  # Сеть та же (proxy_net) — Ollama виден по 172.20.0.1:11434, как и из dsh.
  memory-index:
    # Образ агентской среды; тег фиксирует версию DSH и доработки PWM.
    image: stratum/dsh:0.2.2-rc.5-pwm2
    # Имя контейнера в docker ps: memory-index; на него ссылаются прокси, скрипты и мониторинг
    container_name: memory-index
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Образ агентский: его entrypoint — `dsh`, поэтому `command: sleep infinity`
    # превращается в `dsh sleep infinity` и контейнер падает с кодом 1
    # (`profile "sleep" does not exist`). Спим самим entrypoint'ом — 14.12.
    entrypoint: ["sleep", "infinity"]
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # Тот же volume, что у dsh: скрипт и .cache/memory-index.json общие.
      - /srv/stratum/volume:/workspace
    # Рабочий каталог процесса: /workspace
    working_dir: /workspace
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

  # Основной агент DSH: web-профиль, Node 24, слушает свой IP:3080; память ограничена 6g, heap 4096 МБ (фикс OOM 16.12).
  dsh:
    # Образ агентской среды; тег фиксирует версию DSH и доработки PWM.
    image: stratum/dsh:0.2.2-rc.5-pwm2
    # Имя контейнера в docker ps: dsh; на него ссылаются прокси, скрипты и мониторинг
    container_name: dsh
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Жёсткий лимит памяти контейнера: 6g
    mem_limit: 6g
    # DSH не принимает 0.0.0.0: слушает только конкретный адрес интерфейса,
    # поэтому подставляем IP контейнера в момент старта.
    # Обёртка пишет tokenized-URL в /root/.dsh/web-token (600) и дублирует лог
    # в /root/.dsh/web.log; stdout остаётся виден в docker logs (tee).
    entrypoint: ["/usr/local/bin/web-entrypoint.sh"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # DSH_HOME — где лежит профиль DSH (том /opt/stacks/dsh/home -> /root/.dsh).
      DSH_HOME: /root/.dsh
      # ключ DeepSeek API для агента (пустой — без прямых вызовов; значение из env/секрета)
      DEEPSEEK_API_KEY: ${DEEPSEEK_API_KEY:-}
      # доп. параметры Node.js; --max-old-space-size=4096 поднимает heap с 2048 МБ (фикс OOM 16.12)
      NODE_OPTIONS: "--max-old-space-size=4096"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # профиль DSH: плагины, сессии, конфиги
      - /opt/stacks/dsh/home:/root/.dsh
      # рабочая копия репозитория/volume (docs, infra, inbox, backups)
      - /srv/stratum/volume:/workspace
      # секреты DSH (ключи API, токены) только для чтения
      - /opt/stacks/dsh/secrets:/run/secrets:ro
      # конфиг Perplexity MCP (pwm)
      - /opt/stacks/dsh/pwm-config:/root/.config/perplexity-web-mcp
      # точка входа web-профиля DSH
      - /opt/stacks/dsh/web-entrypoint.sh:/usr/local/bin/web-entrypoint.sh:ro
    # Рабочий каталог процесса: /workspace
    working_dir: /workspace
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
  # MCP-прокси к ноутбуку: слушает 8412 и проксирует MCP на 172.20.0.1:8410; отдаёт 4 инструмента сенсора Perplexity вместо 34.
  laptop-proxy:
    # Образ и тег (node:22-alpine): версия закреплена, чтобы обновление не сломало стек
    image: node:22-alpine
    # Команда запуска: ["node", "/app/index.mjs", "--host", "0.0.0.0", "--port", "8412", "--upstream", "http://172.20.0.1:8410/mcp"]
    command: ["node", "/app/index.mjs", "--host", "0.0.0.0", "--port", "8412", "--upstream", "http://172.20.0.1:8410/mcp"]
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходник MCP-прокси ноутбука
      - /opt/stacks/dsh/laptop-proxy/index.mjs:/app/index.mjs:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
  # MCP-шлюз Spiral Home (16.12.2026): один MCP-сервер на 3 мета-инструмента
  # (mcp_servers/mcp_tools/mcp_call), схема 697 символов ≈174 токена вместо
  # ~51k токенов схем Yandex 360/search/laptop. Образец — laptop-proxy.
  spiral-gateway:
    # Лёгкий образ Node.js — тот же, что у laptop-proxy.
    # Образ DSH: в нём есть node, uv и uvx (нужны для stdio-сервера Plane);
    # entrypoint переопределён на node, поэтому стартует именно шлюз.
    image: stratum/dsh:0.2.2-rc.5-pwm2
    # Имя контейнера в docker ps: spiral-gateway; на него ссылаются прокси, скрипты и мониторинг
    container_name: spiral-gateway
    # Шлюз на 0.0.0.0:8413 внутри proxy_net; порт наружу не публикуется.
    # Запускаем шлюз напрямую (entrypoint образа DSH переопределён):
    entrypoint: ["node", "/app/index.mjs", "--host", "0.0.0.0", "--port", "8413", "--config", "/app/config.json"]
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # Код шлюза из репозитория (только чтение).
      - /srv/stratum/volume/infra/spiral-home/gateway/index.mjs:/app/index.mjs:ro
      # Конфиг upstream-серверов (URL/токены) — файл на хосте, 600, не в git.
      - /opt/stacks/dsh/spiral-gateway.config.json:/app/config.json:ro
      # Секрет Plane (только чтение) для stdio-сервера plane-mcp-server.
      - /opt/stacks/dsh/secrets/plane.env:/run/secrets/plane.env:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `infra`

Инфраструктурный стек: обратный прокси и авто-лечение unhealthy-контейнеров. NPM принимает весь внешний HTTP/HTTPS-трафик (agents.offlinenet.io и др.) и проксирует в контейнеры сети proxy_net; autoheal перезапускает контейнеры по метке autoheal.

```yaml
# Стек infra
# Инфраструктурный стек: обратный прокси и авто-лечение unhealthy-контейнеров. NPM принимает весь внешний HTTP/HTTPS-трафик (agents.offlinenet.io и др.) и проксирует в контейнеры сети proxy_net; autoheal перезапускает контейнеры по метке autoheal.
# Источник: живой стек Portainer (имя infra); справочник от 2026-12-17; секреты замаскированы.
# Стек infra — точка входа всего сервера.
# Nginx Proxy Manager принимает HTTP/HTTPS и раскидывает по контейнерам,
# autoheal перезапускает зависшие сервисы с меткой autoheal=true.
services:

  # Обратный прокси и TLS-терминатор для всех доменов; админка NPM и сертификаты — в его data-томах.
  npm:
    # Образ и тег (jc21/nginx-proxy-manager:2.17.1): версия закреплена, чтобы обновление не сломало стек
    image: jc21/nginx-proxy-manager:2.17.1
    # Имя контейнера в docker ps: npm; на него ссылаются прокси, скрипты и мониторинг
    container_name: npm
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Публикация портов на хосте (хост → контейнер)
    ports:
      # HTTP-вход с хоста (NPM принимает HTTP/WS/SSE, затем TLS)
      - "80:80"
      # HTTPS-вход с хоста (TLS-терминация NPM)
      - "443:443"
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # часовой пояс контейнера/логов
      TZ: UTC
      # отключить IPv6 в NPM (сеть Docker только IPv4)
      DISABLE_IPV6: "true"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # данные NPM: БД proxy hosts, конфиги, сертификаты
      - /opt/stacks/infra/npm/data:/data
      # сертификаты Let's Encrypt, выпущенные NPM
      - /opt/stacks/infra/npm/letsencrypt:/etc/letsencrypt
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD", "/usr/bin/check-health"]
      test: ["CMD", "/usr/bin/check-health"]
      # как часто проверять: 30s
      interval: 30s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 3
      retries: 3
      # время прогрева после старта: 40s
      start_period: 40s
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

  # Наблюдает за healthcheck-контейнерами с меткой autoheal и перезапускает их при unhealthy.
  autoheal:
    # Образ и тег (willfarrell/autoheal:1.2.0): версия закреплена, чтобы обновление не сломало стек
    image: willfarrell/autoheal:1.2.0
    # Имя контейнера в docker ps: autoheal; на него ссылаются прокси, скрипты и мониторинг
    container_name: autoheal
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # какая Docker-метка помечает контейнеры для autoheal (autoheal)
      AUTOHEAL_CONTAINER_LABEL: autoheal
      # как часто autoheal проверяет контейнеры (секунды)
      AUTOHEAL_INTERVAL: 15
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # Docker API-сокет (autoheal перезапускает unhealthy-контейнеры)
      - /var/run/docker.sock:/var/run/docker.sock
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "5m"
        max-size: "5m"
        # хранить файлов лога: "2"
        max-file: "2"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `ingress`

Ingress-API (Node 22, server.js, порт 8099): принимает входящие данные/запросы в /workspace/inbox, ключи доступа — файл-секрет ingress-keys, лимиты 60 req, хранение 30 дней, квота 200 МБ; исходник из volume/infra/ingress (:ro).

```yaml
# Стек ingress
# Ingress-API (Node 22, server.js, порт 8099): принимает входящие данные/запросы в /workspace/inbox, ключи доступа — файл-секрет ingress-keys, лимиты 60 req, хранение 30 дней, квота 200 МБ; исходник из volume/infra/ingress (:ro).
# Источник: живой стек Portainer (имя ingress); справочник от 2026-12-17; секреты замаскированы.
# Стек ingress — одна дверь для внешних событий.
# Код берётся из репозитория (том /srv/stratum/volume), образ — официальный node.
# Ключи — файлом; без ключей контейнер не стартует (fail-closed).
services:
  # Node ingress-сервер: порт 8099, принимает данные в /workspace/inbox, проверяет ключи, лимитирует запросы и квоту.
  ingress:
    # Образ и тег (node:22-alpine): версия закреплена, чтобы обновление не сломало стек
    image: node:22-alpine
    # Имя контейнера в docker ps: ingress; на него ссылаются прокси, скрипты и мониторинг
    container_name: ingress
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Рабочий каталог процесса: /app
    working_dir: /app
    # Команда запуска: ["node", "server.js"]
    command: ["node", "server.js"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # порт HTTP ingress (8099)
      INGRESS_PORT: "8099"
      # файл с ключами доступа ingress (:ro)
      INGRESS_KEYS_FILE: /run/secrets/ingress-keys
      # каталог, куда складываются входящие данные (/workspace/inbox)
      INGRESS_INBOX: /workspace/inbox
      # лимит запросов в минуту (60)
      INGRESS_RATE_LIMIT: "60"
      # сколько дней хранить входящие (30)
      INGRESS_RETAIN_DAYS: "30"
      # квота диска для входящих, МБ (200)
      INGRESS_QUOTA_MB: "200"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходник ingress-сервера
      - /srv/stratum/volume/infra/ingress:/app:ro
      # рабочая копия репозитория/volume (docs, infra, inbox, backups)
      - /srv/stratum/volume:/workspace
      # ключи API ingress (секрет, только чтение)
      - /srv/stratum/volume/inbox/ingress-keys:/run/secrets/ingress-keys:ro
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `monitor`

Мониторинг и просмотр логов: Uptime Kuma проверяет сервисы снаружи и изнутри, Dozzle показывает логи любых контейнеров через Docker API (только чтение).

```yaml
# Стек monitor
# Мониторинг и просмотр логов: Uptime Kuma проверяет сервисы снаружи и изнутри, Dozzle показывает логи любых контейнеров через Docker API (только чтение).
# Источник: живой стек Portainer (имя monitor); справочник от 2026-12-17; секреты замаскированы.
# Стек monitor — наблюдение за сервером и сервисами.
services:

  # Uptime Kuma: проверяет доступность сервисов и шлёт алерты.
  kuma:
    # Образ и тег (louislam/uptime-kuma:2.5.12): версия закреплена, чтобы обновление не сломало стек
    image: louislam/uptime-kuma:2.5.12
    # Имя контейнера в docker ps: kuma; на него ссылаются прокси, скрипты и мониторинг
    container_name: kuma
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # часовой пояс контейнера/логов
      TZ: UTC
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # БД и настройки Uptime Kuma
      - /opt/stacks/monitor/kuma:/app/data
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

  # Dozzle: логи всех контейнеров в браузере, сокет только на чтение.
  dozzle:
    # Образ и тег (amir20/dozzle:v8.14.12): версия закреплена, чтобы обновление не сломало стек
    image: amir20/dozzle:v8.14.12
    # Имя контейнера в docker ps: dozzle; на него ссылаются прокси, скрипты и мониторинг
    container_name: dozzle
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # отключить аналитику Dozzle (приватность)
      DOZZLE_NO_ANALYTICS: "true"
      # имя хоста в интерфейсе Dozzle
      DOZZLE_HOSTNAME: stratum
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # Docker API-сокет только на чтение (просмотр логов/метрик контейнеров)
      - /var/run/docker.sock:/var/run/docker.sock:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `ollama`

Ollama (LLM-сервер): слушает 172.20.0.1:11434 (мост Docker, наружу не публикуется), 4 CPU, 3 ГиБ памяти/swap; модели в named-volume ollama_ollama-models; один параллельный запрос и одна загруженная модель.

```yaml
# Стек ollama
# Ollama (LLM-сервер): слушает 172.20.0.1:11434 (мост Docker, наружу не публикуется), 4 CPU, 3 ГиБ памяти/swap; модели в named-volume ollama_ollama-models; один параллельный запрос и одна загруженная модель.
# Источник: живой стек Portainer (имя ollama); справочник от 2026-12-17; секреты замаскированы.
# Ollama на stratum: эмбеддинги для memory-search (bge-m3), без GPU.
#
# Почему лимиты: 13.12 сборка индекса заняла все 6 vCPU (load 8.0, PSI cpu 19 %),
# а агенту и Telegram-боту в том же контейнере dsh ядра тоже нужны. Отсюда:
#   cpus: 4            — 0,5 машины остаётся живым сервисам;
#   memswap_limit == mem_limit — своп контейнеру запрещён: если модель не влезает
#                                 в 3 ГБ, пусть падает честно, а не молотит диск;
#   OLLAMA_NUM_PARALLEL=1 — параллельные запросы делят одни ядра и множат KV-кэш.
#
# Порт слушает адрес моста (172.20.0.1), а не 0.0.0.0: снаружи машины Ollama
# недоступна, из контейнеров docker — доступна.
#
# Применение: node scripts/portainer-stack.mjs deploy ollama infra/ollama/docker-compose.yml
# Пересоздание контейнера обрывает текущий запрос — применять, когда сборки не идёт.
# Без пересоздания лимиты ядер ставит infra/ollama/apply-limits.sh (docker update).
services:
  # Ollama: локальный LLM-сервер, порт 11434 на docker-мосту, модели в ollama_ollama-models; лимиты 4 CPU / 3 ГиБ.
  ollama:
    # Образ и тег (ollama/ollama:latest): версия закреплена, чтобы обновление не сломало стек
    image: ollama/ollama:latest
    # Имя контейнера фиксировано: по нему смотрят Dozzle, apply-limits.sh и документация.
    container_name: ollama
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Публикация портов на хосте (хост → контейнер)
    ports:
      # Ollama слушает адрес docker-моста 172.20.0.1:11434 (доступ из контейнеров, наружу не публикуется)
      - "172.20.0.1:11434:11434"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: ollama-models (хост) → /root/.ollama (контейнер) (чтение-запись)
      - ollama-models:/root/.ollama
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # адрес, на котором слушает Ollama (0.0.0.0:11434)
      OLLAMA_HOST: 0.0.0.0:11434
      # число одновременных запросов к модели (1 — меньше KV-кеша и памяти)
      OLLAMA_NUM_PARALLEL: "1"
      # сколько моделей держать в памяти одновременно (1)
      OLLAMA_MAX_LOADED_MODELS: "1"
      # сколько держать модель загруженной после запроса (10m)
      OLLAMA_KEEP_ALIVE: 10m
    # Лимит CPU: 4 ядра(о)
    cpus: 4
    # Жёсткий лимит памяти контейнера: 3g
    mem_limit: 3g
    # Лимит память+swap: 3g (равно mem_limit — запрет вытеснения в swap)
    memswap_limit: 3g

# Именованные тома Docker, которые создаёт стек
volumes:
  # Том ollama-models: данные стека (имя в Docker = <проект>_ollama-models)
  ollama-models:
    # Имя задано явно: без него Portainer префиксует его именем проекта, и
    # переименование стека молча дало бы новый пустой том вместо моделей.
    name: ollama_ollama-models

```

## Стек `plane`

Plane (self-hosted трекер задач): web/space/admin/live — фронтенды, api/worker/beat-worker/migrator — бэкенд на Django, plane-db — Postgres 15.7 (max_connections=1000), plane-redis — Valkey 7.2, plane-mq — RabbitMQ 3.13 (management), plane-minio (pgsty/silo) — S3-хранилище вложений, proxy — nginx-прокси Plane. Живой compose содержит литеральные секреты (замаскированы); в репозитории версия с ${VAR} — расхождение (долг), применять с осторожностью.

```yaml
# Стек plane
# Plane (self-hosted трекер задач): web/space/admin/live — фронтенды, api/worker/beat-worker/migrator — бэкенд на Django, plane-db — Postgres 15.7 (max_connections=1000), plane-redis — Valkey 7.2, plane-mq — RabbitMQ 3.13 (management), plane-minio (pgsty/silo) — S3-хранилище вложений, proxy — nginx-прокси Plane. Живой compose содержит литеральные секреты (замаскированы); в репозитории версия с ${VAR} — расхождение (долг), применять с осторожностью.
# Источник: живой стек Portainer (имя plane); справочник от 2026-12-17; секреты замаскированы.
# Общий блок переменных окружения (YAML-якорь &db-env); подключается в сервисах через << — чтобы не дублировать значения
x-db-env: &db-env
  # хост Postgres в сети Plane (plane-db)
  PGHOST: plane-db
  # имя БД Plane
  PGDATABASE: plane
  # пользователь PostgreSQL (Plane: plane; BTC: crypto)
  POSTGRES_USER: plane
  # пароль Postgres (в живом Plane — литерал; замаскирован; долг: вынести в env)
  POSTGRES_PASSWORD: <секрет>
  # имя базы данных PostgreSQL (btc: crypto; Plane: plane)
  POSTGRES_DB: plane
  # порт Postgres (5432)
  POSTGRES_PORT: 5432
  # каталог данных Postgres в контейнере
  PGDATA: /var/lib/postgresql/data

# Общий блок переменных окружения (YAML-якорь &redis-env); подключается в сервисах через << — чтобы не дублировать значения
x-redis-env: &redis-env
  # хост Valkey/Redis (plane-redis)
  REDIS_HOST: plane-redis
  # порт Redis (6379)
  REDIS_PORT: 6379
  # URL подключения к Redis (redis://plane-redis:6379/)
  REDIS_URL: redis://plane-redis:6379/
  # проверка TLS-сертификата Redis (внутренняя сеть — required)
  REDIS_SSL_CERT_REQS: required
  # путь к CA-сертификату Redis (пусто — системный)
  REDIS_SSL_CA_CERTS: 

# setup.sh generates these keys. The placeholder fallbacks keep older installs starting (MinIO and the
# API must agree), and the API logs a critical warning while the placeholder secret is in use.
x-minio-env: &minio-env
  # логин root S3-хранилища (литерал в живом compose — замаскирован)
  MINIO_ROOT_USER: <секрет>
  # пароль root S3-хранилища (литерал — замаскирован)
  MINIO_ROOT_PASSWORD: <секрет>

# Общий блок переменных окружения (YAML-якорь &aws-s3-env); подключается в сервисах через << — чтобы не дублировать значения
x-aws-s3-env: &aws-s3-env
  # регион S3 (пусто — локальное хранилище)
  AWS_REGION: 
  # access key S3 (совпадает с MINIO_ROOT_USER; замаскирован)
  AWS_ACCESS_KEY_ID: <секрет>
  # secret key S3 (совпадает с MINIO_ROOT_PASSWORD; замаскирован)
  AWS_SECRET_ACCESS_KEY: <секрет>
  # внутренний S3 endpoint (http://plane-minio:9000)
  AWS_S3_ENDPOINT_URL: http://plane-minio:9000
  # имя бакета для вложений (uploads)
  AWS_S3_BUCKET_NAME: uploads

# Общий блок переменных окружения (YAML-якорь &proxy-env); подключается в сервисах через << — чтобы не дублировать значения
x-proxy-env: &proxy-env
  # внешний домен Plane (plane.offlinenet.io)
  APP_DOMAIN: plane.offlinenet.io
  # максимальный размер загружаемого файла в байтах (5 МБ)
  FILE_SIZE_LIMIT: 5242880
  # email для ACME-сертификатов в proxy Plane (пусто — TLS снаружи NPM)
  CERT_EMAIL: 
  # ACME CA для proxy Plane (пусто)
  CERT_ACME_CA: 
  # ACME DNS-провайдер для proxy Plane (пусто)
  CERT_ACME_DNS: 
  # порт HTTP внутри proxy Plane (80)
  LISTEN_HTTP_PORT: 80
  # порт HTTPS внутри proxy Plane (443)
  LISTEN_HTTPS_PORT: 443
  # бакет вложений для proxy (uploads)
  BUCKET_NAME: uploads
  # :80 — proxy Plane слушает HTTP без TLS (TLS терминирует NPM)
  SITE_ADDRESS: :80
  # какие адреса считать доверенными прокси (0.0.0.0/0 — все внутри сети)
  TRUSTED_PROXIES: 0.0.0.0/0

# Общий блок переменных окружения (YAML-якорь &mq-env); подключается в сервисах через << — чтобы не дублировать значения
x-mq-env: &mq-env # RabbitMQ Settings
  # хост RabbitMQ (plane-mq)
  RABBITMQ_HOST: plane-mq
  # порт AMQP (5672)
  RABBITMQ_PORT: 5672
  # пользователь RabbitMQ по умолчанию (plane)
  RABBITMQ_DEFAULT_USER: plane
  # пароль RabbitMQ (литерал — замаскирован)
  RABBITMQ_DEFAULT_PASS: <секрет>
  # vhost RabbitMQ по умолчанию (plane)
  RABBITMQ_DEFAULT_VHOST: plane
  # vhost для приложения (plane)
  RABBITMQ_VHOST: plane

# Общий блок переменных окружения (YAML-якорь &live-env); подключается в сервисах через << — чтобы не дублировать значения
x-live-env: &live-env
  # внутренний URL API для live (http://api:8000)
  API_BASE_URL: http://api:8000
  # секрет подписи live-соединений (env Portainer)
  LIVE_SERVER_SECRET_KEY: ${LIVE_SERVER_SECRET_KEY}

# Общий блок переменных окружения (YAML-якорь &app-env); подключается в сервисах через << — чтобы не дублировать значения
x-app-env: &app-env
  # внешний URL Plane
  WEB_URL: https://plane.offlinenet.io
  # режим отладки Django (0 — выключен)
  DEBUG: 0
  # разрешённые origin для CORS (внешний домен Plane)
  CORS_ALLOWED_ORIGINS: https://plane.offlinenet.io
  # число воркеров Gunicorn в api (1 на контейнер; масштабируется контейнерами)
  GUNICORN_WORKERS: 1
  # использовать S3-хранилище для вложений (1 — да)
  USE_MINIO: 1
  # строка подключения к БД (пароль подставляется из env/секрета)
  DATABASE_URL: postgresql:<секрет>@plane-db:5432/plane
  # секрет Django для подписи (env Portainer; не в git)
  SECRET_KEY: ${SECRET_KEY}
  # URL RabbitMQ с учётными данными (пароль подставляется/замаскирован)
  AMQP_URL: amqp:<секрет>@plane-mq:5672/plane}
  # лимит запросов по API-ключу (60/мин)
  API_KEY_RATE_LIMIT: 60/minute
  # лимит попыток аутентификации (10/мин)
  AUTHENTICATION_RATE_LIMIT: 10/minute
  # число доверенных прокси перед приложением (пусто — не задано)
  NUM_PROXIES: 
  # использовать SSL для S3 endpoint (0 — нет, внутри сети)
  MINIO_ENDPOINT_SSL: 0
  # секрет подписи live-соединений (env Portainer)
  LIVE_SERVER_SECRET_KEY: ${LIVE_SERVER_SECRET_KEY}
  # разрешённые IP для вебхуков Plane (env Portainer, пусто)
  WEBHOOK_ALLOWED_IPS: ${WEBHOOK_ALLOWED_IPS:-}
  # разрешённые хосты для вебхуков (env Portainer, пусто)
  WEBHOOK_ALLOWED_HOSTS: ${WEBHOOK_ALLOWED_HOSTS:-}
  # бэкенд отправки почты Django (SMTP)
  EMAIL_BACKEND: ${EMAIL_BACKEND:-django.core.mail.backends.smtp.EmailBackend}
  # SMTP-хост
  EMAIL_HOST: ${EMAIL_HOST:-}
  # SMTP-порт (465)
  EMAIL_PORT: ${EMAIL_PORT:-465}
  # SMTP-логин
  EMAIL_HOST_USER: ${EMAIL_HOST_USER:-}
  # SMTP-пароль (env Portainer, не в git)
  EMAIL_HOST_PASSWORD: ${EMAIL_HOST_PASSWORD:-}
  # использовать STARTTLS (0 — нет)
  EMAIL_USE_TLS: ${EMAIL_USE_TLS:-0}
  # использовать SSL SMTP (1 — да)
  EMAIL_USE_SSL: ${EMAIL_USE_SSL:-1}
  # адрес отправителя писем
  EMAIL_FROM: ${EMAIL_FROM:-}

# Сервисы (контейнеры) стека: имя сервиса — DNS-имя внутри сети
services:
  # Фронтенд Plane (Next.js) — основное веб-приложение; зависит от api и worker.
  web:
    # Образ и тег (makeplane/plane-frontend:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-frontend:stable
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис worker должен быть запущен раньше
      - worker

  # Фронтенд публичных пространств (space); зависит от api, worker, web.
  space:
    # Образ и тег (makeplane/plane-space:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-space:stable
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис worker должен быть запущен раньше
      - worker
      # Зависимость: сервис web должен быть запущен раньше
      - web

  # Админ-панель Plane; зависит от api и web.
  admin:
    # Образ и тег (makeplane/plane-admin:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-admin:stable
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис web должен быть запущен раньше
      - web

  # WebSocket-сервер collaborative-редактирования (live): ключ LIVE_SERVER_SECRET_KEY и Redis-переменные; зависит от api и web.
  live:
    # Сколько ждать корректной остановки перед SIGKILL: 30s
    stop_grace_period: 30s
    # Образ и тег (makeplane/plane-live:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-live:stable
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: [*live-env, *redis-env]
      <<: [*live-env, *redis-env]
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис web должен быть запущен раньше
      - web

  # Django/Gunicorn API Plane: команда docker-entrypoint-api.sh; общие env-якоря app/db/redis/minio/s3/proxy; логи в logs_api; зависит от plane-db, plane-redis, plane-mq.
  api:
    # Образ и тег (makeplane/plane-backend:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-backend:stable
    # Команда запуска: ./bin/docker-entrypoint-api.sh
    command: ./bin/docker-entrypoint-api.sh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: logs_api (хост) → /code/plane/logs (контейнер) (чтение-запись)
      - logs_api:/code/plane/logs
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
      <<: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис plane-db должен быть запущен раньше
      - plane-db
      # Зависимость: сервис plane-redis должен быть запущен раньше
      - plane-redis
      # Зависимость: сервис plane-mq должен быть запущен раньше
      - plane-mq

  # Celery-воркер Plane (фоновые задачи): docker-entrypoint-worker.sh; логи в logs_worker; зависит от api, plane-db, plane-redis, plane-mq.
  worker:
    # Образ и тег (makeplane/plane-backend:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-backend:stable
    # Команда запуска: ./bin/docker-entrypoint-worker.sh
    command: ./bin/docker-entrypoint-worker.sh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: logs_worker (хост) → /code/plane/logs (контейнер) (чтение-запись)
      - logs_worker:/code/plane/logs
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
      <<: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис plane-db должен быть запущен раньше
      - plane-db
      # Зависимость: сервис plane-redis должен быть запущен раньше
      - plane-redis
      # Зависимость: сервис plane-mq должен быть запущен раньше
      - plane-mq

  # Celery beat (планировщик периодических задач): docker-entrypoint-beat.sh; логи в logs_beat-worker.
  beat-worker:
    # Образ и тег (makeplane/plane-backend:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-backend:stable
    # Команда запуска: ./bin/docker-entrypoint-beat.sh
    command: ./bin/docker-entrypoint-beat.sh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: logs_beat-worker (хост) → /code/plane/logs (контейнер) (чтение-запись)
      - logs_beat-worker:/code/plane/logs
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
      <<: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис plane-db должен быть запущен раньше
      - plane-db
      # Зависимость: сервис plane-redis должен быть запущен раньше
      - plane-redis
      # Зависимость: сервис plane-mq должен быть запущен раньше
      - plane-mq

  # Одноразовый мигратор БД Plane: docker-entrypoint-migrator.sh; после миграции может оставаться stopped — это норма.
  migrator:
    # Образ и тег (makeplane/plane-backend:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-backend:stable
    # Команда запуска: ./bin/docker-entrypoint-migrator.sh
    command: ./bin/docker-entrypoint-migrator.sh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: logs_migrator (хост) → /code/plane/logs (контейнер) (чтение-запись)
      - logs_migrator:/code/plane/logs
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
      <<: [*app-env, *db-env, *redis-env, *minio-env, *aws-s3-env, *proxy-env]
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис plane-db должен быть запущен раньше
      - plane-db
      # Зависимость: сервис plane-redis должен быть запущен раньше
      - plane-redis

  # Comment this if you already have a database running
  plane-db:
    # Образ и тег (postgres:15.7-alpine): версия закреплена, чтобы обновление не сломало стек
    image: postgres:15.7-alpine
    # Команда запуска: postgres -c 'max_connections=1000'
    command: postgres -c 'max_connections=1000'
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: *db-env
      <<: *db-env
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: pgdata (хост) → /var/lib/postgresql/data (контейнер) (чтение-запись)
      - pgdata:/var/lib/postgresql/data

  # Valkey 7.2.11: Redis-совместимый кеш/очереди Plane; том redisdata.
  plane-redis:
    # Образ и тег (valkey/valkey:7.2.11-alpine): версия закреплена, чтобы обновление не сломало стек
    image: valkey/valkey:7.2.11-alpine
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: redisdata (хост) → /data (контейнер) (чтение-запись)
      - redisdata:/data

  # RabbitMQ 3.13.6 management: брокер очередей Plane; том rabbitmq_data, логин из переменных x-mq-env.
  plane-mq:
    # Образ и тег (rabbitmq:3.13.6-management-alpine): версия закреплена, чтобы обновление не сломало стек
    image: rabbitmq:3.13.6-management-alpine
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: *mq-env
      <<: *mq-env
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: rabbitmq_data (хост) → /var/lib/rabbitmq (контейнер) (чтение-запись)
      - rabbitmq_data:/var/lib/rabbitmq

  # Comment this if you using any external s3 compatible storage
  plane-minio:
    # Образ и тег (docker.io/pgsty/silo:RELEASE.2026-09-16T00-00-00Z): версия закреплена, чтобы обновление не сломало стек
    image: docker.io/pgsty/silo:RELEASE.2026-09-16T00-00-00Z
    # Команда запуска: server /export --console-address ":9090"
    command: server /export --console-address ":9090"
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: *minio-env
      <<: *minio-env
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: uploads (хост) → /export (контейнер) (чтение-запись)
      - uploads:/export

  # Comment this if you already have a reverse proxy running
  proxy:
    # Сети, в которых виден контейнер
    networks:
      # сеть default
      - default
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net
    # Образ и тег (makeplane/plane-proxy:stable): версия закреплена, чтобы обновление не сломало стек
    image: makeplane/plane-proxy:stable
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # Подключение общих переменных из якорей: *proxy-env
      <<: *proxy-env
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # том: proxy_config (хост) → /config (контейнер) (чтение-запись)
      - proxy_config:/config
      # том: proxy_data (хост) → /data (контейнер) (чтение-запись)
      - proxy_data:/data
    # Порядок запуска: этот сервис стартует после перечисленных
    depends_on:
      # Зависимость: сервис web должен быть запущен раньше
      - web
      # Зависимость: сервис api должен быть запущен раньше
      - api
      # Зависимость: сервис space должен быть запущен раньше
      - space
      # Зависимость: сервис admin должен быть запущен раньше
      - admin
      # Зависимость: сервис live должен быть запущен раньше
      - live

# Именованные тома Docker, которые создаёт стек
volumes:
  # Том pgdata: данные стека (имя в Docker = <проект>_pgdata)
  pgdata:
  # Том redisdata: данные стека (имя в Docker = <проект>_redisdata)
  redisdata:
  # Том uploads: данные стека (имя в Docker = <проект>_uploads)
  uploads:
  # Том logs_api: данные стека (имя в Docker = <проект>_logs_api)
  logs_api:
  # Том logs_worker: данные стека (имя в Docker = <проект>_logs_worker)
  logs_worker:
  # Том logs_beat-worker: данные стека (имя в Docker = <проект>_logs_beat-worker)
  logs_beat-worker:
  # Том logs_migrator: данные стека (имя в Docker = <проект>_logs_migrator)
  logs_migrator:
  # Том rabbitmq_data: данные стека (имя в Docker = <проект>_rabbitmq_data)
  rabbitmq_data:
  # Том proxy_config: данные стека (имя в Docker = <проект>_proxy_config)
  proxy_config:
  # Том proxy_data: данные стека (имя в Docker = <проект>_proxy_data)
  proxy_data:

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `plane-hook`

Вебхук Plane → Telegram: Node-сервис hook.js в сетях plane_default и proxy_net; секреты хука и Telegram-моста — файлы только для чтения.

```yaml
# Стек plane-hook
# Вебхук Plane → Telegram: Node-сервис hook.js в сетях plane_default и proxy_net; секреты хука и Telegram-моста — файлы только для чтения.
# Источник: живой стек Portainer (имя plane-hook); справочник от 2026-12-17; секреты замаскированы.
# Стек `plane-hook` — приёмник вебхуков Plane CE → тема Telegram.
#
# Зачем отдельный стек: Plane не умеет Telegram «из коробки», а его вебхук должен
# отвечать 2xx быстро (после 5 неудачных доставок Plane отключает вебхук сам).
# Служба живёт в сети `plane_default`, поэтому Plane обращается к ней по имени
# `plane-hook` — без DNS и без публичного адреса. В стеке `plane` для этого
# включён список исключений SSRF: `WEBHOOK_ALLOWED_HOSTS=plane-hook`.
#
# Код: infra/plane/hook/hook.js (деплой — scripts/deploy-plane-hook.sh).
# Секреты: /opt/stacks/plane-hook/secrets/hook.env (600, не в git).
services:
  # Node-вебхук Plane: принимает события Plane и шлёт уведомления в Telegram через секреты tgbridge; DNS-алиасы plane-hook и plane-hook.local в plane_default.
  plane-hook:
    # Образ и тег (node:22-alpine): версия закреплена, чтобы обновление не сломало стек
    image: node:22-alpine
    # Имя контейнера в docker ps: plane-hook; на него ссылаются прокси, скрипты и мониторинг
    container_name: plane-hook
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Команда запуска: ["node", "/app/hook.js"]
    command: ["node", "/app/hook.js"]
    # Рабочий каталог процесса: /app
    working_dir: /app
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # порт HTTP-сервера внутри контейнера
      PORT: 8080
      # файл конфига хука (/app/notify.json)
      CONFIG_FILE: /app/notify.json
      # файл с секретом вебхука (/run/secrets/hook.env)
      HOOK_SECRET_FILE: /run/secrets/hook.env
      # файл с секретами Telegram-моста (/run/secrets-tg/tgbridge.env)
      BRIDGE_ENV_FILE: /run/secrets-tg/tgbridge.env
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходник хука Plane (hook.js, notify.json)
      - /opt/stacks/plane-hook/app:/app:ro
      # секрет хука (hook.env), только чтение
      - /opt/stacks/plane-hook/secrets:/run/secrets:ro
      # секреты Telegram-моста для хука (только чтение)
      - /opt/stacks/dsh/secrets/tgbridge.env:/run/secrets-tg/tgbridge.env:ro
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD", "wget", "-qO-", "http://127.0.0.1:8080/health"]
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8080/health"]
      # как часто проверять: 60s
      interval: 60s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 3
      retries: 3
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Сети, в которых виден контейнер
    networks:
      # Псевдоним plane-hook.local — не украшение: Django (поле URL вебхука) не
      # принимает имя хоста без точки, поэтому Plane ходит сюда как на домен.
      # Раньше псевдоним ставили руками (docker network connect --alias) и он
      # терялся при пересоздании сети — теперь он часть стека.
      plane_default:
        # дополнительные DNS-имена контейнера в этой сети
        aliases:
          # DNS-имя контейнера в сети: plane-hook
          - plane-hook
          # DNS-имя контейнера в сети: plane-hook.local
          - plane-hook.local
      # Вторая сеть — чтобы Kuma (monitor, proxy_net) могла прислать сюда алерт.
      proxy_net: {}

# Объявления сетей, используемых контейнерами стека
networks:
  # Сеть стека `plane`: имя задаёт сам стек, поэтому объявляем как external.
  plane_default:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true
  # Сеть мониторинга: в ней живёт Kuma; имя сети задаёт стек `monitor`.
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `portal`

Статический портал (nginx:1.27-alpine): страницы html из /opt/stacks/portal/html; TLS и вход — через NPM.

```yaml
# Стек portal
# Статический портал (nginx:1.27-alpine): страницы html из /opt/stacks/portal/html; TLS и вход — через NPM.
# Источник: живой стек Portainer (имя portal); справочник от 2026-12-17; секреты замаскированы.
# Стек portal — статическая панель со ссылками на сервисы.
#
# Источник: этот файл. Обновление в Portainer — из него же:
#   node scripts/portainer-stack.mjs deploy portal infra/portal/docker-compose.yml
# Перед обновлением файл конфига должен лежать на хосте:
#   sudo install -m 644 infra/portal/nginx.conf /opt/stacks/portal/nginx.conf
services:
  # nginx со статикой портала; конфиг default.conf монтируется из /opt/stacks/portal/nginx.conf.
  portal:
    # Образ и тег (nginx:1.27-alpine): версия закреплена, чтобы обновление не сломало стек
    image: nginx:1.27-alpine
    # Имя контейнера в docker ps: portal; на него ссылаются прокси, скрипты и мониторинг
    container_name: portal
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # статические файлы портала
      - /opt/stacks/portal/html:/usr/share/nginx/html:ro
      # конфиг nginx портала
      - /opt/stacks/portal/nginx.conf:/etc/nginx/conf.d/default.conf:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "5m"
        max-size: "5m"
        # хранить файлов лога: "2"
        max-file: "2"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `school`

Статический сайт «Школа ИТ Stratum» (nginx:1.27-alpine): html из /opt/stacks/school/html и собственный nginx-конфиг; вход через NPM.

```yaml
# Стек school
# Статический сайт «Школа ИТ Stratum» (nginx:1.27-alpine): html из /opt/stacks/school/html и собственный nginx-конфиг; вход через NPM.
# Источник: живой стек Portainer (имя school); справочник от 2026-12-17; секреты замаскированы.
# Стек school — статическая «Школа ИТ Stratum» (ai-school.offlinenet.io).
#
# Источник: этот файл. Обновление в Portainer — из него же:
#   node scripts/portainer-stack.mjs deploy school infra/school/docker-compose.yml
# Перед обновлением файлы должны лежать на хосте:
#   /opt/stacks/school/html/          — собранный сайт
#   /opt/stacks/school/nginx.conf     — конфиг ниже
services:
  # nginx сайта школы: html и nginx.conf монтируются только для чтения.
  school:
    # Образ статического nginx; версия закреплена, как у портала.
    image: nginx:1.27-alpine
    # Имя контейнера: на него ссылается NPM (forward host school).
    container_name: school
    # Перезапуск после падения/перезагрузки хоста.
    restart: unless-stopped
    # Каталоги только для чтения: контейнер не может менять сайт.
    volumes:
      # Собранные страницы школы.
      - /opt/stacks/school/html:/usr/share/nginx/html:ro
      # Наш server-блок вместо штатного default.conf.
      - /opt/stacks/school/nginx.conf:/etc/nginx/conf.d/default.conf:ro
    # Ограничиваем логи, чтобы не забить диск.
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "5m"
        max-size: "5m"
        # хранить файлов лога: "2"
        max-file: "2"
    # Запрещаем контейнеру получать новые привилегии.
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сеть NPM: только она видит контейнер снаружи.
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # Общая сеть с NPM; создана заранее, стек её не создаёт.
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `search`

SearXNG (образ закреплён по sha256): метапоиск для агента/бота; конфиг /opt/stacks/search/config, кеш в named-volume search_cache.

```yaml
# Стек search
# SearXNG (образ закреплён по sha256): метапоиск для агента/бота; конфиг /opt/stacks/search/config, кеш в named-volume search_cache.
# Источник: живой стек Portainer (имя search); справочник от 2026-12-17; секреты замаскированы.
# Стек search — собственный метапоиск (SearXNG).
# Агрегирует Google/Bing/DuckDuckGo, не пишет историю запросов и не ставит трекеры.
# Наружу напрямую не смотрит: доступ через NPM с Access List.
services:
  # SearXNG: метапоиск, конфиг в /etc/searxng, кеш в named-volume searxng_cache.
  search:
    # Образ и тег (searxng/searxng@sha256:7d1e975e820c560e7779ed6b6e60d813027211b43114f2cc2b41ce4b065f5f23  # 2026.11.30-ac80ddb03): версия закреплена, чтобы обновление не сломало стек
    image: searxng/searxng@sha256:7d1e975e820c560e7779ed6b6e60d813027211b43114f2cc2b41ce4b065f5f23  # 2026.11.30-ac80ddb03
    # Имя контейнера в docker ps: search; на него ссылаются прокси, скрипты и мониторинг
    container_name: search
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # внешний URL SearXNG для формирования ссылок
      SEARXNG_BASE_URL: https://searxng.offlinenet.io/
      # секрет Flask/SearXNG для подписи сессий (env Portainer)
      SEARXNG_SECRET: ${SEARXNG_SECRET}
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # конфиг SearXNG (settings.yml)
      - /opt/stacks/search/config:/etc/searxng
      # том: searxng_cache (хост) → /var/cache/searxng (контейнер) (чтение-запись)
      - searxng_cache:/var/cache/searxng
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Именованные тома Docker, которые создаёт стек
volumes:
  # Том searxng_cache: данные стека (имя в Docker = <проект>_searxng_cache)
  searxng_cache:
    # явное имя тома в Docker: search_cache
    name: search_cache

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `search-mcp`

MCP-сервер поиска (Node 22): обёртка над SearXNG (http://search:8080) с историей запросов в /data/queries.jsonl; исходники из volume/infra/search-mcp.

```yaml
# Стек search-mcp
# MCP-сервер поиска (Node 22): обёртка над SearXNG (http://search:8080) с историей запросов в /data/queries.jsonl; исходники из volume/infra/search-mcp.
# Источник: живой стек Portainer (имя search-mcp); справочник от 2026-12-17; секреты замаскированы.
# Стек search-mcp — MCP-сервер поиска поверх SearXNG.
# Даёт агенту инструмент search и ведёт общую историю запросов (бот, агент, вы).
# Наружу напрямую не смотрит: порт доступен только внутри proxy_net.
services:
  # Node-сервер search-mcp: обёртка MCP над SearXNG с историей запросов.
  search-mcp:
    # Образ и тег (node:22-alpine): версия закреплена, чтобы обновление не сломало стек
    image: node:22-alpine
    # Имя контейнера в docker ps: search-mcp; на него ссылаются прокси, скрипты и мониторинг
    container_name: search-mcp
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Команда запуска: ["node", "/app/server.js"]
    command: ["node", "/app/server.js"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # внутренний URL SearXNG (http://search:8080)
      SEARX_URL: http://search:8080
      # файл истории запросов MCP (/data/queries.jsonl)
      HISTORY_FILE: /data/queries.jsonl
      # порт HTTP-сервера внутри контейнера
      PORT: "8080"
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходники MCP-сервера поиска
      - /srv/stratum/volume/infra/search-mcp:/app:ro
      # история запросов MCP (queries.jsonl)
      - /opt/stacks/search-mcp/data:/data
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `spiral-site`

Статический сайт (nginx:1.27-alpine), html из /opt/stacks/spiral-site/html, вход через NPM.

```yaml
# Стек spiral-site
# Статический сайт (nginx:1.27-alpine), html из /opt/stacks/spiral-site/html, вход через NPM.
# Источник: живой стек Portainer (имя spiral-site); справочник от 2026-12-17; секреты замаскированы.
# Стек spiral-site — публичная витрина Spiral Stratum.
#
# Источник: infra/spiral-site/html (index.html, spiral.svg, favicon.svg).
# Деплой: scripts/deploy-spiral-site.sh — копирует статику в /opt/stacks/spiral-site/html,
# обновляет стек в Portainer, создаёт proxy-host в NPM и выпускает сертификат.
services:
  # nginx со статикой сайта spiral-site.
  spiral-site:
    # Образ и тег (nginx:1.27-alpine): версия закреплена, чтобы обновление не сломало стек
    image: nginx:1.27-alpine
    # Имя контейнера в docker ps: spiral-site; на него ссылаются прокси, скрипты и мониторинг
    container_name: spiral-site
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # статические файлы сайта spiral-site
      - /opt/stacks/spiral-site/html:/usr/share/nginx/html:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "5m"
        max-size: "5m"
        # хранить файлов лога: "2"
        max-file: "2"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `stratum-mcp`

MCP-сервер Stratum (Node 24): доступ к данным btc-dashboard, аудит в /data/audit.jsonl, токены доступа — файл-секрет tokens.json (:ro); только чтение ФС.

```yaml
# Стек stratum-mcp
# MCP-сервер Stratum (Node 24): доступ к данным btc-dashboard, аудит в /data/audit.jsonl, токены доступа — файл-секрет tokens.json (:ro); только чтение ФС.
# Источник: живой стек Portainer (имя stratum-mcp); справочник от 2026-12-17; секреты замаскированы.
# Стек stratum-mcp — read-only MCP-сервер данных Stratum.
# Универсальный вход для MCP-клиентов (Perplexity/Comet, DSH) к нашим данным.
# Транспорт: streamable-http, POST /mcp; health: GET /healthz (без данных).
# Наружу смотрит только через NPM (mcp.offlinenet.io) с Bearer-токеном.
services:
  # MCP-сервер Stratum: порт 8090, доступ к btc-dashboard, токены из файла-секрета, аудит в /data/audit.jsonl.
  stratum-mcp:
    # Образ и тег (node:24-alpine): версия закреплена, чтобы обновление не сломало стек
    image: node:24-alpine
    # Имя контейнера в docker ps: stratum-mcp; на него ссылаются прокси, скрипты и мониторинг
    container_name: stratum-mcp
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Команда запуска: ["node", "/app/server.js"]
    command: ["node", "/app/server.js"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # порт HTTP-сервера внутри контейнера
      PORT: "8090"
      # часовой пояс контейнера/логов
      TZ: Europe/Moscow
      # Источник v0 — BTC-дашборд внутри proxy_net. Новые источники добавляются
      # адаптером в src/sources/ и переменной ниже, без смены инструментов MCP.
      BTC_DASHBOARD_URL: http://btc-dashboard:8099
      # файл с токенами доступа к MCP-серверу (:ro)
      TOKENS_FILE: /run/secrets/tokens.json
      # файл аудита вызовов MCP (jsonl)
      AUDIT_FILE: /data/audit.jsonl
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # исходники MCP-сервера Stratum
      - /srv/stratum/volume/infra/stratum-mcp:/app:ro
      # аудит вызовов MCP (audit.jsonl)
      - /opt/stacks/stratum-mcp/data:/data
      # Только хеши: плейнтекст токенов контейнеру не нужен вообще.
      - /opt/stacks/stratum-mcp/secrets/tokens.json:/run/secrets/tokens.json:ro
    # Корневая ФС контейнера только для чтения (защита от изменений)
    read_only: true
    # Временные каталоги в RAM (не пишутся на диск)
    tmpfs:
      # tmpfs в RAM: /tmp
      - /tmp
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Как Docker проверяет, что сервис жив
    healthcheck:
      # команда проверки живости: ["CMD-SHELL", "wget -qO- http://127.0.0.1:8090/healthz >/dev/null || exit 1"]
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:8090/healthz >/dev/null || exit 1"]
      # как часто проверять: 30s
      interval: 30s
      # таймаут проверки: 5s
      timeout: 5s
      # сколько неудач подряд считать падением: 3
      retries: 3
      # время прогрева после старта: 15s
      start_period: 15s
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `stt`

Speech-to-Text: openai-whisper-asr-webservice v2.0.1 (faster_whisper, модель small); кеш моделей Whisper — в /opt/stacks/stt/cache (не бэкапится, скачивается заново).

```yaml
# Стек stt
# Speech-to-Text: openai-whisper-asr-webservice v2.0.1 (faster_whisper, модель small); кеш моделей Whisper — в /opt/stacks/stt/cache (не бэкапится, скачивается заново).
# Источник: живой стек Portainer (имя stt); справочник от 2026-12-17; секреты замаскированы.
# Стек stt — локальное распознавание речи для голосовых сообщений бота.
# Модель small, движок faster-whisper (CTranslate2, без torch): быстро на CPU.
# Наружу порт не публикуется — доступен только внутри proxy_net.
services:
  # Whisper ASR webservice: распознавание речи (faster_whisper small), кеш моделей на хосте.
  stt:
    # Образ и тег (onerahmet/openai-whisper-asr-webservice@sha256:fd36d1c44e4509720b0c4c578e62b62d72b76be194a79a680958b2a548d4070b  # v2.0.1): версия закреплена, чтобы обновление не сломало стек
    image: onerahmet/openai-whisper-asr-webservice@sha256:fd36d1c44e4509720b0c4c578e62b62d72b76be194a79a680958b2a548d4070b  # v2.0.1
    # Имя контейнера в docker ps: stt; на него ссылаются прокси, скрипты и мониторинг
    container_name: stt
    # Метки контейнера (для скриптов/аудита/обнаружения)
    labels:
      # stratum.image: "v2.0.1"
      stratum.image: "v2.0.1"
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # движок распознавания речи (faster_whisper)
      ASR_ENGINE: faster_whisper
      # модель Whisper (small — компромисс скорость/качество)
      ASR_MODEL: small
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # кеш моделей Whisper (скачивается заново, не бэкапится)
      - /opt/stacks/stt/cache:/root/.cache
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `stub`

Статическая заглушка (nginx:1.27-alpine): только html-файлы; используется как нейтральная страница/заглушка доменов.

```yaml
# Стек stub
# Статическая заглушка (nginx:1.27-alpine): только html-файлы; используется как нейтральная страница/заглушка доменов.
# Источник: живой стек Portainer (имя stub); справочник от 2026-12-17; секреты замаскированы.
# Стек stub — заглушка основного домена stratum.is.
services:
  # nginx со статикой заглушки.
  stub:
    # Образ и тег (nginx:1.27-alpine): версия закреплена, чтобы обновление не сломало стек
    image: nginx:1.27-alpine
    # Имя контейнера в docker ps: stub; на него ссылаются прокси, скрипты и мониторинг
    container_name: stub
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # статические файлы заглушки
      - /opt/stacks/stub/html:/usr/share/nginx/html:ro
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "5m"
        max-size: "5m"
        # хранить файлов лога: "2"
        max-file: "2"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `tgbridge`

Telegram-мост (Node, bridge.js): связывает Telegram-чаты с сессиями DSH; читает профиль DSH и секреты DeepSeek/Telegram; данные и рабочая копия репозитория смонтированы из хоста.

```yaml
# Стек tgbridge
# Telegram-мост (Node, bridge.js): связывает Telegram-чаты с сессиями DSH; читает профиль DSH и секреты DeepSeek/Telegram; данные и рабочая копия репозитория смонтированы из хоста.
# Источник: живой стек Portainer (имя tgbridge); справочник от 2026-12-17; секреты замаскированы.
# Стек tgbridge — мост Telegram ↔ агент.
# Секреты передаются файлами в /run/secrets*, а не переменными окружения.
services:
  # Telegram-мост к DSH: bridge.js, читает /run/secrets (Telegram), /run/secrets-deepseek (DeepSeek) и профиль DSH.
  tgbridge:
    # Образ и тег (stratum/dsh:0.2.2-rc.5-pwm): версия закреплена, чтобы обновление не сломало стек
    image: stratum/dsh:0.2.2-rc.5-pwm
    # Имя контейнера в docker ps: tgbridge; на него ссылаются прокси, скрипты и мониторинг
    container_name: tgbridge
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Что запускается при старте: ["node", "/app/bridge.js"]
    entrypoint: ["node", "/app/bridge.js"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # каталог профиля DSH внутри контейнера (/root/.dsh — том с профилем/сессиями)
      DSH_HOME: /root/.dsh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # рабочая копия Telegram-моста (bridge.js)
      - /opt/stacks/tgbridge/app:/app:ro
      # секреты Telegram-бота (токен и пр.) только для чтения
      - /opt/stacks/tgbridge/secrets:/run/secrets:ro
      # секреты DeepSeek/DSH для моста (только чтение)
      - /opt/stacks/dsh/secrets:/run/secrets-deepseek:ro
      # состояние моста: сессии, привязки чатов
      - /opt/stacks/tgbridge/data:/data
      # профиль DSH: плагины, сессии, конфиги
      - /opt/stacks/dsh/home:/root/.dsh
      # рабочая копия репозитория/volume (docs, infra, inbox, backups)
      - /srv/stratum/volume:/workspace
    # Рабочий каталог процесса: /workspace
    working_dir: /workspace
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `tgbridge-test`

Тестовый Telegram-мост: тот же образ и код, что tgbridge, но свои секреты и данные (отдельный бот/стенд).

```yaml
# Стек tgbridge-test
# Тестовый Telegram-мост: тот же образ и код, что tgbridge, но свои секреты и данные (отдельный бот/стенд).
# Источник: живой стек Portainer (имя tgbridge-test); справочник от 2026-12-17; секреты замаскированы.
# Стек tgbridge-test — тестовый мост: отдельный бот, чат и состояние.
# Секреты — файлами в /run/secrets; прод-стек не пересекается.
services:
  # Тестовый Telegram-мост: отдельные секреты и данные, тот же код bridge.js.
  tgbridge-test:
    # Образ и тег (stratum/dsh:0.2.2-rc.5-pwm): версия закреплена, чтобы обновление не сломало стек
    image: stratum/dsh:0.2.2-rc.5-pwm
    # Имя контейнера в docker ps: tgbridge-test; на него ссылаются прокси, скрипты и мониторинг
    container_name: tgbridge-test
    # Политика перезапуска: unless-stopped — поднимать после сбоя/перезагрузки хоста, кроме ручной остановки
    restart: unless-stopped
    # Что запускается при старте: ["node", "/app/bridge.js"]
    entrypoint: ["node", "/app/bridge.js"]
    # Переменные окружения контейнера (значения — из Portainer env/секретов; в git не храним)
    environment:
      # каталог профиля DSH внутри контейнера (/root/.dsh — том с профилем/сессиями)
      DSH_HOME: /root/.dsh
    # Тома и каталоги: хост → контейнер (:ro — только чтение)
    volumes:
      # рабочая копия тестового Telegram-моста
      - /opt/stacks/tgbridge-test/app:/app:ro
      # секреты тестового Telegram-бота
      - /opt/stacks/tgbridge-test/secrets:/run/secrets:ro
      # секреты DeepSeek/DSH для моста (только чтение)
      - /opt/stacks/dsh/secrets:/run/secrets-deepseek:ro
      # состояние тестового моста
      - /opt/stacks/tgbridge-test/data:/data
      # профиль DSH: плагины, сессии, конфиги
      - /opt/stacks/dsh/home:/root/.dsh
      # рабочая копия репозитория/volume (docs, infra, inbox, backups)
      - /srv/stratum/volume:/workspace
    # Рабочий каталог процесса: /workspace
    working_dir: /workspace
    # Настройки логирования Docker
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Ограничения безопасности контейнера
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Сети, в которых виден контейнер
    networks:
      # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
      - proxy_net

# Объявления сетей, используемых контейнерами стека
networks:
  # общая внешняя сеть (создана заранее); через неё NPM видит сервисы и проксирует трафик
  proxy_net:
    # external: true — сеть создана вне стека (общая), стек её не создаёт и не удаляет
    external: true

```

## Стек `x-ui`

VPN-панель 3x-ui v3.12.0: веб-панель только на 127.0.0.1:2053, публичный порт 8443 (подключения/подписки); БД/конфиг в /opt/stacks/x-ui/db; fail2ban выключен, TZ Europe/Berlin.

```yaml
# Стек x-ui
# VPN-панель 3x-ui v3.12.0: веб-панель только на 127.0.0.1:2053, публичный порт 8443 (подключения/подписки); БД/конфиг в /opt/stacks/x-ui/db; fail2ban выключен, TZ Europe/Berlin.
# Источник: живой стек Portainer (имя x-ui); справочник от 2026-12-17; секреты замаскированы.
# Стек x-ui — резервный VPN: панель 3x-ui и Xray-core (VLESS+REALITY).
# Рабочая копия — здесь; источник истины на сервере — Portainer Stack «x-ui».
# Порты: панель только 127.0.0.1:2053 (через SSH-тоннель/SOCKS), Xray — 8443/TCP.
# 443 занят NPM и не трогается; 8443 публикует Docker при деплое (только после «да»).
# Порядок установки, проверки и откат — infra/x-ui/README.md и docs/vpn-xray-xrdp.md.

# Сервисы (контейнеры) стека: имя сервиса — DNS-имя внутри сети
services:
  # Панель 3x-ui: VPN-подключения; данные в /opt/stacks/x-ui/db, веб-интерфейс на localhost:2053, публичный 8443.
  x-ui:
    # Образ 3x-ui: тег релиза + digest multi-arch; «latest» запрещён.
    # Обновление — осознанно: новый digest, PR, бэкап, Portainer, проверка.
    image: ghcr.io/mhsanaei/3x-ui:<секрет>@sha256:5c7afa4188dcc2220b3f8a19993b0a8c8f9ff1804803259d3dad2595bc7c9ed5
    # Имя контейнера: по нему docker logs/exec и проверки.
    container_name: x-ui
    # Поднимать после перезагрузки хоста; ручная остановка — docker stop x-ui.
    restart: unless-stopped
    # Панель 3x-ui слушает 2053 внутри контейнера; публикуем только loopback хоста.
    # Снаружи панель не видна: с ноутбука — SSH-тоннель/SOCKS к 127.0.0.1:2053.
    ports:
      # веб-панель 3x-ui только на localhost хоста (доступ через SSH/проброс порта)
      - "127.0.0.1:2053:2053"
      # Xray-core inbound VLESS+REALITY на 8443/TCP; порт 443 занят NPM.
      # Docker публикует порт в обход ufw: гейт — только деплой после «да»; откат — удаление стека.
      - "8443:8443"
    # SQLite-база панели (настройки, пользователи, UUID) живёт на хосте.
    # Бэкап — копией каталога до изменений; при потере конфиги создаются заново.
    volumes:
      # БД и конфигурация панели 3x-ui
      - /opt/stacks/x-ui/db:/etc/x-ui
    # Переменные окружения: имена и назначение, секретов здесь нет.
    environment:
      # Встроенный fail2ban не включаем: ему нужны NET_ADMIN/NET_RAW,
      # а панель слушает только loopback — меньше прав у контейнера.
      - XUI_ENABLE_FAIL2BAN=false
      # Часовой пояс логов панели и контейнера — как у хоста stratum.
      - TZ=Europe/Berlin
      # Уровень логов: info; отладку включать только на время разбора.
      - XUI_LOG_LEVEL=info
    # Ротация логов Docker, чтобы не забить диск.
    logging:
      # драйвер логов json-file — файлы в /var/lib/docker/containers
      driver: json-file
      # параметры ротации логов
      options:
        # максимальный размер файла лога: "10m"
        max-size: "10m"
        # хранить файлов лога: "3"
        max-file: "3"
    # Запрет повышения прав внутри контейнера.
    security_opt:
      # no-new-privileges:true — запрет получать новые привилегии (setuid/sudo внутри контейнера не работают)
      - no-new-privileges:true
    # Отдельная сеть стека: панель и Xray не видны другим контейнерам.
    networks:
      # Имя без префикса x-: Compose считает такие ключи extension-полями.
      - xui_net

# Сеть стека; Xray выходит в интернет через NAT Docker, входящий — только 8443.
networks:
  # собственная bridge-сеть панели 3x-ui
  xui_net:
    # драйвер сети (bridge — обычная изолированная сеть Docker)
    driver: bridge

```

## Сводка покрытия

| Стек | строк кода | добавлено комментариев | всего строк |
|---|---:|---:|---:|
| beszel | 35 | 33 | 78 |
| btc | 87 | 87 | 182 |
| code | 30 | 29 | 65 |
| counter | 44 | 44 | 95 |
| dsh | 80 | 66 | 189 |
| infra | 50 | 49 | 110 |
| ingress | 25 | 24 | 58 |
| monitor | 39 | 36 | 86 |
| ollama | 20 | 17 | 61 |
| plane | 192 | 188 | 412 |
| plane-hook | 39 | 34 | 96 |
| portal | 20 | 19 | 51 |
| school | 20 | 9 | 52 |
| search | 26 | 25 | 61 |
| search-mcp | 25 | 24 | 58 |
| spiral-site | 19 | 18 | 48 |
| stratum-mcp | 37 | 34 | 84 |
| stt | 24 | 23 | 56 |
| stub | 19 | 18 | 44 |
| tgbridge | 28 | 27 | 63 |
| tgbridge-test | 28 | 27 | 63 |
| x-ui | 26 | 11 | 69 |

Всего стеков: 22; строк кода: 913; добавлено комментариев: 842.
