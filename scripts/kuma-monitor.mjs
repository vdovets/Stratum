#!/usr/bin/env node
/**
 * @file scripts/kuma-monitor.mjs
 * @role Мониторы Uptime Kuma через socket.io: список, создание тестового моста, push-монитор, удаление.
 * @exports — (CLI)
 * @uses fetch, fs, WebSocket (Node 22+)
 * @invariants Логин и пароль читаются из файла и не печатаются; действия видны в UI Kuma.
 *
 * Почему socket.io, а не REST: в Kuma 2.5 API-ключ принимается только на /metrics,
 * админские действия идут через socket.io после входа по логину и паролю
 * (см. docs/kuma-monitor.md). Скрипт делает то же, что UI: login → getMonitor → add.
 *
 * Использование:
 *   node scripts/kuma-monitor.mjs list
 *   node scripts/kuma-monitor.mjs add-test [--name "Telegram bot (test)"] [--url http://tgbridge-test:8098/health]
 *   node scripts/kuma-monitor.mjs edit <id> [--url URL] [--name NAME]
 *   node scripts/kuma-monitor.mjs delete <id> --yes
 *   node scripts/kuma-monitor.mjs test-notification <id|имя>
 *   node scripts/kuma-monitor.mjs add-push --name "Антивирус сайтов (неделя)" --interval 691200 --notify Алерты
 *   node scripts/kuma-monitor.mjs push-url <id|имя> --out /tmp/dsh-secrets/kuma-antivirus-push
 *   node scripts/kuma-monitor.mjs fix-notification "Telegram · тема Алерты"   # битое поле headers
 *
 * 2FA: если на аккаунте включён TOTP, код берётся из KUMA_TOTP или из файла
 * KUMA_TOTP_FILE (его кладёт scripts/ask-secret.sh); в аргументах код не передаётся.
 *
 * Push-URL — секрет: печатается только факт записи и длина, не значение.
 *
 * Файл секретов: /run/secrets/kuma-credentials (или KUMA_CREDENTIALS_FILE):
 *   method=password
 *   username=…
 *   password=…
 */
import fs from 'node:fs';
import { applyMonitorEdits } from './lib/kuma-monitor-core.mjs';

const KUMA_BASE = process.env.KUMA_URL || 'https://status.offlinenet.io';
const CRED_FILE = process.env.KUMA_CREDENTIALS_FILE || '/run/secrets/kuma-credentials';
// JWT Kuma после удачного входа: сохраняется и переиспользуется (600).
// Зачем: коды 2FA живут 30 секунд, а на один прогон их нужно ровно один.
const JWT_FILE = process.env.KUMA_JWT_FILE || '/tmp/dsh-secrets/kuma-jwt';
const TEST_NAME = 'Telegram bot (test)';
const TEST_URL = 'http://tgbridge-test:8098/health';
const PUSH_URL_PREFIX = `${KUMA_BASE}/api/push/`;

/**
 * Код 2FA: из окружения или из файла (файл предпочтителен — не попадает в ps и историю).
 * @returns строка с кодом или пустая строка
 */
function readTotp() {
  if (process.env.KUMA_TOTP) return process.env.KUMA_TOTP;
  if (process.env.KUMA_TOTP_FILE) return fs.readFileSync(process.env.KUMA_TOTP_FILE, 'utf8').trim();
  return '';
}

/**
 * Токен push-монитора: 32 символа [A-Za-z0-9] — тот же генератор, что в UI Kuma
 * (EditMonitor.vue: pushToken = genSecret(32)). Kuma сама токен не выдаёт: значение
 * приходит в том же payload `add`, что и поля формы.
 * @param length — длина токена
 */
/**
 * Куда писать push-URL: файл 600, который читает install-antivirus-reminder.sh.
 * В значении — тот же push-токен, который монитор ждёт в `/api/push/<токен>`.
 * @returns путь файла
 */
function pushOutFile() {
  return process.env.KUMA_PUSH_OUT || '/tmp/dsh-secrets/kuma-antivirus-push';
}

/**
 * Записать push-URL в файл 600 (значение не печатается), используя токен из Kuma.
 * @param id — id монитора
 * @param knownToken — уже проверенный токен (чтобы не делать лишний запрос)
 */
async function writePushUrl(id, knownToken) {
  let token = knownToken;
  if (!token) {
    const res = await socket.emit('getMonitor', id);
    if (!res || !res.ok) throw new Error(`getMonitor: ${(res && res.msg) || 'без ответа'}`);
    token = res.monitor.pushToken;
    if (!token) throw new Error(`у монитора ${id} нет pushToken (тип ${res.monitor.type}?)`);
  }
  const out = pushOutFile();
  fs.mkdirSync(out.slice(0, out.lastIndexOf('/')) || '/tmp', { recursive: true, mode: 0o700 });
  fs.writeFileSync(out, `${PUSH_URL_PREFIX}${token}\n`, { mode: 0o600 });
  console.log(`push-URL монитора ${id} записан в ${out} (600, длина ${PUSH_URL_PREFIX.length + token.length})`);
}

