import { fetchText } from '../http.mjs';
import { config } from '../config.mjs';
import { parseSignal } from '../signals.mjs';

const BTC_RE = /(btc|bitcoin|биткоин|биткойн|xbt)/i;

const stripHtml = (html) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Разбор публичной страницы t.me/s/<channel> без логина и API-ключей. */
export function parseTelegramChannel(html, channel) {
  const messages = [];
  const blocks = html.split('tgme_widget_message_wrap');
  for (const block of blocks.slice(1)) {
    const post = block.match(/data-post="([^"]+)"/)?.[1];
    if (!post) continue;
    const datetime = block.match(/<time[^>]*datetime="([^"]+)"/)?.[1];
    const textMatch = block.match(
      /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/,
    );
    const views = block.match(/tgme_widget_message_views">([^<]+)</)?.[1];
    const text = textMatch ? stripHtml(textMatch[1]) : '';
    if (!text) continue;
    messages.push({
      post,
      url: `https://t.me/${post}`,
      channel,
      createdAt: datetime ? new Date(datetime).toISOString() : new Date().toISOString(),
      text,
      views: views ?? null,
    });
  }
  return messages;
}

export async function fetchTelegramSignals() {
  const started = Date.now();
  const messages = [];
  for (const channel of config.tgChannels) {
    try {
      const { text } = await fetchText(`https://t.me/s/${encodeURIComponent(channel)}`, {
        timeoutMs: 15_000,
      });
      const parsed = parseTelegramChannel(text, channel);
      messages.push(...parsed.filter((message) => BTC_RE.test(message.text)));
    } catch (error) {
      messages.push({ error: `${channel}: ${error.message}` });
    }
  }
  const items = messages
    .filter((message) => !message.error)
    .map((message) => {
      const signal = parseSignal(message.text, {
        source: `@${message.channel}`,
        createdAt: message.createdAt,
        url: message.url,
      });
      return signal ? { ...signal, views: message.views } : null;
    })
    .filter(Boolean);
  return {
    ms: Date.now() - started,
    items,
    errors: messages.filter((message) => message.error).map((message) => message.error),
  };
}
