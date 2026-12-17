import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT = path.join(process.cwd(), 'scripts', 'npm-404-filter.sh');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'npm404-'));
  fs.mkdirSync(path.join(root, 'data', 'nginx', 'proxy_host'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data', 'nginx', 'custom'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'nginx', 'custom', 'http_top.conf'), 'keepalive_requests 10000;\n');
  fs.writeFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '1.conf'), 'server {\n  access_log /data/logs/proxy-host-1_access.log proxy;\n}\n');
  fs.writeFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '2.conf'), 'server {\n  access_log /data/logs/proxy-host-2_access.log proxy;\n}\n');
  return root;
}
function run(root, mode) {
  return execFileSync('bash', [SCRIPT, mode], {
    env: { ...process.env, NPM_DATA_DIR: path.join(root, 'data'), NPM_BACKUP_ROOT: path.join(root, 'backups'), NPM_NGINX_TEST_CMD: 'true', NPM_NGINX_RELOAD_CMD: 'true', NPM_NGINX_T_CMD: 'printf "map stratum_access_log ok\\n"' },
    encoding: 'utf8',
  });
}

test('apply adds conditional access log and rollback restores configs', () => {
  const root = fixture();
  const out = run(root, '--apply');
  assert.match(out, /APPLIED/);
  const proxy1 = fs.readFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '1.conf'), 'utf8');
  assert.match(proxy1, /access_log .* proxy if=\$stratum_access_log;/);
  const filter = fs.readFileSync(path.join(root, 'data', 'nginx', 'custom', '404-filter.conf'), 'utf8');
  assert.match(filter, /map \$request_uri \$stratum_access_log/);
  assert.match(filter, /wp-login\\\.php/);
  const top = fs.readFileSync(path.join(root, 'data', 'nginx', 'custom', 'http_top.conf'), 'utf8');
  assert.match(top, /include \/data\/nginx\/custom\/404-filter\.conf;/);
  const check = run(root, '--check');
  assert.match(check, /need_patch=0/);
  const smoke = run(root, '--smoke');
  assert.match(smoke, /SMOKE_OK/);
  const rb = run(root, '--rollback');
  assert.match(rb, /ROLLED_BACK/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '1.conf'), 'utf8'), /if=\$stratum_access_log/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'data', 'nginx', 'custom', 'http_top.conf'), 'utf8'), /404-filter\.conf/);
  assert.equal(fs.existsSync(path.join(root, 'data', 'nginx', 'custom', '404-filter.conf')), false);
});

test('apply is idempotent and check reports zero patches after first apply', () => {
  const root = fixture();
  run(root, '--apply');
  const before = fs.readFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '1.conf'), 'utf8');
  run(root, '--apply');
  const after = fs.readFileSync(path.join(root, 'data', 'nginx', 'proxy_host', '1.conf'), 'utf8');
  assert.equal(after, before);
  assert.match(run(root, '--status'), /patched_confs=2/);
});
