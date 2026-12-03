import { BtcChart } from './chart.js';

const $ = (id) => document.getElementById(id);

const TF_LIMIT = { h1: 180, h4: 260, d1: 200 };

const state = {
  data: null,
  tf: 'h4',
  live: null,
};

const chart = new BtcChart($('chart'), $('chartTooltip'));

const fmtUsd = (value, digits = 0) =>
  Number.isFinite(Number(value))
    ? Number(value).toLocaleString('ru-RU', { maximumFractionDigits: digits })
    : '—';

const fmtPct = (value, digits = 2) => {
  if (!Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  return `${number > 0 ? '+' : ''}${number.toFixed(digits)}%`;
};

const fmtCompactUsd = (value) => {
  if (!Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  if (Math.abs(number) >= 1e12) return `$${(number / 1e12).toFixed(2)} трлн`;
  if (Math.abs(number) >= 1e9) return `$${(number / 1e9).toFixed(2)} млрд`;
  if (Math.abs(number) >= 1e6) return `$${(number / 1e6).toFixed(1)} млн`;
  if (Math.abs(number) >= 1e3) return `$${(number / 1e3).toFixed(0)} тыс`;
  return `$${number.toFixed(0)}`;
};

const fmtCompact = (value) => {
  if (!Number.isFinite(Number(value))) return '—';
  const number = Number(value);
  if (Math.abs(number) >= 1e6) return `${(number / 1e6).toFixed(2)} млн`;
  if (Math.abs(number) >= 1e3) return `${(number / 1e3).toFixed(1)} тыс`;
  return `${number.toFixed(0)}`;
};

function plural(count, forms) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

function timeAgo(iso) {
  if (!iso) return '—';
  const diff = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diff)) return '—';
  const sec = Math.round(diff / 1000);
  if (sec < 10) return 'только что';
  if (sec < 60) return `${sec} с назад`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  return `${days} дн назад`;
}

const clockFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const dateTimeFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function setChip(el, text, tone = 'neutral') {
  el.textContent = text;
  el.className = `chip${el.classList.contains('small') ? ' small' : ''} ${tone}`;
}

function renderPrice() {
  const price = state.live?.last ?? state.data?.price?.last;
  const change = state.live?.change24hPct ?? state.data?.price?.change24hPct;
  if (Number.isFinite(Number(price))) {
    $('livePrice').textContent = fmtUsd(price, 2);
  }
  if (Number.isFinite(Number(change))) {
    setChip($('liveChange'), `${Number(change) >= 0 ? '+' : ''}${Number(change).toFixed(2)}%`, Number(change) >= 0 ? 'up' : 'down');
  }
  const connected = Boolean(state.live?.connected);
  $('liveDot').classList.toggle('on', connected);
  $('liveStatus').textContent = connected ? 'live · Binance' : 'снимок · 60 с';
}

function currentCandles() {
  const candles = state.data?.candles?.[state.tf] ?? [];
  return candles.slice(-TF_LIMIT[state.tf]);
}

function renderChart() {
  const candles = currentCandles();
  chart.setData(candles, state.tf, state.data?.price?.last ?? null);
  const last = candles.at(-1);
  if (!last) return;
  const change = ((last.c - last.o) / last.o) * 100;
  $('chartRangeLabel').textContent =
    state.tf === 'h1' ? 'Binance Spot · 7 дней' : state.tf === 'h4' ? 'Binance Spot · 40 дней' : 'Binance Spot · 200 дней';
  $('chartStats').innerHTML = `
    <span>O <b>${fmtUsd(last.o)}</b></span>
    <span>H <b>${fmtUsd(last.h)}</b></span>
    <span>L <b>${fmtUsd(last.l)}</b></span>
    <span>C <b>${fmtUsd(last.c)}</b></span>
    <span>Δ свечи <b style="color:${change >= 0 ? 'var(--green)' : 'var(--red)'}">${fmtPct(change)}</b></span>
    <span>V <b>${fmtCompact(last.v)} BTC</b></span>
  `;
}

