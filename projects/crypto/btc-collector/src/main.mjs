import { config } from './config.mjs';
import { closeDb, countRows, migrate } from './db.mjs';
import { startLive } from './live.mjs';
import { startHealth } from './health.mjs';
import { runBackfill } from './backfill.mjs';

async function main() {
  console.log(`[collector] start ${config.symbol}, db=${config.databaseUrl.replace(/:[^:@/]+@/, ':***@')}`);

  await migrate();
  const live = startLive();
  const server = await startHealth();
  console.log(`[collector] health on :${config.port}`);

  runBackfill()
    .then(async () => {
      console.log(`[collector] klines rows: ${await countRows('klines')}`);
      console.log(`[collector] funding rows: ${await countRows('funding')}`);
      console.log(`[collector] open_interest rows: ${await countRows('open_interest')}`);
    })
    .catch((error) => console.error('[backfill] failed:', error.message));

  const shutdown = async () => {
    console.log('[collector] shutdown');
    live.stop();
    server.close();
    await closeDb().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('[collector] fatal:', error);
  process.exit(1);
});
