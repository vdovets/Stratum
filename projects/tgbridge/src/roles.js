/**
 * @file src/roles.js
 * @role Роли доступа: роль по Telegram user id (настройки + выданные в боте).
 * @exports roleOf
 * @uses config, store
 * @invariants Чужой id получает null; владелец — только из ALLOWED_USERS или выданной роли.
 */
const { USER_ROLES } = require('./config');
const { state } = require('./store');


function roleOf(userId) {
  const id = String(userId || '');
  if (!id) return null;
  if (state && state.roles && state.roles[id]) return state.roles[id];
  return USER_ROLES.get(id) || null;
}

module.exports = { roleOf };
