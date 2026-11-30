# Collector image: TypeScript build, then a distroless-like runtime on the same
# node base. Version pinned in infra/crypto/docker-compose.yml.
FROM node:24.22.3-alpine3.24 AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY sql ./sql
RUN npm run build

FROM node:24.22.3-alpine3.24 AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    CONFIG_PATH=/app/config.yml

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY --from=build /app/sql ./sql

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
