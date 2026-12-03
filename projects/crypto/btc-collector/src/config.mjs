export const config = {
  port: Number(process.env.PORT || 8080),
  databaseUrl: process.env.DATABASE_URL || 'postgres://crypto@db:5432/crypto',
  databasePasswordFile: process.env.DATABASE_PASSWORD_FILE || '',
  symbol: process.env.SYMBOL || 'BTCUSDT',
  spotVenue: process.env.SPOT_VENUE || 'binance-spot',
  futuresVenue: process.env.FUTURES_VENUE || 'binance-futures',
  backfill: {
    m1Days: Number(process.env.BACKFILL_1M_DAYS || 90),
    h1Days: Number(process.env.BACKFILL_1H_DAYS || 730),
    d1Days: Number(process.env.BACKFILL_1D_DAYS || 3650),
    fundingDays: Number(process.env.BACKFILL_FUNDING_DAYS || 730),
    oiDays: Number(process.env.BACKFILL_OI_DAYS || 30),
  },
  live: {
    reconnectMinMs: 1_000,
    reconnectMaxMs: 30_000,
    snapshotMs: 5 * 60_000,
    staleAfterMs: 180_000,
  },
};

if (!config.databaseUrl) {
  throw new Error('DATABASE_URL is required');
}
