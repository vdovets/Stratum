import { fetchJson } from '../http.mjs';

const SPOT = 'https://api.binance.com/api/v3';
const FUTURES = 'https://fapi.binance.com';

const toCandle = (row) => ({
  t: row[0],
  o: Number(row[1]),
  h: Number(row[2]),
  l: Number(row[3]),
  c: Number(row[4]),
  v: Number(row[5]),
  qv: Number(row[7]),
  n: Number(row[8]),
});

async function klines(interval, limit) {
  const { data, ms } = await fetchJson(
    `${SPOT}/klines?symbol=BTCUSDT&interval=${interval}&limit=${limit}`,
  );
  return { candles: data.map(toCandle), ms };
}

export async function fetchSpot() {
  const started = Date.now();
  const [ticker, h1, h4, d1] = await Promise.all([
    fetchJson(`${SPOT}/ticker/24hr?symbol=BTCUSDT`),
    klines('1h', 200),
    klines('4h', 400),
    klines('1d', 260),
  ]);
  const t = ticker.data;
  return {
    ms: Date.now() - started,
    price: {
      last: Number(t.lastPrice),
      change24hPct: Number(t.priceChangePercent),
      change24hUsd: Number(t.priceChange),
      high24h: Number(t.highPrice),
      low24h: Number(t.lowPrice),
      open24h: Number(t.openPrice),
      volume24hBtc: Number(t.volume),
      volume24hUsd: Number(t.quoteVolume),
      trades24h: Number(t.count),
      weightedAvg: Number(t.weightedAvgPrice),
    },
    candles: {
      h1: h1.candles,
      h4: h4.candles,
      d1: d1.candles,
    },
  };
}

export async function fetchFutures() {
  const started = Date.now();
  const [premium, openInterest, oiHist, lsr, taker] = await Promise.all([
    fetchJson(`${FUTURES}/fapi/v1/premiumIndex?symbol=BTCUSDT`),
    fetchJson(`${FUTURES}/fapi/v1/openInterest?symbol=BTCUSDT`),
    fetchJson(`${FUTURES}/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit=25`),
    fetchJson(
      `${FUTURES}/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=2`,
    ),
    fetchJson(`${FUTURES}/futures/data/takerlongshortRatio?symbol=BTCUSDT&period=1h&limit=2`),
  ]);

  const p = premium.data;
  const oiBtc = Number(openInterest.data.openInterest);
  const mark = Number(p.markPrice);
  const index = Number(p.indexPrice);
  const fundingRate = Number(p.lastFundingRate);
  const history = oiHist.data ?? [];
  const first = history[0];
  const last = history.at(-1);
  const oiChange24hPct =
    first && last && Number(first.sumOpenInterestValue) > 0
      ? ((Number(last.sumOpenInterestValue) - Number(first.sumOpenInterestValue)) /
          Number(first.sumOpenInterestValue)) *
        100
      : null;

  const ratio = lsr.data?.at(-1);
  const takerRow = taker.data?.at(-1);

  return {
    ms: Date.now() - started,
    derivatives: {
      markPrice: mark,
      indexPrice: index,
      basisPct: ((mark - index) / index) * 100,
      fundingRate,
      fundingAnnualizedPct: fundingRate * 3 * 365 * 100,
      fundingIntervalHours: 8,
      nextFundingTime: Number(p.nextFundingTime),
      openInterestBtc: oiBtc,
      openInterestUsd: oiBtc * mark,
      oiChange24hPct,
      longShortRatio: ratio ? Number(ratio.longShortRatio) : null,
      longAccountPct: ratio ? Number(ratio.longAccount) * 100 : null,
      takerBuySellRatio: takerRow ? Number(takerRow.buySellRatio) : null,
      takerBuyVol: takerRow ? Number(takerRow.buyVol) : null,
      takerSellVol: takerRow ? Number(takerRow.sellVol) : null,
      oiHistory: history.map((row) => ({
        t: row.timestamp,
        oiUsd: Number(row.sumOpenInterestValue),
      })),
    },
  };
}
