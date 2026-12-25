#!/usr/bin/env node
// base-lp-sim.mjs — живая симуляция концентрированной ликвидности (Uniswap V3-стиль) на Base.
//
// Источники (онлайн):
//   1) GeckoTerminal API — 15-минутные OHLCV свечи (цена + объём в USD) по адресу пула.
//   2) Base RPC (mainnet.base.org) — slot0 (sqrtPriceX96, tick), liquidity (активная L пула),
//      fee (ставка пула), tickSpacing, eth_gasPrice.
//   3) DefiLlama Yields — справочно TVL/APY/награды (печатается, в расчёт комиссий не входит).
//
// Модель:
//   - Позиция CAPITAL=$100 в диапазоне ±halfBps вокруг текущей цены (границы выравниваются по
//     tickSpacing пула). L позиции считается по точным формулам Uniswap V3 для пары WETH/USDC.
//   - Комиссии за 15-мин свечу = (L_поз / (L_пула + L_поз)) × объём_свечи_USD × ставка_пула ×
//     доля времени свечи в диапазоне:
//         1   — вся свеча (low/high) внутри диапазона;
//         0   — вся свеча вне диапазона;
//         0.5 — свеча пересекает границу (приближение: внутри-пути нет, full tick data нет).
//   - Оценка позиции на закрытии свечи — по close цене (mark-to-market), IL учитывается точно.
//   - Режимы выхода на каждом закрытии 15-мин свечи:
//         profit     — закрыть, если (стоимость + комиссии − капитал − издержки) > 0;
//         tp_net_N   — закрыть, если эта же величина >= N% капитала (тейк-профит, напр. 1%);
//         tp_fees_N  — закрыть, если собранные комиссии >= N% капитала (без учёта IL);
//         always     — ребаланс каждые 15 минут безусловно;
//         hold       — без ребаланса, одна позиция 24 часа, закрытие в конце.
//     При закрытии прибыль/убыток откладывается (bank), позиция переоткрывается с тем же
//     капиталом CAPITAL.
//   - Издержки: комиссия свапа при выходе в USDC (a0 × P × feeRate), комиссия свапа при
//     входе (целевая доля ETH нового диапазона × P × feeRate) + газ (оценка GAS_USD за
//     ребаланс, 2 tx на Base; газ Base — копейки, влияние минимально, но не ноль).
//   - Допущения: ставка комиссии пула и активная L пула считаются постоянными на горизонте
//     24 ч (снимок on-chain на момент запуска); проскальзывание/MEV не моделируются в
//     явном виде (кроме комиссии свапа), потому что позиция $100 для этих пулов микроскопична.
//     У Aerodrome Slipstream ставка комиссии динамическая (fee()) — используется снимок.
//
// Формула успеха (выводится в отчёте по фактическим числам прогона):
//   Fee/день (при 100% в диапазоне) = s × V_день × f, где s = L_поз/(L_пул+L_поз),
//   f — ставка пула, V_день — суточный оборот пула.
//   Дисперсионный убыток (IL против 50/50 HODL) ≈ C × σ_день² / (4k), k — полуширина
//   диапазона в долях цены. Условие положительного матожидания:
//       s × V_день × f / C  >  σ_день²/(4k) + издержки_ребаланса
//   (в долях капитала в день). Тейк-профит TP меняет только момент фиксации, не матожидание:
//   чтобы TP срабатывал до выхода цены из диапазона, нужно
//       время_до_TP ≈ (TP + издержки + IL)·C / (s·V_день·f)  <  k²/σ_день².
//
// Запуск: node base-lp-sim.mjs
// Пишет: data/base-lp-sim-<дата>.json

