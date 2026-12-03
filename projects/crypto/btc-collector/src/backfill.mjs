import { config } from './config.mjs';
import {
  fetchFunding,
  fetchKlines,
  fetchOpenInterestHistory,
} from './binance.mjs';
import { insertFunding, insertKlines, insertOpenInterest, setState } from './db.mjs';

const DAY = 86_400_000;
const INTERVAL_MS = { '1m': 60_000, '1h': 3_600_000, '1d': DAY };

export async function backfillKlines(interval, days) {
  const end = Date.now();
  let start = end - days * DAY;
  const step = INTERVAL_MS[interval];
  let total = 0;
  let guard = 0;

  while (start < end && guard < 10_000) {
    guard += 1;
    const rows = await fetchKlines({ interval, startTime: start, endTime: end });
    if (rows.length === 0) break;
    await insertKlines(rows);
    total += rows.length;
    const last = rows.at(-1).ts.getTime();
    await setState(`backfill:${interval}`, new Date(last), total, { days });
    if (rows.length < 1000) break;
    start = last + step;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }

  console.log(`[backfill] ${interval}: ${total} rows`);
  return total;
}

export async function backfillFunding(days) {
  const end = Date.now();
  let start = end - days * DAY;
  let total = 0;
  let guard = 0;

  while (start < end && guard < 1000) {
    guard += 1;
    const rows = await fetchFunding({ startTime: start, endTime: end });
    if (rows.length === 0) break;
    await insertFunding(rows);
    total += rows.length;
    const last = rows.at(-1).ts.getTime();
    await setState('backfill:funding', new Date(last), total, { days });
    if (rows.length < 1000) break;
    start = last + 1;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }

  console.log(`[backfill] funding: ${total} rows`);
  return total;
}

export async function backfillOpenInterest(days) {
  const end = Date.now();
  let start = end - days * DAY;
  let total = 0;
  let guard = 0;

  while (start < end && guard < 1000) {
    guard += 1;
    const rows = await fetchOpenInterestHistory({ startTime: start, endTime: end });
    if (rows.length === 0) break;
    await insertOpenInterest(rows);
    total += rows.length;
    const last = rows.at(-1).ts.getTime();
    await setState('backfill:open_interest', new Date(last), total, { days });
    if (rows.length < 500) break;
    start = last + 3_600_000;
    await new Promise((resolve) => setTimeout(resolve, 120));
  }

  console.log(`[backfill] open_interest: ${total} rows`);
  return total;
}

export async function runBackfill() {
  await backfillKlines('1d', config.backfill.d1Days);
  await backfillKlines('1h', config.backfill.h1Days);
  await backfillKlines('1m', config.backfill.m1Days);
  await backfillFunding(config.backfill.fundingDays);
  await backfillOpenInterest(config.backfill.oiDays);
  console.log('[backfill] done');
}
