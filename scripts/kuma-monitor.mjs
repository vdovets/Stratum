#!/usr/bin/env node
/**
 * @file scripts/kuma-monitor.mjs
 * @role Мониторы Uptime Kuma через socket.io: список, создание тестового моста, удаление.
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
 *
 * Файл секретов: /run/secrets/kuma-credentials (или KUMA_CREDENTIALS_FILE):
 *   method=password
 *   username=…
 *   password=…
 */
import fs from 'node:fs';

const KUMA_BASE = process.env.KUMA_URL || 'https://status.offlinenet.io';
const CRED_FILE = process.env.KUMA_CREDENTIALS_FILE || '/run/secrets/kuma-credentials';
const TEST_NAME = 'Telegram bot (test)';
const TEST_URL = 'http://tgbridge-test:8098/health';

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

  emit(event, payload) {
    const id = ++this.nextId;
    this.ws.send(`42${id}${JSON.stringify([event, payload])}`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`таймаут ответа Kuma на ${event}`));
      }, 20000);
      this.pending.set(id, (value) => { clearTimeout(timer); resolve(value); });
    });
  }

  close() { try { this.ws && this.ws.close(); } catch {} }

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
      const timer = setTimeout(() => reject(new Error('Kuma не прислала notificationList')), 15000);
      this.notificationWaiters.push((payload) => { clearTimeout(timer); resolve(payload); });
    });
  }

  /** Полный список мониторов: Kuma присылает его сама после входа. */
  monitorList() {
    if (this.list) return Promise.resolve(this.list);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Kuma не прислала monitorList')), 15000);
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
  await socket.login(kv.username, kv.password, process.env.KUMA_TOTP || '');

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
  } else if (cmd === 'test-notification') {
    const target = args[0];
    if (!target) throw new Error('usage: test-notification <id|имя>');
    const list = await socket.notificationList();
    const raw = Object.values(list).find(
      (n) => String(n.id) === String(target) || n.name === target);
    if (!raw) throw new Error(`канал «${target}» не найден`);
    // Kuma хранит настройки канала в config: в сокете это Buffer или {type:"Buffer",data}.
    let cfg = raw.config;
    if (cfg && cfg.type === 'Buffer' && Array.isArray(cfg.data)) cfg = Buffer.from(cfg.data);
    if (Buffer.isBuffer(cfg)) cfg = JSON.parse(cfg.toString('utf8'));
    if (typeof cfg === 'string') cfg = JSON.parse(cfg);
    if (!cfg || !cfg.type) throw new Error('в config канала нет type');
    // В старых записях Kuma это поле хранится объектом, а провайдер ждёт JSON-строку.
    if (cfg.webhookAdditionalHeaders && typeof cfg.webhookAdditionalHeaders !== 'string') {
      cfg.webhookAdditionalHeaders = JSON.stringify(cfg.webhookAdditionalHeaders);
    }
    const notification = { ...cfg, id: raw.id, name: raw.name, active: raw.active };
    const res = await socket.emit('testNotification', notification);
    if (!res || !res.ok) throw new Error(`testNotification: ${(res && res.msg) || 'без ответа'}`);
    console.log(`тестовое уведомление «${notification.name}» отправлено`);
  } else if (cmd === 'edit') {
    const id = Number(args[0]);
    if (!Number.isInteger(id)) throw new Error('usage: edit <id> [--url URL] [--name NAME]');
    const list = await socket.monitorList();
    const current = Object.values(list).find((m) => Number(m.id) === id);
    if (!current) throw new Error(`монитор ${id} не найден`);
    const next = { ...current };
    if (arg('url')) next.url = arg('url');
    if (arg('name')) next.name = arg('name');
    if (!arg('url') && !arg('name')) throw new Error('нечего менять: укажи --url или --name');
    const res = await socket.emit('editMonitor', next);
    if (!res || !res.ok) throw new Error(`editMonitor: ${(res && res.msg) || 'без ответа'}`);
    console.log(`монитор ${id} обновлён: ${next.name} ${next.url || next.type}`);
  } else if (cmd === 'delete') {
    const id = Number(args[0]);
    if (!Number.isInteger(id)) throw new Error('usage: delete <id> --yes');
    if (!args.includes('--yes')) throw new Error('удаление монитора: повтори с --yes');
    const res = await socket.emit('deleteMonitor', id, false);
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
