# Образ агентской среды Stratum: DSH (web/headless) + утилиты + Perplexity MCP.
#
# До 14.12 этот файл жил только на хосте (`/opt/stacks/dsh/Dockerfile`), поэтому
# сборка была невоспроизводимой, а в образе не оказалось `pnpm` — штатный
# установщик плагинов падал с `spawn pnpm ENOENT`, и его пришлось ставить в
# контейнер руками. Теперь файл в репозитории и собирает то же самое плюс `pnpm`.
#
# Как применить (только после «да» и с бэкапом профиля):
#   1) на хосте: `docker build -t stratum/dsh:<новая-метка> /opt/stacks/dsh`;
#   2) проверить в контейнере `pnpm --version` и `dsh --version`;
#   3) подменить тег в `infra/dsh/docker-compose.yml` и пересоздать стек в Portainer;
#   4) после старта — `/health`, вход, список плагинов. Откат — прежняя метка образа.
# Версия ядра закреплена: обновлять её — отдельное решение.
FROM node:24-slim

# tesseract + rus — OCR картинок без vision (16.12.2026; живой контейнер ставит scripts/install-ocr.sh).
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client curl ca-certificates tesseract-ocr tesseract-ocr-rus \
 && rm -rf /var/lib/apt/lists/*

# Ядро DSH — версия закреплена; менять только вместе с записью в docs/.
RUN npm install -g @deepseek-ai/dsh@0.2.2-rc.5 && npm cache clean --force

# pnpm нужен штатному установщику плагинов DSH (`dsh plugin … add`), который
# вызывает его напрямую. Без него любая установка бандла падает на spawn.
RUN corepack enable pnpm && corepack prepare pnpm@11.29.0 --activate \
 && pnpm --version

# uv — менеджер Python-инструментов; через него ставится Perplexity MCP.
RUN curl -LsSf https://astral.sh/uv/install.sh | sh
ENV PATH="/root/.local/bin:$PATH"
RUN /root/.local/bin/uv tool install --python 3.12 perplexity-web-mcp-cli

WORKDIR /workspace
ENTRYPOINT ["dsh"]
