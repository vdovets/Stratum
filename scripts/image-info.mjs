#!/usr/bin/env node
// image-info — метаданные картинки без vision-токенов: формат, размер, байты, sha256.
// Использование: node scripts/image-info.mjs <файл> [--json] [--ocr]
// OCR — только если в системе есть tesseract; иначе честно сообщает, что его нет.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const MIME = {
  png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
}

function pngInfo(buf) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) return null
  return { format: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

function gifInfo(buf) {
  if (buf.length < 10 || !buf.toString('latin1', 0, 6).startsWith('GIF8')) return null
  return { format: 'gif', width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) }
}

function jpegInfo(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null
  let pos = 2
  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) { pos += 1; continue }
    const marker = buf[pos + 1]
    pos += 2
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (pos + 1 >= buf.length) break
    const len = buf.readUInt16BE(pos)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { format: 'jpeg', height: buf.readUInt16BE(pos + 3), width: buf.readUInt16BE(pos + 5) }
    }
    if (len < 2) break
    pos += len
  }
  return { format: 'jpeg', width: null, height: null }
}

function webpInfo(buf) {
  if (buf.length < 30 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null
  const fourcc = buf.toString('latin1', 12, 16)
  if (fourcc === 'VP8X') {
    return { format: 'webp', width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) }
  }
  if (fourcc === 'VP8 ') {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return { format: 'webp', width: null, height: null }
    return { format: 'webp', width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff }
  }
  if (fourcc === 'VP8L') {
    const width = 1 + (((buf[22] & 0x3f) << 8) | buf[21])
    const height = 1 + (((buf[24] & 0x0f) << 10) | (buf[23] << 2) | ((buf[22] & 0xc0) >> 6))
    return { format: 'webp', width, height }
  }
  return { format: 'webp', width: null, height: null }
}

function bmpInfo(buf) {
  if (buf.length < 26 || buf.toString('latin1', 0, 2) !== 'BM') return null
  return { format: 'bmp', width: Math.abs(buf.readInt32LE(18)), height: Math.abs(buf.readInt32LE(22)) }
}

function svgInfo(text) {
  if (!/^\s*(?:<\?xml[\s\S]*?)?(?:<!doctype[^>]*>[\s\S]*?)?<\s*svg\b/i.test(text)) return null
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] || ''
  const attr = (name) => {
    const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag)
    return m ? m[1] : null
  }
  let width = attr('width')
  let height = attr('height')
  const viewBox = attr('viewBox')
  if ((!width || !height) && viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3])) {
      width = width || String(parts[2])
      height = height || String(parts[3])
    }
  }
  const texts = [...text.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 100)
  return { format: 'svg', width, height, viewBox, texts }
}

export function imageInfo(buf, filename = '') {
  const info = pngInfo(buf) || jpegInfo(buf) || gifInfo(buf) || webpInfo(buf) || bmpInfo(buf)
  let result = info
  if (!result) {
    const text = buf.toString('utf8')
    if (/\.svg$/i.test(filename) || /<svg\b/i.test(text)) result = svgInfo(text)
  }
  if (!result) result = { format: 'unknown', width: null, height: null }
  return {
    file: filename || null,
    format: result.format,
    mime: MIME[result.format] || 'application/octet-stream',
    width: result.width ?? null,
    height: result.height ?? null,
    bytes: buf.length,
    sha256: createHash('sha256').update(buf).digest('hex'),
    ...(result.viewBox ? { viewBox: result.viewBox } : {}),
    ...(result.texts ? { texts: result.texts } : {}),
  }
}

/** OCR через tesseract; при отсутствии бинарника возвращает честную ошибку. */
export function applyOcr(info, file, { spawn = spawnSync } = {}) {
  const res = spawn('tesseract', [path.resolve(file), 'stdout', '-l', 'rus+eng'], { encoding: 'utf8' })
  if (res.error || res.status !== 0) {
    return {
      ...info,
      ocr: null,
      ocrError: res.error?.code === 'ENOENT'
        ? 'tesseract не установлен — OCR недоступен, метаданные выданы без текста'
        : String(res.stderr || 'ошибка OCR').trim().slice(0, 200),
    }
  }
  return { ...info, ocr: String(res.stdout || '').trim() }
}

function main() {
  const args = process.argv.slice(2)
  const file = args.find((a) => !a.startsWith('--'))
  if (!file) {
    console.error('использование: node scripts/image-info.mjs <файл> [--json] [--ocr]')
    process.exit(2)
  }
  let info
  try {
    info = imageInfo(fs.readFileSync(path.resolve(file)), file)
  } catch (e) {
    console.error('image-info: ' + (e && e.message ? e.message : e))
    process.exit(1)
  }
  if (args.includes('--ocr')) info = applyOcr(info, file)
  if (args.includes('--json')) {
    console.log(JSON.stringify(info, null, 2))
    return
  }
  for (const [key, value] of Object.entries(info)) {
    const shown = Array.isArray(value) ? value.join(' | ') : value ?? '—'
    console.log(`${key}: ${shown}`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}
