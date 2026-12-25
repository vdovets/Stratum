#!/usr/bin/env node
// BTC-сигнальный контур: тренд, волатильность, фандинг, мемпул.
// Философия: НЕ ловим пики/дно — ловим ДВИЖЕНИЯ (тренд-следование + размер по воле).
// Данные: Bybit (свечи/фандинг), mempool.space (комиссии — прокси своей ноды).
// Позже: заменить mempool.space на свою ноду (bitcoind getmempoolinfo / ZMQ в Redpanda).
// Запуск: node btc-signal.mjs

const $ = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 0 });

async function getJSON(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) { console.error("FAIL:", url, e.message); return null; }
}

// ---------- 1. Свечи 4h (33 дня, Bybit spot) ----------
const kl = await getJSON("https://api.bybit.com/v5/market/kline?category=spot&symbol=BTCUSDT&interval=240&limit=220");
if (!kl?.result?.list?.length) process.exit(1);
const rows = kl.result.list
  .map((r) => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }))
  .sort((a, b) => a.t - b.t);
const closes = rows.map((r) => r.c);
const price = closes[closes.length - 1];

const ema = (arr, n) => {
  const k = 2 / (n + 1);
  let e = arr[0];
  const out = [e];
  for (let i = 1; i < arr.length; i++) { e = arr[i] * k + e * (1 - k); out.push(e); }
  return out;
};
const sma = (arr, n, i) => arr.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n;
const last = (a) => a[a.length - 1];

const e20 = ema(closes, 20), e50 = ema(closes, 50), e200 = ema(closes, 200);
const closes200 = closes.length >= 200;

// RSI(14)
let g = 0, l = 0;
for (let i = 1; i <= 14; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) g += d; else l -= d; }
let ag = g / 14, al = l / 14;
for (let i = 15; i < closes.length; i++) {
  const d = closes[i] - closes[i - 1];
  ag = (ag * 13 + Math.max(d, 0)) / 14;
  al = (al * 13 + Math.max(-d, 0)) / 14;
}
const rsi = al === 0 ? 100 : 100 - 100 / (1 + ag / al);

// ATR(14) и годовая волатильность (из лог-доходностей 4h)
let atr = 0;
for (let i = 1; i <= 14; i++) atr += Math.max(rows[rows.length - i].h - rows[rows.length - i].l, Math.abs(rows[rows.length - i].h - closes[closes.length - i - 1]), Math.abs(rows[rows.length - i].l - closes[closes.length - i - 1]));
atr /= 14;
const rets = [];
for (let i = 1; i < closes.length; i++) rets.push(Math.log(closes[i] / closes[i - 1]));
const sd = Math.sqrt(rets.reduce((a, b) => a + b * b, 0) / (rets.length - 1));
const vol = sd * Math.sqrt(365 * 6) * 100; // годовых, %

// ---------- 2. Фандинг (Bybit linear) ----------
const bb = await getJSON("https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT");
const fund = +(bb?.result?.list?.[0]?.fundingRate || 0) * 3 * 365 * 100;

// ---------- 3. Мемпул (прокси; позже — своя нода) ----------
const mp = await getJSON("https://mempool.space/api/v1/fees/recommended");
const fees = mp ? { fast: mp.fastestFee, med: mp.halfHourFee, slow: mp.hourFee } : null;

// ---------- 4. Режим и сигнал ----------
let score = 0;
const why = [];
if (price > last(e50)) { score += 1; why.push("цена>EMA50"); } else { score -= 1; why.push("цена<EMA50"); }
if (closes200 && price > last(e200)) { score += 1; why.push("цена>EMA200"); } else if (closes200) { score -= 1; why.push("цена<EMA200"); }
if (last(e20) > last(e50)) { score += 1; why.push("EMA20>EMA50 (бычий наклон)"); } else { score -= 1; why.push("EMA20<EMA50"); }
if (rsi >= 45 && rsi <= 70) { score += 1; why.push(`RSI ${rsi.toFixed(0)} в рабочей зоне`); }
if (rsi > 75) { score -= 1; why.push("RSI>75 перегрев"); }
if (vol > 100) { score -= 1; why.push("вола>100% стресс"); }
if (fund > 15) { score -= 1; why.push("фандинг>15% толпа в лонгах"); }
if (fund < -10) { score += 1; why.push("фандинг<-10% толпа в шортах"); }
if (fees && fees.fast > 80) { score += 1; why.push("мемпул загружен (80+ sat/vB) — активность"); }

const regime = score >= 3 ? "LONG (тренд вверх)" : score <= -3 ? "OUT/SHORT-риск" : score > 0 ? "БОКОВИК-вверх" : "БОКОВИК-вниз";
// Размер: целевая вола портфеля 25% => позиция = (25/vol), кап 100%, обрезка по score
const sizeRaw = Math.min(1, (25 / vol));
const size = Math.max(0, Math.min(1, sizeRaw * (0.5 + score / 10)));
const stop = atr * 2;

console.log("=== BTC-СИГНАЛ", new Date().toISOString(), "===");
console.log(`Цена: $${$(price)} | Волa(год): ${vol.toFixed(0)}% | ATR(4h): $${$(atr)} | RSI14: ${rsi.toFixed(1)}`);
console.log(`EMA20 $${$(last(e20))} | EMA50 $${$(last(e50))} | EMA200 $${closes200 ? $(last(e200)) : "нет данных"}`);
console.log(`Фандинг (год): ${fund.toFixed(2)}% | Мемпул: ${fees ? `fast ${fees.fast} / med ${fees.med} sat/vB` : "нет данных (своя нода даст точнее)"}`);
console.log(`Счёт: ${score} → РЕЖИМ: ${regime}`);
console.log(`Предлагаемая позиция: ${(size * 100).toFixed(0)}% BTC-слота | Стоп: $${$(price - stop)} (−${((stop / price) * 100).toFixed(1)}%)`);
console.log("Логика:", why.join("; "));
console.log("Правила: вход LONG при счёте>=3; выход по цене<EMA50 или стопу 2×ATR; пики не ловим — едем тренд.");
