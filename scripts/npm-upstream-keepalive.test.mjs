import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'npm-upstream-keepalive.sh')

const CONF = (host, scheme = 'http', port = 80) => `server {
  set $forward_scheme ${scheme};
  set $server         "${host}";
  set $port           ${port};

  server_name example.test;

  location / {
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $http_connection;
    proxy_http_version 1.1;

    # Proxy!
    include conf.d/include/proxy.conf;
  }
}
`

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'npm-keepalive-'))
  mkdirSync(join(root, 'nginx', 'proxy_host'), { recursive: true })
  mkdirSync(join(root, 'nginx', 'custom'), { recursive: true })
  writeFileSync(join(root, 'nginx', 'proxy_host', '1.conf'), CONF('stub', 'http', 80))
  writeFileSync(join(root, 'nginx', 'proxy_host', '2.conf'), CONF('dozzle', 'https', 9443))
  writeFileSync(join(root, 'nginx', 'custom', 'http_top.conf'), 'keepalive_requests 10000;\n')
  return root
}

function run(root, args, envExtra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    env: {
      ...process.env,
      NPM_DATA_DIR: root,
      NPM_BACKUP_ROOT: join(root, 'backups'),
      NPM_NGINX_TEST_CMD: 'true',
      NPM_NGINX_RELOAD_CMD: 'true',
      NPM_NGINX_DUMP_CMD: "printf 'resolver 127.0.0.11 valid=10s ipv6=off;\\n'",
      ...envExtra,
    },
    encoding: 'utf8',
  })
}

test('apply: patched configs, upstreams with keepalive, http_top include', () => {
  const root = setup()
  const original1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  const originalTop = readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8')
  const r = run(root, ['--apply', '--keepalive', '32'])
  assert.equal(r.status, 0, r.stderr)
  const c1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  assert.match(c1, /stratum-upstream-keepalive/)
  assert.doesNotMatch(c1, /include conf\.d\/include\/proxy\.conf;/)
  assert.match(c1, /proxy_pass http:\/\/stratum_up_1\$request_uri;/)
  assert.match(c1, /proxy_set_header Connection \$stratum_connection_upgrade;/)
  assert.equal((c1.match(/proxy_http_version 1\.1;/g) || []).length, 1)
  assert.match(c1, /proxy_set_header Host \$forward_host;/)
  assert.match(c1, /add_header X-Served-By \$host;/)
  const c2 = readFileSync(join(root, 'nginx/proxy_host/2.conf'), 'utf8')
  assert.match(c2, /proxy_pass https:\/\/stratum_up_2\$request_uri;/)
  const up = readFileSync(join(root, 'nginx/custom/upstreams.conf'), 'utf8')
  assert.match(up, /map \$http_upgrade \$stratum_connection_upgrade/)
  assert.match(up, /upstream stratum_up_1 \{\n    zone stratum_up_1 64k;\n    server stub:80 resolve;\n    keepalive 32;\n\}/)
  assert.match(up, /upstream stratum_up_2 \{\n    zone stratum_up_2 64k;\n    server dozzle:9443 resolve;\n    keepalive 32;\n\}/)
  assert.doesNotMatch(up, /^\s*resolver\b/m)
  const top = readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8')
  assert.doesNotMatch(top, /^\s*resolver\b/m)
  assert.ok(top.startsWith(originalTop))
  assert.match(top, /^resolver_timeout 2s;$/m)
  assert.match(top, /include \/data\/nginx\/custom\/upstreams\.conf;/)
  const backups = readdirSync(join(root, 'backups'))
  assert.equal(backups.length, 1)
  assert.ok(existsSync(join(root, 'backups', backups[0], 'rollback.sh')))
  assert.equal(readFileSync(join(root, 'backups', backups[0], 'proxy_host/1.conf'), 'utf8'), original1)
  assert.equal(run(root, ['--check']).status, 0)
})

test('apply is idempotent: second run changes nothing and makes no backup', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  const before = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  const backupsBefore = readdirSync(join(root, 'backups')).length
  const r = run(root, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /изменений нет/)
  assert.equal(readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8'), before)
  assert.equal(readdirSync(join(root, 'backups')).length, backupsBefore)
})

