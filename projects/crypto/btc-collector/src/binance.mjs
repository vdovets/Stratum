import { config } from './config.mjs';

const SPOT = 'https://api.binance.com';
const FUTURES = 'https://fapi.binance.com';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, { timeoutMs = 15_000, retries = 3 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'user-agent': 'btc-collector/0.1' },
      });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
      return JSON.parse(text);
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

export function mapKline(row, interval, venue, symbol) {
  return {
    venue,
    symbol,
    interval,
    ts: new Date(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume_base: Number(row[5]),
    volume_quote: Number(row[7]),
    trades: Number(row[8]),
    taker_buy_base: Number(row[9]),
  };
}

export async function fetchKlines({ interval, startTime, endTime, symbol = config.symbol }) {
  const params = new URLSearchParams({
    symbol,
    interval,
    limit: '1000',
    startTime: String(startTime),
  });
  if (endTime) params.set('endTime', String(endTime));
  const data = await request(`${SPOT}/api/v3/klines?${params}`);
  return data.map((row) => mapKline(row, interval, config.spotVenue, symbol));
}

export async function fetchFunding({ startTime, endTime, symbol = config.symbol }) {
  const params = new URLSearchParams({
    symbol,
    limit: '1000',
    startTime: String(startTime),
  });
  if (endTime) params.set('endTime', String(endTime));
  const data = await request(`${FUTURES}/fapi/v1/fundingRate?${params}`);
  return data.map((row) => ({
    venue: config.futuresVenue,
    symbol,
    ts: new Date(row.fundingTime),
    rate: Number(row.fundingRate),
    interval_hours: 8,
    mark_price: row.markPrice ? Number(row.markPrice) : null,
    index_price: null,
    next_funding_time: null,
  }));
}

export async function fetchOpenInterestHistory({ startTime, endTime, symbol = config.symbol }) {
  const params = new URLSearchParams({
    symbol,
    period: '1h',
    limit: '500',
    startTime: String(startTime),
  });
  if (endTime) params.set('endTime', String(endTime));
  const data = await request(`${FUTURES}/futures/data/openInterestHist?${params}`);
  return data.map((row) => ({
    venue: config.futuresVenue,
    symbol,
    ts: new Date(row.timestamp),
    contracts: Number(row.sumOpenInterest),
    base: Number(row.sumOpenInterest),
    usd: Number(row.sumOpenInterestValue),
    mark_price: null,
  }));
}

export async function fetchDerivativesSnapshot(symbol = config.symbol) {
  const [premium, oi] = await Promise.all([
    request(`${FUTURES}/fapi/v1/premiumIndex?symbol=${symbol}`),
    request(`${FUTURES}/fapi/v1/openInterest?symbol=${symbol}`),
  ]);
  const mark = Number(premium.markPrice);
  const contracts = Number(oi.openInterest);
  const now = new Date();
  return {
    funding: {
      venue: config.futuresVenue,
      symbol,
      ts: now,
      rate: Number(premium.lastFundingRate),
      interval_hours: 8,
      mark_price: mark,
      index_price: Number(premium.indexPrice),
      next_funding_time: premium.nextFundingTime ? new Date(premium.nextFundingTime) : null,
    },
    openInterest: {
      venue: config.futuresVenue,
      symbol,
      ts: now,
      contracts,
      base: contracts,
      usd: contracts * mark,
      mark_price: mark,
    },
  };
}

export async function fetchRecentKlines(symbol = config.symbol, limit = 5) {
  const data = await request(
    `${SPOT}/api/v3/klines?symbol=${symbol}&interval=1m&limit=${limit}`,
  );
  return data.map((row) => mapKline(row, '1m', config.spotVenue, symbol));
}

export function connectKlines({ symbol = config.symbol, onCandle, onStatus }) {
  let socket = null;
  let closed = false;
  let attempt = 0;
  let timer = null;

  const connect = () => {
    const stream = `${symbol.toLowerCase()}@kline_1m`;
    socket = new WebSocket(`wss://stream.binance.com:9443/ws/${stream}`);
    socket.addEventListener('open', () => {
      attempt = 0;
      onStatus?.({ connected: true, at: new Date() });
      console.log('[ws] connected');
    });
    socket.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.e === 'kline' && payload.k?.x) {
          onCandle(mapKline(
            [
              payload.k.t,
              payload.k.o,
              payload.k.h,
              payload.k.l,
              payload.k.c,
              payload.k.v,
              payload.k.T,
              payload.k.q,
              payload.k.n,
              payload.k.V,
              payload.k.Q,
              '0',
            ],
            '1m',
            config.spotVenue,
            symbol,
          ));
        }
      } catch (error) {
        console.error('[ws] bad frame:', error.message);
      }
    });
    socket.addEventListener('close', () => {
      onStatus?.({ connected: false, at: new Date() });
      if (closed) return;
      attempt += 1;
      const delay = Math.min(
        config.live.reconnectMaxMs,
        config.live.reconnectMinMs * 2 ** Math.min(attempt, 5),
      );
      timer = setTimeout(connect, delay);
    });
    socket.addEventListener('error', () => socket.close());
  };

  connect();
  return {
    close() {
      closed = true;
      clearTimeout(timer);
      socket?.close();
    },
  };
}
