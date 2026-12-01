/**
 * @file bridge.js
 * @role Точка входа контейнера: /app/bridge.js → /app/src/main.js. Кода здесь нет, только загрузка.
 * @exports —
 * @uses src/main.js
 * @invariants Путь /app/bridge.js зафиксирован в docker-compose и в scripts/deploy-tgbridge.sh.
 */
require('./src/main.js');
