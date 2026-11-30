import { fetchJson, fetchText } from '../http.mjs';

const API = 'https://mempool.space/api';

/** Ончейн-минимум: высота, комиссии, мемпул, хешрейт, пересчёт сложности. */
export async function fetchOnchain() {
  const started = Date.now();
  const [height, fees, adjustment, hashrate, mempool] = await Promise.all([
    fetchText(`${API}/blocks/tip/height`),
    fetchJson(`${API}/v1/fees/recommended`),
    fetchJson(`${API}/v1/difficulty-adjustment`),
    fetchJson(`${API}/v1/mining/hashrate/3d`),
    fetchJson(`${API}/mempool`),
  ]);

  const hashRows = hashrate.data?.hashrates ?? [];
  const latestHash = hashRows.at(-1);
  const diff = adjustment.data ?? {};
  return {
    ms: Date.now() - started,
    onchain: {
      height: Number(height.text.trim()),
      fees: {
        fastest: fees.data.fastestFee,
        halfHour: fees.data.halfHourFee,
        hour: fees.data.hourFee,
        economy: fees.data.economyFee,
      },
      mempool: {
        count: mempool.data.count,
        vsizeMb: mempool.data.vsize / 1024 / 1024,
      },
      hashrateEh: latestHash ? latestHash.avgHashrate / 1e18 : null,
      difficultyChangePct: diff.difficultyChange ?? null,
      difficultyProgressPct: diff.progressPercent ?? null,
      nextRetargetAt: diff.estimatedRetargetDate ?? null,
      remainingBlocks: diff.remainingBlocks ?? null,
    },
  };
}
