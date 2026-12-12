#!/usr/bin/env node
// host-pulse — ночная проверка самого хоста `stratum` (регламент «Хост»).
//
// Зачем: регламенты проверяли DSH, GitHub, портал и Plane, а ОС — нет. Из-за этого
// красный монитор бэкапа висел неделю: его видели, но никто не смотрел
// (docs/host-review-2026-12-12.md).
//
// Что читает (только чтение, ни одного изменения):
//   - Portainer API: ОС, ядро, контейнеры (стоп/нездоровые), стеки, занятость docker;
//   - Uptime Kuma: все мониторы контура, красные по имени;
//   - ops-runner на хосте: снапшоты restic, диск, код последнего запуска бэкапа.
//
// Норма — одна короткая строка в теме «Хост». Проблема — карточка с фактами.
// Ничего не чинит: чинит человек или отдельная сессия по своему регламенту.
//
// Использование:
//   node scripts/host-pulse.mjs            # напечатать отчёт
//   node scripts/host-pulse.mjs --tg       # отправить в Telegram (docs/host/notify.json)
//   node scripts/host-pulse.mjs --json     # машинный вид (для отладки)
//
// Коды возврата: 0 — норма, 1 — есть проблема, 2 — не удалось собрать данные.

import fs from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(DIR, '..');
const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(name);

const PORTAINER = process.env.PORTAINER_URL || 'https://infra.offlinenet.io';
const ENDPOINT = process.env.PORTAINER_ENDPOINT || '3';
const KUMA = process.env.KUMA_URL || 'https://status.offlinenet.io';
const PAGE = process.env.KUMA_PAGE || 'stratum';
const OPS = process.env.OPS_URL || 'http://172.20.0.1:8099';

const readSecret = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

async function get(url, headers = {}, timeout = 20000) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return res.json();
}

