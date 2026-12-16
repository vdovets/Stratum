import test from 'node:test'
import assert from 'node:assert/strict'
import { imageInfo, applyOcr } from './image-info.mjs'

function png(width, height) {
  const buf = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0)
  buf.write('IHDR', 12, 'latin1')
  buf.writeUInt32BE(width, 16)
  buf.writeUInt32BE(height, 20)
  return buf
}

function gif(width, height) {
  const buf = Buffer.alloc(13)
  buf.write('GIF89a', 0, 'latin1')
  buf.writeUInt16LE(width, 6)
  buf.writeUInt16LE(height, 8)
  return buf
}

function jpeg(width, height) {
  const buf = Buffer.alloc(20)
  buf[0] = 0xff; buf[1] = 0xd8
  buf[2] = 0xff; buf[3] = 0xc0
  buf.writeUInt16BE(17, 4)
  buf[6] = 8
  buf.writeUInt16BE(height, 7)
  buf.writeUInt16BE(width, 9)
  return buf
}

function webp(width, height) {
  const buf = Buffer.alloc(30)
  buf.write('RIFF', 0, 'latin1')
  buf.write('WEBP', 8, 'latin1')
  buf.write('VP8X', 12, 'latin1')
  buf.writeUIntLE(width - 1, 24, 3)
  buf.writeUIntLE(height - 1, 27, 3)
  return buf
}

test('image-info: PNG, GIF, JPEG, WebP — размеры и хеш', () => {
  const p = imageInfo(png(640, 480), 'a.png')
  assert.equal(p.format, 'png')
  assert.equal(p.width, 640)
  assert.equal(p.height, 480)
  assert.equal(p.mime, 'image/png')
  assert.equal(p.sha256.length, 64)
  assert.equal(imageInfo(gif(32, 16), 'a.gif').width, 32)
  assert.equal(imageInfo(jpeg(200, 100), 'a.jpg').height, 100)
  const w = imageInfo(webp(300, 200), 'a.webp')
  assert.equal(w.width, 300)
  assert.equal(w.height, 200)
})

test('image-info: SVG — размеры из viewBox и текст', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><text>Привет</text><text>мир</text></svg>'
  const info = imageInfo(Buffer.from(svg, 'utf8'), 'icon.svg')
  assert.equal(info.format, 'svg')
  assert.equal(info.width, '100')
  assert.equal(info.height, '50')
  assert.deepEqual(info.texts, ['Привет', 'мир'])
})

test('image-info: неизвестный формат не падает', () => {
  const info = imageInfo(Buffer.from('not an image'), 'file.bin')
  assert.equal(info.format, 'unknown')
  assert.equal(info.bytes, 12)
  assert.equal(info.width, null)
})

function bmp(width, height) {
  const buf = Buffer.alloc(30)
  buf.write('BM', 0, 'latin1')
  buf.writeInt32LE(width, 18)
  buf.writeInt32LE(height, 22)
  return buf
}

test('image-info: BMP, SVG с DOCTYPE и OCR-ветка без tesseract', () => {
  const b = imageInfo(bmp(320, 240), 'a.bmp')
  assert.equal(b.format, 'bmp')
  assert.equal(b.width, 320)
  assert.equal(b.height, 240)
  const doc = imageInfo(Buffer.from('<!DOCTYPE svg><svg viewBox="0 0 10 20"></svg>'), 'x.svg')
  assert.equal(doc.format, 'svg')
  assert.equal(doc.width, '10')
  const info = imageInfo(png(1, 1), 'a.png')
  const missing = applyOcr(info, 'a.png', { spawn: () => ({ error: { code: 'ENOENT' }, status: null, stdout: '' }) })
  assert.equal(missing.ocr, null)
  assert.match(missing.ocrError, /tesseract/)
  const ok = applyOcr(info, 'a.png', { spawn: () => ({ status: 0, stdout: 'Привет\n' }) })
  assert.equal(ok.ocr, 'Привет')
})
