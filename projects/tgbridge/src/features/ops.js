/**
 * @file src/features/ops.js
 * @role Экраны и действия по серверу: статус, нагрузка, логи, сертификаты, мониторы, бэкап, Portainer.
 * @exports ops-функции для команд
 * @uses client, config
 * @invariants Читающие действия не меняют состояние; restart/update — только после подтверждения.
 */
const fs = require('fs');
const { execSync } = require('child_process');
const { getApi } = require('../dsh/client');
const { contextLine } = require('../lib/context');
const plan = require('./plan');
const { PORTAINER, PT_ENDPOINT, TLS_HOSTS, PORTAINER_TOKEN_FILE, WORKDIR, OPS_URL, OPS_TOKEN } = require('../config');


function uptimeText() {
  const s = Math.floor(parseFloat(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]));
  return `${Math.floor(s / 86400)}д ${Math.floor((s % 86400) / 3600)}ч ${Math.floor((s % 3600) / 60)}м`;
}

async function opsRun(action) {
  if (!OPS_URL || !OPS_TOKEN) throw new Error('ops-runner не настроен');
  const r = await fetch(`${OPS_URL}/run/${action}`, {
    method: 'POST', headers: { Authorization: `Bearer ${OPS_TOKEN}` }, signal: AbortSignal.timeout(40000),
  });
  const j = await r.json().catch(() => ({ ok: false, error: 'bad json' }));
  if (!j.ok) throw new Error(j.error || 'ошибка ops-runner');
  return j.text;
}

async function statusText() {
  const st = fs.statfsSync('/');
  const free = (st.bavail * st.bsize / 1e9).toFixed(1);
  const total = (st.blocks * st.bsize / 1e9).toFixed(0);
  const lines = [`🖥 stratum: uptime ${uptimeText()}, диск ${free} ГБ из ${total} ГБ`];
  const targets = [
    ['NPM', 'https://nginx.offlinenet.io'], ['Portainer', 'https://infra.offlinenet.io'],
    ['Kuma', 'https://status.offlinenet.io'], ['Dozzle', 'https://core.offlinenet.io'],
    ['Агент', 'https://agents.offlinenet.io'],
  ];
  for (const [name, url] of targets) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'manual' });
      lines.push(`${r.status < 400 ? '✅' : '⚠️'} ${name} — ${r.status}`);
    } catch { lines.push(`❌ ${name} — нет ответа`); }
  }
  return lines.join('\n');
}

async function serverText() {
  const load = fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ');
  const mem = fs.readFileSync('/proc/meminfo', 'utf8');
  const kb = (re) => Number((mem.match(re) || [])[1] || 0) / 1024 / 1024;
  const ramTotal = kb(/MemTotal:\s+(\d+)/);
  const ramUsed = ramTotal - kb(/MemAvailable:\s+(\d+)/);
  const st = fs.statfsSync('/');
  const diskFree = (st.bavail * st.bsize / 1e9).toFixed(1);
  const diskTotal = (st.blocks * st.bsize / 1e9).toFixed(0);
  const lines = [
    `🖥 stratum · uptime ${uptimeText()} · load ${load}`,
    `RAM ${ramUsed.toFixed(1)} из ${ramTotal.toFixed(0)} ГБ · диск ${diskFree} из ${diskTotal} ГБ`,
  ];
  try {
    const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
    const headers = { 'X-API-Key': pt };
    const [stacks, cts] = await Promise.all([
      fetch('https://infra.offlinenet.io/api/stacks', { headers, signal: AbortSignal.timeout(8000) }).then((r) => r.json()),
      fetch('https://infra.offlinenet.io/api/endpoints/3/docker/containers/json?all=1', { headers, signal: AbortSignal.timeout(8000) }).then((r) => r.json()),
    ]);
    const running = cts.filter((c) => c.State === 'running').length;
    lines.push(`Стеки: ${stacks.length} · контейнеры: ${running}/${cts.length} running`);
  } catch (e) {
    lines.push('Portainer недоступен: ' + e.message);
  }
  return lines.join('\n');
}