/**
 * Токен push-монитора: 32 символа [A-Za-z0-9] — тот же генератор, что в UI Kuma
 * (EditMonitor.vue: pushToken = genSecret(32)). Kuma сама токен не выдаёт: значение
 * приходит в том же payload `add`, что и поля формы.
 * @param length — длина токена
 */
function genSecret(length = 32) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/**
 * Настройки канала из ответа Kuma: config приходит строкой, Buffer или {type:'Buffer',data}.
 * @param raw — запись из notificationList
 * @returns разобранный объект настроек
 */
function decodeNotificationConfig(raw) {
  let cfg = raw.config;
  if (cfg && cfg.type === 'Buffer' && Array.isArray(cfg.data)) cfg = Buffer.from(cfg.data);
  if (Buffer.isBuffer(cfg)) cfg = JSON.parse(cfg.toString('utf8'));
  if (typeof cfg === 'string') cfg = JSON.parse(cfg);
  if (!cfg || !cfg.type) throw new Error('в config канала нет type');
  return cfg;
}

/**
 * Найти канал уведомлений по id или имени.
 * @param list — notificationList из Kuma
 * @param target — id или точное имя
 */
function findNotification(list, target) {
  const raw = Object.values(list).find((n) => String(n.id) === String(target) || n.name === target);
  if (!raw) throw new Error(`канал «${target}» не найден`);
  return raw;
}

/**
 * Почему канал «Telegram · тема Алерты» молчит: провайдер `webhook` делает
 * JSON.parse(webhookAdditionalHeaders), а в старых записях Kuma там объект —
 * в журнале «Error: Additional Headers is not a valid JSON», уведомление не уходит.
 * @param cfg — настройки канала (меняются на месте)
 * @returns true, если поле исправлено
 */
function normalizeHeaders(cfg) {
  const headers = cfg.webhookAdditionalHeaders;
  if (headers === undefined || headers === null || typeof headers === 'string') return false;
  cfg.webhookAdditionalHeaders = JSON.stringify(headers);
  return true;
}

function readCredentials() {
  const kv = Object.fromEntries(
    fs.readFileSync(CRED_FILE, 'utf8').split('\n').filter(Boolean)
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
      }));
  if (kv.method !== 'password' || !kv.username || !kv.password) {
    throw new Error(`в ${CRED_FILE} нужен method=password, username и password`);
  }
  return kv;
}

