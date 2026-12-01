/**
 * @file src/lib/time.js
 * @role Разбор времени напоминания: 10m, 2h, 1d, 18:30, 2026-12-01 09:00.
 * @exports parseWhen
 * @uses —
 * @invariants Возвращает timestamp или 0; прошедшее HH:MM переносится на завтра.
 */


function parseWhen(spec) {
  const now = Date.now();
  const rel = /^(\d+)([mhd])$/i.exec(spec);
  if (rel) {
    const n = Number(rel[1]);
    const unit = { m: 60000, h: 3600000, d: 86400000 }[rel[2].toLowerCase()];
    return now + n * unit;
  }
  const hm = /^(\d{1,2}):(\d{2})$/.exec(spec);
  if (hm) {
    const d0 = new Date();
    d0.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
    if (d0.getTime() <= now) d0.setDate(d0.getDate() + 1);
    return d0.getTime();
  }
  const abs = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(spec);
  if (abs) {
    const d0 = new Date(Number(abs[1]), Number(abs[2]) - 1, Number(abs[3]), Number(abs[4]), Number(abs[5]), 0, 0);
    return d0.getTime();
  }
  return 0;
}

module.exports = { parseWhen };
