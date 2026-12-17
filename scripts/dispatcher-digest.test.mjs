import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDigest } from './dispatcher-digest.mjs';

test('digest includes key sections and formats numbers', () => {
  const s = {
    ts_msk: '2026-12-17 05:00:00 MSK', host: { mem_available: 4 * 1073741824, mem_used_pct: 50 },
    swap: { used: 1073741824, used_pct: 12.5 }, containers: { running: 42, total_defined: 43, restarting: 0, unhealthy: 0, oom_killed: 0 },
    psi: { cpu: { some: { avg60: 1.2 } }, memory: { some: { avg60: 0.1 } }, io: { some: { avg60: 0.3 } } },
    services: { agents_http: '200', plane_http: '200' }, backup: { last_rc: '0', offsite_age_h: 1 }, alerts: [{ code: 'fw_port_without_rule', message: '8443' }],
  };
  const a = {
    host: { os: 'Ubuntu 26.04', kernel: '7.0', ntp_synchronized: true, failed_units: [], needrestart_services: [] },
    patches: { upgradable: 0, security: 0, reboot_required: false, unattended_upgrades: { active: 'active' } },
    trends_slo: { slo: { health_success_pct: 99.8, health_burn_rate: 0.4, http_success_pct: 100, http_burn_rate: 0, http_samples: 2 }, trends: { mem_available_gib_from: 4, mem_available_gib_to: 5, swap_used_gib_from: 1, swap_used_gib_to: 2, running_from: 42, running_to: 43, restarting_sum: 1, unhealthy_sum: 0 } },
    certificates: { certs: [{ domain: 'core.offlinenet.io', days_left: 70, ok: true }] },
    firewall: { learning: { missing_rule_ports: [8443], new_public_ports: [], recommendations: [{}] } },
    access: { all_ok: true },
  };
  const t = buildDigest(s, a);
  assert.match(t, /утренний дайджест/);
  assert.match(t, /mem свободно 4\.00 GiB/);
  assert.match(t, /health 99\.8%/);
  assert.match(t, /без ALLOW 8443/);
  assert.match(t, /Алерты: fw_port_without_rule: 8443/);
  assert.match(t, /авто-применение выключено/);
});

test('digest handles empty/missing data safely', () => {
  const t = buildDigest({ ts_msk: 'x' }, null);
  assert.match(t, /Обновления: apt —/);
  assert.match(t, /Firewall: без ALLOW нет/);
});
