#!/usr/bin/env node
// Занятость и цена домена у Orangewebsite (наш регистратор для stratum.is).
//
//   node scripts/domain-check-orangewebsite.mjs domains.txt
//   node scripts/domain-check-orangewebsite.mjs domains.txt --json /tmp/ow.json
//
// Почему так, а не через страницу: поиск на сайте — WHMCS, результаты подгружаются
// скриптом, поэтому в HTML их нет. Зато открыт тот же эндпоинт, которым пользуется
// форма: POST /cart.php с a=checkDomain, sld, tld и CSRF-токеном из формы. Ответ —
// JSON с isAvailable и ценой на 1–5 лет.
//
// Ответ разбирается в три вида:
//   available — свободен, цена в EUR (у .ai цена не отдаётся: «contact support»);
//   taken     — WHMCS считает занятым (для premium/сложных имён бывает ошибочно —
//               сверять с WHOIS/RDAP реестра);
//   zone-not-sold — зоны нет у регистратора: WHMCS молча подменяет её на .org.
//
// Ничего не регистрирует и не добавляет в корзину.
import fs from 'node:fs';

const BASE = 'https://secure.orangewebsite.com';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/126 Safari/537.36';
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) || 'domains.txt';
const jsonOut = args.indexOf('--json') >= 0 ? args[args.indexOf('--json') + 1] : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function session() {
  const res = await fetch(`${BASE}/cart.php?a=add&domain=register`, { headers: { 'user-agent': UA } });
  const html = await res.text();
  const token = html.match(/name="token" value="([a-f0-9]+)"/)?.[1];
  const cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  if (!token) throw new Error('не нашёл CSRF-токен в форме');
  return { token, cookie };
}

async function check(domain, cred) {
  const [sld, ...rest] = domain.split('.');
  const tld = rest.join('.');
  const body = new URLSearchParams({ token: cred.token, a: 'checkDomain', sld, tld, search: '' });
  const res = await fetch(`${BASE}/cart.php`, {
    method: 'POST',
    headers: { 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', cookie: cred.cookie },
    body,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return { domain, status: 'parse-error', detail: text.slice(0, 80) };
  }
  const r = json.result?.[0];
  if (!r) return { domain, status: 'no-result' };
  if (r.domainName !== domain) return { domain, status: 'zone-not-sold', detail: `подменяет на ${r.domainName}` };
  const p = r.pricing?.['1'] || {};
  return {
    domain,
    status: r.isAvailable ? 'available' : 'taken',
    register: p.register || null,
    renew: p.renew || null,
  };
}

const list = [
  ...new Set(
    fs
      .readFileSync(file, 'utf8')
      .split(/\s+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean),
  ),
];
let cred = await session();
const rows = [];
for (const domain of list) {
  let row;
  for (let attempt = 0; attempt < 2 && !row; attempt++) {
    try {
      row = await check(domain, cred);
    } catch {
      cred = await session();
    }
  }
  rows.push(row || { domain, status: 'error' });
  const r = rows.at(-1);
  console.log(`${r.domain.padEnd(26)} ${r.status.padEnd(14)} ${r.register || ''} ${r.detail || ''}`);
  await sleep(350);
}

const count = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {});
console.log('\nитог:', JSON.stringify(count));
const noPrice = rows.filter((r) => r.status === 'available' && !r.register).map((r) => r.domain);
if (noPrice.length) console.log('свободны, но цены нет:', noPrice.join(', '));
const notSold = rows.filter((r) => r.status === 'zone-not-sold').map((r) => r.domain);
if (notSold.length) console.log('зоны не продаются:', notSold.join(', '));

if (jsonOut) {
  fs.writeFileSync(jsonOut, JSON.stringify({ checkedAt: new Date().toISOString(), rows }, null, 2));
  console.log(`JSON: ${jsonOut}`);
}
