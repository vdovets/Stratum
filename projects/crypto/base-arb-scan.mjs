#!/usr/bin/env node
// base-arb-scan.mjs — проверка, есть ли арбитражный "снять деньги" с пулов WETH/USDC на Base.
// Берёт цены on-chain (slot0) трёх пулов Base и спот ETH/USD с CEX (Coinbase, Kraken, CoinGecko),
// считает расхождение и нетто после комиссий пула и комиссии CEX (taker 0.1% по умолчанию).
// Запуск: node base-arb-scan.mjs
// Важно: это снимок "сейчас"; арбитраж живёт в 200-мс блоках Base (секвенсор, priority fee,
// Early Broadcast ~80 мс), поэтому 15-минутный скрипт его не ловит — цифры показывают только
// наличие/отсутствие расхождения в момент запуска.

const H = { accept: "application/json", "user-agent": "Mozilla/5.0 (base-arb-scan)" };
const RPC = "https://mainnet.base.org";
const CEX_FEE = 0.001; // taker 0.1% (Binance/Bybit-класс), Coinbase розница дороже
const POOLS = [
  { key: "uniswap-v3-0.3%", addr: "0x6c561b446416e1a00e8e93e221854d6ea4171372" },
  { key: "aerodrome-slipstream", addr: "0x4a7af46bc8abc00048c6c7920a1488daf568366c" },
  { key: "pancakeswap-v3-0.01%", addr: "0x72ab388e2e2f6facef59e3c3fa2c4e29011c2d38" },
];

async function getJSON(url, opts = {}) {
  const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(25000), ...opts });
  if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
  return r.json();
}

async function rpc(to, data) {
  const j = await getJSON(RPC, {
    method: "POST",
    headers: { ...H, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] }),
  });
  if (j.error) throw new Error("RPC error: " + JSON.stringify(j.error));
  return j.result;
}

async function poolState(addr) {
  const slot0 = await rpc(addr, "0x3850c7bd");
  const h = slot0.slice(2);
  const sqrtX = Number(BigInt("0x" + h.slice(0, 64))) / 2 ** 96;
  const fee = Number(BigInt(await rpc(addr, "0xddca3f43"))) / 1e6;
  return { price: sqrtX * sqrtX * 1e12, fee };
}

async function cexPrices() {
  const out = [];
  try {
    const cb = await getJSON("https://api.coinbase.com/v2/prices/ETH-USD/spot");
    if (cb?.data?.amount) out.push({ src: "coinbase", px: Number(cb.data.amount) });
  } catch (e) { console.error("coinbase:", e.message); }
  try {
    const kr = await getJSON("https://api.kraken.com/0/public/Ticker?pair=ETHUSD");
    const t = kr?.result?.XETHZUSD;
    if (t?.c?.[0]) out.push({ src: "kraken", px: Number(t.c[0]) });
  } catch (e) { console.error("kraken:", e.message); }
  try {
    const cg = await getJSON("https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd");
    if (cg?.ethereum?.usd) out.push({ src: "coingecko", px: Number(cg.ethereum.usd) });
  } catch (e) { console.error("coingecko:", e.message); }
  return out;
}

const cex = await cexPrices();
if (!cex.length) throw new Error("Нет цен CEX");
const cexPx = cex.map((c) => c.px).sort((a, b) => a - b)[Math.floor(cex.length / 2)];
console.log(`CEX ETH/USD (медиана): $${cexPx.toFixed(2)}  [${cex.map((c) => c.src + " " + c.px.toFixed(2)).join(", ")}]`);
console.log(`Порог: комиссия пула + CEX taker ${(CEX_FEE * 100).toFixed(2)}% + спред; считаем только превышение сверх комиссий.\n`);

const states = [];
for (const p of POOLS) {
  try {
    const st = await poolState(p.addr);
    states.push({ ...p, ...st });
    const gapPct = (st.price / cexPx - 1) * 100;
    const netBuyPool = Math.abs(gapPct) > 0 && gapPct < 0 ? (Math.abs(gapPct) / 100 - st.fee - CEX_FEE) * 100 : null; // купить в пуле дешевле CEX
    const netSellPool = gapPct > 0 ? (gapPct / 100 - st.fee - CEX_FEE) * 100 : null; // продать в пуле дороже CEX
    const net = netBuyPool ?? netSellPool;
    console.log(`${p.key.padEnd(22)} P=$${st.price.toFixed(2)} fee=${(st.fee * 100).toFixed(4)}% | gap к CEX ${gapPct >= 0 ? "+" : ""}${gapPct.toFixed(3)}% | нетто после пула+CEX: ${net === null ? "—" : (net >= 0 ? "+" : "") + net.toFixed(3) + "%"} ${net > 0 ? "← кандидат" : ""}`);
  } catch (e) {
    console.log(p.key, "ERR", e.message);
  }
}

console.log("\nКросс-пулы (направление: продать в дорогом, купить в дешёвом):");
for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) {
  const a = states[i], b = states[j];
  const hi = a.price > b.price ? a : b, lo = a.price > b.price ? b : a;
  const gap = (hi.price / lo.price - 1) * 100;
  const net = gap - (hi.fee + lo.fee) * 100;
  console.log(`  ${hi.key} → ${lo.key}: гэп ${gap.toFixed(3)}% − комиссии ${((hi.fee + lo.fee) * 100).toFixed(3)}% = ${net >= 0 ? "+" : ""}${net.toFixed(3)}% ${net > 0 ? "← кандидат" : ""}`);
}
console.log("\nИтог: если все нетто отрицательные — легального арбитража для медленного скрипта сейчас нет.");
