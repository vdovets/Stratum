import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeXml, parseRss } from '../src/sources/news.mjs';
import { parseTelegramChannel } from '../src/sources/telegram.mjs';

test('decodeXml strips tags and entities', () => {
  assert.equal(decodeXml('<![CDATA[Bitcoin &amp; ETF]]>'), 'Bitcoin & ETF');
  assert.equal(decodeXml('&laquo;привет&raquo; &mdash; мир'), '«привет» — мир');
});

test('parseRss extracts items', () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title>Bitcoin jumps</title><link>https://example.com/1</link><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;BTC up&lt;/p&gt;</description></item>
    <item><title>Ethereum news</title><link>https://example.com/2</link><pubDate>Mon, 30 Nov 2026 11:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const items = parseRss(xml, 'Test');
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Bitcoin jumps');
  assert.equal(items[0].source, 'Test');
  assert.equal(items[0].summary, 'BTC up');
});

test('parseTelegramChannel reads public preview markup', () => {
  const html = `<div class="tgme_widget_message_wrap js-widget_message_wrap">
    <div class="tgme_widget_message" data-post="club/42">
      <time datetime="2026-11-30T10:00:00+00:00"></time>
      <div class="tgme_widget_message_text js-message_text" dir="auto">BTC лонг от 58 200<br>цели 59 000 / 60 000</div>
      <span class="tgme_widget_message_views">1.2K</span>
    </div>
  </div>`;
  const messages = parseTelegramChannel(html, 'club');
  assert.equal(messages.length, 1);
  assert.equal(messages[0].post, 'club/42');
  assert.equal(messages[0].url, 'https://t.me/club/42');
  assert.match(messages[0].text, /BTC лонг/);
  assert.equal(messages[0].views, '1.2K');
});