async function dockerFacts() {
  const token = readSecret(argOf('--portainer-token-file', '/run/secrets/portainer-token'));
  if (!token) return { error: 'нет токена Portainer' };
  const base = `${PORTAINER}/api/endpoints/${ENDPOINT}/docker`;
  const H = { 'X-API-Key': token };
  const [info, df, list] = await Promise.all([
    get(`${base}/info`, H),
    get(`${base}/system/df`, H),
    get(`${base}/containers/json?all=1`, H),
  ]);
  const stacks = (await get(`${PORTAINER}/api/stacks`, H).catch(() => [])) || [];
  const stopped = list.filter((c) => c.State !== 'running').map((c) => c.Names.join(',').replace(/^\//, ''));
  const unhealthy = list.filter((c) => /unhealthy/i.test(c.Status)).map((c) => c.Names.join(',').replace(/^\//, ''));
  const layers = (df.LayersSize || 0) / 1e9;
  const cache = (df.BuildCache || []).reduce((a, b) => a + (b.Size || 0), 0) / 1e9;
  return {
    os: info.OperatingSystem,
    kernel: info.KernelVersion,
    containers: list.length,
    running: list.filter((c) => c.State === 'running').length,
    stopped,
    unhealthy,
    stacks: stacks.length,
    stacksBroken: stacks.filter((s) => s.Status !== 1).map((s) => s.Name),
    dockerGb: Number(layers.toFixed(1)),
    cacheGb: Number(cache.toFixed(1)),
  };
}

async function kumaFacts() {
  const key = readSecret(argOf('--kuma-key-file', '/run/secrets/kuma-api-key'));
  if (!key) return { error: 'нет ключа Kuma' };
  const H = { 'X-API-Key': key };
  const [beats, page] = await Promise.all([
    get(`${KUMA}/api/status-page/heartbeat/${PAGE}`, H),
    get(`${KUMA}/api/status-page/${PAGE}`, H),
  ]);
  const names = new Map();
  for (const g of page.publicGroupList || []) for (const m of g.monitorList || []) names.set(String(m.id), m.name);
  const rows = [];
  for (const [id, list] of Object.entries(beats.heartbeatList || {})) {
    const last = (list || []).slice(-1)[0];
    rows.push({ id, name: names.get(id) || `#${id}`, status: last ? last.status : null, time: last ? last.time : null });
  }
  const red = rows.filter((r) => r.status !== 1);
  return { total: rows.length, red, down: red.filter((r) => r.status === 0).length };
}

async function opsFacts() {
  const token = readSecret(argOf('--ops-token-file', '/run/secrets/ops-token'));
  if (!token) return { error: 'нет токена ops-runner (нужна строка владельца)' };
  const res = await fetch(`${OPS}/run/backup_status`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`ops-runner -> ${res.status}`);
  const body = await res.json();
  const text = String(body.text || '');
  const snaps = /снапшотов:\s*(\d+)/.exec(text);
  const lastSnap = /последний:\s*(\S+)/.exec(text);
  const lastRun = /последний запуск:\s*код\s*(\d+),\s*([^\\n]+)/.exec(text);
  const disk = /диск:\s+\S+\s+(\S+)\s+(\S+)\s+(\S+)\s+(\d+)%/.exec(text);
  return {
    snapshots: snaps ? Number(snaps[1]) : null,
    lastSnapshot: lastSnap ? lastSnap[1] : null,
    backupExit: lastRun ? Number(lastRun[1]) : null,
    diskTotal: disk ? disk[1] : null,
    diskUsed: disk ? disk[2] : null,
    diskPercent: disk ? Number(disk[4]) : null,
  };
}

/** Проблемы, о которых стоит говорить в ночном отчёте. */
export function problems(d) {
  const out = [];
  if (d.ops?.backupExit !== undefined && d.ops?.backupExit !== null && d.ops.backupExit !== 0) {
    out.push(`ночной бэкап вышел с кодом ${d.ops.backupExit} — внешней копии нет`);
  }
  for (const m of d.kuma?.red || []) {
    out.push(`монитор «${m.name}» ${m.status === 0 ? 'лежит' : 'не в норме'}${m.time ? ` с ${String(m.time).slice(0, 16)}` : ''}`);
  }
  if (d.ops?.diskPercent != null && d.ops.diskPercent >= 85) out.push(`диск занят ${d.ops.diskPercent}%`);
  for (const name of d.docker?.stacksBroken || []) out.push(`стек «${name}» не активен`);
  for (const name of d.docker?.unhealthy || []) out.push(`контейнер «${name}» unhealthy`);
  return out;
}

/** Текст сообщения. Норма — одна строка, проблема — карточка с фактами. */
export function formatReport(d, date = new Date()) {
  const day = date.toISOString().slice(0, 10);
  const bad = problems(d);
  const disk = d.ops?.diskPercent != null ? `${d.ops.diskUsed}/${d.ops.diskTotal} ГБ (${d.ops.diskPercent}%)` : 'нет данных';
  if (bad.length === 0) {
    return `✅ Хост в норме · ${day} · диск ${d.ops?.diskPercent ?? '—'}% · контейнеры ${d.docker.running}/${d.docker.containers} · Kuma ${d.kuma.total - d.kuma.red.length}/${d.kuma.total}`;
  }
  const lines = [
    `🖥 Хост stratum · ${day}`,
    `ОС: ${d.docker.os} · ядро ${d.docker.kernel}`,
    `Диск: ${disk} · docker ${d.docker.dockerGb} ГБ (cache ${d.docker.cacheGb} ГБ)`,
    `Контейнеры: ${d.docker.running}/${d.docker.containers}${d.docker.stopped.length ? ` (стоп: ${d.docker.stopped.join(', ')})` : ''} · стеки ${d.docker.stacks}`,
    `Kuma: ${d.kuma.total - d.kuma.red.length}/${d.kuma.total} зелёные`,
    `Бэкап: снапшотов ${d.ops?.snapshots ?? '—'}${d.ops?.lastSnapshot ? `, последний ${String(d.ops.lastSnapshot).slice(0, 16)}` : ''}, код ${d.ops?.backupExit ?? '—'}`,
    '',
    `⚠ ${bad.join('; ')}`,
  ];
  if (d.notes?.length) lines.push('', ...d.notes.map((n) => `· ${n}`));
  return lines.join('\n');
}

async function collect() {
  const notes = [];
  const safe = async (fn, label) => {
    try {
      return await fn();
    } catch (e) {
      notes.push(`${label} недоступен: ${e.message}`);
      return { error: e.message };
    }
  };
  const [docker, kuma, ops] = await Promise.all([
    safe(dockerFacts, 'Portainer'),
    safe(kumaFacts, 'Kuma'),
    safe(opsFacts, 'ops-runner'),
  ]);
  if (!docker || docker.error) throw new Error(`нет данных о хосте: ${docker?.error ?? 'пусто'}`);
  if (!kuma || kuma.error) throw new Error(`нет данных Kuma: ${kuma.error}`);
  return { docker, kuma, ops: ops && !ops.error ? ops : {}, notes };
}

function notifyConfig() {
  const file = path.resolve(ROOT, argOf('--config', 'docs/host/notify.json'));
  const conf = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { chat: argOf('--chat', conf.chat), thread: argOf('--thread', conf.thread) };
}

async function sendTelegram(text) {
  const env = readSecret('/run/secrets/tgbridge.env');
  const token = env.split('\n').map((l) => l.trim()).find((l) => l.startsWith('BOT_TOKEN='));
  if (!token) throw new Error('нет BOT_TOKEN в /run/secrets/tgbridge.env');
  const { chat, thread } = notifyConfig();
  const res = await fetch(`https://api.telegram.org/bot${token.slice(10)}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, message_thread_id: thread, text: text.slice(0, 4000), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram отказал: ${json.description}`);
  return json.result.message_id;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  try {
    const data = await collect();
    const text = formatReport(data);
    if (has('--json')) console.log(JSON.stringify(data, null, 2));
    if (has('--tg')) {
      const id = await sendTelegram(text);
      console.log(text);
      console.log(`отправлено · message ${id}`);
    } else {
      console.log(text);
    }
    process.exit(problems(data).length > 0 ? 1 : 0);
  } catch (e) {
    console.error(`host-pulse: ${e.message}`);
    process.exit(2);
  }
}