async function usageText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии — просто напишите задачу.';
  const api = await getApi();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  if (!s) return 'Сессия не найдена.';
  const v = (s.projections && s.projections.values) || {};
  const u = v.tokenUsage || {};
  const sel = (v.modelSelection && (v.modelSelection.next || v.modelSelection.lastUsed)) || null;
  const fmt = (n) => Number(n || 0).toLocaleString('ru-RU');
  const lines = [
    `📈 Сессия «${v.title || 'без названия'}»`,
    `модель: ${sel ? sel.provider + '/' + sel.model : '—'} · пресет: ${v.agentPreset || '—'}`,
    `вход без кэша: ${fmt(u.uncachedInputTokens)}`,
    `вход из кэша: ${fmt(u.cacheReadTokens)} · записано в кэш: ${fmt(u.cacheWriteTokens)}`,
    `выход: ${fmt(u.outputTokens)}`,
    `итого токенов: ${fmt((u.uncachedInputTokens || 0) + (u.cacheReadTokens || 0) + (u.outputTokens || 0))}`,
  ];
  // Процент контекста — из usage последнего assistant/message; сбой журнала не ломает /usage.
  try {
    const page = await api.events({ address: api.address(sessionId), maxMessages: 12 });
    const last = (page.records || [])
      .filter((r) => r.type === 'event' && r.event && r.event.type === 'assistant/message' && r.event.data && r.event.data.usage)
      .pop();
    const line = last ? contextLine(last.event.data.usage, sel && sel.model) : null;
    if (line) lines.push(line);
  } catch (e) { /* журнал недоступен — просто без строки контекста */ }
  return lines.join('\n');
}

async function goalText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии.';
  const api = await getApi();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  const v = (s && s.projections && s.projections.values) || {};
  const g = v.goal && v.goal.goal;
  if (!g) return '🎯 Цель у сессии не задана. Попросите агента: «поставь цель …»';
  return [`🎯 Цель сессии`, g.objective, `состояние: ${g.phase || 'active'}`].join('\n');
}

/**
 * Снимок проекций сессии для /plan: точный `session/projections`, а если хост
 * такой метод не знает — значения из `session/list` (там есть plan, goal, modelSelection).
 * @param {string} sessionId
 * @returns {Promise<{todos?:Array|null, plan?:object|null, goal?:object|null, model?:object|null}>}
 */
async function planSnapshot(sessionId) {
  const api = await getApi();
  try {
    const exact = await api.call('session/projections', { request: { sessionId } });
    const values = (exact && exact.values) || {};
    return { todos: values.todos || null, plan: values.plan || null, goal: values.goal || null,
      model: values.modelSelection || null, todosKnown: true };
  } catch (e) {
    // Старый хост: `session/projections` нет. В `session/list` нет `todos` (у проекции
    // `summary: false`), поэтому план здесь — «неизвестен», а не «пуст».
    console.error('plan: session/projections недоступен, читаю список:', e.message);
    const list = await api.listSessions();
    const s = (list.items || []).find((x) => x.sessionId === sessionId);
    const v = (s && s.projections && s.projections.values) || {};
    return { todos: null, plan: v.plan || null, goal: v.goal || null,
      model: v.modelSelection || null, todosKnown: false };
  }
}

async function planText(sessionId) {
  if (!sessionId) return 'В этой теме ещё нет сессии. /plan показывает план привязанной сессии.';
  const snapshot = await planSnapshot(sessionId);
  return plan.planCommandText(snapshot);
}

async function modelText(sessionId) {
  const api = await getApi();
  const cat = await api.modelCatalog();
  const list = await api.listSessions();
  const s = (list.items || []).find((x) => x.sessionId === sessionId);
  const sel = s && s.projections && s.projections.values && s.projections.values.modelSelection;
  const cur = sel && (sel.next || sel.lastUsed);
  const def = cat.default || {};
  const lines = [`🧠 Модель: ${cur ? cur.provider + '/' + cur.model : `по умолчанию (${def.provider}/${def.model})`}`];
  for (const g of cat.groups || []) {
    lines.push('', `${g.name}: ` + g.models.map((m) => m.id).join(', '));
  }
  lines.push('', 'Переключить: /model <provider>/<model>');
  return lines.join('\n');
}

