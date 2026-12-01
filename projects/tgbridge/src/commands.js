/**
 * @file src/commands.js
 * @role Обработчик слеш-команд: маршрутизация по имени команды и роли.
 * @exports handleCommand
 * @uses feature-модули, tasks, telegram, client
 * @invariants Проверка роли до выполнения; каждая ветка отвечает в тему, а не в General.
 */
const fs = require('fs');
const path = require('path');
const { getApi } = require('./dsh/client');
const { send, sendWith, tg, sendFile } = require('./lib/telegram');
const { messageText } = require('./lib/text');
const { skipMirror } = require('./lib/mirror');
const { topicName } = require('./lib/areas');
const { state, save } = require('./store');
const { USER_ROLES, VIEWER_COMMANDS, MINIAPP, WORKDIR, PORTAINER_TOKEN_FILE } = require('./config');
const { helpText, menuKeyboard, helpKeyboard } = require('./ui');
const { allSessions, unmappedSessions, autoAreas, autoSyncOnce } = require('./features/sessions');
const { addReminder, listReminders } = require('./features/reminders');
const { statusText, serverText, usageText, modelText, setModelText, goalText, logsText, alertsText,
  certsText, queueText, exportSession, restartContainer, updateStack, searchesText, pluginsText,
  repoText, opsRun } = require('./features/ops');
const tasks = require('./tasks');
const runtime = require('./runtime');
const transportApi = require('./dsh/transport-api');


