import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLine, summarize } from './portal-traffic.mjs'

const lines = [
  '1.2.3.4 - - [11/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 512 "-" "Mozilla/5.0"',
  '1.2.3.4 - - [11/Dec/2026:10:00:01 +0000] "GET /index.html HTTP/1.1" 200 9000 "-" "Mozilla/5.0"',
  '5.6.7.8 - - [11/Dec/2026:11:00:00 +0000] "GET /catalog.html HTTP/1.1" 200 4000 "-" "Mozilla/5.0"',
  '9.9.9.9 - - [11/Dec/2026:12:00:00 +0000] "GET /missing.html HTTP/1.1" 404 0 "-" "curl/8"',
  'мусор без формата',
]

test('parseLine: понимает combined-лог и дату', () => {
  assert.deepEqual(parseLine(lines[0]), { date: '2026-12-11', ip: '1.2.3.4', path: '/', status: 200 })
  assert.equal(parseLine(lines[4]), null)
})

test('summarize: визиты — уникальные адреса, просмотры — только успешные страницы', () => {
  const rows = summarize(lines)
  assert.deepEqual(rows, [{ date: '2026-12-11', visits: 3, views: 3 }])
})

test('summarize: берёт последние N дней', () => {
  const more = [...lines,
    '7.7.7.7 - - [12/Dec/2026:09:00:00 +0000] "GET /commands.html HTTP/1.1" 200 10 "-" "x"',
  ]
  assert.deepEqual(summarize(more, { days: 1 }), [{ date: '2026-12-12', visits: 1, views: 1 }])
})

test('parseLine: из цепочки X-Forwarded-For берётся последний адрес (его дописал прокси)', () => {
  const line = '172.20.0.4 - - [12/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 1 "-" "UA" "1.1.1.1, 203.0.113.9"'
  assert.equal(parseLine(line).ip, '203.0.113.9')
})
