import { fetchText } from '../http.mjs';

const FEEDS = [
  { id: 'cointelegraph', name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  {
    id: 'coindesk',
    name: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
  },
  { id: 'decrypt', name: 'Decrypt', url: 'https://decrypt.co/feed' },
];

const BTC_RE = /(bitcoin|btc|биткоин|биткойн|satoshi|сатоши|lightning|лайтнинг|halving|халвинг)/i;

const entities = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  laquo: '«',
  raquo: '»',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function decodeXml(value = '') {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => entities[name.toLowerCase()] ?? match)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? decodeXml(match[1]) : '';
}

export function parseRss(xml, sourceName) {
  const items = [];
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const title = tag(block, 'title');
    const link = tag(block, 'link') || tag(block, 'guid');
    const published = tag(block, 'pubDate') || tag(block, 'published');
    const description = tag(block, 'description');
    if (!title || !link) continue;
    const date = Date.parse(published);
    items.push({
      title,
      url: link,
      source: sourceName,
      publishedAt: Number.isFinite(date) ? new Date(date).toISOString() : null,
      summary: description.slice(0, 240),
    });
  }
  return items;
}

let cache = { at: 0, items: [] };

export async function fetchNews({ maxAgeMs = 4 * 60_000 } = {}) {
  if (Date.now() - cache.at < maxAgeMs && cache.items.length > 0) {
    return { ms: 0, cached: true, news: cache.items };
  }
  const started = Date.now();
  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const { text } = await fetchText(feed.url, { timeoutMs: 15_000 });
      return parseRss(text, feed.name);
    }),
  );
  const items = [];
  for (const result of results) {
    if (result.status === 'fulfilled') items.push(...result.value);
  }
  const seen = new Set();
  const filtered = items
    .filter((item) => BTC_RE.test(`${item.title} ${item.summary}`))
    .filter((item) => {
      const key = item.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.publishedAt ?? 0) - Date.parse(a.publishedAt ?? 0))
    .slice(0, 16);
  if (filtered.length === 0 && cache.items.length > 0) {
    return { ms: Date.now() - started, cached: true, news: cache.items };
  }
  cache = { at: Date.now(), items: filtered };
  return { ms: Date.now() - started, news: filtered };
}
