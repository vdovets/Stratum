import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReport, classify, triage, render } from './trivy-triage.mjs';

const md = `# Trivy scan 2026-12-17T09:36:00Z

- Образов: 2; ошибок: 0
- Всего HIGH/CRITICAL: 10 (CRITICAL=2, HIGH=8, с доступным FixedVersion=7)

| Образ | CRITICAL | HIGH | fixable | топ CVE |
|---|---:|---:|---:|---|
| \`stratum/dsh:0.2.2-rc.5-pwm2\` | 2 | 4 | 5 | CVE-1 |
| \`louislam/uptime-kuma:2.5.12\` | 0 | 4 | 2 | CVE-2 |
`;

test('parseReport extracts rows and totals', () => {
  const r = parseReport(md);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].image, 'stratum/dsh:0.2.2-rc.5-pwm2');
  assert.equal(r.totalFixable, 7);
  assert.equal(r.totalCrit, 2);
  assert.equal(r.totalHigh, 8);
});

test('classify and triage rank custom/base/upstream', () => {
  assert.equal(classify('stratum/dsh:1'), 'custom');
  assert.equal(classify('node:22-alpine'), 'base');
  assert.equal(classify('makeplane/plane-api:stable'), 'pinned-stable');
  assert.equal(classify('amir20/dozzle:v8'), 'upstream');
  const t = triage(parseReport(md));
  assert.equal(t.rows[0].image, 'stratum/dsh:0.2.2-rc.5-pwm2');
  assert.equal(t.groups.custom.length, 1);
  assert.equal(t.groups.upstream.length, 1);
  assert.match(render(t), /Trivy triage: образов=2/);
  assert.match(render(t), /это разбор, не автообновление/);
});