const RPC = "https://mainnet.base.org";
const GT = "https://api.geckoterminal.com/api/v2";
const DEC0 = 18, DEC1 = 6;              // token0 = WETH (18), token1 = USDC (6)
const SCALE = 10 ** (DEC1 - DEC0);      // raw price = human price * 1e-12
const TICK_BASE = 1.0001;
const CAPITAL = 100;                    // $ позиции
const GAS_USD = 0.01;                   // оценка газа за ребаланс (2 tx на Base)
const POOLS = [
  { key: "uniswap-v3-0.3%", name: "Uniswap V3 WETH/USDC 0.3%", addr: "0x6c561b446416e1a00e8e93e221854d6ea4171372" },
  { key: "aerodrome-slipstream", name: "Aerodrome Slipstream WETH/USDC", addr: "0x4a7af46bc8abc00048c6c7920a1488daf568366c" },
];
const RANGES_BPS = [100, 171];          // ±1.00% (~$29) и ±1.71% (~$50) при ETH ~$1460
const MODES = ["profit", "always", "hold", "tp_net_0.25", "tp_net_0.5", "tp_net_1", "tp_net_2", "tp_fees_1"];

const H = { accept: "application/json", "user-agent": "Mozilla/5.0 (base-lp-sim)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, opts = {}) {
  let lastErr;
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: H, signal: AbortSignal.timeout(25000), ...opts });
      if (r.status === 429) { await sleep(5000 * (i + 1)); continue; }
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } catch (e) {
      lastErr = e;
      if (i === 4) break;
      await sleep(1500 * (i + 1));
    }
  }
  throw lastErr;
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

