FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=8099 \
    DATA_DIR=/data

WORKDIR /app

COPY package.json ./
COPY server.mjs ./
COPY src ./src
COPY public ./public

RUN mkdir -p /data && chown -R node:node /app /data

USER node

EXPOSE 8099

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

CMD ["node", "server.mjs"]
