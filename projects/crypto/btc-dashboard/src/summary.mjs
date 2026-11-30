import { config, sourcesEnabled } from './config.mjs';
import { fetchJsonPost } from './http.mjs';

function plural(count, forms) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

const fmtUsd = (value) =>
  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 0 });
const fmtPct = (value, digits = 2) =>
  Number.isFinite(Number(value)) ? `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(digits)}%` : '—';

export function marketBias({ price, derivatives, sentiment, analysis }) {
  let score = 0;
  const trend = analysis?.trend;
  if (trend?.tone === 'bull') score += 2;
  if (trend?.tone === 'bear') score -= 2;
  if (Number(price.change24hPct) > 2) score += 1;
  if (Number(price.change24hPct) < -2) score -= 1;
  if (Number(sentiment?.value) <= 25) score += 0.5;
  if (Number(sentiment?.value) >= 75) score -= 0.5;
  if (Number(derivatives?.fundingAnnualizedPct) < 0) score += 0.5;
  if (Number(derivatives?.fundingAnnualizedPct) > 30) score -= 1;
  if (Number(derivatives?.longShortRatio) > 2.5) score -= 0.5;
  if (Number(analysis?.range90?.positionPct) > 80) score -= 0.5;
  if (Number(analysis?.range90?.positionPct) < 20) score += 0.5;

  const bias = score >= 1.5 ? 'bullish' : score <= -1.5 ? 'bearish' : 'neutral';
  const label =
    bias === 'bullish' ? 'умеренно бычий' : bias === 'bearish' ? 'умеренно медвежий' : 'нейтральный';
  return { bias, label, score: Number(score.toFixed(1)) };
}

