#!/usr/bin/env node
// signal-70.mjs — что даёт "знание направления цены с точностью p" на разных горизонтах и издержках.
// Данные: Binance ETHUSDT 15m klines (последние 1000), fallback — Coinbase ETH-USD 15m.
// Модель: симметричный ход ±mu, позиция меняется каждый период (худший случай по издержкам):
//   EV/период = (2p - 1)*mu - c;   p* = 0.5 + c/(2*mu)  — порог безубыточности.
// Для "реалистичного" числа ребалансов: если сигнал меняется с вероятностью q, издержки q*c.
// Запуск: node signal-70.mjs [p=0.7]
const p = Number(process.argv[2] || 0.7);
const H = { accept: "application/json", "user-agent": "Mozilla/5.0 (signal-70)" };

async function getJSON(url) {
  const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(url + " HTTP " + r.status);
  return r.json();
}

let closes = [], source = "";
try {
  const raw = await getJSON("https://api.binance.com/api/v3/klines?symbol=ETHUSDT&interval=15m&limit=1000");
  closes = raw.map((c) => Number(c[4]));
  source = "Binance ETHUSDT 15m";
} catch (e) {
  console.error("Binance недоступен:", e.message, "→ пробую Coinbase");
  const end = new Date(), start = new Date(end.getTime() - 300 * 900 * 1000);
  const raw = await getJSON(`https://api.exchange.coinbase.com/products/ETH-USD/candles?granularity=900&start=${start.toISOString()}&end=${end.toISOString()}`);
  closes = raw.map((c) => Number(c[4])).reverse();
  source = "Coinbase ETH-USD 15m";
}

const horizon = [["15m", 1], ["1h", 4], ["4h", 16], ["1d", 96]];
const stats = horizon.map(([nm, k]) => {
  const rs = [];
  for (let i = k; i < closes.length; i++) rs.push(Math.log(closes[i] / closes[i - k]));
  const mu = rs.reduce((s, x) => s + Math.abs(x), 0) / rs.length;
  const sd = Math.sqrt(rs.reduce((s, x) => s + x * x, 0) / rs.length);
  return { nm, k, n: rs.length, mu, sd };
});

console.log(`Источник: ${source}, свечей ${closes.length}, период: ${new Date().toISOString()}`);
console.log(`Гипотеза: сигнал знает направление с точностью p = ${(p * 100).toFixed(0)}%; доход считаем в долях на период.\n`);
console.log("Горизонт | mean|ход| | std | порог p* при полном ребалансе для издержек (копеечный пул / Aero / perp / Uni)");
const costs = [
  ["Pancake 0.01% x2", 0.0002],
  ["Pancake+g", 0.0004],
  ["Aero 0.05%x2+g", 0.0012],
  ["Perp 0.05%x2", 0.0010],
  ["Perp 0.10%x2", 0.0020],
  ["Uni 0.3%x2+g", 0.0062],
];
for (const s of stats) {
  const pstars = costs.map(([, c]) => {
    const ps = 0.5 + c / (2 * s.mu);
    return (ps > 1 ? ">100" : (ps * 100).toFixed(1)) + "%";
  });
  console.log(`${s.nm.padEnd(6)} | ${(s.mu * 100).toFixed(3)}% | ${(s.sd * 100).toFixed(3)}% | ${costs.map((c, i) => c[0] + "=" + pstars[i]).join("  ")}`);
}

console.log(`\nEV/период при p=${(p * 100).toFixed(0)}% (формула (2p-1)*mu - c, полный ребаланс каждый период):`);
for (const s of stats) {
  const gross = (2 * p - 1) * s.mu;
  const row = costs.map(([nm, c]) => {
    const ev = gross - c;
    return `${nm}: ${(ev * 100).toFixed(3)}%/пер ${ev > 0 ? "+" : "−"}`;
  }).join(" | ");
  console.log(`${s.nm}: ${row}`);
}

console.log("\nТо же, если сигнал меняется в среднем раз в 2 периода (q=0.5, издержки x0.5):");
for (const s of stats) {
  const gross = (2 * p - 1) * s.mu;
  const row = costs.map(([nm, c]) => {
    const ev = gross - 0.5 * c;
    return `${nm}: ${(ev * 100).toFixed(3)}%/пер ${ev > 0 ? "+" : "−"}`;
  }).join(" | ");
  console.log(`${s.nm}: ${row}`);
}

console.log("\nГлавное: 70% на 15м — это +EV на сверхдешёвых площадках/перпах 0.05% и −EV в 0.3%-пуле;");
console.log("но 70% на 15м даёт 3–8%/день, что само по себе говорит о нереалистичности (такое быстро арбитражируется).");
console.log("Проверять сигнал: out-of-sample, горизонт, средний ход, выборка, издержки, проскальзывание, ёмкость.");
