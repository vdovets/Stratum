import { config } from './config.mjs';
import { connectKlines, fetchDerivativesSnapshot, fetchRecentKlines } from './binance.mjs';
import { insertFunding, insertKlines, insertOpenInterest, setState } from './db.mjs';

export const liveState = {
  connected: false,
  lastCandleAt: null,
  lastSnapshotAt: null,
  lastError: null,
  startedAt: new Date(),
};

async function persistSnapshot() {
  try {
    const { funding, openInterest } = await fetchDerivativesSnapshot();
    await insertFunding([funding]);
    await insertOpenInterest([openInterest]);
    const recent = await fetchRecentKlines(config.symbol, 5);
    if (recent.length) {
      await insertKlines(recent);
      const last = recent.at(-1).ts;
      liveState.lastCandleAt = last;
      await setState('live:1m', last, recent.length);
    }
    liveState.lastSnapshotAt = new Date();
    liveState.lastError = null;
  } catch (error) {
    liveState.lastError = error.message;
    console.error('[snapshot] failed:', error.message);
  }
}

export function startLive() {
  const stream = connectKlines({
    symbol: config.symbol,
    onStatus: (status) => {
      liveState.connected = status.connected;
    },
    onCandle: async (candle) => {
      try {
        await insertKlines([candle]);
        liveState.lastCandleAt = candle.ts;
        await setState('live:1m', candle.ts, 1);
        liveState.lastError = null;
      } catch (error) {
        liveState.lastError = error.message;
        console.error('[live] insert failed:', error.message);
      }
    },
  });

  persistSnapshot();
  const timer = setInterval(persistSnapshot, config.live.snapshotMs);

  return {
    stop() {
      clearInterval(timer);
      stream.close();
    },
  };
}