test('rollback restores original configs and removes upstreams.conf', () => {
  const root = setup()
  const original1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  const original2 = readFileSync(join(root, 'nginx/proxy_host/2.conf'), 'utf8')
  const originalTop = readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8')
  assert.equal(run(root, ['--apply']).status, 0)
  const bak = join(root, 'backups', readdirSync(join(root, 'backups'))[0])
  const r = run(root, ['--rollback', bak])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8'), original1)
  assert.equal(readFileSync(join(root, 'nginx/proxy_host/2.conf'), 'utf8'), original2)
  assert.equal(readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8'), originalTop)
  assert.equal(existsSync(join(root, 'nginx/custom/upstreams.conf')), false)
})

test('failed nginx -t auto-rolls back files', () => {
  const root = setup()
  const original1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  const originalTop = readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8')
  const counter = join(root, 'counter')
  const stub = join(root, 'test.sh')
  writeFileSync(stub, `#!/usr/bin/env bash\nn=$(cat "${counter}" 2>/dev/null || echo 0); n=$((n+1)); echo "$n" > "${counter}"; [ "$n" -eq 1 ]\n`)
  const r = run(root, ['--apply'], { NPM_NGINX_TEST_CMD: `bash ${JSON.stringify(stub)}` })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /авто-откат/)
  assert.equal(readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8'), original1)
  assert.equal(readFileSync(join(root, 'nginx/custom/http_top.conf'), 'utf8'), originalTop)
  assert.equal(existsSync(join(root, 'nginx/custom/upstreams.conf')), false)
})

test('drift: dynamic config after apply makes --check fail', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  writeFileSync(join(root, 'nginx/proxy_host/1.conf'), CONF('stub', 'http', 80))
  const r = run(root, ['--check'])
  assert.notEqual(r.status, 0)
  assert.match(r.stdout + r.stderr, /drift/)
})

test('check catches missing resolve and missing zone separately', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  const upPath = join(root, 'nginx/custom/upstreams.conf')
  const orig = readFileSync(upPath, 'utf8')
  writeFileSync(upPath, orig.replace('    server stub:80 resolve;', '    server stub:80;'))
  const r1 = run(root, ['--check'])
  assert.notEqual(r1.status, 0)
  assert.match(r1.stdout + r1.stderr, /без resolve/)
  writeFileSync(upPath, orig.replace('    zone stratum_up_1 64k;\n', ''))
  const r2 = run(root, ['--check'])
  assert.notEqual(r2.status, 0)
  assert.match(r2.stdout + r2.stderr, /нет zone/)
  writeFileSync(upPath, orig.replace('    server stub:80 resolve;', '    # server stub:80 resolve;'))
  const r3 = run(root, ['--check'])
  assert.notEqual(r3.status, 0)
  assert.match(r3.stdout + r3.stderr, /без resolve/)
  assert.equal(run(root, ['--apply']).status, 0)
})

test('apply migrates old static upstreams.conf without repatching hosts and rollback restores it', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  const upPath = join(root, 'nginx/custom/upstreams.conf')
  const old = readFileSync(upPath, 'utf8').replace(/    zone .*\n/g, '').replace(/ resolve;/g, ';')
  writeFileSync(upPath, old)
  assert.notEqual(run(root, ['--check']).status, 0)
  const r = run(root, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  assert.equal(run(root, ['--check']).status, 0)
  const bak = join(root, 'backups', readdirSync(join(root, 'backups')).sort().pop())
  const rb = run(root, ['--rollback', bak])
  assert.equal(rb.status, 0, rb.stderr)
  assert.equal(readFileSync(upPath, 'utf8'), old)
})

