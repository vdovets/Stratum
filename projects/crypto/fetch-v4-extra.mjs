#!/usr/bin/env node
// fetch-v4-extra.mjs — дозагрузка неудавшихся ончейн-рядов и раннего DVOL в data/v4-external-daily.json
import fs from "node:fs";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const path = "data/v4-external-daily.json";
const out = JSON.parse(fs.readFileSync(path, "utf8"));
async function getText(url, tries = 4, waitMs = 2500) {
  let last;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "Mozilla/5.0 crypto-research" } }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.text(); }
    catch (e) { last = e; await sleep(waitMs * (k + 1)); }
  }
  throw last;
}
// 1) ончейн
for (const c of ["n-unique-addresses", "n-transactions", "estimated-transaction-volume-usd", "transaction-fees-usd", "market-cap"]) {
  if (out.onchain[c] && out.onchain[c].length > 100) continue;
  try {
    const j = JSON.parse(await getText(`https://api.blockchain.info/charts/${c}?timespan=3years&format=json&sampled=false`, 4, 2500));
    const byDay = new Map();
    for (const v of j.values || []) { const d = Math.floor((v.x * 1000) / 86400000) * 86400000; byDay.set(d, v.y); }
    out.onchain[c] = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
    console.log(`onchain ${c}: ${byDay.size} дней`);
  } catch (e) { console.log(`onchain ${c}: FAIL ${e.message}`); }
  await sleep(2000);
}
// 2) ранний DVOL
try {
  const start = Date.parse("2023-11-01T00:00:00Z"), end = Date.parse("2024-04-05T00:00:00Z");
  const j = JSON.parse(await getText(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&start_timestamp=${start}&end_timestamp=${end}&resolution=1D`, 3, 1500));
  const data = (j.result?.data || []).map(r => [Math.floor(r[0] / 86400000) * 86400000, r[4]]);
  const m = new Map(out.dvol);
  for (const [d, v] of data) m.set(d, v);
  out.dvol = [...m.entries()].sort((a, b) => a[0] - b[0]);
  console.log(`dvol merged: ${out.dvol.length} дней, первый ${new Date(out.dvol[0][0]).toISOString().slice(0, 10)}`);
} catch (e) { console.log("dvol extra FAIL", e.message); }
fs.writeFileSync(path, JSON.stringify(out));
console.log("saved", path);
