#!/usr/bin/env node
// Занятость доменов со словом stratum: RDAP + WHOIS, затем DNS-перепроверка.
//
//   node scripts/domain-scan.mjs                     # встроенный список кандидатов
//   node scripts/domain-scan.mjs --domains file.json # свой список (JSON-массив или строки)
//   node scripts/domain-scan.mjs --json /tmp/scan.json
//
// Как читается ответ:
//   RDAP 200 — домен зарегистрирован; RDAP 404 — в реестре его нет;
//   если у зоны RDAP нет (.io/.co/.me/.ru/.sh/.gg/...), спрашиваем WHOIS по 43 порту,
//   сервер берём из whois.iana.org;
//   у каждого «свободен» дополнительно проверяем DNS: зарегистрированный домен без
//   NS — редкость, NXDOMAIN — подтверждение.
//
// Чего скрипт НЕ делает: не проверяет цену (premium-зоны и registry-reserved имена
// выглядят «свободными», но стоят дорого или не продаются) и ничего не регистрирует.
import fs from 'node:fs';
import net from 'node:net';

const UA = 'stratum-domain-scan/1.0 (+docs/domain-availability.md)';
const IANA_RDAP = 'https://data.iana.org/rdap/dns.json';
const WHOIS_IANA = 'whois.iana.org';

// Зоны, у которых RDAP есть, но IANA-бутстрап их не знает.
const EXTRA_RDAP = {
  labs: 'https://rdap.identitydigital.services/rdap/',
  holding: 'https://rdap.identitydigital.services/rdap/',
};

const EXACT_TLDS = [
  'com', 'net', 'org', 'io', 'ai', 'app', 'dev', 'xyz', 'co', 'me', 'is', 'ru', 'so', 'sh',
  'gg', 'tv', 'cc', 'cloud', 'tech', 'site', 'online', 'store', 'finance', 'capital',
  'exchange', 'fund', 'group', 'network', 'digital', 'systems', 'labs', 'studio', 'works',
  'tools', 'rocks', 'info', 'biz', 'one', 'life', 'world', 'zone', 'space', 'website',
  'press', 'blog', 'page', 'money', 'market', 'pro', 'vip', 'fyi', 'link', 'live', 'host',
  'team', 'company', 'solutions', 'services', 'global', 'ventures', 'holding', 'estate',
  'agency', 'consulting', 'engineering', 'codes', 'run', 'trade', 'jobs', 'careers', 'today',
  'center', 'fan', 'click', 'art', 'design', 'email', 'im', 'ac', 'am', 'fm', 'to', 'nu', 'ws',
];
const COMBO_TLDS = ['com', 'io', 'app', 'dev', 'ai'];
const PREFIXES = ['get', 'use', 'try', 'join', 'my', 'our'];
const SUFFIXES = [
  'hq', 'app', 'labs', 'pool', 'dev', 'net', 'desk', 'works', 'network', 'group', 'global',
  'ai', 'x', 'one', 'core', 'ops',
];

const args = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1] ?? fallback;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function candidates() {
  const file = flag('--domains');
  if (file === 'false') return [];
  if (file) {
    const raw = fs.readFileSync(file, 'utf8').trim();
    const list = raw.startsWith('[') ? JSON.parse(raw) : raw.split(/\s+/);
    return [...new Set(list.map((d) => d.trim().toLowerCase()).filter(Boolean))];
  }
  const set = new Set();
  for (const tld of EXACT_TLDS) set.add(`stratum.${tld}`);
  for (const tld of COMBO_TLDS) {
    for (const p of PREFIXES) set.add(`${p}stratum.${tld}`);
    for (const s of SUFFIXES) set.add(`stratum${s}.${tld}`);
  }
  return [...set];
}