async function setModelText(sessionId, spec) {
  if (!sessionId) return 'В теме нет сессии.';
  const [provider, model] = String(spec || '').split('/');
  if (!provider || !model) return 'Формат: /model <provider>/<model>';
  const api = await getApi();
  await api.selectModel(sessionId, { provider, model });
  return `🧠 Модель переключена на ${provider}/${model}`;
}

function pluginsText() {
  const lines = ['🧩 Что установлено в DSH'];
  for (const profile of ['web', 'headless']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(`/root/.dsh/profiles/${profile}/package.json`, 'utf8'));
      const bundles = ((pkg.dsh || {}).profile || {}).bundles || [];
      lines.push(`• ${profile}: ` + bundles.map((b) => b.replace('@deepseek-ai/', '')).join(', '));
    } catch {}
  }
  try {
    const patch = fs.readFileSync('/root/.dsh/profiles/web/cordis.patch.yml', 'utf8');
    const mcps = [...patch.matchAll(/serverName:\s*(\S+)/g)].map((m) => m[1]);
    const providers = [...patch.matchAll(/- id: (llm-[a-z0-9-]+)/g)].map((m) => m[1]);
    if (mcps.length) lines.push('• MCP: ' + mcps.join(', '));
    if (providers.length) lines.push('• провайдеры: ' + providers.join(', '));
  } catch {}
  lines.push('', 'Подробнее — в mini app: Настройки → Плагины.');
  return lines.join('\n');
}

function repoText() {
  const run = (cmd) => {
    try { return execSync(cmd, { cwd: WORKDIR, encoding: 'utf8', timeout: 5000 }).trim(); } catch { return ''; }
  };
  const branch = run('git rev-parse --abbrev-ref HEAD') || '—';
  const status = run('git status --short');
  const changed = status ? status.split('\n').filter(Boolean) : [];
  const log = run('git log --oneline -3');
  const parts = [`🗂 Репозиторий: ветка ${branch}`];
  parts.push(changed.length
    ? `Изменено (${changed.length}):\n` + changed.slice(0, 12).map((l) => '  ' + l).join('\n')
    : 'Изменений нет');
  if (log) parts.push('Последние коммиты:\n' + log.split('\n').map((l) => '  ' + l).join('\n'));
  return parts.join('\n\n');
}

function ptHeaders() {
  const pt = fs.readFileSync(PORTAINER_TOKEN_FILE, 'utf8').trim();
  return { 'X-API-Key': pt };
}

async function logsText(name, lines = 30) {
  const n = Math.min(Math.max(Number(lines) || 30, 5), 200);
  const res = await fetch(
    `${PORTAINER}/api/endpoints/${PT_ENDPOINT}/docker/containers/${encodeURIComponent(name)}/logs?stdout=1&stderr=1&tail=${n}`,
    { headers: ptHeaders(), signal: AbortSignal.timeout(12000) },
  );
  if (!res.ok) throw new Error(`контейнер «${name}» не найден или недоступен (HTTP ${res.status})`);
  const text = (await res.text()).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  return `📜 ${name} · последние ${n} строк\n\n\`\`\`\n${text.slice(-3300)}\n\`\`\``;
}

async function certsText() {
  const tls = require('node:tls');
  const rows = await Promise.all(TLS_HOSTS.map((host) => new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 7000 }, () => {
      try {
        const cert = socket.getPeerCertificate();
        const days = Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86400000);
        const mark = days >= 14 ? '✅' : days >= 7 ? '⚠️' : '❌';
        resolve(`${mark} ${host} — ${days} дн.`);
      } catch (e) { resolve(`❌ ${host} — ошибка чтения`); }
      socket.end();
    });
    socket.on('error', () => resolve(`❌ ${host} — нет соединения`));
    socket.on('timeout', () => { socket.destroy(); resolve(`❌ ${host} — таймаут`); });
  })));
  return ['🔐 Сертификаты (дней до истечения)', ...rows].join('\n');
}

