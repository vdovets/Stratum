import {
  atr,
  ema,
  lastDefined,
  percentChange,
  realizedVolatility,
  rsi,
} from './indicators.mjs';

const pct = (value) => (Number.isFinite(value) ? Number(value.toFixed(2)) : null);

/** Пивоты (фракталы) на свечах: локальные экстремумы с подтверждением span свечей. */
export function pivots(candles, span = 2) {
  const highs = [];
  const lows = [];
  for (let i = span; i < candles.length - span; i += 1) {
    const c = candles[i];
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= span; j += 1) {
      if (candles[i - j].h >= c.h || candles[i + j].h > c.h) isHigh = false;
      if (candles[i - j].l <= c.l || candles[i + j].l < c.l) isLow = false;
    }
    if (isHigh) highs.push({ price: c.h, index: i, time: c.t, volume: c.v });
    if (isLow) lows.push({ price: c.l, index: i, time: c.t, volume: c.v });
  }
  return { highs, lows };
}

/** Кластеризация близких уровней; вес — свежесть пивота и объём свечи. */
export function clusterLevels(points, total, tolerancePct = 0.45) {
  const sorted = [...points].sort((a, b) => a.price - b.price);
  const clusters = [];
  for (const point of sorted) {
    const cluster = clusters.at(-1);
    if (cluster && Math.abs(point.price - cluster.price) / cluster.price <= tolerancePct / 100) {
      cluster.members.push(point);
      const weight = cluster.members.reduce((acc, item) => acc + item.weight, 0);
      cluster.price = cluster.members.reduce((acc, item) => acc + item.price * item.weight, 0) / weight;
      cluster.weight = weight;
    } else {
      clusters.push({ price: point.price, weight: point.weight, members: [point] });
    }
  }
  return clusters
    .map((cluster) => {
      const lastIndex = Math.max(...cluster.members.map((m) => m.index));
      const recency = total > 0 ? lastIndex / total : 0;
      const touches = cluster.members.length;
      return {
        price: Number(cluster.price.toFixed(2)),
        touches,
        score: Number((cluster.weight * (1 + recency * 0.8) * (1 + (touches - 1) * 0.35)).toFixed(3)),
        lastTime: cluster.members.find((m) => m.index === lastIndex)?.time ?? null,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** Профиль объёма по цене: POC и границы зоны стоимости 70%. */
export function volumeProfile(candles, bins = 64) {
  if (candles.length === 0) return null;
  const low = Math.min(...candles.map((c) => c.l));
  const high = Math.max(...candles.map((c) => c.h));
  if (!(high > low)) return null;
  const step = (high - low) / bins;
  const buckets = new Array(bins).fill(0);
  for (const candle of candles) {
    const typical = (candle.h + candle.l + candle.c) / 3;
    const index = Math.min(bins - 1, Math.max(0, Math.floor((typical - low) / step)));
    buckets[index] += candle.v;
  }
  const total = buckets.reduce((a, b) => a + b, 0);
  const pocIndex = buckets.indexOf(Math.max(...buckets));
  const order = buckets
    .map((volume, index) => ({ index, volume }))
    .sort((a, b) => b.volume - a.volume);
  let covered = 0;
  const valueArea = [];
  for (const bucket of order) {
    covered += bucket.volume;
    valueArea.push(bucket.index);
    if (covered >= total * 0.7) break;
  }
  return {
    low: Number((low + step * Math.min(...valueArea)).toFixed(2)),
    high: Number((low + step * (Math.max(...valueArea) + 1)).toFixed(2)),
    poc: Number((low + step * (pocIndex + 0.5)).toFixed(2)),
  };
}

function roundLevels(price) {
  const step = price > 50_000 ? 2_000 : price > 10_000 ? 1_000 : 500;
  const base = Math.round(price / step) * step;
  return [-2, -1, 0, 1, 2].map((offset) => base + offset * step).filter((level) => level > 0);
}

export function buildLevels({ candles1d, candles4h, price }) {
  const daily = candles1d.slice(-180);
  const h4 = candles4h.slice(-360);
  const { highs, lows } = pivots(daily, 2);
  const recent = pivots(h4, 3);
  const total = daily.length;
  const weightOf = (point) => {
    const volumeAvg = daily.reduce((acc, c) => acc + c.v, 0) / Math.max(1, daily.length);
    return 1 + Math.min(2, (point.volume ?? 0) / Math.max(volumeAvg, 1));
  };
  const allHighs = [...highs, ...recent.highs].map((p) => ({ ...p, weight: weightOf(p) }));
  const allLows = [...lows, ...recent.lows].map((p) => ({ ...p, weight: weightOf(p) }));
  const clusterHighs = clusterLevels(allHighs, total);
  const clusterLows = clusterLevels(allLows, total);

  const near = (level) => Math.abs(level.price - price) / price <= 0.15;
  const byDistance = (a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct);
  const supports = clusterLows
    .filter((level) => level.price < price * 0.999 && near(level))
    .slice(0, 4)
    .map((level) => ({ ...level, distancePct: pct(((level.price - price) / price) * 100) }))
    .sort(byDistance);
  const resistances = clusterHighs
    .filter((level) => level.price > price * 1.001 && near(level))
    .slice(0, 4)
    .map((level) => ({ ...level, distancePct: pct(((level.price - price) / price) * 100) }))
    .sort(byDistance);

  const psych = roundLevels(price)
    .filter((level) => Math.abs(level - price) / price > 0.002)
    .map((level) => ({
      price: level,
      touches: null,
      score: 0.5,
      distancePct: pct(((level - price) / price) * 100),
      round: true,
      side: level < price ? 'support' : 'resistance',
    }));

  const profile = volumeProfile(h4.slice(-180));
  const high90 = Math.max(...daily.slice(-90).map((c) => c.h));
  const low90 = Math.min(...daily.slice(-90).map((c) => c.l));

  return {
    supports,
    resistances,
    psychological: psych,
    profile,
    range90: {
      low: Number(low90.toFixed(2)),
      high: Number(high90.toFixed(2)),
      positionPct: pct(((price - low90) / Math.max(high90 - low90, 1)) * 100),
    },
  };
}

export function buildTrend({ candles1d, candles4h, price }) {
  const closes = candles1d.map((c) => c.c);
  const ema20 = lastDefined(ema(closes, 20));
  const ema50 = lastDefined(ema(closes, 50));
  const ema200 = lastDefined(ema(closes, 200));
  const rsiDaily = lastDefined(rsi(closes, 14));
  const rsiH4 = lastDefined(rsi(candles4h.map((c) => c.c), 14));
  const atrLast = lastDefined(atr(candles1d, 14));
  const vol = realizedVolatility(closes.slice(-30));

  const ema50Series = ema(closes, 50).filter((value) => value !== null);
  const slope = ema50Series.length > 6 ? percentChange(ema50Series.at(-6), ema50Series.at(-1)) : null;

  let label = 'боковик';
  let tone = 'neutral';
  if (price > ema50 && ema50 > ema200) {
    label = 'восходящий тренд';
    tone = 'bull';
  } else if (price < ema50 && ema50 < ema200) {
    label = 'нисходящий тренд';
    tone = 'bear';
  } else if (price > ema50) {
    label = 'отскок выше EMA50, тренд не подтверждён';
    tone = 'neutral';
  } else if (price < ema50) {
    label = 'слабость под EMA50';
    tone = 'neutral';
  }

  return {
    label,
    tone,
    ema20: pct(ema20),
    ema50: pct(ema50),
    ema200: pct(ema200),
    ema50Slope5dPct: pct(slope),
    rsiDaily: pct(rsiDaily),
    rsiH4: pct(rsiH4),
    atrDailyUsd: pct(atrLast),
    atrPct: pct((atrLast / price) * 100),
    realizedVol30dPct: pct(vol),
  };
}

function scenario(tone, title, trigger, target, invalidation, text) {
  return { tone, title, trigger, target, invalidation, text };
}

function dedupeLevels(prices, direction) {
  const sorted = [...new Set(prices.filter(Number.isFinite))].sort((a, b) =>
    direction === 'below' ? b - a : a - b,
  );
  const kept = [];
  for (const price of sorted) {
    if (kept.length === 0 || Math.abs(price - kept.at(-1)) / kept.at(-1) > 0.004) kept.push(price);
  }
  return kept;
}

export function buildScenarios({ price, levels, trend, derivatives }) {
  const psych = levels.psychological ?? [];
  const supports = dedupeLevels(
    [...levels.supports.map((level) => level.price), ...psych.filter((p) => p.side === 'support').map((p) => p.price)].filter(
      (level) => level < price * 0.997,
    ),
    'below',
  );
  const resistances = dedupeLevels(
    [...levels.resistances.map((level) => level.price), ...psych.filter((p) => p.side === 'resistance').map((p) => p.price)].filter(
      (level) => level > price * 1.003,
    ),
    'above',
  );
  const r1 = resistances[0] ?? levels.range90.high;
  const r2 = resistances[1] ?? levels.range90.high * 1.03;
  const s1 = supports[0] ?? levels.range90.low;
  const s2 = supports[1] ?? levels.range90.low * 0.97;
  const funding = derivatives?.fundingAnnualizedPct;
  const crowded = Number(funding) > 25;

  const scenarios = [];

  if (trend.tone === 'bull') {
    scenarios.push(
      scenario(
        'bull',
        'Продолжение',
        `закрепление выше ${fmt(r1)}`,
        `цели ${fmt(r2)} и далее ${fmt(levels.range90.high)}`,
        `закрытие дня ниже ${fmt(s1)}`,
        'Тренд выше EMA50/EMA200. Пока цена держится над ближайшей поддержкой, рабочая идея — продолжение к следующему сопротивлению. Отмена — потеря поддержки и возврат под EMA50.',
      ),
    );
    scenarios.push(
      scenario(
        'bear',
        'Откат',
        `потеря ${fmt(s1)}`,
        `зона ${fmt(s2)}–${fmt(levels.profile?.poc ?? s2)}`,
        `возврат выше ${fmt(r1)}`,
        'Резкий откат вероятен при перегреве: если цена теряет ближайшую поддержку, следующая зона интереса — предыдущий объёмный уровень и POC.',
      ),
    );
  } else if (trend.tone === 'bear') {
    scenarios.push(
      scenario(
        'bear',
        'Продолжение снижения',
        `закрепление ниже ${fmt(s1)}`,
        `цели ${fmt(s2)} и далее ${fmt(levels.range90.low)}`,
        `закрытие дня выше ${fmt(r1)}`,
        'Цена под EMA50/EMA200. Пока отскоки не возвращают EMA50, рабочая идея — давление вниз к следующей поддержке.',
      ),
    );
    scenarios.push(
      scenario(
        'bull',
        'Разворотный отскок',
        `возврат выше ${fmt(r1)}`,
        `зона ${fmt(r2)}–${fmt(trend.ema50)}`,
        `новый минимум ниже ${fmt(s1)}`,
        'Для смены настроения нужен возврат выше ближайшего сопротивления и EMA50. До этого отскоки — коррекционные.',
      ),
    );
  } else {
    scenarios.push(
      scenario(
        'neutral',
        'Диапазон',
        `удержание ${fmt(s1)}–${fmt(r1)}`,
        `движение к границе диапазона`,
        `выход за пределы диапазона`,
        'Тренд не подтверждён: цена между EMA50 и EMA200. Внутри диапазона лучше работают границы, а не середина.',
      ),
    );
  }

  scenarios.push(
    scenario(
      crowded ? 'bear' : 'neutral',
      crowded ? 'Риск лонг-сквиза' : 'Топливо для движения',
      crowded ? 'фандинг остаётся выше 25% годовых' : 'фандинг у нуля или отрицательный',
      crowded ? `быстрая проторговка к ${fmt(s1)}` : `рост к ${fmt(r1)} при появлении спроса`,
      crowded ? 'фандинг нормализуется' : 'фандинг уходит выше 30% без роста цены',
      crowded
        ? 'Лонги переплачивают за удержание позиций. Такая конструкция часто разрешается быстрым выносом вниз.'
        : 'Фандинг не перегрет — у рынка есть запас хода, если появится спрос.',
    ),
  );

  return scenarios;
}

export function buildContradictions({ price, derivatives, sentiment, onchain, market, trend }) {
  const rows = [];
  const change = price.change24hPct;
  const funding = derivatives?.fundingAnnualizedPct;
  const lsr = derivatives?.longShortRatio;
  const oiChange = derivatives?.oiChange24hPct;
  const fng = sentiment?.value;

  if (Number.isFinite(fng) && fng <= 25 && Number(funding) < 0) {
    rows.push({
      severity: 'medium',
      title: 'Страх в толпе, но шорты платят лонгам',
      text: `Индекс страха и жадности ${fng} (${sentiment.label}), фандинг ${fmtPct(funding)} годовых. Толпа в страхе, а перевес в деривативах на стороне лонгов — рынок часто идёт против настроения.`,
    });
  }
  if (Number.isFinite(fng) && fng >= 75 && Number(funding) > 20) {
    rows.push({
      severity: 'high',
      title: 'Эйфория и перегретый фандинг',
      text: `Индекс жадности ${fng}, фандинг ${fmtPct(funding)} годовых. Покупки становятся дорогими, любая коррекция может ускориться из-за ликвидаций.`,
    });
  }
  if (Number(change) < -1 && Number(lsr) > 2) {
    rows.push({
      severity: 'medium',
      title: 'Толпа в лонгах против падения',
      text: `Цена ${fmtPct(change)} за сутки, но ${Math.round(derivatives.longAccountPct ?? 0)}% аккаунтов на Binance держат лонги (L/S ${lsr.toFixed(2)}). Позиции против движения — риск каскада.`,
    });
  }
  if (Number(oiChange) > 4 && Number(change) < 0) {
    rows.push({
      severity: 'medium',
      title: 'Открытый интерес растёт на снижении',
      text: `OI +${fmtNumber(oiChange)}% за сутки при цене ${fmtPct(change)}. В рынок входят новые позиции: либо шорты, либо усреднение лонгов — волатильность вырастет.`,
    });
  }
  if (Number(oiChange) < -4 && Number(change) > 1) {
    rows.push({
      severity: 'low',
      title: 'Рост на закрытии позиций',
      text: `OI ${fmtNumber(oiChange)}% при цене +${fmtNumber(change)}%. Рост идёт на сокращении позиций (шорт-сквиз), а не на притоке новых денег — продолжение слабее.`,
    });
  }
  if (Number(derivatives?.basisPct) < -0.05) {
    rows.push({
      severity: 'low',
      title: 'Бэквордация фьючерсов',
      text: `Марк-цена ниже спота на ${fmtNumber(Math.abs(derivatives.basisPct))}%. Фьючерсный рынок закладывает осторожность или давление шортов.`,
    });
  }
  if (Number(onchain?.difficultyChangePct) < -5) {
    rows.push({
      severity: 'low',
      title: 'Майнеры под давлением',
      text: `Сложность пересчитается на ${fmtNumber(onchain.difficultyChangePct)}% ниже. Обычно это следствие падения хешрейта и признак стресса у майнеров.`,
    });
  }
  if (Number(market?.btcDominance) > 55 && Number(change) < 0) {
    rows.push({
      severity: 'low',
      title: 'Деньги прячутся в BTC',
      text: `Доминация BTC ${fmtNumber(market.btcDominance)}% растёт при падении цены. Капитал уходит из альткоинов в биткоин — защитная ротация, а не приток новых денег.`,
    });
  }

  return { rows };
}

export function fmt(value) {
  return Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 0 });
}
function fmtPct(value) {
  if (!Number.isFinite(Number(value))) return '—';
  return `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(2)}%`;
}
function fmtNumber(value) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(1).replace('.0', '') : '—';
}

export function buildAnalysis({ candles1d, candles4h, price, derivatives, sentiment, onchain, market }) {
  const levels = buildLevels({ candles1d, candles4h, price: price.last });
  const trend = buildTrend({ candles1d, candles4h, price: price.last });
  const contradictions = buildContradictions({
    price,
    derivatives,
    sentiment,
    onchain,
    market,
    trend,
  });
  const scenarios = buildScenarios({ price: price.last, levels, trend, derivatives });
  return { levels, trend, contradictions: contradictions.rows, scenarios };
}
