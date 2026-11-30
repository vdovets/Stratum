import { fetchJson } from '../http.mjs';

/** Индекс страха и жадности alternative.me: текущее значение и история. */
export async function fetchFearGreed() {
  const started = Date.now();
  const { data } = await fetchJson('https://api.alternative.me/fng/?limit=30&format=json');
  const rows = data?.data ?? [];
  if (rows.length === 0) throw new Error('F&G: пустой ответ');
  const history = rows
    .map((row) => ({ t: Number(row.timestamp) * 1000, value: Number(row.value) }))
    .sort((a, b) => a.t - b.t);
  const current = history.at(-1);
  const weekAgo = history.at(-8) ?? history[0];
  return {
    ms: Date.now() - started,
    sentiment: {
      value: current.value,
      label: rows[0].value_classification,
      classification: rows[0].value_classification,
      change7d: current.value - weekAgo.value,
      history,
    },
  };
}