function renderGauge() {
  const sentiment = state.data?.sentiment;
  if (!sentiment) return;
  const value = Number(sentiment.value);
  const angle = -90 + Math.max(0, Math.min(100, value)) * 1.8;
  $('gaugeNeedle').setAttribute('transform', `rotate(${angle} 110 118)`);
  $('fngValue').textContent = value;
  $('fngValue').style.color =
    value < 25 ? 'var(--red)' : value < 45 ? '#ffa64d' : value < 55 ? 'var(--yellow)' : value < 75 ? '#a3d94b' : 'var(--green)';
  $('fngLabel').textContent = labelRu(sentiment.label);
  const delta = Number(sentiment.change7d);
  setChip($('fngDelta'), `7д ${Number.isFinite(delta) ? `${delta > 0 ? '+' : ''}${Math.round(delta)}` : '—'}`, delta >= 0 ? 'up' : 'down');

  const history = (sentiment.history ?? []).slice(-30);
  if (history.length < 2) return;
  const values = history.map((row) => row.value);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 100);
  const width = 300;
  const height = 44;
  const points = values.map((item, index) => {
    const x = (index / (values.length - 1)) * width;
    const y = height - ((item - min) / (max - min)) * height;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  $('fngSpark').innerHTML = `
    <defs>
      <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgba(247,147,26,0.35)" />
        <stop offset="100%" stop-color="rgba(247,147,26,0)" />
      </linearGradient>
    </defs>
    <polygon points="0,${height} ${points.join(' ')} ${width},${height}" fill="url(#sparkFill)" />
    <polyline points="${points.join(' ')}" fill="none" stroke="#f7931a" stroke-width="1.6" />
    <circle cx="${points.at(-1).split(',')[0]}" cy="${points.at(-1).split(',')[1]}" r="2.4" fill="#f7931a" />
  `;
}

function labelRu(label = '') {
  const map = {
    'Extreme Fear': 'крайний страх',
    Fear: 'страх',
    Neutral: 'нейтрально',
    Greed: 'жадность',
    'Extreme Greed': 'крайняя жадность',
  };
  return map[label] ?? label.toLowerCase();
}

function renderDerivatives() {
  const d = state.data?.derivatives;
  const bybit = state.data?.bybit;
  if (!d) return;
  const funding = Number(d.fundingAnnualizedPct);
  setChip($('fundingChip'), funding > 25 ? 'перегрет' : funding < 0 ? 'отрицательный' : 'нейтральный', funding > 25 ? 'warn' : funding < 0 ? 'down' : 'neutral');
  $('fundingVal').textContent = fmtPct(funding, 1);
  $('fundingVal').style.color = funding > 25 ? 'var(--yellow)' : funding < 0 ? 'var(--red)' : 'var(--text)';
  $('fundingSub').textContent = `ставка ${(Number(d.fundingRate) * 100).toFixed(4)}% / 8ч`;
  $('oiVal').textContent = fmtCompactUsd(d.openInterestUsd);
  const oiChange = Number(d.oiChange24hPct);
  $('oiSub').textContent = `24ч ${fmtPct(oiChange, 1)} · ${fmtCompact(d.openInterestBtc)} BTC`;
  $('oiSub').style.color = oiChange >= 0 ? 'var(--green)' : 'var(--red)';
  $('lsrVal').textContent = Number.isFinite(Number(d.longShortRatio)) ? Number(d.longShortRatio).toFixed(2) : '—';
  $('lsrSub').textContent = `лонги ${Number(d.longAccountPct).toFixed(0)}% аккаунтов`;
  $('basisVal').textContent = fmtPct(d.basisPct, 3);
  $('basisVal').style.color = Number(d.basisPct) >= 0 ? 'var(--green)' : 'var(--red)';
  $('basisSub').textContent = bybit ? `Bybit фандинг ${fmtPct(bybit.fundingAnnualizedPct, 1)}` : 'марк к индексу';

  const longPct = Math.max(0, Math.min(100, Number(d.longAccountPct) || 50));
  $('lsBarLong').style.width = `${longPct}%`;
  $('longPct').textContent = `${longPct.toFixed(0)}%`;
  $('shortPct').textContent = `${(100 - longPct).toFixed(0)}%`;
}

function renderMetrics() {
  const price = state.data?.price;
  const trend = state.data?.analysis?.trend;
  const market = state.data?.market;
  if (!price) return;

  const width = ((price.high24h - price.low24h) / price.low24h) * 100;
  $('mRange').textContent = `${fmtUsd(price.low24h)} – ${fmtUsd(price.high24h)}`;
  $('mRangeSub').textContent = `ширина ${width.toFixed(2)}%`;
  $('mVolume').textContent = fmtCompactUsd(price.volume24hUsd);
  $('mVolumeSub').textContent = `${fmtCompact(price.volume24hBtc)} BTC · спот`;
  $('mTrades').textContent = fmtCompact(price.trades24h);
  $('mTradesSub').textContent = 'Binance Spot';
  $('mDominance').textContent = market?.btcDominance ? `${Number(market.btcDominance).toFixed(1)}%` : '—';
  $('mDominanceSub').textContent = market?.totalMcapUsd ? `кап. рынка ${fmtCompactUsd(market.totalMcapUsd)}` : '—';
  $('mVolatility').textContent = trend?.realizedVol30dPct ? `${Number(trend.realizedVol30dPct).toFixed(0)}%` : '—';
  $('mAtr').textContent = trend?.atrDailyUsd ? `$${fmtUsd(trend.atrDailyUsd)}` : '—';
  $('mAtrSub').textContent = trend?.atrPct ? `${Number(trend.atrPct).toFixed(2)}% от цены · RSI ${trend.rsiDaily?.toFixed(0)}` : '—';
}

function renderSummary() {
  const summary = state.data?.summary;
  if (!summary) return;
  $('summaryHeadline').textContent = summary.headline || '—';
  $('summaryMode').textContent = summary.mode === 'llm' ? `LLM · ${summary.model?.split('/').at(-1) ?? 'модель'}` : 'правила';
  const biasTone = summary.bias === 'bullish' ? 'up' : summary.bias === 'bearish' ? 'down' : 'neutral';
  const biasText = summary.bias === 'bullish' ? 'бычий уклон' : summary.bias === 'bearish' ? 'медвежий уклон' : 'нейтрально';
  setChip($('summaryBias'), summary.confidence ? `${biasText} · ${summary.confidence}%` : biasText, biasTone);
  $('summarySections').innerHTML = (summary.sections ?? [])
    .map((section) => `<div class="summary-section"><h3>${esc(section.title)}</h3><p>${esc(section.text)}</p></div>`)
    .join('');
  $('summaryWatch').innerHTML = (summary.watch ?? []).map((item) => `<li>${esc(item)}</li>`).join('');
}

function renderSignals() {
  const signals = state.data?.signals ?? [];
  $('signalsCount').textContent = signals.length
    ? `${signals.length} ${plural(signals.length, ['запись', 'записи', 'записей'])}`
    : 'нет записей';
  const longs = signals.filter((item) => item.direction === 'long').length;
  const shorts = signals.filter((item) => item.direction === 'short').length;
  if (signals.length) {
    setChip($('signalsBias'), `L ${longs} / S ${shorts}`, longs > shorts ? 'up' : shorts > longs ? 'down' : 'neutral');
  } else {
    setChip($('signalsBias'), '—', 'neutral');
  }
  $('signalsEmpty').classList.toggle('visible', signals.length === 0);
  $('signalsList').innerHTML = signals
    .slice(0, 10)
    .map((signal) => {
      const direction = signal.direction === 'long' ? 'лонг' : signal.direction === 'short' ? 'шорт' : 'пост';
      const badgeClass = signal.direction === 'long' ? 'long' : signal.direction === 'short' ? 'short' : 'post';
      const levels = [];
      if (signal.entry) levels.push(`вход <b>${fmtUsd(signal.entry.from)}${signal.entry.to !== signal.entry.from ? `–${fmtUsd(signal.entry.to)}` : ''}</b>`);
      if (signal.targets?.length) levels.push(`цели <b>${signal.targets.map((t) => fmtUsd(t)).join(' / ')}</b>`);
      if (signal.stop) levels.push(`стоп <b>${fmtUsd(signal.stop)}</b>`);
      const source = signal.source?.url
        ? `<a href="${esc(signal.source.url)}" target="_blank" rel="noreferrer" class="signal-source">${esc(signal.source.name)}</a>`
        : `<span class="signal-source">${esc(signal.source?.name ?? 'источник')}</span>`;
      return `
        <article class="signal">
          <div class="signal-top">
            <span class="badge ${badgeClass}">${direction}</span>
            ${source}
            <span class="signal-time">${timeAgo(signal.createdAt)}</span>
          </div>
          <div class="signal-text">${esc(signal.text ?? '')}</div>
          ${levels.length ? `<div class="signal-levels">${levels.join(' · ')}</div>` : ''}
        </article>
      `;
    })
    .join('');
}

function renderNews() {
  const news = state.data?.news ?? [];
  $('newsList').innerHTML = news
    .slice(0, 12)
    .map(
      (item) => `
      <article class="news-item">
        <a href="${esc(item.url)}" target="_blank" rel="noreferrer">${esc(item.title)}</a>
        <div class="news-meta"><span class="src">${esc(item.source)}</span><span>${timeAgo(item.publishedAt)}</span></div>
      </article>`,
    )
    .join('');
}

function renderLevels() {
  const analysis = state.data?.analysis;
  const price = state.data?.price?.last;
  if (!analysis || !price) return;
  const { levels, scenarios, trend } = analysis;

  $('rangePosition').textContent = `в диапазоне ${levels.range90.positionPct?.toFixed(0)}%`;
  const markerList = [
    ...(levels.resistances ?? []).slice(0, 1).map((level) => ({ price: level.price, cls: 'resistance', label: `R1 ${fmtUsd(level.price)}` })),
    ...(levels.supports ?? []).slice(0, 1).map((level) => ({ price: level.price, cls: 'support', label: `S1 ${fmtUsd(level.price)}` })),
    ...(levels.profile && levels.profile.poc < price * 1.15 && levels.profile.poc > price * 0.85
      ? [{ price: levels.profile.poc, cls: 'poc', label: `POC ${fmtUsd(levels.profile.poc)}` }]
      : []),
    { price, cls: 'price', label: `● ${fmtUsd(price)}` },
  ];
  const ladderHeight = 150;
  const markerHeight = 16;
  const gap = 21;
  const prices = markerList.map((marker) => marker.price);
  const min = Math.min(...prices) * 0.985;
  const max = Math.max(...prices) * 1.015;
  const positions = markerList
    .map((marker) => ({
      ...marker,
      top: ((max - marker.price) / (max - min)) * (ladderHeight - markerHeight),
    }))
    .sort((a, b) => a.top - b.top);
  for (let index = 1; index < positions.length; index += 1) {
    if (positions[index].top - positions[index - 1].top < gap) {
      positions[index].top = positions[index - 1].top + gap;
    }
  }
  const overflow = positions.at(-1).top + markerHeight - ladderHeight;
  if (overflow > 0) for (const position of positions) position.top -= overflow;
  $('levelsLadder').innerHTML =
    positions
      .map(
        (marker) =>
          `<div class="ladder-marker ${marker.cls}" style="top:${Math.max(0, marker.top).toFixed(1)}px"><span class="tick"></span><span class="lbl">${esc(marker.label)}</span></div>`,
      )
      .join('') +
    `<div class="ladder-line" style="top:${Math.max(0, ((max - price) / (max - min)) * ladderHeight).toFixed(1)}px"></div>`;

  const rows = [
    ...(levels.resistances ?? []).slice(0, 3).map((level, index) => ({ ...level, tag: `R${index + 1}` })),
    ...(levels.supports ?? []).slice(0, 3).map((level, index) => ({ ...level, tag: `S${index + 1}` })),
  ];
  $('levelsList').innerHTML = rows
    .map(
      (level) => `
      <div class="level-row">
        <span class="tag">${level.tag}</span>
        <span class="price">${fmtUsd(level.price)}</span>
        <span class="dist">${fmtPct(level.distancePct, 1)}</span>
        <span class="dist">${level.touches ? `${level.touches} кас.` : 'круглый'}</span>
      </div>`,
    )
    .join('');

  $('scenarios').innerHTML = scenarios
    .map(
      (item) => `
      <div class="scenario ${item.tone}">
        <div class="scenario-top">
          <span class="scenario-title">${esc(item.title)}</span>
          <span class="scenario-trigger">${esc(item.trigger)}</span>
        </div>
        <p>${esc(item.text)}</p>
        <p class="target">цель: ${esc(item.target)} · отмена: ${esc(item.invalidation)}</p>
      </div>`,
    )
    .join('');

  if (trend) {
    $('levelsLadder').title = `EMA50 ${fmtUsd(trend.ema50)} · EMA200 ${fmtUsd(trend.ema200)}`;
  }
}

function renderOnchain() {
  const onchain = state.data?.onchain;
  if (!onchain) return;
  $('ocHeight').textContent = fmtUsd(onchain.height);
  $('ocFee').textContent = `${onchain.fees?.halfHour ?? '—'} / ${onchain.fees?.fastest ?? '—'}`;
  $('ocMempool').textContent = `${Number(onchain.mempool?.vsizeMb ?? 0).toFixed(1)} МБ`;
  $('ocMempoolSub').textContent = `${fmtCompact(onchain.mempool?.count)} транзакций`;
  $('ocHashrate').textContent = onchain.hashrateEh ? `${Number(onchain.hashrateEh).toFixed(0)}` : '—';
  const diff = Number(onchain.difficultyChangePct);
  $('ocDiff').textContent = `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%`;
  $('ocDiff').style.color = diff < 0 ? 'var(--red)' : 'var(--green)';
  $('ocDiffBar').style.width = `${Math.max(0, Math.min(100, Number(onchain.difficultyProgressPct) || 0))}%`;
  $('ocRetarget').textContent = onchain.nextRetargetAt
    ? `через ${Math.max(0, Math.round((onchain.nextRetargetAt - Date.now()) / 86400000))} дн · осталось ${onchain.remainingBlocks ?? '—'} блоков`
    : '—';
  const mempool = Number(onchain.mempool?.vsizeMb ?? 0);
  $('ocNote').textContent =
    mempool > 50
      ? 'Мемпул загружен: комиссии выше обычного, транзакции идут дольше.'
      : mempool < 10
        ? 'Мемпул разгружен: комиссии низкие, блоки не переполнены.'
        : 'Мемпул в обычном состоянии.';
}

const SOURCE_ORDER = ['binance', 'futures', 'bybit', 'fng', 'onchain', 'coingecko', 'news', 'telegram', 'llm'];

function renderSources() {
  const sources = [...(state.data?.sources ?? [])].sort(
    (a, b) => SOURCE_ORDER.indexOf(a.id) - SOURCE_ORDER.indexOf(b.id),
  );
  const ok = sources.filter((source) => source.status === 'ok').length;
  const problem = sources.filter((source) => source.status === 'error' || source.status === 'warning').length;
  $('sourcesSummary').textContent = `${ok}/${sources.length}${problem ? ` · ${problem} с ошибкой` : ''}`;
  $('sourcesList').innerHTML = sources
    .map(
      (source) => `
      <div class="source-row" title="${esc(source.error ?? source.note ?? '')}">
        <span class="source-dot ${source.status}"></span>
        <span class="source-name">${esc(source.label)}</span>
        ${source.error ? `<span class="source-error">${esc(source.error)}</span>` : source.note ? `<span class="source-error" style="color:var(--dim)">${esc(source.note)}</span>` : ''}
        <span class="source-ms">${source.status === 'disabled' ? 'off' : source.ms != null ? `${source.ms} мс` : '—'}</span>
      </div>`,
    )
    .join('');
}

function renderFooter() {
  const generated = state.data?.generatedAt;
  const nextIn = generated
    ? Math.max(0, 60 - Math.round((Date.now() - Date.parse(generated)) / 1000))
    : null;
  $('footerMeta').textContent = generated
    ? `${dateTimeFmt.format(new Date(generated))} МСК · ${
        nextIn > 0 ? `следующий снимок через ${nextIn} с` : 'обновление…'
      }`
    : '—';
  $('lastUpdate').textContent = generated ? `снимок ${timeAgo(generated)}` : 'обновление…';
}

function renderAll() {
  if (!state.data) return;
  state.live = state.live ?? state.data.live;
  renderPrice();
  renderChart();
  renderGauge();
  renderDerivatives();
  renderMetrics();
  renderSummary();
  renderSignals();
  renderNews();
  renderLevels();
  renderOnchain();
  renderSources();
  renderFooter();
}

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function load() {
  try {
    const response = await fetch('/api/dashboard', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.data = await response.json();
    if (!state.live?.connected) state.live = { ...(state.data.live ?? {}), connected: Boolean(state.data.live?.connected) };
    renderAll();
  } catch (error) {
    $('liveStatus').textContent = `ошибка API: ${error.message}`;
  }
}

function connectLive() {
  const source = new EventSource('/api/live');
  source.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      if (message.type === 'status') {
        state.live = { ...(state.live ?? {}), connected: message.connected, last: message.last ?? state.live?.last };
        renderPrice();
      } else if (message.type === 'tick') {
        state.live = message;
        renderPrice();
      }
    } catch {
      /* пропускаем битые события */
    }
  };
  source.onerror = () => {
    state.live = { ...(state.live ?? {}), connected: false };
    renderPrice();
  };
}

function bindSectionNav() {
  const links = [...document.querySelectorAll('.section-nav a')];
  for (const link of links) {
    link.addEventListener('click', () => {
      for (const item of links) item.classList.toggle('active', item === link);
    });
  }
}

function bind() {
  $('tfTabs').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tf]');
    if (!button) return;
    state.tf = button.dataset.tf;
    for (const tab of $('tfTabs').querySelectorAll('button')) {
      tab.classList.toggle('active', tab === button);
    }
    renderChart();
  });

  $('refreshBtn').addEventListener('click', async () => {
    const button = $('refreshBtn');
    button.classList.add('spin');
    await load();
    setTimeout(() => button.classList.remove('spin'), 500);
  });

  setInterval(() => {
    $('clock').textContent = clockFmt.format(new Date());
  }, 1000);
  $('clock').textContent = clockFmt.format(new Date());

  setInterval(renderFooter, 5000);
  setInterval(load, 60_000);
}

bindSectionNav();
bind();
load();
connectLive();
