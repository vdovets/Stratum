/**
 * @file src/config.js
 * @role Конфигурация из env и secrets: токены, лимиты, пути, список допущенных.
 * @exports все константы конфигурации
 * @uses fs, path
 * @invariants Не содержит логики и не ходит в сеть. Секреты не логируются.
 */
const fs = require('fs');
const path = require('path');

function readEnvFile(p) {
  const out = {};
  try {
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  } catch (e) { if (e.code !== 'ENOENT') console.error('env file', p, e.message); }
  return out;
}

const cfgBridge = readEnvFile('/run/secrets/bridge.env');
const cfgDeepseek = readEnvFile('/run/secrets-deepseek/deepseek.env');
const TOKEN = cfgBridge.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
const ALLOWED = (cfgBridge.ALLOWED_CHATS || '').split(',').map(s => s.trim()).filter(Boolean);
// Разрешённые люди, а не только чаты: в группе может оказаться чужой.
// По умолчанию — личные chat_id (для лички chat_id = user_id).
// Формат: "id" (владелец) или "id:viewer" (только чтение). Можно через запятую.
const USER_ROLES = new Map();
const RAW_USERS = process.env.ALLOWED_USERS || cfgBridge.ALLOWED_USERS || ALLOWED.filter(id => !id.startsWith('-')).join(',');
for (const entry of RAW_USERS.split(',')) {
  const [id, role] = entry.trim().split(':');
  if (id) USER_ROLES.set(id.trim(), (role || 'owner').trim());
}
const ALLOWED_USERS = [...USER_ROLES.keys()];
const VIEWER_COMMANDS = new Set([
  'help', 'start', 'status', 'server', 'health', 'containers', 'certs', 'queue',
  'sessions', 'logs', 'plugins', 'files', 'backup', 'link', 'usage', 'plan', 'goal', 'deploy', 'metrics',
  'topics', 'registry', 'tags', 'tag', 'untag', 'find',   // теги: чтение; ставить может owner или grant (решает canModifyTags)
]);
const MINIAPP = cfgBridge.MINIAPP_URL || 'https://agents.offlinenet.io/';
// Портал (core.offlinenet.io) — вторая точка «триплекса»: страница тегов и её
// read-only данные. Ссылки из бота ведут сюда, когда нужен полный вид.
const PORTAL_URL = cfgBridge.PORTAL_URL || process.env.PORTAL_URL || 'https://core.offlinenet.io';
// База для ссылок на файлы репозитория в сообщениях бота: Telegram открывает
// только http(s), поэтому относительные пути превращаются в GitHub-ссылки.
const REPO_WEB = cfgBridge.REPO_WEB || process.env.REPO_WEB || 'https://github.com/vdovets/Stratum';
const DEEPSEEK_API_KEY = cfgDeepseek.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY || '';
const OPS_URL = cfgBridge.OPS_URL || '';
const OPS_TOKEN = cfgBridge.OPS_TOKEN || '';
const STATE_FILE = process.env.BRIDGE_STATE_FILE || '/data/state.json';
const WORKDIR = process.env.WORKDIR || '/workspace';
// Теги: данные лежат рядом со state.json (в проде — /data), чтобы cap и prune
// не зависели от WORKDIR; индекс и аудит — отдельные файлы, не state.json.
const TAGS_DATA_DIR = process.env.BRIDGE_DATA_DIR || path.dirname(STATE_FILE);
// Токен HTTP API тегов: файл секрета или env; без него API отвечает 401.
function readTokenFile(p) {
  try { return fs.readFileSync(p, 'utf8').trim(); } catch { return ''; }
}
const TAGS_API_TOKEN = process.env.TAGS_API_TOKEN || cfgBridge.TAGS_API_TOKEN
  || readTokenFile(process.env.TAGS_TOKEN_FILE || '/run/secrets/tags-token') || '';
// CORS — только наши страницы; localhost — для тестов и отладки.
const TAGS_CORS_ORIGINS = String(process.env.TAGS_CORS_ORIGINS
  || 'https://agents.offlinenet.io,https://core.offlinenet.io')
  .split(',').map((s) => s.trim()).filter(Boolean);
const TAGS_RATE_LIMIT = Number(process.env.TAGS_RATE_LIMIT || 30);
// Области авто-синхронизации «из коробки»: включаются в state при старте
// (дальше их можно выключать командой /sync auto, как обычно).
const AUTO_SYNC_AREAS = String(process.env.AUTO_SYNC_AREAS || cfgBridge.AUTO_SYNC_AREAS || '')
  .split(',').map((s) => s.trim()).filter(Boolean);
