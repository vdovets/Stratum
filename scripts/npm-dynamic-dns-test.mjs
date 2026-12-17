import { spawn } from 'node:child_process'
import http from 'node:http'
import dgram from 'node:dgram'
import fs from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const DNS_PORT = 15353
const NGINX_PORT = 18080
const BACKEND_PORT = 18081
let currentIp = '127.0.0.1'
const result = { a: null, b: null, ok: false, error: null }
const backend = (label) => http.createServer((req, res) => res.end(label))
const srvA = backend('A')
const srvB = backend('B')
await new Promise((r) => srvA.listen(BACKEND_PORT, '127.0.0.1', r))
await new Promise((r) => srvB.listen(BACKEND_PORT, '127.0.0.2', r))
const dns = dgram.createSocket('udp4')
dns.on('message', (msg, rinfo) => {
  try {
    if (msg.length < 17) return
    let off = 12
    while (off < msg.length && msg[off] !== 0) off += msg[off] + 1
    const qend = off + 1 + 4
    const question = msg.subarray(12, qend)
    const header = Buffer.alloc(12)
    header.writeUInt16BE(msg.readUInt16BE(0), 0)
    header.writeUInt16BE(0x8180, 2)
    header.writeUInt16BE(1, 4)
    header.writeUInt16BE(1, 6)
    header.writeUInt16BE(0, 8)
    header.writeUInt16BE(0, 10)
    const answer = Buffer.alloc(16)
    answer.writeUInt16BE(0xc00c, 0)
    answer.writeUInt16BE(1, 2)
    answer.writeUInt16BE(1, 4)
    answer.writeUInt32BE(1, 6)
    answer.writeUInt16BE(4, 10)
    Buffer.from(currentIp.split('.').map(Number)).copy(answer, 12)
    dns.send(Buffer.concat([header, question, answer]), rinfo.port, rinfo.address)
  } catch {}
})
await new Promise((r) => dns.bind(DNS_PORT, '127.0.0.1', r))
const conf = `user root;
worker_processes 1;
pid /tmp/stratum-dyn-nginx.pid;
error_log /tmp/stratum-dyn-nginx-error.log info;
events { worker_connections 64; }
http {
  access_log off;
  resolver 127.0.0.1:${DNS_PORT} valid=1s ipv6=off;
  upstream stratum_dyn_test {
    zone stratum_dyn_test 64k;
    server test.dyn:${BACKEND_PORT} resolve;
    keepalive 32;
  }
  server {
    listen 127.0.0.1:${NGINX_PORT};
    location / { proxy_pass http://stratum_dyn_test; }
  }
}
`
fs.writeFileSync('/tmp/stratum-dyn-nginx.conf', conf)
const nginxTest = spawn('nginx', ['-t', '-c', '/tmp/stratum-dyn-nginx.conf'], { stdio: ['ignore', 'pipe', 'pipe'] })
let testErr = ''
nginxTest.stderr.on('data', (d) => { testErr += d })
const testCode = await new Promise((r) => nginxTest.on('close', r))
if (testCode !== 0) throw new Error('nginx -t: ' + testErr)
const nginx = spawn('nginx', ['-c', '/tmp/stratum-dyn-nginx.conf', '-g', 'daemon off;'], { stdio: ['ignore', 'ignore', 'pipe'] })
let nginxErr = ''
nginx.stderr.on('data', (d) => { nginxErr += d })
const get = () => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port: NGINX_PORT, path: '/', timeout: 3000 }, (res) => {
    let body = ''
    res.on('data', (d) => { body += d })
    res.on('end', () => resolve(body.trim()))
  })
  req.on('error', reject)
  req.on('timeout', () => req.destroy(new Error('timeout')))
})
try {
  await sleep(1200)
  for (let i = 0; i < 5; i++) {
    try { result.a = await get(); if (result.a) break } catch {}
    await sleep(500)
  }
  currentIp = '127.0.0.2'
  await sleep(2500)
  for (let i = 0; i < 10; i++) {
    try { result.b = await get(); if (result.b === 'B') break } catch {}
    await sleep(500)
  }
  result.ok = result.a === 'A' && result.b === 'B'
} catch (e) {
  result.error = String(e)
} finally {
  try { nginx.kill('SIGTERM') } catch {}
  await sleep(500)
  try { dns.close() } catch {}
  try { srvA.close() } catch {}
  try { srvB.close() } catch {}
  for (const f of ['/tmp/stratum-dyn-nginx.conf', '/tmp/stratum-dyn-nginx.pid', '/tmp/stratum-dyn-nginx-error.log']) {
    try { fs.unlinkSync(f) } catch {}
  }
}
if (!result.ok) result.error = result.error || ('nginx: ' + nginxErr)
console.log(JSON.stringify(result))
process.exit(result.ok ? 0 : 1)
