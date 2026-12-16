#!/usr/bin/env node
// Разбор DMARC-отчётов без ИИ: сводка по source_ip/count/SPF/DKIM.
// Использование: node scripts/dmarc-check.mjs <каталог с .xml/.xml.gz> (по умолчанию /tmp/dmarc-reports).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import path from 'node:path'

const re = (re, s) => (s.match(re) || [])[1] || ''
export function parseDmarcXml(xml) {
  const domain = re(/<domain>([^<]+)<\/domain>/, xml) || re(/<header_from>([^<]+)<\/header_from>/, xml)
  const records = []
  for (const chunk of xml.split(/<record>/).slice(1)) {
    const spf = re(/<spf>[\s\S]*?<result>([^<]+)<\/result>/, chunk) || re(/<spf>([\s\S]*?)<\/spf>/, chunk)
    const dkimPart = re(/<dkim>[\s\S]*?<\/dkim>/, chunk)
    const dkim = re(/<result>([^<]+)<\/result>/, dkimPart) || 'none'
    records.push({
      ip: re(/<source_ip>([^<]+)</, chunk),
      count: Number(re(/<count>(\d+)</, chunk) || 0),
      disposition: re(/<disposition>([^<]+)</, chunk) || 'none',
      spf, dkim,
      headerFrom: re(/<header_from>([^<]+)</, chunk) || domain,
    })
  }
  return { domain, records }
}

export function summarize(files) {
  const byIp = new Map(); let total = 0; let reports = 0
  for (const f of files) {
    const raw = readFileSync(f)
    let xml = raw.toString('utf8')
    if (f.endsWith('.gz')) xml = gunzipSync(raw).toString('utf8')
    const { domain, records } = parseDmarcXml(xml); reports += 1
    for (const r of records) {
      total += r.count
      const cur = byIp.get(r.ip) || { ip: r.ip, count: 0, spf: new Set(), dkim: new Set(), disposition: new Set(), domain }
      cur.count += r.count; cur.spf.add(r.spf || 'none'); cur.dkim.add(r.dkim || 'none'); cur.disposition.add(r.disposition)
      byIp.set(r.ip, cur)
    }
    console.log(`${path.basename(f)}: ${domain || '?'} — записей ${records.length}, писем ${records.reduce((s, x) => s + x.count, 0)}`)
  }
  const rows = [...byIp.values()].sort((a, b) => b.count - a.count)
  console.log(`Итого: отчётов ${reports}, писем ${total}, источников ${rows.length}`)
  for (const r of rows) console.log(`  ${r.ip} — писем ${r.count}; SPF ${[...r.spf].join('/')}; DKIM ${[...r.dkim].join('/')}; disposition ${[...r.disposition].join('/')}`)
  return { reports, total, sources: rows.length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const dir = process.argv[2] || '/tmp/dmarc-reports'
  if (!existsSync(dir)) { console.error(`нет каталога ${dir} — положите сюда .xml/.xml.gz отчёты DMARC`); process.exit(2) }
  const files = readdirSync(dir).filter((f) => f.endsWith('.xml') || f.endsWith('.xml.gz')).map((f) => path.join(dir, f))
  if (!files.length) { console.log(`в ${dir} нет .xml/.xml.gz — «отчётов нет»`); process.exit(0) }
  summarize(files)
}