const API = `https://api.telegram.org/bot${TOKEN}`;
const MAX_PARALLEL = 2;
const ALERT_TOKEN = cfgBridge.ALERT_TOKEN || '';
// Токен приёмника подтверждений: пусто — проверка выключена (совместимость).
const APPROVAL_TOKEN = cfgBridge.APPROVAL_TOKEN || '';
// Транспорт: 'api' — тонкий клиент живого процесса dsh web (дуплекс),
// 'headless' — старый режим (свой процесс на сообщение), остаётся запасным.
const TRANSPORT = (process.env.BRIDGE_TRANSPORT || cfgBridge.BRIDGE_TRANSPORT || 'api').toLowerCase();
const DSH_API_BASE = cfgBridge.DSH_API_BASE || process.env.DSH_API_BASE || '';
const DSH_WEB_TOKEN_FILE = cfgBridge.DSH_WEB_TOKEN_FILE || '/root/.dsh/web-token';
const PORTAINER_TOKEN_FILE = '/run/secrets-deepseek/portainer-token';
const API_TURN_TIMEOUT_MS = Number(process.env.API_TURN_TIMEOUT_MS || cfgBridge.API_TURN_TIMEOUT_MS || 30 * 60 * 1000);
const STT_URL = process.env.STT_URL || cfgBridge.STT_URL || 'http://stt:9000';
const GROUP_ID = ALLOWED.find(id => id.startsWith('-')) || '';
// Группы по областям (задание 4): "crypto=-100123:/workspace/projects/crypto".
// Здесь только сырьё; разбор и допуск чатов — features/groups.js (один источник,
// чтобы невалидная запись не попадала в ALLOWED).
const GROUPS_RAW = String(process.env.GROUPS || cfgBridge.GROUPS || '');

// Имена тем для адресата уведомления: "inbox=-100123:77, alerts=-100123:0".
// Нужно приёмнику событий (карточка в «Входящие» при отсутствии привязки
// sessionId). Разбор — lib/topic-address.js; здесь только сырьё и результат.
const TOPIC_ALIASES_RAW = String(process.env.TOPIC_ALIASES || cfgBridge.TOPIC_ALIASES || '');
const { map: TOPIC_ALIASES, skipped: TOPIC_ALIASES_SKIPPED } = require('./lib/topic-address').parseTopicAliases(TOPIC_ALIASES_RAW);
if (TOPIC_ALIASES_SKIPPED.length) console.warn('TOPIC_ALIASES: пропущены битые записи:', TOPIC_ALIASES_SKIPPED.join(', '));

// Инструменты Telegram (задание 5): всё включается флагами, откат — флаг или
// рестарт; значение по умолчанию — включено, кроме меню-кнопки (сейчас там
// меню команд, и менять его без просьбы нельзя).
function envFlag(name, def) {
  const raw = process.env[name] !== undefined ? process.env[name] : cfgBridge[name];
  if (raw === undefined || raw === '') return def;
  return !/^(0|false|off|no)$/i.test(String(raw).trim());
}
const TELEGRAM_EPHEMERAL = envFlag('TELEGRAM_EPHEMERAL', true);
const TELEGRAM_REACTIONS = envFlag('TELEGRAM_REACTIONS', true);
const TELEGRAM_TOPIC_ICONS = envFlag('TELEGRAM_TOPIC_ICONS', true);
const TELEGRAM_INLINE = envFlag('TELEGRAM_INLINE', true);
const TELEGRAM_MENU_BUTTON = envFlag('TELEGRAM_MENU_BUTTON', false);
// Сколько живёт запасное сообщение вместо ephemeral — столько же, сколько
// весит предупреждение в чате: минута.
const EPHEMERAL_TTL_MS = Number(process.env.EPHEMERAL_TTL_MS || 60000);
// Реакции-статусы: список эмодзи в конфиге (спец. задания 5). Значение — один
// эмодзи; пустое — стадия не ставит реакцию вовсе.
const REACTION_EMOJI = {
  queued: process.env.REACTION_QUEUED || cfgBridge.REACTION_QUEUED || '🤔',
  started: process.env.REACTION_STARTED || cfgBridge.REACTION_STARTED || '👀',
  done: process.env.REACTION_DONE || cfgBridge.REACTION_DONE || '👍',
  failed: process.env.REACTION_FAILED || cfgBridge.REACTION_FAILED || '👎',
};

const PORTAINER = 'https://infra.offlinenet.io';
const PT_ENDPOINT = '3';
const TLS_HOSTS = [
  'nginx.offlinenet.io', 'infra.offlinenet.io', 'status.offlinenet.io',
  'core.offlinenet.io', 'code.offlinenet.io', 'agents.offlinenet.io',
  'beszel.offlinenet.io', 'logs.offlinenet.io', 'stratum.is',
];

module.exports = { cfgBridge, cfgDeepseek, TOKEN, ALLOWED, USER_ROLES, RAW_USERS, ALLOWED_USERS, VIEWER_COMMANDS, MINIAPP, PORTAL_URL, REPO_WEB, DEEPSEEK_API_KEY, OPS_URL, OPS_TOKEN, STATE_FILE, WORKDIR, TAGS_DATA_DIR, TAGS_API_TOKEN, TAGS_CORS_ORIGINS, TAGS_RATE_LIMIT, API, MAX_PARALLEL, ALERT_TOKEN, APPROVAL_TOKEN, AUTO_SYNC_AREAS, TRANSPORT, DSH_API_BASE, DSH_WEB_TOKEN_FILE, PORTAINER_TOKEN_FILE, API_TURN_TIMEOUT_MS, STT_URL, GROUP_ID, GROUPS_RAW, TOPIC_ALIASES, TOPIC_ALIASES_SKIPPED, TELEGRAM_EPHEMERAL, TELEGRAM_REACTIONS, TELEGRAM_TOPIC_ICONS, TELEGRAM_INLINE, TELEGRAM_MENU_BUTTON, EPHEMERAL_TTL_MS, REACTION_EMOJI, PORTAINER, PT_ENDPOINT, TLS_HOSTS };