async function rpcMethod(method, params) {
  const j = await getJSON(RPC, {
    method: "POST",
    headers: { ...H, "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (j.error) throw new Error("RPC error: " + JSON.stringify(j.error));
  return j.result;
}

const hexWords = (hex) => {
  const h = hex.slice(2);
  const out = [];
  for (let i = 0; i < h.length; i += 64) out.push("0x" + h.slice(i, i + 64));
  return out;
};
const signed = (w) => {
  let v = BigInt(w);
  if (v >= 1n << 255n) v -= 1n << 256n;
  return v;
};

const tickToPrice = (t) => Math.pow(TICK_BASE, t) * 1e12;
const priceToTick = (P) => Math.round(Math.log(P / 1e12) / Math.log(TICK_BASE));

// Стоимость позиции с ликвидностью L (raw units) при человеческой цене P (USDC за WETH)
function positionValue(L, P, Pa, Pb) {
  const s = Math.sqrt(P * SCALE), sa = Math.sqrt(Pa * SCALE), sb = Math.sqrt(Pb * SCALE);
  let a0, a1;
  if (s <= sa) { a0 = L * (1 / sa - 1 / sb) / 10 ** DEC0; a1 = 0; }
  else if (s >= sb) { a0 = 0; a1 = L * (sb - sa) / 10 ** DEC1; }
  else { a0 = L * (1 / s - 1 / sb) / 10 ** DEC0; a1 = L * (s - sa) / 10 ** DEC1; }
  return { a0, a1, value: a0 * P + a1 };
}

async function getPoolState(pool) {
  const slot0 = await rpc(pool.addr, "0x3850c7bd");
  const w = hexWords(slot0);
  const sqrtX = Number(BigInt(w[0])) / 2 ** 96;
  const tick = Number(signed(w[1]));
  const L = BigInt(await rpc(pool.addr, "0x1a686502"));
  const fee = Number(BigInt(await rpc(pool.addr, "0xddca3f43")));
  const tickSpacing = Number(BigInt(await rpc(pool.addr, "0xd0c93a7c")));
  const humanP = sqrtX * sqrtX * 1e12;
  return { sqrtX, tick, humanP, L, fee, tickSpacing };
}

async function getCandles(addr) {
  const j = await getJSON(`${GT}/networks/base/pools/${addr}/ohlcv/minute?aggregate=15&limit=100&currency=usd`);
  const now = Math.floor(Date.now() / 1000);
  const list = j?.data?.attributes?.ohlcv_list || [];
  // [ts, open, high, low, close, volume_usd]; ts — начало свечи
  const complete = list
    .filter((c) => c[0] + 900 <= now)
    .map((c) => ({ ts: c[0], open: c[1], high: c[2], low: c[3], close: c[4], volume: c[5] }))
    .sort((a, b) => a.ts - b.ts);
  return complete.slice(-96); // ровно 24 часа по 15 мин
}

async function getPoolInfo(addr) {
  try {
    await sleep(800);
    const j = await getJSON(`${GT}/networks/base/pools/${addr}`);
    return j?.data?.attributes || null;
  } catch (e) {
    console.error("  (GeckoTerminal info недоступна: " + e.message + ")");
    return null;
  }
}

async function getLlamaYields() {
  try {
    const j = await getJSON("https://yields.llama.fi/pools");
    return (j?.data || []).filter((p) => p.chain === "Base" && /WETH/.test(p.symbol || "") && /USDC/.test(p.symbol || ""));
  } catch { return []; }
}

function dailyVol(candles) {
  // реализованная волатильность по 15-мин close-доходностям
  const r = [];
  for (let i = 1; i < candles.length; i++) r.push(Math.log(candles[i].close / candles[i - 1].close));
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const v = r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1);
  const sd15 = Math.sqrt(v);
  return { sd15, sdDaily: sd15 * Math.sqrt(96), sdAnnual: sd15 * Math.sqrt(96 * 365) };
}

function parseMode(mode) {
  const tpNet = /^tp_net_([\d.]+)$/.exec(mode);
  if (tpNet) return { kind: "tp_net", thresholdPct: parseFloat(tpNet[1]) };
  const tpFees = /^tp_fees_([\d.]+)$/.exec(mode);
  if (tpFees) return { kind: "tp_fees", thresholdPct: parseFloat(tpFees[1]) };
  return { kind: mode, thresholdPct: null };
}

function simulate(pool, state, candles, halfBps, mode, capital = CAPITAL, gasUsd = GAS_USD) {
  const feeRate = state.fee / 1e6;
  const spacing = state.tickSpacing;
  const Lpool = Number(state.L);
  const { kind, thresholdPct } = parseMode(mode);
  // единая ширина диапазона на все ребалансы: целое число tickSpacing в каждую сторону
  const tickHalf = Math.max(spacing, Math.round(halfBps / spacing) * spacing);

  let bank = 0, closed = 0, feesTotal = 0, costTotal = 0;
  let fracSum = 0, crossing = 0, maxDd = 0, peak = 0;
  let totalVolume = 0;
  const equity = [];

  const open = (P) => {
    const t0 = priceToTick(P);
    const centerTick = Math.round(t0 / spacing) * spacing;
    const lowerTick = centerTick - tickHalf;
    const upperTick = centerTick + tickHalf;
    const Pa = tickToPrice(lowerTick), Pb = tickToPrice(upperTick);
    const L = capital / positionValue(1, P, Pa, Pb).value;
    const v0 = positionValue(L, P, Pa, Pb).value;
    if (Math.abs(v0 - capital) / capital > 1e-6) throw new Error("V3 sanity: value=" + v0);
    return { P0: P, lowerTick, upperTick, Pa, Pb, L, fees: 0 };
  };

  let pos = open(candles[0].open);
  const initRange = {
    widthPct: (pos.Pb / pos.Pa - 1) * 100,
    dollars: pos.Pb - pos.Pa,
    tickHalf,
    sharePct: pos.L / (Lpool + pos.L) * 100,
    kHalf: (pos.Pb / pos.Pa - 1) / 2, // полуширина диапазона в долях цены
  };

  for (const c of candles) {
    totalVolume += c.volume;
    const inside = c.low >= pos.Pa && c.high <= pos.Pb;
    const outside = c.high <= pos.Pa || c.low >= pos.Pb;
    const frac = inside ? 1 : outside ? 0 : 0.5;
    if (!inside && !outside) crossing++;
    fracSum += frac;

    const share = pos.L / (Lpool + pos.L);
    const fee = share * c.volume * feeRate * frac;
    pos.fees += fee;
    feesTotal += fee;

    const val = positionValue(pos.L, c.close, pos.Pa, pos.Pb);
    const mtm = val.value + pos.fees;

    if (kind !== "hold") {
      const t0 = priceToTick(c.close);
      const centerTick = Math.round(t0 / spacing) * spacing;
      const nPa = tickToPrice(centerTick - tickHalf), nPb = tickToPrice(centerTick + tickHalf);
      const Ln = capital / positionValue(1, c.close, nPa, nPb).value;
      const target = positionValue(Ln, c.close, nPa, nPb);
      const costs = val.a0 * c.close * feeRate + target.a0 * c.close * feeRate + gasUsd;
      const profit = mtm - capital - costs;

      let trigger;
      if (kind === "always") trigger = true;
      else if (kind === "profit") trigger = profit > 0;
      else if (kind === "tp_net") trigger = profit >= (thresholdPct / 100) * capital;
      else if (kind === "tp_fees") trigger = pos.fees >= (thresholdPct / 100) * capital;
      else trigger = false;

      if (trigger) {
        bank += profit;
        closed++;
        costTotal += costs;
        pos = open(c.close);
      }
    }
    const pnlNow = bank + (mtm - capital);
    equity.push(pnlNow);
    peak = Math.max(peak, pnlNow);
    maxDd = Math.min(maxDd, pnlNow - peak);
  }

  const last = candles[candles.length - 1];
  const finalVal = positionValue(pos.L, last.close, pos.Pa, pos.Pb);
  const finalExitCost = finalVal.a0 * last.close * feeRate + gasUsd / 2;
  const finalOpenPnl = finalVal.value + pos.fees - finalExitCost - capital;
  const finalPnl = bank + finalOpenPnl;
  costTotal += finalExitCost;

  const ethRet = last.close / candles[0].open - 1;
  const halfRet = 0.5 * ethRet;
  const feeIfAlwaysDailyPct = initRange.sharePct / 100 * totalVolume * feeRate / capital * 100;

  return {
    mode, kind, thresholdPct, halfBps, feePct: state.fee / 1e6,
    rangeWidthPct: initRange.widthPct,
    rangeDollars: initRange.dollars,
    tickHalf, sharePct: initRange.sharePct, kHalfPct: initRange.kHalf * 100,
    capital, gasUsd,
    totalVolume,
    finalPnl, bank, finalOpenPnl, feesTotal, costTotal, closed,
    inRangePct: (fracSum / candles.length) * 100,
    crossing,
    finalFees: pos.fees,
    finalValue: finalVal.value,
    ethRetPct: ethRet * 100, halfRetPct: halfRet * 100,
    feeIfAlwaysDailyPct, feeIfAlwaysAprPct: feeIfAlwaysDailyPct * 365,
    maxDd,
    equity,
  };
}

const gasPriceWei = Number(BigInt(await rpcMethod("eth_gasPrice", [])));
const nowUtc = new Date().toISOString();

const poolsData = [];
for (const pool of POOLS) {
  const state = await getPoolState(pool);
  const candles = await getCandles(pool.addr);
  if (candles.length < 90) throw new Error(`Мало свечей для ${pool.name}: ${candles.length}`);
  const info = await getPoolInfo(pool.addr);
  const startPrice = candles[0].open, endPrice = candles[candles.length - 1].close;
  const vol = dailyVol(candles);
  console.log(`\n=== ${pool.name}`);
  console.log(`  ${pool.addr}`);
  console.log(`  цена сейчас on-chain: $${state.humanP.toFixed(2)} | свечи: ${candles.length}×15мин ` +
    `(${new Date(candles[0].ts * 1000).toISOString()} → ${new Date(candles[candles.length - 1].ts * 1000).toISOString()})`);
  console.log(`  close: $${startPrice.toFixed(2)} → $${endPrice.toFixed(2)} (ETH ${(endPrice / startPrice - 1) * 100 >= 0 ? "+" : ""}${((endPrice / startPrice - 1) * 100).toFixed(2)}%)`);
  console.log(`  вола: дневная ${(vol.sdDaily * 100).toFixed(2)}%, годовая ${(vol.sdAnnual * 100).toFixed(0)}%`);
  console.log(`  on-chain fee: ${state.fee}/1e6 = ${(state.fee / 1e6 * 100).toFixed(4)}% | tickSpacing ${state.tickSpacing} | L_pool ${state.L.toString()}`);
  if (info) console.log(`  GeckoTerminal: reserve $${Number(info.reserve_in_usd || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}, ` +
    `vol24 $${Number(info.volume_usd?.h24 || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}, fee ${info.pool_fee_percentage}%`);
  console.log(`  свечной оборот 24ч: $${candles.reduce((s, c) => s + c.volume, 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`);

  const rows = [];
  for (const halfBps of RANGES_BPS) {
    for (const mode of MODES) {
      const r = simulate(pool, state, candles, halfBps, mode);
      // Формула успеха: сравнение дневного fee-потока (при 100% в диапазоне) с IL-дрейфом σ²/(4k)
      const k = r.kHalfPct / 100;
      const ilDragDailyPct = (vol.sdDaily ** 2) / (4 * k) * 100;
      const rebCostPct = r.costTotal / r.capital * 100;
      const success = r.feeIfAlwaysDailyPct > ilDragDailyPct + rebCostPct;
      r.ilDragDailyPct = ilDragDailyPct;
      r.ilDragAprPct = ilDragDailyPct * 365;
      r.rebCostPct = rebCostPct;
      r.successCondition = success;
      rows.push(r);
      console.log(
        `  цель ±${(halfBps / 100).toFixed(2)}% → факт ±${(r.rangeWidthPct / 2).toFixed(2)}% ($${r.rangeDollars.toFixed(1)}) | ${mode.padEnd(11)} | ` +
        `PnL $${r.finalPnl.toFixed(3)} | комиссии $${r.feesTotal.toFixed(3)} | издержки $${r.costTotal.toFixed(3)} | ` +
        `закрытий ${String(r.closed).padStart(2)} | в диапазоне ${r.inRangePct.toFixed(0)}% | ` +
        `fee(100%) ${r.feeIfAlwaysDailyPct.toFixed(2)}%/день | IL-дрейф ${ilDragDailyPct.toFixed(2)}%/день | ` +
        `формула ${success ? "ДА" : "НЕТ"}`
      );
    }
  }
  poolsData.push({ pool, state: { ...state, L: state.L.toString() }, info: info ? {
    reserve_in_usd: info.reserve_in_usd, volume_usd: info.volume_usd, pool_fee_percentage: info.pool_fee_percentage,
  } : null, startPrice, endPrice, candlesCount: candles.length, vol, rows });
  await sleep(1200);
}

// DefiLlama справочно
const llama = await getLlamaYields();
console.log("\n=== DefiLlama Yields (Base, WETH-USDC, топ по TVL) ===");
for (const p of llama.sort((a, b) => (b.tvlUsd || 0) - (a.tvlUsd || 0)).slice(0, 5)) {
  console.log(`  ${p.project.padEnd(22)} ${String(p.symbol).padEnd(12)} TVL $${Math.round(p.tvlUsd).toLocaleString()} ` +
    `apyBase ${p.apyBase?.toFixed?.(1) ?? "-"}% apyReward ${p.apyReward?.toFixed?.(1) ?? "-"}% vol1d ${p.volumeUsd1d ? "$" + Math.round(p.volumeUsd1d).toLocaleString() : "-"}`);
}

console.log(`\nГаз: eth_gasPrice ${(gasPriceWei / 1e9).toFixed(4)} gwei; оценка издержек ребаланса принята $${GAS_USD} (газ + L1-данные, 2 tx).`);
console.log("Источник цен/объёмов: GeckoTerminal OHLCV (USD); состояние пулов: Base RPC; время запуска: " + nowUtc);

const out = {
  generatedAt: nowUtc,
  rpc: RPC, gasPriceWei,
  capital: CAPITAL, gasUsd: GAS_USD,
  note: "Ставка и активная ликвидность пула — снимок на момент запуска; комиссии начисляются по доле L; пересечение границы в свече оценивается как 0.5; диапазон выровнен по tickSpacing; TP-режимы bank = сумма (прибыль при закрытии), позиция переоткрывается с капиталом CAPITAL; формула успеха: fee(100%) > IL-дрейф + издержки.",
  pools: poolsData.map((p) => ({ name: p.pool.name, addr: p.pool.addr, state: p.state, info: p.info, startPrice: p.startPrice, endPrice: p.endPrice, candlesCount: p.candlesCount, vol: p.vol, rows: p.rows.map((r) => ({ ...r, equity: undefined })) })),
};
const date = new Date().toISOString().slice(0, 10);
await import("node:fs").then((fs) => fs.writeFileSync(`data/base-lp-sim-${date}.json`, JSON.stringify(out, null, 2)));
console.log(`\nJSON: data/base-lp-sim-${date}.json`);
