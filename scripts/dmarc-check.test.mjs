import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDmarcXml, summarize } from './dmarc-check.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const XML = `<feedback><report_metadata><org_name>x</org_name></report_metadata><policy_published><domain>stratum.is</domain></policy_published>
<record><row><source_ip>1.2.3.4</source_ip><count>5</count><policy_evaluated><disposition>none</disposition><dkim>pass</dkim><spf>pass</spf></policy_evaluated></row><identifiers><header_from>stratum.is</header_from></identifiers></record>
<record><row><source_ip>5.6.7.8</source_ip><count>2</count><policy_evaluated><disposition>quarantine</disposition><dkim>fail</dkim><spf>fail</spf></policy_evaluated></row><identifiers><header_from>stratum.is</header_from></identifiers></record></feedback>`

test('parseDmarcXml: записи и результаты', () => {
  const r = parseDmarcXml(XML)
  assert.equal(r.domain, 'stratum.is')
  assert.equal(r.records.length, 2)
  assert.equal(r.records[0].ip, '1.2.3.4')
  assert.equal(r.records[0].count, 5)
  assert.equal(r.records[0].spf, 'pass')
  assert.equal(r.records[1].disposition, 'quarantine')
})

test('summarize: агрегат по IP', () => {
  const d = mkdtempSync(join(tmpdir(), 'dmarc-')); const f = join(d, 'r.xml'); writeFileSync(f, XML)
  const s = summarize([f])
  assert.equal(s.reports, 1); assert.equal(s.total, 7); assert.equal(s.sources, 2)
})
