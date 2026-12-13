#!/usr/bin/env node
/**
 * @file infra/dsh-laptop/portal/server.mjs
 * @role Локальный портал полигона: страница и `/health` на 127.0.0.1. Данные — из
 *       `check.mjs`, ничего своего не выдумывает и ничего не пишет на диск.
 * @exports parseServerArgs, createServer, state
 *
 * Зачем: `/health` у серверного моста есть, у локального DSH — нет. Полигону
 * нужен один адрес, по которому видно «жив ли он»: страница для человека,
 * JSON для скриптов и второго контура.
 *
 * Только loopback: порт наружу не выставляем, авторизации здесь нет.
 *
 * Использование:
 *   node server.mjs                 # http://127.0.0.1:8790/
 *   node server.mjs --port 8791
 *   node server.mjs --once --json   # один снимок в stdout (для проверок)
 *
 * Код возврата: 0 — сервер остановлен штатно или снимок зелёный; 1 — снимок красный; 2 — аргументы.
 */
import http from 'node:http'
import { collect, parseArgs } from '../check.mjs'
import { renderPage } from './page.mjs'

/**
 * Портал принимает те же аргументы, что проверки, плюс свои `--port`/`--host`.
 * @param {string[]} argv
 */
export function parseServerArgs(argv = process.argv.slice(2)) {
  const rest = []
  let port = Number(process.env.DSH_LAPTOP_PORT || 8790)
  let host = process.env.DSH_LAPTOP_HOST || '127.0.0.1'
  let once = false
  let json = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined) throw new Error(`у ${arg} нет значения`)
      return v
    }
    if (arg === '--port') port = Number(value())
    else if (arg === '--host') host = value()
    else if (arg === '--once') once = true
    else if (arg === '--json') json = true
    else rest.push(arg)
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port: нужно число 1…65535')
  const opts = parseArgs(rest)
  return { opts, port, host, once, json }
}

/** Один снимок проверок в форме `/health`. */
export async function state(opts) {
  const checks = await collect(opts)
  const ok = checks.every((check) => check.ok)
  return {
    ok,
    checks,
    meta: {
      profile: opts.profile,
      dsh: opts.dsh,
      ollama: opts.ollama,
      generatedAt: new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }),
    },
  }
}

/** HTTP-обработчик: `/` — страница, `/health` — JSON, остальное — 404. */
export function createServer(opts) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method !== 'GET') {
      res.writeHead(405, { allow: 'GET' }).end('только GET')
      return
    }
    try {
      if (url.pathname === '/health') {
        const snapshot = await state(opts)
        res.writeHead(snapshot.ok ? 200 : 503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
        res.end(JSON.stringify(snapshot))
        return
      }
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const snapshot = await state(opts)
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(renderPage(snapshot))
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('нет такой страницы')
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(`ошибка проверок: ${error.message}`)
    }
  })
}

export async function main(argv = process.argv.slice(2)) {
  const { opts, port, host, once, json } = parseServerArgs(argv)
  if (once) {
    const snapshot = await state(opts)
    console.log(json ? JSON.stringify(snapshot, null, 2) : JSON.stringify(snapshot))
    return snapshot.ok ? 0 : 1
  }
  const server = createServer(opts)
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  console.log(`портал: http://${host}:${port}/  (health: /health)`)
  // Сервер живёт до сигнала: `main()` не возвращается сразу, иначе `process.exit`
  // внизу файла закрыл бы его в тот же такт (поймано запуском 13.12).
  await new Promise((resolve) => {
    const stop = () => server.close(resolve)
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
  return 0
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((code) => process.exit(code)).catch((error) => {
    console.error(`портал: ${error.message}`)
    process.exit(2)
  })
}
