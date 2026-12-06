/**
 * Клиент BTC-дашборда (он же источник данных для инструментов MCP).
 * Дашборд живёт в proxy_net как btc-dashboard:8099; наружу не ходим.
 */

export class UpstreamError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UpstreamError';
  }
}

function numOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function isoOrNull(value) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function createBtcDashboardSource({
  baseUrl,
  timeoutMs = 5000,
  cacheMs = 10_000,
  now = Date.now,
  fetchImpl = fetch,
}) {
  const cache = new Map();

  async function getJson(pathname) {
    const cached = cache.get(pathname);
    if (cached && now() - cached.at < cacheMs) return cached.data;
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${pathname}`, {
        headers: { accept: 'application/json', 'user-agent': 'stratum-mcp/0.1' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new UpstreamError('дашборд недоступен');
    }
    if (!response.ok) throw new UpstreamError(`дашборд ответил HTTP ${response.status}`);
    let data;
    try {
      data = await response.json();
    } catch {
      throw new UpstreamError('дашборд вернул не JSON');
    }
    cache.set(pathname, { at: now(), data });
    return data;
  }

  return {
    async signals({ limit = 20 } = {}) {
      const data = await getJson('/api/signals');
      const list = Array.isArray(data?.signals) ? data.signals : [];
      const items = list.slice(0, limit).map((signal) => ({
        id: String(signal?.id ?? ''),
        ts: isoOrNull(signal?.createdAt),
        source: String(signal?.source?.name ?? signal?.source ?? 'unknown'),
        text: String(signal?.text ?? ''),
        tags: Array.isArray(signal?.tags) ? signal.tags.map(String) : [],
      }));
      return {
        items,
        count: items.length,
        generated_at: isoOrNull(data?.generatedAt) ?? items[0]?.ts ?? null,
      };
    },

    async snapshot() {
      const data = await getJson('/api/dashboard');
      const price = data?.price ?? {};
      const derivatives = data?.derivatives ?? {};
      const market = data?.market ?? {};
      return {
        price: {
          last: numOrNull(price.last),
          change24hPct: numOrNull(price.change24hPct),
          high24h: numOrNull(price.high24h),
          low24h: numOrNull(price.low24h),
        },
        funding: {
          annualizedPct: numOrNull(derivatives.fundingAnnualizedPct),
          basisPct: numOrNull(derivatives.basisPct),
        },
        oi: {
          usd: numOrNull(derivatives.openInterestUsd),
          change24hPct: numOrNull(derivatives.oiChange24hPct),
        },
        dominance: { btcPct: numOrNull(market.btcDominance) },
        updated_at: isoOrNull(data?.generatedAt),
        sources: Array.isArray(data?.sources)
          ? data.sources.filter((item) => item?.status === 'ok').map((item) => String(item.id))
          : [],
      };
    },
  };
}
