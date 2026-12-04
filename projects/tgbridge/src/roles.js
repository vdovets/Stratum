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
  const configured = USER_ROLES.get(id);
  // Владельца из настроек не понижает state.roles: иначе /role <свой id> viewer
  // отнимает доступ у самого владельца — так и случилось 2026-12-05.
  if (configured === 'owner') return 'owner';
  if (state && state.roles && state.roles[id]) return state.roles[id];
  return configured || null;
}

module.exports = { roleOf };
