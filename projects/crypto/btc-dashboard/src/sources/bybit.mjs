import { fetchJson } from '../http.mjs';

/** Bybit Linear — вторая биржа для перекрёстной проверки фандинга и OI. */
export async function fetchBybit() {
  const started = Date.now();
  const { data } = await fetchJson(
    'https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT',
  );
  const row = data?.result?.list?.[0];
  if (!row) throw new Error('Bybit: пустой ответ tickers');
  const fundingRate = Number(row.fundingRate);
  return {
    ms: Date.now() - started,
    bybit: {
      price: Number(row.lastPrice),
      markPrice: Number(row.markPrice),
      indexPrice: Number(row.indexPrice),
      change24hPct: Number(row.price24hPcnt) * 100,
      fundingRate,
      fundingAnnualizedPct: fundingRate * 3 * 365 * 100,
      openInterestBtc: Number(row.openInterest),
      openInterestUsd: Number(row.openInterestValue),
      nextFundingTime: Number(row.nextFundingTime),
      volume24hUsd: Number(row.turnover24h),
    },
  };
}