export function rulesSummary(context) {
  const { price, derivatives, sentiment, onchain, market, analysis, news, signals } = context;
  const trend = analysis.trend;
  const bias = marketBias(context);
  const funding = derivatives?.fundingAnnualizedPct;
  const lsr = derivatives?.longShortRatio;
  const oi = derivatives?.oiChange24hPct;
  const fng = sentiment?.value;
  const range = analysis.range90;

  const headline = `BTC ${fmtUsd(price.last)} (${fmtPct(price.change24hPct)}) · ${
    trend.label
  } · страх/жадность ${fng ?? '—'} · фандинг ${fmtPct(funding, 1)} годовых`;

  const priceText = [
    `Цена ${fmtUsd(price.last)} USD, за сутки ${fmtPct(price.change24hPct)}.`,
    `Диапазон 24ч: ${fmtUsd(price.low24h)}–${fmtUsd(price.high24h)}.`,
    `EMA20 ${fmtUsd(trend.ema20)}, EMA50 ${fmtUsd(trend.ema50)}, EMA200 ${fmtUsd(trend.ema200)}.`,
    `RSI(1D) ${trend.rsiDaily ?? '—'}, ATR ${trend.atrPct ?? '—'}% от цены.`,
    range ? `Положение в 90-дневном диапазоне: ${range.positionPct}%.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const derivText = [
    `Фандинг ${fmtPct(funding, 2)} годовых, базис ${fmtPct(derivatives?.basisPct, 3)}.`,
    `Открытый интерес ${((derivatives?.openInterestUsd ?? 0) / 1e9).toFixed(1)} млрд USD, за сутки ${fmtPct(oi, 1)}.`,
    lsr
      ? `Long/Short аккаунтов ${Number(lsr).toFixed(2)} (лонги ${Math.round(derivatives.longAccountPct)}%).`
      : '',
    Number(funding) > 25
      ? 'Фандинг перегрет: лонги дорого платят за позицию.'
      : Number(funding) < 0
        ? 'Фандинг отрицательный: шорты платят лонгам, перевес в сторону шортов.'
        : 'Фандинг близок к нейтральному.',
  ]
    .filter(Boolean)
    .join(' ');

  const moodText = [
    `Индекс страха и жадности ${fng ?? '—'} (${sentiment?.label ?? '—'}), за неделю ${Number(sentiment?.change7d) > 0 ? '+' : ''}${Math.round(Number(sentiment?.change7d) || 0)} п.`,
    market?.btcDominance ? `Доминация BTC ${Number(market.btcDominance).toFixed(1)}%.` : '',
    onchain
      ? `Блок ${onchain.height}, комиссия ~${onchain.fees?.halfHour} sat/vB, мемпул ${onchain.mempool?.vsizeMb?.toFixed(1)} МБ, хешрейт ${onchain.hashrateEh?.toFixed(0)} EH/s.`
      : '',
    onchain?.difficultyChangePct
      ? `Следующий пересчёт сложности: ${fmtPct(onchain.difficultyChangePct, 1)}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  const signalList = signals ?? [];
  const longs = signalList.filter((item) => item.direction === 'long').length;
  const shorts = signalList.filter((item) => item.direction === 'short').length;
  const clubsText =
    signalList.length === 0
      ? 'Клубы пока не подключены: добавьте публичный канал в TG_CHANNELS или пришлите пост на разбор.'
      : `В ленте ${signalList.length} ${plural(signalList.length, ['запись', 'записи', 'записей'])} от клубов: лонгов ${longs}, шортов ${shorts}. Свежие: ${
          signalList
            .slice(0, 3)
            .map((item) => `${item.source?.name ?? 'источник'} — ${directionRu(item.direction)}`)
            .join('; ') || '—'
        }.`;

  const newsText =
    (news ?? []).length === 0
      ? 'Новостные ленты недоступны.'
      : (news ?? [])
          .slice(0, 3)
          .map((item) => `${item.source}: «${item.title}»`)
          .join('; ');

  const contradictions = analysis.contradictions ?? [];
  const conflictText =
    contradictions.length === 0
      ? 'Явных расхождений между ценой, деривативами и настроением нет.'
      : contradictions
          .slice(0, 2)
          .map((item) => `${item.title}: ${item.text}`)
          .join(' ');

  const watch = [];
  const nearestResistance = analysis.levels.resistances[0];
  const nearestSupport = analysis.levels.supports[0];
  if (nearestResistance) watch.push(`Сопротивление ${fmtUsd(nearestResistance.price)} — закрепление выше откроет путь дальше.`);
  if (nearestSupport) watch.push(`Поддержка ${fmtUsd(nearestSupport.price)} — потеря усилит давление вниз.`);
  watch.push(
    Number(funding) > 25
      ? 'Фандинг: следите за разгрузкой перегретых лонгов.'
      : Number(funding) < 0
        ? 'Фандинг: разворот в положительную зону покажет смену позиционирования.'
        : 'Фандинг: выход из нейтральной зоны задаст направление.',
  );
  if (onchain?.nextRetargetAt) watch.push('Пересчёт сложности и состояние мемпула — фон для майнеров.');
  if ((news ?? []).length > 0) watch.push(`Новостной фон: ${news[0].source} — «${news[0].title}».`);

  return {
    mode: 'rules',
    generatedAt: new Date().toISOString(),
    headline,
    bias: bias.bias,
    biasLabel: bias.label,
    score: bias.score,
    sections: [
      { title: 'Цена и тренд', text: priceText },
      { title: 'Деривативы', text: derivText },
      { title: 'Настроение и ончейн', text: moodText },
      { title: 'Клубы и новости', text: `${clubsText} ${newsText}` },
      { title: 'Противоречия', text: conflictText },
    ],
    watch: watch.slice(0, 4),
  };
}

function directionRu(direction) {
  return direction === 'long' ? 'лонг' : direction === 'short' ? 'шорт' : 'без направления';
}

function compactContext(context) {
  const { price, derivatives, sentiment, onchain, market, analysis, news, signals } = context;
  return {
    price: {
      last: price.last,
      change24hPct: price.change24hPct,
      high24h: price.high24h,
      low24h: price.low24h,
      volume24hUsd: price.volume24hUsd,
    },
    trend: analysis.trend,
    range90: analysis.range90,
    levels: {
      supports: analysis.levels.supports.slice(0, 3).map((level) => level.price),
      resistances: analysis.levels.resistances.slice(0, 3).map((level) => level.price),
      poc: analysis.levels.profile?.poc ?? null,
    },
    derivatives: {
      fundingAnnualizedPct: derivatives?.fundingAnnualizedPct,
      basisPct: derivatives?.basisPct,
      openInterestUsd: derivatives?.openInterestUsd,
      oiChange24hPct: derivatives?.oiChange24hPct,
      longShortRatio: derivatives?.longShortRatio,
      takerBuySellRatio: derivatives?.takerBuySellRatio,
    },
    sentiment: { value: sentiment?.value, label: sentiment?.label, change7d: sentiment?.change7d },
    onchain: onchain
      ? {
          height: onchain.height,
          fees: onchain.fees,
          mempoolMb: onchain.mempool?.vsizeMb,
          hashrateEh: onchain.hashrateEh,
          difficultyChangePct: onchain.difficultyChangePct,
        }
      : null,
    market: market
      ? { btcDominance: market.btcDominance, mcapChange24hPct: market.mcapChange24hPct }
      : null,
    contradictions: analysis.contradictions.map((item) => item.title),
    news: (news ?? []).slice(0, 6).map((item) => `${item.source}: ${item.title}`),
    clubs: (signals ?? []).slice(0, 6).map((item) => ({
      source: item.source?.name,
      direction: item.direction,
      entry: item.entry,
      targets: item.targets,
      createdAt: item.createdAt,
      text: item.text?.slice(0, 160),
    })),
  };
}

const SYSTEM_PROMPT = `Ты — аналитик биткоина для персонального дашборда.
На вход приходит JSON с рыночными данными: цена, тренд, уровни, деривативы, настроение, ончейн, новости и сигналы клубов.
Напиши сухую аналитическую сводку на русском языке. Правила:
- только факты из JSON, без выдуманных чисел и событий;
- никаких торговых рекомендаций и обещаний; формулировки «вероятно», «риск», «сценарий»;
- явно называй противоречия между ценой, деривативами и настроением;
- объём: 3–5 разделов по 1–3 предложения;
- верни строго JSON без markdown: {"headline": "...", "sections": [{"title": "...", "text": "..."}], "watch": ["...", "...", "..."], "bias": "bullish|bearish|neutral", "confidence": 0-100}
- headline — одно предложение до 140 символов с ценой и главным выводом.`;

export async function llmSummary(context, previous = null) {
  if (!sourcesEnabled.llm) return null;
  const fresh =
    previous?.mode === 'llm' &&
    Date.now() - Date.parse(previous.generatedAt) < 15 * 60_000 &&
    Math.abs((previous.priceAtGeneration ?? 0) - context.price.last) / context.price.last < 0.002;
  if (fresh) return { ...previous, cached: true };

  const body = {
    model: config.llm.model,
    temperature: 0.3,
    max_tokens: 900,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: JSON.stringify(compactContext(context)) },
    ],
  };
  const { data } = await fetchJsonPost(`${config.llm.baseUrl}/chat/completions`, body, {
    timeoutMs: config.llm.timeoutMs,
    headers: { authorization: `Bearer ${config.llm.apiKey}` },
  });
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('LLM: пустой ответ');
  const cleaned = content.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned);
  return {
    mode: 'llm',
    model: config.llm.model,
    generatedAt: new Date().toISOString(),
    priceAtGeneration: context.price.last,
    headline: String(parsed.headline ?? '').slice(0, 200),
    bias: ['bullish', 'bearish', 'neutral'].includes(parsed.bias) ? parsed.bias : 'neutral',
    biasLabel: parsed.bias === 'bullish' ? 'умеренно бычий' : parsed.bias === 'bearish' ? 'умеренно медвежий' : 'нейтральный',
    confidence: Number(parsed.confidence) || null,
    sections: Array.isArray(parsed.sections)
      ? parsed.sections.slice(0, 6).map((section) => ({
          title: String(section.title ?? '').slice(0, 80),
          text: String(section.text ?? '').slice(0, 1200),
        }))
      : [],
    watch: Array.isArray(parsed.watch) ? parsed.watch.slice(0, 5).map(String) : [],
  };
}
