import { fetchJson } from '../http.mjs';

/** Глобальные метрики рынка: капитализация и доминация BTC (CoinGecko, без ключа). */
export async function fetchMarket() {
  const started = Date.now();
  const { data } = await fetchJson('https://api.coingecko.com/api/v3/global', {
    retries: 2,
  });
  const d = data?.data;
  if (!d) throw new Error('CoinGecko: пустой ответ');
  return {
    ms: Date.now() - started,
    market: {
      totalMcapUsd: d.total_market_cap?.usd ?? null,
      totalVolumeUsd: d.total_volume?.usd ?? null,
      btcDominance: d.market_cap_percentage?.btc ?? null,
      mcapChange24hPct: d.market_cap_change_percentage_24h_usd ?? null,
      activeCryptos: d.active_cryptocurrencies ?? null,
    },
  };
}
