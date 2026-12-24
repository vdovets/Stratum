# Черновик образа нового стека DSH 0.3.x (фаза 0). Прод не использует.
# Сборка (после «да» на фазу 1): docker build -t stratum/dsh-next:0.3.0-rc.4 infra/dsh-next
# Версия ядра зафиксирована: @deepseek-ai/dsh@0.3.0-rc.4 (см. docs/dsh-next/snapshot.md).
FROM node:24-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client curl ca-certificates tesseract-ocr tesseract-ocr-rus \
 && rm -rf /var/lib/apt/lists/*
RUN npm install -g @deepseek-ai/dsh@0.3.0-rc.4 && npm cache clean --force
RUN corepack enable pnpm && corepack prepare pnpm@11.29.0 --activate && pnpm --version
RUN curl -LsSf https://astral.sh/uv/install.sh | sh
ENV PATH="/root/.local/bin:$PATH"
RUN /root/.local/bin/uv tool install --python 3.12 perplexity-web-mcp-cli
WORKDIR /workspace
ENTRYPOINT ["dsh"]