async function handleCommand(cmd, arg, chatId, threadId, role = 'owner') {
  const name = String(cmd).replace(/^\//, '');
  if (role !== 'owner' && !VIEWER_COMMANDS.has(name)) {
    return send(chatId, threadId, 'Ваша роль — только чтение: команда недоступна.', true);
  }
  if (cmd === '/help' || cmd === '/start') return sendWith(chatId, threadId, helpText(), helpKeyboard(chatId));
  if (cmd === '/menu') return sendWith(chatId, threadId, '📚 Выберите раздел:', menuKeyboard());
  if (cmd === '/link' || cmd === '/web') {
    // Свежая ссылка с токеном: сначала файл от обёртки, иначе логи контейнера dsh
    // с момента старта. Ссылка даёт вход в веб-интерфейс; отправляем только владельцу.
    let token = '';
    try {
      const fromFile = fs.readFileSync('/root/.dsh/web-token', 'utf8').match(/token=([A-Za-z0-9_-]+)/);
      if (fromFile) token = fromFile[1];
    } catch {}
    if (!token) {
      try {
        const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
        const base = 'https://infra.offlinenet.io/api/endpoints/3/docker/containers/dsh';
        const inspect = await (await fetch(base + '/json', { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(10000) })).json();
        const since = Math.floor(Date.parse(inspect.State.StartedAt) / 1000);
        const logs = (await (await fetch(`${base}/logs?stdout=1&stderr=1&since=${since}&tail=all`, { headers: { 'X-API-Key': pt }, signal: AbortSignal.timeout(15000) })).text()).replace(/\u0000/g, '');
        const m = [...logs.matchAll(/token=([A-Za-z0-9_-]{8,})/g)];
        if (m.length) token = m[m.length - 1][1];
      } catch (e) { console.error('link: токен из логов:', e.message); }
    }
    const url = token ? `${MINIAPP.replace(/\/?$/, '/')}?token=${token}` : MINIAPP;
    const tail = token
      ? '\n\nСсылка с одноразовым токеном входа. Перешлите себе и откройте в браузере.'
      : '\n\nТокен сейчас недоступен — откройте mini app, вход уже должен быть активен.';
    return send(chatId, threadId, `🖥 Веб-интерфейс агента:\n${url}${tail}`, false);
  }
  if (cmd === '/status') return send(chatId, threadId, await statusText(), true);
  if (cmd === '/backup') {
    try { return send(chatId, threadId, await opsRun('backup_status'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить статус бэкапов: ${e.message}`, true); }
  }
  if (cmd === '/mail') {
    const n = (arg || '5').trim();
    return tasks.execute(chatId, threadId, `Покажи последние ${n} писем из входящих через mcp__yandex_mail: отправитель, тема, дата. Кратко, списком.`);
  }
  if (cmd === '/calendar') {
    return tasks.execute(chatId, threadId, 'Что в календаре на сегодня и ближайшие три дня? Используй mcp__yandex_calendar. Кратко.');
  }
  if (cmd === '/disk') {
    return tasks.execute(chatId, threadId, 'Покажи последние пять файлов на Яндекс Диске через mcp__yandex_disk. Кратко.');
  }
  if (cmd === '/meetings') {
    return tasks.execute(chatId, threadId, 'Покажи ближайшие встречи в Телемосте через mcp__yandex_telemost. Если пусто — так и скажи.');
  }
  if (cmd === '/open') {
    const needle = (arg || '').trim();
    if (!needle) return send(chatId, threadId, 'Укажи id или название сессии. Список — /sessions', true);
    let items = [];
    try {
      const api = await getApi();
      const list = await api.listSessions();
      items = list.items || [];
    } catch (e) {
      return send(chatId, threadId, 'Не смог получить список сессий: ' + e.message, true);
    }
    const norm = (v) => String(v || '').toLowerCase();
    const short = (id) => String(id).replace('session-', '');
    const found = items.find((s) => s.sessionId === needle || short(s.sessionId).startsWith(norm(needle)))
      || items.find((s) => norm(s.projections && s.projections.values && s.projections.values.title).includes(norm(needle)));
    if (!found) return send(chatId, threadId, 'Не нашёл такую сессию. Список — /sessions', true);
    const key2 = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key2] || (state.threads[key2] = {});
    rec.sessionId = found.sessionId;
    rec.title = (found.projections && found.projections.values && found.projections.values.title) || rec.title || '';
    save();
    const name = topicName(rec.area || WORKDIR, rec.title || 'сессия');
    rec.topicName = name;
    if (threadId) await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name });
    return send(chatId, threadId,
      `Тема привязана к сессии «${name}».
Теперь бот и веб работают с ней одновременно: ответы видны с обеих сторон.`, true);
  }
  if (cmd === '/sessions') {
    const topics = new Map();
    for (const [k, v] of Object.entries(state.threads)) {
      const [, t] = k.split(':');
      if (v && v.sessionId) topics.set(v.sessionId, t === '0' ? 'General' : `#${t}`);
    }
    const all = allSessions();
    if (!all.length) return send(chatId, threadId, 'Сессий пока нет.', true);
    const rows = all.slice(0, 12).map(s => {
      const short = s.id.replace('session-', '').slice(0, 8);
      const where = topics.get(s.id) ? `тема ${topics.get(s.id)}` : 'без темы в боте';
      const when = new Date(s.mtime).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return `• **${s.title || 'без названия'}** (${short}) — ${when}, ${where}`;
    });
    const tail = `\n\nВсего сессий: ${all.length}, показаны последние ${Math.min(12, all.length)}.` +
      `\nMini app: ${MINIAPP}` +
      '\nСессию, открытую в web, из бота продолжить нельзя: DSH не отдаёт занятую сессию второму процессу.';
    return send(chatId, threadId, `Сессии:\n${rows.join('\n')}${tail}`, true);
  }
  if (cmd === '/health') {
    try {
      const res = await opsRun('resources');
      const dock = await opsRun('docker_ps');
      return send(chatId, threadId, res + '\n\n' + dock + '\n\nГрафики: https://beszel.offlinenet.io', true);
    } catch (e) {
      return send(chatId, threadId, `Не смог получить метрики: ${e.message}`, true);
    }
  }
  if (cmd === '/containers') {
    try { return send(chatId, threadId, await opsRun('docker_ps'), true); }
    catch (e) { return send(chatId, threadId, `Не смог получить список контейнеров: ${e.message}`, true); }
  }
  if (cmd === '/deploy') return send(chatId, threadId, 'Portainer: https://infra.offlinenet.io', true);
  if (cmd === '/server') {
    try { return send(chatId, threadId, await serverText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог собрать состояние: ' + e.message, true); }
  }
  if (cmd === '/usage') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await usageText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог получить токены: ' + e.message, true); }
  }
  if (cmd === '/model') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    const spec = (arg || '').trim();
    try {
      if (!spec) return send(chatId, threadId, await modelText(sid), true);
      return send(chatId, threadId, await setModelText(sid, spec), true);
    } catch (e) { return send(chatId, threadId, 'Не смог переключить модель: ' + e.message, true); }
  }
  if (cmd === '/goal') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await goalText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать цель: ' + e.message, true); }
  }
  if (cmd === '/logs') {
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return send(chatId, threadId, 'Формат: /logs <контейнер> [строк]', true);
    try { return send(chatId, threadId, await logsText(parts[0], parts[1]), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать логи: ' + e.message, true); }
  }
  if (cmd === '/alerts') {
    try { return send(chatId, threadId, await alertsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать мониторы: ' + e.message, true); }
  }
  if (cmd === '/remind') {
    const m = /^(\S+)\s+([\s\S]+)$/.exec((arg || '').trim());
    if (!m) return send(chatId, threadId, 'Формат: /remind <когда> <что>\nНапример: /remind 30m проверить бэкап', true);
    const r = addReminder(chatId, threadId, m[1], m[2]);
    return send(chatId, threadId, r.error || r.text, true);
  }
  if (cmd === '/reminders') return send(chatId, threadId, listReminders(chatId), true);
  if (cmd === '/forget') {
    const id = (arg || '').trim();
    state.reminders = (state.reminders || []).filter((r) => r.id !== id);
    save();
    return send(chatId, threadId, id ? `Убрал напоминание ${id}.` : 'Формат: /forget <id>', true);
  }
  if (cmd === '/searches') {
    try { return send(chatId, threadId, await searchesText(Number((arg || '').trim()) || 10), true); }
    catch (e) { return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true); }
  }
  if (cmd === '/certs') {
    try { return send(chatId, threadId, await certsText(), true); }
    catch (e) { return send(chatId, threadId, 'Не смог проверить сертификаты: ' + e.message, true); }
  }
  if (cmd === '/queue') {
    const sid = (state.threads[`${chatId}:${threadId || 0}`] || {}).sessionId;
    try { return send(chatId, threadId, await queueText(sid), true); }
    catch (e) { return send(chatId, threadId, 'Не смог получить очередь: ' + e.message, true); }
  }
  if (cmd === '/export') {
    const rec = state.threads[`${chatId}:${threadId || 0}`];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме нет сессии.', true);
    try {
      const file = await exportSession(rec.sessionId, rec.title);
      await sendFile(chatId, threadId, file);
    } catch (e) { return send(chatId, threadId, 'Не смог экспортировать: ' + e.message, true); }
    return;
  }
  if (cmd === '/restart') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /restart <контейнер>', true);
    return sendWith(chatId, threadId, `Перезапустить контейнер «${name}»?`, { inline_keyboard: [[
      { text: '♻️ Перезапустить', callback_data: 'act:restart:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/update') {
    const name = (arg || '').trim().slice(0, 40);
    if (!name) return send(chatId, threadId, 'Формат: /update <стек>', true);
    return sendWith(chatId, threadId, `Обновить стек «${name}»: перечитать образ и пересоздать контейнеры?`, { inline_keyboard: [[
      { text: '📦 Обновить', callback_data: 'act:update:' + name },
      { text: 'Отмена', callback_data: 'act:cancel' },
    ]] });
  }
  if (cmd === '/plugins') return send(chatId, threadId, pluginsText(), true);
  if (cmd === '/files') return send(chatId, threadId, repoText(), true);
  if (cmd === '/search') {
    const q = (arg || '').trim();
    if (!q) return send(chatId, threadId, 'Формат: /search <запрос>', true);
    try {
      const res = await fetch(`http://search-mcp:8080/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search', arguments: { query: q, limit: 5 } } }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await res.json();
      const text = data && data.result && data.result.content && data.result.content[0] && data.result.content[0].text;
      return send(chatId, threadId, text ? `🔎 ${q}\n\n${text}` : 'Пусто.', true);
    } catch (e) { return send(chatId, threadId, 'Поиск недоступен: ' + e.message, true); }
  }
  if (cmd === '/history') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    const want = Math.min(Math.max(Number((arg || '').trim()) || 20, 2), 60);
    try {
      const api = await getApi();
      const page = await api.call('session/page', {
        request: { address: { kind: 'session', sessionId: rec.sessionId }, maxMessages: want * 4 },
      });
      const events = (page.records || []).map((r) => r.event).filter(Boolean);
      const msgs = [];
      for (const ev of events) {
        const text = messageText(ev.data);
        if (!text) continue;
        if (ev.type === 'user/message') {
          if (skipMirror(text)) continue;
          msgs.push({ who: '👤', text });
        } else if (ev.type === 'assistant/message') {
          msgs.push({ who: '🤖', text });
        }
      }
      const tail = msgs.slice(-want);
      if (!tail.length) return send(chatId, threadId, 'В этой сессии пока нет сообщений.', true);
      const body = tail.map((m) => `${m.who} ${String(m.text).replace(/\s+/g, ' ').slice(0, 600)}`).join('\n\n');
      return send(chatId, threadId, `🗂 Последние ${tail.length} сообщений:\n\n${body}`, false);
    } catch (e) {
      return send(chatId, threadId, 'Не смог прочитать историю: ' + e.message, true);
    }
  }
  if (cmd === '/retitle') {
    const api = await getApi();
    const list = await api.listSessions();
    const byId = new Map((list.items || []).map((s) => [s.sessionId, s]));
    let changed = 0;
    for (const [k, rec] of Object.entries(state.threads || {})) {
      const tid = Number(String(k).split(':')[1]) || 0;
      if (!tid || !rec.sessionId || String(k).split(':')[0] !== String(chatId)) continue;
      const s = byId.get(rec.sessionId);
      const cwd = (s && s.cwd) || rec.area || WORKDIR;
      const title = (s && s.projections && s.projections.values && s.projections.values.title) || rec.title || 'Сессия';
      const want = topicName(cwd, title);
      const r = await tg('editForumTopic', { chat_id: chatId, message_thread_id: tid, name: want });
      if (r.ok) { changed++; state.threads[k].title = title; state.threads[k].area = cwd; }
      else console.error('retitle:', tid, r.description);
    }
    save();
    return send(chatId, threadId, `🏷 Обновил заголовков: ${changed}`, true);
  }
  if (cmd === '/delete') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В этой теме нет сессии.', true);
    return sendWith(chatId, threadId,
      'Удалить сессию этой темы?\nИстория уйдёт в архив, привязка темы снимется.',
      { inline_keyboard: [[{ text: '🗑 Удалить', callback_data: 'del:ask' }, { text: 'Отмена', callback_data: 'del:no' }]] });
  }
  if (cmd === '/role') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const parts = (arg || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) {
      return send(chatId, threadId, 'Формат: /role <user_id> owner|viewer\nУбрать: /role <user_id> off', true);
    }
    const [uid, what] = parts;
    if (!/^\d+$/.test(uid)) return send(chatId, threadId, 'Нужен числовой Telegram user id (узнать: /id).', true);
    state.roles = state.roles || {};
    if (what === 'off') { delete state.roles[uid]; save(); return send(chatId, threadId, `Убрал роль у ${uid}`, true); }
    if (what !== 'owner' && what !== 'viewer') return send(chatId, threadId, 'Роль: owner или viewer.', true);
    state.roles[uid] = what;
    save();
    return send(chatId, threadId, `Роль ${what} выдана пользователю ${uid}.`, true);
  }
  if (cmd === '/users') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const lines = [];
    for (const [id, r] of USER_ROLES.entries()) lines.push(`• ${id} — ${r} (из настроек)`);
    for (const [id, r] of Object.entries(state.roles || {})) lines.push(`• ${id} — ${r} (выдано в боте)`);
    return send(chatId, threadId, lines.length ? '👥 Доступ к боту:\n' + lines.join('\n') : 'Кроме вас доступа ни у кого нет.', true);
  }
  if (cmd === '/publish') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const withChannel = /channel|канал/i.test(arg || '');
    const task = withChannel
      ? 'Пересобери журнал, выложи на сайт и опубликуй анонс последней записи в канал: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py с FTP-переменными из /opt/stacks/dsh/secrets/ftp.env, после — publish.py. Отчитайся коротко.'
      : 'Пересобери журнал и выложи на сайт: cd /srv/stratum/volume/journal && sudo python3 build.py && затем deploy.py, взяв FTP_HOST/FTP_USER/FTP_PASS из /opt/stacks/dsh/secrets/ftp.env (не печатай пароль). Отчитайся коротко.';
    return tasks.schedule(chatId, threadId, task, { chat: { id: chatId }, message_id: 0 });
  }
  if (cmd === '/cleanup') {
    if (role !== 'owner') return send(chatId, threadId, 'Только владелец.', true);
    const api = await getApi();
    const list = await api.listSessions();
    const live = new Set((list.items || []).map((s) => s.sessionId));
    const dead = Object.entries(state.threads || {}).filter(([k, v]) => k.startsWith(String(chatId) + ':') && v.sessionId && !live.has(v.sessionId));
    if (!dead.length) return send(chatId, threadId, '✅ Осиротевших тем нет.', true);
    let removed = 0;
    for (const [k, v] of dead) {
      const threadId0 = Number(k.split(':')[1]);
      if (threadId0) {
        const r = await tg('deleteForumTopic', { chat_id: chatId, message_thread_id: threadId0 });
        if (!r.ok) console.error('cleanup topic:', r.description);
      }
      delete state.threads[k];
      removed++;
    }
    save();
    return send(chatId, threadId, `🧹 Убрал осиротевших тем: ${removed}`, true);
  }
  if (cmd === '/sync_auto') { return handleCommand('/sync', 'auto ' + (arg || ''), chatId, threadId, role); }
  if (cmd === '/sync' && (arg || '').trim().toLowerCase().startsWith('auto')) {
    const key = `${chatId}:${threadId || 0}`;
    const rest = (arg || '').trim().split(/\s+/).slice(1).join(' ').trim();
    const areas = autoAreas();
    if (!rest) {
      const list = areas.length ? areas.map((a) => '• ' + a).join('\n') : 'выключена';
      return send(chatId, threadId,
        `🔄 Авто-синхронизация тем: ${list}\n\nВключить область: /sync auto /workspace/projects/crypto\nВыключить область: /sync auto off <путь>\nВыключить всё: /sync auto off`,
        true);
    }
    if (rest === 'off' || rest.startsWith('off ')) {
      const target = rest.slice(3).trim();
      if (!target) { state.autoSync = []; save(); return send(chatId, threadId, 'Авто-синхронизация выключена целиком.', true); }
      const abs = target.startsWith('/') ? target : path.resolve(WORKDIR, target);
      state.autoSync = areas.filter((a) => a !== abs);
      save();
      return send(chatId, threadId, `Убрал из наблюдения: ${abs}`, true);
    }
    const abs = rest.startsWith('/') ? rest : path.resolve(WORKDIR, rest);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    if (!areas.includes(abs)) { state.autoSync = [...areas, abs]; save(); }
    const made = await autoSyncOnce().catch(() => 0);
    return send(chatId, threadId,
      `🔄 Наблюдаю область: ${abs}\n${made ? 'Создал тем сейчас: ' + made : 'Новых сессий пока нет — темы появятся сами.'}\nВсего областей: ${autoAreas().length}`,
      true);
  }
  if (cmd === '/sync') {
    let rows = [];
    try { rows = await unmappedSessions(chatId, 8); }
    catch (e) { return send(chatId, threadId, 'Не смог получить сессии: ' + e.message, true); }
    if (!rows.length) return send(chatId, threadId, '✅ Все сессии уже привязаны к темам.', true);
    const list0 = rows.map((r, i) => `${i + 1}. ${r.title.slice(0, 60)}`).join('\n');
    return sendWith(chatId, threadId,
      `Нашёл сессии без темы (${rows.length}):\n\n${list0}\n\nСоздать для них темы в группе?`,
      { inline_keyboard: [[
        { text: '📂 Создать темы', callback_data: 'sync:go' },
        { text: 'Отмена', callback_data: 'sync:cancel' },
      ]] });
  }
  if (cmd === '/area') {
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    const raw = (arg || '').trim();
    if (!raw) {
      const cur = (rec && rec.area) || WORKDIR;
      return send(chatId, threadId, `📁 Область темы: ${cur}\nПоменять: /area projects/crypto`, true);
    }
    const abs = raw.startsWith('/') ? raw : path.resolve(WORKDIR, raw);
    if (!abs.startsWith(WORKDIR)) return send(chatId, threadId, 'Область должна быть внутри рабочей папки.', true);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
      return send(chatId, threadId, 'Каталог не найден: ' + abs, true);
    }
    const rec2 = state.threads[key] || (state.threads[key] = {});
    if (rec2.sessionId) {
      return send(chatId, threadId, 'В теме уже есть сессия — область задаётся до её создания. Создайте новую тему (или /new) и задайте область там.', true);
    }
    rec2.area = abs;
    save();
    return send(chatId, threadId, `📁 Область темы: ${abs}\nТеперь напишите задачу — сессия появится в этой области.`, true);
  }
  if (cmd === '/title') {
    const name = (arg || '').trim().slice(0, 60);
    const key = `${chatId}:${threadId || 0}`;
    const rec = state.threads[key];
    if (!name) return send(chatId, threadId, 'Формат: /title <новое название>', true);
    if (!rec || !rec.sessionId) return send(chatId, threadId, 'В теме ещё нет сессии — напишите задачу.', true);
    try {
      await getApi().then((api) => api.rename(rec.sessionId, name));
    } catch (e) { return send(chatId, threadId, 'Не смог переименовать сессию: ' + e.message, true); }
    rec.title = name; save();
    const full = topicName(rec.area || WORKDIR, name);
    rec.topicName = full;
    if (threadId) await tg('editForumTopic', { chat_id: chatId, message_thread_id: threadId, name: full });
    return send(chatId, threadId, `✏️ Тема и сессия: «${name}»`, true);
  }
  if (cmd === '/new') {
    const name = (arg || '').trim() || `Сессия ${new Date().toLocaleString('ru-RU')}`;
    const r = await tg('createForumTopic', { chat_id: chatId, name: name.slice(0, 128) });
    if (r.ok) await send(chatId, r.result.message_thread_id, 'Тема создана. Пиши задачу — это отдельная сессия агента.', true);
    else await send(chatId, threadId, 'Не смог создать тему. Нужно право «Управление темами» у бота.', true);
    return;
  }
  if (cmd === '/stop') {
    const key = `${chatId}:${threadId || 0}`;
    const apiStop = transportApi.apiStops.get(key);
    const child = runtime.running.get(key);
    if (apiStop) { await apiStop(); await send(chatId, threadId, 'Отменил ход агента.', true); }
    else if (child) { child.kill('SIGTERM'); await send(chatId, threadId, 'Остановил задачу.', true); }
    else await send(chatId, threadId, 'Сейчас ничего не выполняется.', true);
    return;
  }
  if (cmd === '/file') {
    const rel = (arg || '').trim().replace(/^\/+/, '');
    if (!rel) return send(chatId, threadId, 'Укажи путь относительно /workspace, например: /file docs/runbook.md');
    const abs = path.resolve(WORKDIR, rel);
    if (!abs.startsWith(WORKDIR + path.sep)) return send(chatId, threadId, 'Путь вне рабочей папки — нельзя.');
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return send(chatId, threadId, 'Файл не найден.');
    const size = fs.statSync(abs).size;
    if (size > 45 * 1024 * 1024) return send(chatId, threadId, 'Файл слишком большой (лимит Telegram 50 МБ).');
    await sendFile(chatId, threadId, abs);
    return;
  }
  await send(chatId, threadId, 'Не знаю такую команду. /help', true);
}

module.exports = { handleCommand };