async function searchesText(limit = 10) {
  const res = await fetch(`http://search-mcp:8080/history?format=json&limit=${limit}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('история недоступна: HTTP ' + res.status);
  const j = await res.json();
  const items = (j.items || []).slice(0, limit);
  if (!items.length) return '🔎 История поиска пуста — спросите что-нибудь у агента, запрос запишется.';
  const lines = items.map((it) => {
    const when = new Date(it.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `• ${when} — ${String(it.query).slice(0, 70)} (${it.count || 0})`;
  });
  return ['🔎 Последние запросы:', ...lines, '', 'Все — на https://searxng.offlinenet.io/history'].join('\n');
}

async function alertsText() {
  const page = await (await fetch('https://status.offlinenet.io/api/status-page/stratum', { signal: AbortSignal.timeout(10000) })).json();
  const names = new Map();
  for (const g of page.publicGroupList || []) for (const m of g.monitorList || []) names.set(String(m.id), m.name);
  const hb = await (await fetch('https://status.offlinenet.io/api/status-page/heartbeat/stratum', { signal: AbortSignal.timeout(10000) })).json();
  const rows = [];
  for (const [id, list] of Object.entries(hb.heartbeatList || {})) {
    const last = list[list.length - 1];
    if (!last) continue;
    if (last.status !== 1) rows.push(`• 🔴 ${names.get(id) || id} — ${last.status === 2 ? 'проверяется' : 'недоступен'}`);
  }
  if (!rows.length) return `✅ Все мониторы в порядке (${names.size}).`;
  return '🔔 Проблемные мониторы:\n' + rows.join('\n');
}

/**
 * Состояние агента DSH для сессии: работает ли, что у него в очереди, ждёт ли ответа.
 * Форматирование — в features/queue.js: у бота своя очередь, и её видно всегда.
 */
async function agentState(sessionId) {
  const api = await getApi();
  const st = await api.state(sessionId);
  return {
    running: Boolean(st && st.running),
    queue: (st && st.queue) || [],
    pendingInput: (st && st.pendingInput) || [],
  };
}

async function exportSession(sessionId, title) {
  const api = await getApi();
  const page = await api.events({ address: api.address(sessionId), maxMessages: 300 });
  const records = page.records || [];
  const out = [`# ${title || sessionId}`, '', `Сессия: \`${sessionId}\``, ''];
  for (const r of records) {
    if (r.type !== 'event') continue;
    const ev = r.event || {};
    const text = ((ev.data && (ev.data.message ? ev.data.message.content : ev.data.content)) || [])
      .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text).join('').trim();
    if (!text || text.startsWith('<system-reminder>')) continue;
    if (ev.type === 'user/message') out.push('## Пользователь', '', text, '');
    else if (ev.type === 'assistant/message') out.push('## Агент', '', text, '');
  }
  const file = `/tmp/export-${String(sessionId).slice(-8)}.md`;
  fs.writeFileSync(file, out.join('\n'));
  return file;
}

async function restartContainer(name) {
  const res = await fetch(
    `${PORTAINER}/api/endpoints/${PT_ENDPOINT}/docker/containers/${encodeURIComponent(name)}/restart?t=10`,
    { method: 'POST', headers: ptHeaders(), signal: AbortSignal.timeout(30000) },
  );
  if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`);
  return `♻️ Контейнер ${name} перезапущен.`;
}

async function updateStack(name) {
  const headers = ptHeaders();
  const stacks = await (await fetch(`${PORTAINER}/api/stacks`, { headers, signal: AbortSignal.timeout(10000) })).json();
  const st = stacks.find((s) => s.Name === name);
  if (!st) throw new Error(`стек «${name}» не найден`);
  const file = await (await fetch(`${PORTAINER}/api/stacks/${st.Id}/file`, { headers, signal: AbortSignal.timeout(10000) })).json();
  const body = { StackFileContent: file.StackFileContent, Env: st.Env || [], Prune: false, PullImage: true };
  const res = await fetch(`${PORTAINER}/api/stacks/${st.Id}?endpointId=${PT_ENDPOINT}`, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
  return `📦 Стек ${name} обновлён (образ перечитан).`;
}

module.exports = { uptimeText, opsRun, statusText, serverText, usageText, goalText, planText, planSnapshot, modelText, setModelText, pluginsText, repoText, logsText, certsText, searchesText, alertsText, agentState, exportSession, restartContainer, updateStack };