test('apply adds include after http_top without trailing newline', () => {
  const root = setup()
  const topPath = join(root, 'nginx/custom/http_top.conf')
  writeFileSync(topPath, 'keepalive_requests 10000;')
  const r = run(root, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  const top = readFileSync(topPath, 'utf8')
  assert.match(top, /keepalive_requests 10000;\nresolver_timeout 2s;\ninclude \/data\/nginx\/custom\/upstreams\.conf;/)
})

test('check catches missing resolver_timeout 2s and apply repairs it', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  const topPath = join(root, 'nginx/custom/http_top.conf')
  const top = readFileSync(topPath, 'utf8')
  writeFileSync(topPath, top.replace(/^resolver_timeout 2s;\n/m, ''))
  const r = run(root, ['--check'])
  assert.notEqual(r.status, 0)
  assert.match(r.stdout + r.stderr, /resolver_timeout/)
  assert.equal(run(root, ['--apply']).status, 0)
  assert.match(readFileSync(topPath, 'utf8'), /^resolver_timeout 2s;$/m)
  assert.equal(run(root, ['--check']).status, 0)
})

test('check catches wrong resolver_timeout value and apply replaces it', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  const topPath = join(root, 'nginx/custom/http_top.conf')
  const top = readFileSync(topPath, 'utf8')
  writeFileSync(topPath, top.replace(/^resolver_timeout 2s;$/m, 'resolver_timeout 5s;'))
  const r = run(root, ['--check'])
  assert.notEqual(r.status, 0)
  assert.match(r.stdout + r.stderr, /resolver_timeout/)
  assert.equal(run(root, ['--apply']).status, 0)
  const fixed = readFileSync(topPath, 'utf8')
  assert.match(fixed, /^resolver_timeout 2s;$/m)
  assert.equal((fixed.match(/^resolver_timeout/gm) || []).length, 1)
})

test('check catches external resolver in nginx -T dump', () => {
  const root = setup()
  assert.equal(run(root, ['--apply']).status, 0)
  for (const dump of [
    "printf 'resolver 127.0.0.11 ipv6=off;\\nresolver 8.8.8.8;\\n'",
    "printf 'resolver 127.0.0.11 8.8.8.8;\\n'",
  ]) {
    const r = run(root, ['--check'], { NPM_NGINX_DUMP_CMD: dump })
    assert.notEqual(r.status, 0, dump)
    assert.match(r.stdout + r.stderr, /resolver вне Docker DNS/)
  }
})

test('rollback without backups fails with clear message', () => {
  const root = setup()
  const r = run(root, ['--rollback'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /нет бэкапа/)
})

test('apply with empty proxy_host refuses before writing', () => {
  const root = setup()
  for (const f of readdirSync(join(root, 'nginx/proxy_host'))) {
    if (f.endsWith('.conf')) { unlinkSync(join(root, 'nginx/proxy_host', f)) }
  }
  const topPath = join(root, 'nginx/custom/http_top.conf')
  const originalTop = readFileSync(topPath, 'utf8')
  const r = run(root, ['--apply'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /нет proxy_host/)
  assert.equal(readFileSync(topPath, 'utf8'), originalTop)
  assert.equal(existsSync(join(root, 'nginx/custom/upstreams.conf')), false)
})

test('unknown config format is rejected before writing', () => {
  const root = setup()
  writeFileSync(join(root, 'nginx/proxy_host/3.conf'), 'server { location / { return 200; } }\n')
  const original1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  const r = run(root, ['--apply'])
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /формат не распознан/)
  assert.equal(readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8'), original1)
  assert.equal(existsSync(join(root, 'nginx/custom/upstreams.conf')), false)
})

test('conf without proxy_http_version gets it once', () => {
  const root = setup()
  writeFileSync(join(root, 'nginx/proxy_host/1.conf'), CONF('stub').replace(/    proxy_http_version 1\.1;\n/, ''))
  const r = run(root, ['--apply'])
  assert.equal(r.status, 0, r.stderr)
  const c1 = readFileSync(join(root, 'nginx/proxy_host/1.conf'), 'utf8')
  assert.equal((c1.match(/proxy_http_version 1\.1;/g) || []).length, 1)
})

test('status reports counts without failing', () => {
  const root = setup()
  const r = run(root, ['--status'])
  assert.equal(r.status, 0)
  assert.match(r.stdout, /total=2 patched=0 dynamic=2/)
  assert.equal(run(root, ['--apply']).status, 0)
  const r2 = run(root, ['--status'])
  assert.equal(r2.status, 0)
  assert.match(r2.stdout, /total=2 patched=2 dynamic=0/)
  assert.match(r2.stdout, /nginx_test=ok/)
})
