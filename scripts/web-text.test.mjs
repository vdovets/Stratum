import test from 'node:test'
import assert from 'node:assert/strict'
import { htmlToText, extractTitle, extractLinks, fetchPage } from './web-text.mjs'

const HTML = `<!doctype html><html><head><title>Привет &amp; мир</title>
<style>body{color:red}</style><script>alert(1)</script></head>
<body><h1>Заголовок</h1><p>Первый абзац &laquo;текст&raquo;.</p>
<p><a href="/next">Далее</a> и <a href="https://other.test/x">другая</a></p></body></html>`

test('web-text: HTML превращается в читаемый текст без script/style', () => {
  const text = htmlToText(HTML)
  assert.match(text, /Первый абзац «текст»/)
  assert.doesNotMatch(text, /alert|color:red/)
  assert.equal(extractTitle(HTML), 'Привет & мир')
})

test('web-text: ссылки разрешаются относительно адреса страницы', () => {
  assert.deepEqual(extractLinks(HTML, 'https://example.com/page/'), [
    'https://example.com/next',
    'https://other.test/x',
  ])
})

test('web-text: fetchPage собирает заголовок, текст и статистику', async () => {
  const fake = async () => ({ ok: true, status: 200, text: async () => HTML })
  const page = await fetchPage('https://example.com/page/', { fetchImpl: fake })
  assert.equal(page.status, 200)
  assert.equal(page.title, 'Привет & мир')
  assert.match(page.text, /Заголовок/)
  assert.equal(page.links.length, 2)
  assert.ok(page.chars > 20 && page.htmlBytes > page.chars)
})

test('web-text: не-200 — ошибка, а не пустой текст', async () => {
  const fake = async () => ({ ok: false, status: 404, text: async () => 'not found' })
  await assert.rejects(() => fetchPage('https://example.com/missing', { fetchImpl: fake }), /HTTP 404/)
})

test('web-text: предупреждает про JS-страницу без текста', async () => {
  const fake = async () => ({ ok: true, status: 200, text: async () => '<html><script>render()</script><body><div id="root"></div></body></html>' })
  const page = await fetchPage('https://example.com/js', { fetchImpl: fake })
  assert.equal(page.scripts, 1)
  assert.equal(page.jsLikely, true)
})

test('web-text: длинный текст со скриптом — не JS-заглушка', async () => {
  const long = 'Текст страницы. '.repeat(40)
  const fake = async () => ({ ok: true, status: 200, text: async () => `<html><script>analytics()</script><body>${long}</body></html>` })
  const page = await fetchPage('https://example.com/long', { fetchImpl: fake })
  assert.equal(page.scripts, 1)
  assert.equal(page.jsLikely, false)
})
