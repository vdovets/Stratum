const COLORS = {
  up: '#35d07f',
  down: '#ff5f5f',
  upSoft: 'rgba(53, 208, 127, 0.28)',
  downSoft: 'rgba(255, 95, 95, 0.28)',
  grid: 'rgba(255, 255, 255, 0.045)',
  axis: '#5d6577',
  text: '#8b93a6',
  ema20: '#f7931a',
  ema50: '#6aa9ff',
  crosshair: 'rgba(233, 236, 242, 0.32)',
  btc: '#f7931a',
};

const timeFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const dayFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: 'short',
});

const fmtPrice = (value) =>
  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: value > 1000 ? 0 : 2 });
const fmtCompact = (value) => {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)} млрд`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(1)} млн`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(1)} тыс`;
  return Number(value).toFixed(0);
};

function ema(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export class BtcChart {
  constructor(canvas, tooltip, { onHover } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltip = tooltip;
    this.onHover = onHover;
    this.candles = [];
    this.ema20 = [];
    this.ema50 = [];
    this.timeframe = 'h4';
    this.hoverIndex = null;
    this.padding = { top: 12, right: 62, bottom: 20, left: 10 };
    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.lastPrice = null;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    canvas.addEventListener('mousemove', (event) => this.#hover(event));
    canvas.addEventListener('mouseleave', () => {
      this.hoverIndex = null;
      this.tooltip.hidden = true;
      this.draw();
    });
    this.resize();
  }

  setData(candles, timeframe, lastPrice = null) {
    this.candles = candles ?? [];
    this.timeframe = timeframe;
    this.lastPrice = lastPrice;
    const closes = this.candles.map((candle) => candle.c);
    this.ema20 = ema(closes, 20);
    this.ema50 = ema(closes, 50);
    this.hoverIndex = null;
    this.tooltip.hidden = true;
    this.draw();
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.width = Math.max(320, rect.width);
    this.height = Math.max(220, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.draw();
  }

  #layout() {
    const { top, right, bottom, left } = this.padding;
    const plotW = this.width - left - right;
    const totalH = this.height - top - bottom;
    const volH = Math.min(58, Math.max(34, totalH * 0.18));
    const priceH = totalH - volH - 8;
    return { left, top, plotW, priceH, volH, priceTop: top, volTop: top + priceH + 8 };
  }

  #scales() {
    const { left, top, plotW, priceH } = this.#layout();
    const candles = this.candles;
    if (candles.length === 0) return null;
    let min = Math.min(...candles.map((c) => c.l));
    let max = Math.max(...candles.map((c) => c.h));
    for (const series of [this.ema20, this.ema50]) {
      for (const value of series) {
        if (value !== null && Number.isFinite(value)) {
          if (value < min) min = value;
          if (value > max) max = value;
        }
      }
    }
    const pad = (max - min) * 0.06 || max * 0.01;
    min -= pad;
    max += pad;
    const step = plotW / Math.max(candles.length, 1);
    return {
      min,
      max,
      step,
      left,
      top,
      priceH,
      x: (index) => left + step * (index + 0.5),
      y: (price) => top + priceH - ((price - min) / (max - min)) * priceH,
    };
  }

  draw() {
    const ctx = this.ctx;
    const { width, height } = this;
    ctx.clearRect(0, 0, width, height);
    if (this.candles.length === 0) {
      ctx.fillStyle = COLORS.text;
      ctx.font = '12px ui-monospace, monospace';
      ctx.fillText('нет данных', 16, 24);
      return;
    }
    const scale = this.#scales();
    const { left, top, plotW, priceH, volH, volTop } = this.#layout();

    this.#drawGrid(ctx, scale);
    this.#drawVolume(ctx, scale, plotW, volH, volTop);
    this.#drawCandles(ctx, scale);
    this.#drawLine(ctx, scale, this.ema20, COLORS.ema20);
    this.#drawLine(ctx, scale, this.ema50, COLORS.ema50);
    this.#drawLastPrice(ctx, scale);
    this.#drawTimeAxis(ctx, scale);
    if (this.hoverIndex !== null) this.#drawCrosshair(ctx, scale);
  }

  #drawGrid(ctx, scale) {
    const { left, top, plotW, priceH } = this.#layout();
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'left';
    const steps = 5;
    for (let i = 0; i <= steps; i += 1) {
      const price = scale.min + ((scale.max - scale.min) * i) / steps;
      const y = scale.y(price);
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y) + 0.5);
      ctx.lineTo(left + plotW, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillStyle = COLORS.axis;
      ctx.fillText(fmtPrice(price), left + plotW + 8, y + 3.5);
    }
  }

  #drawVolume(ctx, scale, plotW, volH, volTop) {
    const maxVol = Math.max(...this.candles.map((c) => c.v), 1);
    const barW = Math.max(1, scale.step * 0.62);
    for (const [index, candle] of this.candles.entries()) {
      const h = (candle.v / maxVol) * volH;
      ctx.fillStyle = candle.c >= candle.o ? COLORS.upSoft : COLORS.downSoft;
      ctx.fillRect(scale.x(index) - barW / 2, volTop + volH - h, barW, h);
    }
  }

  #drawCandles(ctx, scale) {
    const barW = Math.max(1, Math.min(16, scale.step * 0.62));
    for (const [index, candle] of this.candles.entries()) {
      const x = scale.x(index);
      const up = candle.c >= candle.o;
      const color = up ? COLORS.up : COLORS.down;
      const yHigh = scale.y(candle.h);
      const yLow = scale.y(candle.l);
      const yOpen = scale.y(candle.o);
      const yClose = scale.y(candle.c);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, yHigh);
      ctx.lineTo(Math.round(x) + 0.5, yLow);
      ctx.stroke();
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1, Math.abs(yClose - yOpen));
      if (barW >= 1.6) {
        ctx.fillRect(x - barW / 2, bodyTop, barW, bodyH);
      } else {
        ctx.fillRect(Math.round(x), bodyTop, 1, bodyH);
      }
    }
  }

  #drawLine(ctx, scale, series, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    let started = false;
    for (const [index, value] of series.entries()) {
      if (value === null || !Number.isFinite(value)) continue;
      const x = scale.x(index);
      const y = scale.y(value);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  #drawLastPrice(ctx, scale) {
    const last = this.lastPrice ?? this.candles.at(-1)?.c;
    if (!Number.isFinite(last)) return;
    const y = scale.y(last);
    const { left, plotW } = this.#layout();
    ctx.save();
    ctx.strokeStyle = 'rgba(247, 147, 26, 0.55)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + plotW, y);
    ctx.stroke();
    ctx.restore();

    const label = fmtPrice(last);
    ctx.font = '600 10px ui-monospace, monospace';
    const textWidth = ctx.measureText(label).width;
    const boxW = textWidth + 12;
    const boxX = left + plotW + 2;
    const boxY = Math.max(1, Math.min(this.height - 18, y - 9));
    ctx.fillStyle = COLORS.btc;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, Math.min(boxW, this.padding.right - 4), 17, 4);
    ctx.fill();
    ctx.fillStyle = '#0b0d12';
    ctx.textAlign = 'left';
    ctx.fillText(label, boxX + 6, boxY + 11.5);
    ctx.textAlign = 'left';
  }

  #drawTimeAxis(ctx, scale) {
    const { left, plotW, top, priceH } = this.#layout();
    const count = 6;
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = COLORS.axis;
    ctx.textAlign = 'left';
    for (let i = 0; i <= count; i += 1) {
      const index = Math.min(
        this.candles.length - 1,
        Math.max(0, Math.round((this.candles.length - 1) * (i / count))),
      );
      const candle = this.candles[index];
      const label =
        this.timeframe === 'd1'
          ? dayFmt.format(new Date(candle.t))
          : timeFmt.format(new Date(candle.t)).replace(',', '');
      const x = Math.min(left + plotW - ctx.measureText(label).width, Math.max(left, scale.x(index) - 18));
      ctx.fillText(label, x, top + priceH + this.#layout().volH + 22);
    }
  }

  #drawCrosshair(ctx, scale) {
    const index = this.hoverIndex;
    const candle = this.candles[index];
    if (!candle) return;
    const { left, top, plotW, priceH, volH, volTop } = this.#layout();
    const x = scale.x(index);
    const y = scale.y(candle.c);
    ctx.save();
    ctx.strokeStyle = COLORS.crosshair;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, volTop + volH);
    ctx.moveTo(left, y);
    ctx.lineTo(left + plotW, y);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#2a3140';
    ctx.beginPath();
    ctx.roundRect(left + plotW + 2, y - 8, this.padding.right - 6, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#e9ecf2';
    ctx.font = '9.5px ui-monospace, monospace';
    ctx.fillText(fmtPrice(candle.c), left + plotW + 6, y + 3.5);
  }

  #hover(event) {
    if (this.candles.length === 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const scale = this.#scales();
    const index = Math.floor((x - scale.left) / scale.step);
    if (index < 0 || index >= this.candles.length) {
      this.hoverIndex = null;
      this.tooltip.hidden = true;
      this.draw();
      return;
    }
    if (index === this.hoverIndex) return;
    this.hoverIndex = index;
    this.#showTooltip(event, index, rect);
    this.draw();
  }

  #showTooltip(event, index, rect) {
    const candle = this.candles[index];
    const prev = this.candles[index - 1] ?? candle;
    const change = ((candle.c - prev.c) / prev.c) * 100;
    const color = candle.c >= candle.o ? COLORS.up : COLORS.down;
    this.tooltip.innerHTML = `
      <div class="t-time">${timeFmt.format(new Date(candle.t))}</div>
      <div class="t-row"><span>O</span><b>${fmtPrice(candle.o)}</b></div>
      <div class="t-row"><span>H</span><b>${fmtPrice(candle.h)}</b></div>
      <div class="t-row"><span>L</span><b>${fmtPrice(candle.l)}</b></div>
      <div class="t-row"><span>C</span><b style="color:${color}">${fmtPrice(candle.c)}</b></div>
      <div class="t-row"><span>Δ</span><b>${change >= 0 ? '+' : ''}${change.toFixed(2)}%</b></div>
      <div class="t-row"><span>V</span><b>${fmtCompact(candle.v)} BTC</b></div>
    `;
    this.tooltip.hidden = false;
    const tipRect = this.tooltip.getBoundingClientRect();
    let left = event.clientX - rect.left + 16;
    if (left + tipRect.width > rect.width - 8) left = event.clientX - rect.left - tipRect.width - 16;
    let top = event.clientY - rect.top - tipRect.height / 2;
    top = Math.max(4, Math.min(rect.height - tipRect.height - 4, top));
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }
}
