const WS_URL =
  'wss://stream.binance.com:9443/stream?streams=btcusdt@ticker/btcusdt@markPrice@1s';

/** Живой поток Binance → SSE для браузера. Переподключение с backoff. */
export class LiveFeed {
  constructor() {
    this.clients = new Set();
    this.state = {
      connected: false,
      last: null,
      change24hPct: null,
      high24h: null,
      low24h: null,
      volume24hUsd: null,
      markPrice: null,
      fundingRate: null,
      nextFundingTime: null,
      lastEventAt: null,
    };
    this.attempt = 0;
    this.lastSent = 0;
    this.timer = null;
    this.heartbeat = null;
  }

  start() {
    this.#connect();
    this.heartbeat = setInterval(() => {
      for (const res of this.clients) res.write(': ping\n\n');
    }, 15_000);
  }

  #connect() {
    let socket;
    try {
      socket = new WebSocket(WS_URL);
    } catch (error) {
      console.error('[live] websocket init failed:', error.message);
      this.#scheduleReconnect();
      return;
    }
    socket.addEventListener('open', () => {
      this.attempt = 0;
      this.state.connected = true;
      this.#broadcast({ type: 'status', connected: true });
      console.log('[live] binance stream connected');
    });
    socket.addEventListener('message', (event) => {
      try {
        const payload = JSON.parse(event.data);
        this.#handle(payload.data ?? payload);
      } catch {
        /* игнорируем битые кадры */
      }
    });
    socket.addEventListener('close', () => {
      this.state.connected = false;
      this.#broadcast({ type: 'status', connected: false });
      this.#scheduleReconnect();
    });
    socket.addEventListener('error', () => {
      socket.close();
    });
  }

  #scheduleReconnect() {
    if (this.timer) return;
    this.attempt += 1;
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(this.attempt, 5));
    this.timer = setTimeout(() => {
      this.timer = null;
      this.#connect();
    }, delay);
  }

  #handle(data) {
    if (!data || !data.e) return;
    const now = Date.now();
    if (data.e === '24hrTicker') {
      this.state.last = Number(data.c);
      this.state.change24hPct = Number(data.P);
      this.state.high24h = Number(data.h);
      this.state.low24h = Number(data.l);
      this.state.volume24hUsd = Number(data.q);
      this.state.lastEventAt = data.E ?? now;
    } else if (data.e === 'markPriceUpdate') {
      this.state.markPrice = Number(data.p);
      this.state.fundingRate = Number(data.r);
      this.state.nextFundingTime = data.T ?? null;
      this.state.lastEventAt = data.E ?? now;
    }
    if (now - this.lastSent > 900) {
      this.lastSent = now;
      this.#broadcast({ type: 'tick', ...this.state });
    }
  }

  #broadcast(message) {
    const chunk = `data: ${JSON.stringify(message)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(chunk);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  subscribe(res) {
    this.clients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'status', ...this.state })}\n\n`);
    return () => this.clients.delete(res);
  }

  snapshot() {
    return { ...this.state };
  }

  stop() {
    clearInterval(this.heartbeat);
    clearTimeout(this.timer);
    for (const res of this.clients) res.end();
    this.clients.clear();
  }
}
