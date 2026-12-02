# Браузерный полигон журнала: Playwright + Chromium + модуль playwright.
# Собирать на stratum: docker build -t stratum/journal-tests:1.0 infra/journal-tests
FROM mcr.microsoft.com/playwright:v1.49.1-jammy
RUN npm install -g playwright@1.49.1 --no-fund --no-audit
ENV NODE_PATH=/usr/lib/node_modules