async function rdapBase() {
  const res = await fetch(IANA_RDAP, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
  const json = await res.json();
  const map = new Map();
  for (const [tlds, urls] of json.services) {
    const base = urls.find((u) => u.startsWith('https')) || urls[0];
    for (const t of tlds) map.set(t, base.endsWith('/') ? base : `${base}/`);
  }
  for (const [t, base] of Object.entries(EXTRA_RDAP)) map.set(t, base);
  return map;
}

async function rdap(domain, tld, bases) {
  const base = bases.get(tld);
  if (!base) return null;
  const url = `${base}domain/${encodeURIComponent(domain)}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: { accept: 'application/rdap+json', 'user-agent': UA },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      await sleep(1200);
      continue;
    }
    if (res.status === 200) {
      const j = await res.json().catch(() => ({}));
      const created = (j.events || []).find((e) => e.eventAction === 'registration')?.eventDate || '';
      return { status: 'registered', via: 'rdap', detail: created ? `создан ${created.slice(0, 10)}` : 'есть в реестре' };
    }
    if (res.status === 404) return { status: 'free', via: 'rdap', detail: '404 в реестре' };
    if (res.status === 429) {
      await sleep(2500);
      continue;
    }
    if (res.status === 400 || res.status === 403) return { status: 'unknown', via: 'rdap', detail: `http ${res.status}` };
    await sleep(1000);
  }
  return { status: 'unknown', via: 'rdap', detail: 'нестабильный ответ' };
}

function whoisRaw(server, query, timeout = 12000) {
  return new Promise((resolve) => {
    let out = '';
    const socket = net.connect(43, server);
    const finish = (err) => {
      try {
        socket.destroy();
      } catch {}
      resolve(err ? { err } : { out });
    };
    socket.setTimeout(timeout, () => finish('timeout'));
    socket.on('connect', () => socket.write(`${query}\r\n`));
    socket.on('data', (chunk) => {
      out += chunk.toString('utf8');
      if (out.length > 300000) finish(null);
    });
    socket.on('end', () => finish(null));
    socket.on('error', (e) => finish(e.code || e.message));
  });
}

const whoisServers = new Map();
async function whoisServer(tld) {
  if (!whoisServers.has(tld)) {
    const r = await whoisRaw(WHOIS_IANA, tld);
    whoisServers.set(tld, r.out?.match(/^whois:\s*(\S+)/im)?.[1] || null);
  }
  return whoisServers.get(tld);
}

const FREE_RE = [/domain not found/i, /no match/i, /not found/i, /no entries found/i, /no data found/i, /not registered/i, /is available/i, /no such domain/i, /nothing found/i, /no object found/i, /%ERROR:101/i];
const TAKEN_RE = [/^domain name:/im, /^domain:/im, /^registrar:/im, /^created:/im, /registrant:/i, /^status:\s*active/im];

async function whois(domain, tld) {
  const server = await whoisServer(tld);
  if (!server) return { status: 'unknown', via: 'whois', detail: 'нет whois-сервера' };
  const r = await whoisRaw(server, domain);
  if (r.err) return { status: 'unknown', via: `whois:${server}`, detail: `ошибка ${r.err}` };
  const text = r.out;
  if (FREE_RE.some((re) => re.test(text)) && !TAKEN_RE.some((re) => re.test(text))) {
    return { status: 'free', via: `whois:${server}`, detail: 'нет в реестре' };
  }
  if (TAKEN_RE.some((re) => re.test(text))) {
    const created = text.match(/^(?:created|Creation Date):\s*(\S+)/im)?.[1];
    return { status: 'registered', via: `whois:${server}`, detail: created ? `создан ${created.slice(0, 10)}` : 'есть в реестре' };
  }
  return { status: 'unknown', via: `whois:${server}`, detail: 'ответ не разобран' };
}

async function dnsConfirmsFree(domain) {
  const dns = await import('node:dns/promises');
  for (const type of ['resolve4', 'resolveNs', 'resolveSoa']) {
    try {
      const found = await dns[type](domain);
      if (found?.length) return false;
    } catch (e) {
      if (e.code !== 'ENOTFOUND') return false;
    }
  }
  return true;
}

const list = candidates();
if (!list.length) {
  console.error('пустой список доменов');
  process.exit(1);
}

const bases = await rdapBase();
const delay = Number(flag('--delay', '600'));
const rows = [];
for (const domain of list) {
  const tld = domain.split('.').pop();
  let result = await rdap(domain, tld, bases);
  if (!result || result.status === 'unknown') {
    const fallback = await whois(domain, tld);
    if (fallback.status !== 'unknown' || !result) result = fallback;
  }
  if (result.status === 'free') {
    const confirmed = await dnsConfirmsFree(domain);
    result = confirmed
      ? { ...result, detail: `${result.detail}; DNS NXDOMAIN`, dns: 'nxdomain' }
      : { ...result, status: 'unknown', detail: `${result.detail}; но DNS отвечает`, dns: 'answers' };
  }
  rows.push({ domain, ...result });
  console.log(`${domain.padEnd(26)} ${result.status.padEnd(11)} ${result.via.padEnd(22)} ${result.detail}`);
  await sleep(delay);
}

const free = rows.filter((r) => r.status === 'free').map((r) => r.domain).sort();
const taken = rows.filter((r) => r.status === 'registered');
const unknown = rows.filter((r) => r.status === 'unknown');

console.log('\n## Итог\n');
console.log('| Домен | Как проверено |');
console.log('|---|---|');
for (const r of rows.filter((x) => x.status === 'free').sort((a, b) => a.domain.localeCompare(b.domain))) {
  console.log(`| \`${r.domain}\` | ${r.via.replace('whois:', 'whois ')} |`);
}
console.log(`\nвсего ${rows.length}, свободно ${free.length}, занято ${taken.length}, не определено ${unknown.length}`);
if (unknown.length) console.log(`не определено: ${unknown.map((r) => `${r.domain} (${r.detail})`).join(', ')}`);

const jsonOut = flag('--json');
if (jsonOut) {
  fs.writeFileSync(jsonOut, JSON.stringify({ checkedAt: new Date().toISOString(), rows }, null, 2));
  console.log(`JSON: ${jsonOut}`);
}