/** Минимальный клиент Engine.IO v4 / Socket.IO поверх WebSocket, только ack-вызовы. */
class KumaSocket {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.nextId = 0;
    this.pending = new Map();
    this.loggedIn = false;
    this.list = null;
    this.listWaiters = [];
    this.notifications = null;
    this.notificationWaiters = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${this.url}/socket.io/?EIO=4&transport=websocket`);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('таймаут подключения к Kuma')), 15000);
      ws.onerror = () => { clearTimeout(timer); reject(new Error('WebSocket: ошибка соединения')); };
      ws.onclose = (e) => {
        clearTimeout(timer);
        if (!this.loggedIn) reject(new Error(`WebSocket закрыт (${e.code})`));
      };
      ws.onmessage = (ev) => {
        const data = String(ev.data);
        if (data === '2') { ws.send('3'); return; }
        if (data.startsWith('0')) { ws.send('40'); return; }
        if (data.startsWith('40') && !this.loggedIn) { clearTimeout(timer); this.loggedIn = true; resolve(); return; }
        if (data.startsWith('42')) {
          try {
            const [event, payload] = JSON.parse(data.slice(2));
            if (event === 'monitorList') {
              this.list = payload;
              for (const wake of this.listWaiters.splice(0)) wake(payload);
            }
            if (event === 'notificationList') {
              this.notifications = payload;
              for (const wake of this.notificationWaiters.splice(0)) wake(payload);
            }
          } catch {}
          return;
        }
        const ack = data.match(/^43(\d+)(.*)$/);
        if (ack) {
          const id = Number(ack[1]);
          const resolveAck = this.pending.get(id);
          if (!resolveAck) return;
          this.pending.delete(id);
          try { resolveAck(JSON.parse(ack[2])[0]); } catch (e) { resolveAck({ ok: false, msg: `ack: ${e.message}` }); }
        }
      };
    });
  }

  /**
   * Вызов события Kuma с произвольным числом аргументов: socket.io отдаёт серверу
   * ack-функцию последним параметром, поэтому `addNotification` с `(notification,
   * notificationID, callback)` иначе получил бы в notificationID функцию.
   * @param event — имя события
   * @param args — аргументы по порядку
   */
  emitArgs(event, args) {
    const id = ++this.nextId;
    this.ws.send(`42${id}${JSON.stringify([event, ...args])}`);
    return this.waitAck(event, id);
  }

  emit(event, payload) {
    return this.emitArgs(event, [payload]);
  }

  waitAck(event, id) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`таймаут ответа Kuma на ${event}`));
      }, 20000);
      this.pending.set(id, (value) => { clearTimeout(timer); resolve(value); });
    });
  }

  close() { try { this.ws && this.ws.close(); } catch {} }

  /** Вход по сохранённому JWT Kuma: без пароля и без кода 2FA (ключ живёт до смены пароля). */
  async loginByToken(jwt) {
    const res = await this.emit('loginByToken', jwt);
    if (!res || !res.ok) throw new Error(`логин по токену не удался: ${(res && res.msg) || 'без ответа'}`);
    return res;
  }

  async login(username, password, token = '') {
    const res = await this.emit('login', { username, password, token });
    if (res && res.tokenRequired) {
      throw new Error(token
        ? 'Kuma: TOTP-код не принят (проверь код и время)'
        : 'на аккаунте Kuma включена 2FA: передай KUMA_TOTP=<6 цифр> или добавь монитор в UI');
    }
    if (!res || !res.ok) throw new Error(`вход в Kuma не удался: ${(res && res.msg) || 'без ответа'}`);
    return res;
  }

  /** Каналы уведомлений: Kuma присылает их сама после входа. */
  notificationList() {
    if (this.notifications) return Promise.resolve(this.notifications);
    return new Promise((resolve, reject) => {
      // 45 с вместо 15: после входа Kuma шлёт heartbeat'ы по всем мониторам,
      // и список каналов приходит последним — на стенде это дольше 15 с.
      const timer = setTimeout(() => reject(new Error('Kuma не прислала notificationList')), 45000);
      this.notificationWaiters.push((payload) => { clearTimeout(timer); resolve(payload); });
    });
  }

  /** Полный список мониторов: Kuma присылает его сама после входа. */
  monitorList() {
    if (this.list) return Promise.resolve(this.list);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Kuma не прислала monitorList')), 45000);
      this.listWaiters.push((payload) => { clearTimeout(timer); resolve(payload); });
    });
  }
}

/** Убрать из карточки монитора то, что не является полем модели (UI-вычисляемое). */
function monitorPayload(template, { name, url }) {
  // Поля, которых нет в таблице monitor: их считает UI. id ставит база,
  // accepted_statuscodes и notificationIDList обработчик add разбирает сам.
  const drop = new Set(['id', 'path', 'pathName', 'childrenIDs', 'forceInactive',
    'tags', 'maintenance', 'screenshot', 'includeSensitiveData']);
  const payload = {};
  for (const [key, value] of Object.entries(template)) {
    if (!drop.has(key)) payload[key] = value;
  }
  payload.name = name;
  payload.url = url;
  payload.active = true;
  payload.description = 'Тестовый мост tgbridge-test (см. docs/kuma-monitor.md)';
  return payload;
}

const [cmd, ...args] = process.argv.slice(2);

function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

const kv = readCredentials();
const socket = new KumaSocket(KUMA_BASE);

try {
  await socket.connect();
  // Сначала пробуем сохранённый токен: тогда код 2FA вообще не нужен.
  let loggedInByToken = false;
  if (fs.existsSync(JWT_FILE)) {
    const saved = fs.readFileSync(JWT_FILE, 'utf8').trim();
    if (saved) {
      try {
        await socket.loginByToken(saved);
        loggedInByToken = true;
      } catch (e) {
        console.error(`kuma: сохранённый токен не подошёл (${e.message}) — вхожу по паролю`);
      }
    }
  }
  if (!loggedInByToken) {
    const res = await socket.login(kv.username, kv.password, readTotp());
    if (res && res.token) {
      fs.mkdirSync(JWT_FILE.slice(0, JWT_FILE.lastIndexOf('/')) || '/tmp', { recursive: true, mode: 0o700 });
      fs.writeFileSync(JWT_FILE, res.token, { mode: 0o600 });
      console.log(`токен Kuma сохранён в ${JWT_FILE} (600): следующие прогоны без 2FA`);
    }
  }
  if (cmd === 'list') {
    const list = await socket.monitorList();
    const rows = Object.values(list).sort((a, b) => a.id - b.id);
    for (const m of rows) console.log(`${m.id}\t${m.name}\t${m.active ? 'on' : 'off'}\t${m.url || m.type}`);
    console.log(`всего: ${rows.length}`);
  } else if (cmd === 'add-test') {
    const name = arg('name', TEST_NAME);
    const url = arg('url', TEST_URL);
    const list = await socket.monitorList();
    const exists = Object.values(list).find((m) => m.name === name);
    if (exists) {
      console.log(`монитор «${name}» уже есть: id ${exists.id}, ${exists.url || exists.type}`);
      process.exit(0);
    }
    const template = Object.values(list).find((m) => m.name === 'Telegram-бот' || m.name === 'Telegram bot');
    if (!template) throw new Error('не нашёл прод-монитор «Telegram bot» как образец');
    const res = await socket.emit('add', monitorPayload(template, { name, url }));
    if (!res || !res.ok) throw new Error(`add: ${(res && res.msg) || 'без ответа'}`);
    console.log(`монитор «${name}» создан: id ${res.monitorID}, ${url}`);
  } else if (cmd === 'setup-plane') {
    // Один вход = один код 2FA: канал, монитор и тестовое уведомление за раз.
    // Повторный запуск идемпотентен — уже созданное пропускается.
    const channelName = arg('channel', 'Plane-hook · тема Дела');
    const hookUrl = arg('url', 'http://plane-hook:8080/kuma');
    const tokenFile = arg('token-file', '/tmp/dsh-secrets/plane-kuma-token');
    const monitorName = arg('monitor', 'Plane CE (plane.offlinenet.io)');
    const monitorUrl = arg('monitor-url', 'https://plane.offlinenet.io');
    const interval = Number(arg('interval', '120'));

    let channels = Object.values(await socket.notificationList());
    let channel = channels.find((n) => n.name === channelName);
    if (channel) {
      console.log(`канал уже есть: «${channelName}» (id ${channel.id})`);
    } else {
      const template = channels.find((n) => /Алерты/.test(String(n.name))) || channels[0];
      if (!template) throw new Error('в Kuma нет ни одного канала — создай первый в UI');
      const token = fs.readFileSync(tokenFile, 'utf8').trim();
      if (!token) throw new Error(`пустой токен в ${tokenFile}`);
      const cfg = decodeNotificationConfig(template);
      // Второй аргумент обязателен: Kuma ждёт (notification, notificationID, callback).
      // С одним аргументом socket.io подставляет ack на место notificationID — Kuma
      // уходит в поиск по функции вместо создания и не отвечает вовсе.
      const res = await socket.emitArgs('addNotification', [{
        ...cfg, type: 'webhook', name: channelName, active: true, isDefault: false,
        webhookURL: hookUrl, webhookContentType: 'json',
        webhookAdditionalHeaders: JSON.stringify({ 'X-Kuma-Token': token }),
      }, null]);
      if (!res || !res.ok) throw new Error(`addNotification: ${(res && res.msg) || 'без ответа'}`);
      socket.notifications = null;
      channels = Object.values(await socket.notificationList());
      channel = channels.find((n) => n.name === channelName);
      if (!channel) throw new Error('канал создан, но не виден в списке — обнови Kuma');
      console.log(`канал создан: «${channelName}» (id ${channel.id}) → ${hookUrl}`);
    }

    const monitors = await socket.monitorList();
    const existing = Object.values(monitors).find((m) => m.name === monitorName);
    if (existing) {
      console.log(`монитор уже есть: «${monitorName}» (id ${existing.id})`);
    } else {
      const template = Object.values(monitors).find((m) => m.type === 'http' && m.active);
      if (!template) throw new Error('не нашёл активный HTTP-монитор как образец');
      const payload = monitorPayload(template, { name: monitorName, url: monitorUrl });
      Object.assign(payload, {
        type: 'http', method: 'GET', interval, retryInterval: 60, maxretries: 0,
        description: 'Plane CE: код 200 и срок сертификата (docs/plane-telegram.md)',
        notificationIDList: { [channel.id]: true },
      });
      const res = await socket.emit('add', payload);
      if (!res || !res.ok) throw new Error(`add (http): ${(res && res.msg) || 'без ответа'}`);
      const check = await socket.emit('getMonitor', res.monitorID);
      const bound = check && check.ok && Object.keys(check.monitor.notificationIDList || {}).includes(String(channel.id));
      console.log(`монитор создан: «${monitorName}» (id ${res.monitorID}, ${interval} с), канал ${bound ? 'привязан' : 'НЕ привязан'}`);
      if (!bound) throw new Error('канал не привязался к монитору');
    }

    const testRaw = findNotification(await socket.notificationList(), channelName);
    const testCfg = decodeNotificationConfig(testRaw);
    normalizeHeaders(testCfg);
    const test = await socket.emit('testNotification', { ...testCfg, id: testRaw.id, name: testRaw.name, active: testRaw.active });
    if (!test || !test.ok) throw new Error(`testNotification: ${(test && test.msg) || 'без ответа'}`);
    console.log('тестовое уведомление отправлено — проверь тему «Дела»');
  } else if (cmd === 'add-webhook') {
    // Канал-вебхук на наш приёмник (plane-hook): токен читается из файла и в вывод не попадает.
    const name = arg('name', 'Plane-hook · тема Дела');
    const url = arg('url', 'http://plane-hook:8080/kuma');
    const tokenFile = arg('token-file', '/tmp/dsh-secrets/plane-kuma-token');
    const headerName = arg('header', 'X-Kuma-Token');
    const channels = Object.values(await socket.notificationList());
    const exists = channels.find((n) => n.name === name);
    if (exists) {
      console.log(`канал «${name}» уже есть: id ${exists.id}`);
      process.exit(0);
    }
    const template = channels.find((n) => /Алерты/.test(String(n.name))) || channels[0];
    if (!template) throw new Error('в Kuma нет ни одного канала — создай первый в UI');
    const token = fs.readFileSync(tokenFile, 'utf8').trim();
    if (!token) throw new Error(`пустой токен в ${tokenFile}`);
    const cfg = decodeNotificationConfig(template);
    const payload = {
      ...cfg,
      type: 'webhook',
      name,
      active: true,
      isDefault: false,
      webhookURL: url,
      webhookContentType: 'json',
      webhookAdditionalHeaders: JSON.stringify({ [headerName]: token }),
    };
    // (notification, notificationID, callback) — без второго аргумента Kuma не отвечает.
    const res = await socket.emitArgs('addNotification', [payload, null]);
    if (!res || !res.ok) throw new Error(`addNotification: ${(res && res.msg) || 'без ответа'}`);
    socket.notifications = null;
    const after = Object.values(await socket.notificationList()).find((n) => n.name === name);
    console.log(`канал «${name}» создан: id ${after ? after.id : '?'} → ${url} (заголовок ${headerName})`);
  } else if (cmd === 'add-http') {
    // HTTP-монитор по образцу рабочего: интервал и коды берём из шаблона, канал — по имени.
    const name = arg('name', 'Plane CE (plane.offlinenet.io)');
    const url = arg('url', 'https://plane.offlinenet.io');
    const interval = Number(arg('interval', '120'));
    const notify = arg('notify', 'Plane-hook');
    const list = await socket.monitorList();
    const exists = Object.values(list).find((m) => m.name === name);
    if (exists) {
      console.log(`монитор «${name}» уже есть: id ${exists.id}, ${exists.url || exists.type}`);
      process.exit(0);
    }
    const template = Object.values(list).find((m) => m.type === 'http' && m.active);
    if (!template) throw new Error('не нашёл активный HTTP-монитор как образец');
    const channel = Object.values(await socket.notificationList()).find((n) => String(n.name).includes(notify));
    if (!channel) throw new Error(`канал уведомлений «${notify}» не найден`);
    const payload = monitorPayload(template, { name, url });
    Object.assign(payload, {
      type: 'http',
      method: 'GET',
      interval,
      retryInterval: 60,
      maxretries: 0,
      description: 'Plane CE: код 200 и срок сертификата (docs/plane-telegram.md)',
      notificationIDList: { [channel.id]: true },
    });
    const res = await socket.emit('add', payload);
    if (!res || !res.ok) throw new Error(`add (http): ${(res && res.msg) || 'без ответа'}`);
    const check = await socket.emit('getMonitor', res.monitorID);
    if (!check || !check.ok) throw new Error(`getMonitor: ${(check && check.msg) || 'без ответа'}`);
    const bound = Object.keys(check.monitor.notificationIDList || {}).includes(String(channel.id));
    console.log(`монитор «${name}» создан: id ${res.monitorID}, интервал ${interval} с, канал «${channel.name}» ${bound ? 'привязан' : 'НЕ привязан'}`);
  } else if (cmd === 'add-push') {
    // Push-монитор: тип `push`, интервал задаётся в секундах, токен генерирует клиент
    // (так же делает UI Kuma), URL пинга — `${KUMA_BASE}/api/push/<токен>`.
    const name = arg('name', 'Антивирус сайтов (неделя)');
    const interval = Number(arg('interval', '691200'));
    const notify = arg('notify', 'Алерты');
    const description = arg('description', 'Напоминание раз в неделю: Рег.ру → Хостинг → Антивирус (docs/kuma-antivirus.md)');
    const list = await socket.monitorList();
    const exists = Object.values(list).find((m) => m.name === name);
    if (exists) {
      console.log(`монитор «${name}» уже есть: id ${exists.id}, type ${exists.type}`);
      await writePushUrl(exists.id);
      process.exit(0);
    }
    const template = Object.values(list).find((m) => m.name === 'Telegram-бот' || m.name === 'Telegram bot');
    if (!template) throw new Error('не нашёл прод-монитор «Telegram bot» как образец');
    const channels = Object.values(await socket.notificationList());
    const channel = channels.find((n) => String(n.name).includes(notify));
    if (!channel) throw new Error(`канал уведомлений «${notify}» не найден`);
    const token = genSecret(32);
    const payload = monitorPayload(template, { name, url: '' });
    Object.assign(payload, {
      type: 'push',
      url: '',
      interval,
      retryInterval: 60,
      maxretries: 0,
      resendInterval: 0,
      pushToken: token,
      description,
      notificationIDList: { [channel.id]: true },
    });
    const res = await socket.emit('add', payload);
    if (!res || !res.ok) throw new Error(`add (push): ${(res && res.msg) || 'без ответа'}`);
    const check = await socket.emit('getMonitor', res.monitorID);
    if (!check || !check.ok) throw new Error(`getMonitor: ${(check && check.msg) || 'без ответа'}`);
    if (check.monitor.pushToken !== token) {
      throw new Error('Kuma сохранила не тот pushToken — пинг по URL не заработает');
    }
    console.log(`push-монитор «${name}» создан: id ${res.monitorID}, интервал ${interval} с, канал «${channel.name}», токен сохранён (${token.length} симв.)`);
    // Токен уже проверен через getMonitor — сразу же кладём URL в файл: одно окно 2FA
    // не тратится на второй вход.
    await writePushUrl(res.monitorID, token);
    console.log(`URL для таймера: ${PUSH_URL_PREFIX}<токен> (записан в ${pushOutFile()})`);
  } else if (cmd === 'push-url') {
    // Выгрузить push-URL в файл 600, не печатая значение: его читает таймер на хосте.
    const target = args[0];
    if (!target) throw new Error('usage: push-url <id|имя> [--out ФАЙЛ]');
    const out = arg('out', '/tmp/dsh-secrets/kuma-antivirus-push');
    const list = await socket.monitorList();
    const found = Object.values(list).find((m) => String(m.id) === String(target) || m.name === target);
    if (!found) throw new Error(`монитор «${target}» не найден`);
    const res = await socket.emit('getMonitor', found.id);
    if (!res || !res.ok) throw new Error(`getMonitor: ${(res && res.msg) || 'без ответа'}`);
    if (!res.monitor.pushToken) throw new Error(`у монитора ${found.id} нет pushToken (тип ${res.monitor.type}?)`);
    const url = `${PUSH_URL_PREFIX}${res.monitor.pushToken}`;
    fs.mkdirSync(out.slice(0, out.lastIndexOf('/')) || '/tmp', { recursive: true, mode: 0o700 });
    fs.writeFileSync(out, `${url}\n`, { mode: 0o600 });
    console.log(`push-URL монитора ${found.id} записан в ${out} (600, длина ${url.length})`);
  } else if (cmd === 'add-email-alert') {
    // Канал-почта для напоминаний (сертификаты и прочие сроки): тема письма
    // помечается тегом [ALERT], чтобы фильтры работали без разбора тела.
    const name = arg('name', 'Почта alert@ (ALERT)');
    const host = arg('host', 'smtp.yandex.ru');
    const port = Number(arg('port', '465'));
    const user = arg('user', 'stratum@stratum.is');
    const to = arg('to', 'alert@stratum.is');
    const passFile = arg('pass-file', '/run/secrets/yandex-smtp');
    const subject = arg('subject', '[ALERT][kuma] {{ monitorJSON.name }} — {{ msg }}');
    const attachTo = (arg('monitors', '') || '').split(',').map((s) => s.trim()).filter(Boolean);

    // Файл секрета бывает двух видов: голый пароль или key=value (yandex-smtp).
    const raw = fs.existsSync(passFile) ? fs.readFileSync(passFile, "utf8") : "";
    const kv = Object.fromEntries(raw.split("\n").filter(Boolean).map((line) => {
      const i = line.indexOf("=");
      return i > 0 ? [line.slice(0, i).trim(), line.slice(i + 1).trim()] : ["", ""];
    }).filter(([k]) => k));
    const password = kv.password || (raw && !raw.includes("=") ? raw.trim() : "");
    if (!password) throw new Error(`нет пароля приложения в ${passFile}`);
    const smtpHost = kv.host || host;
    const smtpPort = Number(kv.port || port);
    const smtpUser = kv.user || user;
    const smtpFrom = kv.from || smtpUser;

    let channels = Object.values(await socket.notificationList());
    let channel = channels.find((n) => n.name === name);
    if (!channel) {
      const payload = {
        type: 'smtp', name, active: true, isDefault: false,
        smtpHost: smtpHost, smtpPort: smtpPort, smtpSecure: true, smtpIgnoreTLSError: false,
        smtpUsername: smtpUser, smtpPassword: password, smtpFrom: smtpFrom, smtpTo: to,
        smtpCC: '', smtpBCC: '',
        customSubject: subject, customBody: '', htmlBody: false,
      };
      const res = await socket.emitArgs('addNotification', [payload, null]);
      if (!res || !res.ok) throw new Error(`addNotification (smtp): ${(res && res.msg) || 'без ответа'}`);
      socket.notifications = null;
      channels = Object.values(await socket.notificationList());
      channel = channels.find((n) => n.name === name);
      if (!channel) throw new Error('канал создан, но не виден в списке');
      console.log(`канал «${name}» создан: id ${channel.id} → ${to}, тема «${subject}»`);
    } else {
      // Пароль и адреса могли поменяться — обновляем существующий канал.
      const cfg = decodeNotificationConfig(channel);
      const updated = {
        ...cfg, type: "smtp", name, active: true, isDefault: false,
        smtpHost: smtpHost, smtpPort: smtpPort, smtpSecure: true, smtpIgnoreTLSError: false,
        smtpUsername: smtpUser, smtpPassword: password, smtpFrom: smtpFrom, smtpTo: to,
        customSubject: subject, customBody: "", htmlBody: false,
      };
      const res = await socket.emitArgs("addNotification", [updated, channel.id]);
      if (!res || !res.ok) throw new Error(`addNotification (smtp, update): ${(res && res.msg) || "без ответа"}`);
      socket.notifications = null;
      console.log(`канал «${name}» обновлён: id ${channel.id}`);
    }

    if (attachTo.length) {
      const monitors = Object.values(await socket.monitorList());
      for (const target of attachTo) {
        const mon = monitors.find((m) => String(m.id) === target || m.name === target);
        if (!mon) { console.log(`монитор «${target}» не найден — пропускаю`); continue; }
        const full = await socket.emit('getMonitor', mon.id);
        if (!full || !full.ok) { console.log(`getMonitor ${mon.id}: без ответа`); continue; }
        const bean = full.monitor;
        bean.notificationIDList = { ...(bean.notificationIDList || {}), [channel.id]: true };
        const saved = await socket.emit('editMonitor', bean);
        console.log(`монитор ${mon.id} «${mon.name}»: канал ${saved && saved.ok ? 'привязан' : 'НЕ привязан'}`);
      }
    }
  } else if (cmd === "attach") {
    // Привязать канал к монитору по именам (или id) — без UI.
    const target = args[0];
    const channelName = arg("channel", "");
    if (!target || !channelName) throw new Error("usage: attach <монитор> --channel <имя канала>");
    const list = await socket.monitorList();
    const mon = Object.values(list).find((m) => String(m.id) === target || m.name === target);
    if (!mon) throw new Error(`монитор «${target}» не найден`);
    const channel = Object.values(await socket.notificationList()).find((n) => String(n.id) === channelName || n.name === channelName);
    if (!channel) throw new Error(`канал «${channelName}» не найден`);
    const full = await socket.emit("getMonitor", mon.id);
    if (!full || !full.ok) throw new Error(`getMonitor: ${(full && full.msg) || "без ответа"}`);
    const bean = full.monitor;
    bean.notificationIDList = { ...(bean.notificationIDList || {}), [channel.id]: true };
    const saved = await socket.emit("editMonitor", bean);
    if (!saved || !saved.ok) throw new Error(`editMonitor: ${(saved && saved.msg) || "без ответа"}`);
    console.log(`монитор ${mon.id} «${mon.name}»: канал «${channel.name}» привязан`);
  } else if (cmd === 'status') {
    // Состояние монитора и последний heartbeat — без UI: то же, что видно в карточке Kuma.
    const target = args[0];
    if (!target) throw new Error('usage: status <id|имя>');
    const list = await socket.monitorList();
    const found = Object.values(list).find((m) => String(m.id) === String(target) || m.name === target);
    if (!found) throw new Error(`монитор «${target}» не найден`);
    const mon = await socket.emit('getMonitor', found.id);
    if (!mon || !mon.ok) throw new Error(`getMonitor: ${(mon && mon.msg) || 'без ответа'}`);
    // В этой Kuma (1.x) списки `monitorHeartbeatList*` не отвечают: ack-таймаут
    // 20 с на событие, то есть `status` стал бы 40-секундной командой. Поэтому
    // берём только важные heartbeat'ы (смену состояния) и называем их честно:
    // «последняя проверка (важная)». Задача «показать последний пуш» — в бэклоге.
    const beats = await socket.emitArgs('monitorImportantHeartbeatListPaged', [found.id, 0, 1]);
    const last = Array.isArray(beats) ? beats[0] : ((beats && beats.data) || [])[0] || null;
    const state = !last ? 'нет heartbeat' : (Number(last.status) === 1 ? 'UP' : 'DOWN');
    console.log(`монитор ${found.id}: «${mon.monitor.name}» ${state}`);
    const resend = Number(mon.monitor.resendInterval || 0);
    console.log(`URL: ${mon.monitor.url || mon.monitor.type} · интервал ${mon.monitor.interval} с · активен: ${mon.monitor.active ? 'да' : 'нет'} · resend: ${resend || 'выкл'}`);
    console.log(`каналы: ${Object.keys(mon.monitor.notificationIDList || {}).join(', ') || 'нет'}`);
    if (last) console.log(`последняя проверка (важная): ${last.time} · код ${last.status} · ${(last.msg || '').slice(0, 80)}`);
  } else if (cmd === 'test-notification') {
    const target = args[0];
    if (!target) throw new Error('usage: test-notification <id|имя>');
    const raw = findNotification(await socket.notificationList(), target);
    const cfg = decodeNotificationConfig(raw);
    // Если поле хранится объектом — шлём его строкой, иначе провайдер упадёт на JSON.parse.
    normalizeHeaders(cfg);
    const notification = { ...cfg, id: raw.id, name: raw.name, active: raw.active };
    const res = await socket.emit('testNotification', notification);
    if (!res || !res.ok) throw new Error(`testNotification: ${(res && res.msg) || 'без ответа'}`);
    console.log(`тестовое уведомление «${notification.name}» отправлено`);
  } else if (cmd === 'fix-notification') {
    // Починить канал, который молчит из-за webhookAdditionalHeaders объектом (см. normalizeHeaders).
    const target = args[0];
    if (!target) throw new Error('usage: fix-notification <id|имя>');
    const raw = findNotification(await socket.notificationList(), target);
    const cfg = decodeNotificationConfig(raw);
    if (!normalizeHeaders(cfg)) {
      console.log(`канал «${raw.name}»: исправлять нечего — webhookAdditionalHeaders уже строка или пусто`);
      process.exit(0);
    }
    const payload = { ...cfg, id: raw.id, name: raw.name, active: raw.active, isDefault: raw.isDefault };
    socket.notifications = null;   // после save Kuma пришлёт свежий notificationList
    const res = await socket.emitArgs('addNotification', [payload, raw.id]);
    if (!res || !res.ok) throw new Error(`addNotification: ${(res && res.msg) || 'без ответа'}`);
    const fresh = decodeNotificationConfig(findNotification(await socket.notificationList(), target));
    if (typeof fresh.webhookAdditionalHeaders !== 'string') {
      throw new Error('Kuma сохранила поле не строкой — канал всё ещё сломан');
    }
    console.log(`канал «${raw.name}» (id ${raw.id}) исправлен: webhookAdditionalHeaders теперь JSON-строка`);
    // Сводка по каналам: заодно видно, не появилось ли дубля после правки.
    for (const item of Object.values(await socket.notificationList())) {
      let kind = 'нет';
      try {
        const headers = decodeNotificationConfig(item).webhookAdditionalHeaders;
        if (headers !== undefined && headers !== null) kind = typeof headers;
      } catch { kind = '?'; }
      console.log(`  канал ${item.id}: «${item.name}» (${item.active ? 'on' : 'off'}), headers: ${kind}`);
    }
  } else if (cmd === 'edit') {
    // Правка идёт по полной карточке getMonitor: editMonitor сохраняет объект целиком,
    // а сокращённая запись из monitorList теряет поля и может обнулить retries/resend.
    const id = Number(args[0]);
    if (!Number.isInteger(id)) throw new Error('usage: edit <id> [--url URL] [--name NAME] [--resend N] [--interval SEC]');
    const full = await socket.emit('getMonitor', id);
    if (!full || !full.ok) throw new Error(`getMonitor: ${(full && full.msg) || 'без ответа'}`);
    const { next, changed } = applyMonitorEdits(full.monitor, {
      url: arg('url', ''),
      name: arg('name', ''),
      resend: arg('resend', null),
      interval: arg('interval', null),
    });
    const res = await socket.emit('editMonitor', next);
    if (!res || !res.ok) throw new Error(`editMonitor: ${(res && res.msg) || 'без ответа'}`);
    const detail = changed
      .map((field) => (field === 'interval' ? `interval → ${next.interval} с` : field === 'resendInterval' ? `resend → ${next.resendInterval}` : field))
      .join(', ');
    console.log(`монитор ${id} «${next.name}» обновлён: ${detail}`);
  } else if (cmd === 'delete') {
    const id = Number(args[0]);
    if (!Number.isInteger(id)) throw new Error('usage: delete <id> --yes');
    if (!args.includes('--yes')) throw new Error('удаление монитора: повтори с --yes');
    const res = await socket.emitArgs('deleteMonitor', [id, false]);
    if (!res || !res.ok) throw new Error(`delete: ${(res && res.msg) || 'без ответа'}`);
    console.log(`монитор ${id} удалён`);
  } else {
    throw new Error('usage: node scripts/kuma-monitor.mjs list|add-test|edit <id>|delete <id> --yes');
  }
} catch (e) {
  console.error('kuma:', e.message);
  process.exit(1);
} finally {
  socket.close();
}
