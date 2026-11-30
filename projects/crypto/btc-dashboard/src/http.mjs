import { config } from './config.mjs';

export class HttpError extends Error {
  constructor(url, status, body) {
    super(`HTTP ${status} for ${url}: ${String(body).slice(0, 200)}`);
    this.name = 'HttpError';
    this.url = url;
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(url, { timeoutMs = 12_000, headers, ...init } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      headers: {
        'user-agent': config.userAgent,
        accept: 'application/json, text/plain, */*',
        ...headers,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, { retries = 1, timeoutMs = 12_000 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const started = Date.now();
    try {
      const response = await request(url, { timeoutMs });
      const text = await response.text();
      if (!response.ok) throw new HttpError(url, response.status, text);
      const data = JSON.parse(text);
      return { data, ms: Date.now() - started };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(400 * (attempt + 1));
    }
  }
  throw lastError;
}

export async function fetchText(url, { retries = 1, timeoutMs = 12_000, headers } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const started = Date.now();
    try {
      const response = await request(url, { timeoutMs, headers });
      const text = await response.text();
      if (!response.ok) throw new HttpError(url, response.status, text);
      return { text, ms: Date.now() - started };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(400 * (attempt + 1));
    }
  }
  throw lastError;
}

export async function fetchJsonPost(url, body, { timeoutMs = 30_000, headers } = {}) {
  const started = Date.now();
  const response = await request(url, {
    method: 'POST',
    timeoutMs,
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new HttpError(url, response.status, text);
  return { data: JSON.parse(text), ms: Date.now() - started };
}
