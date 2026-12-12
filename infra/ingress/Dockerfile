# Приёмник событий: только node и наш код, ничего больше.
FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY src ./src
COPY server.js ./

# Не root: двери в интернет root не нужен.
USER node

EXPOSE 8099
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8099/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
