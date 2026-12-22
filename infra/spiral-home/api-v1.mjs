/**
 * Stratum API v1: thin contract/discovery layer over existing plugin routes.
 * No new process; plugins keep their routes and own their domain logic.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const API_V1_PREFIX = '/api/stratum/v1'
export const API_V1_VERSION = 'v1'

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-stratum-api-version': '1',
      ...extra,
    },
  })
}

function messageText(err) {
  return err instanceof Error ? err.message : String(err)
}

/** Read and validate manifests `infra/<plugin>/api/manifest.json`. Invalid ones are reported, not fatal. */
export function readApiManifests(root) {
  const plugins = []
  const errors = []
  const infra = join(root, 'infra')
  let names = []
  try {
    names = readdirSync(infra, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  } catch (err) {
    return { plugins, errors: [`infra: ${messageText(err)}`] }
  }
  for (const dir of names) {
    const file = join(infra, dir, 'api', 'manifest.json')
    if (!existsSync(file)) continue
    try {
      const m = JSON.parse(readFileSync(file, 'utf8'))
      for (const key of ['name', 'package', 'version', 'prefix', 'openapi', 'readOnly']) {
        if (m?.[key] === undefined) throw new Error(`нет поля ${key}`)
      }
      if (typeof m.prefix !== 'string' || !m.prefix.startsWith(API_V1_PREFIX + '/')) throw new Error('prefix должен начинаться с ' + API_V1_PREFIX + '/')
      const openapiFile = join(infra, dir, 'api', m.openapi)
      if (!existsSync(openapiFile)) throw new Error(`нет ${m.openapi}`)
      const openapi = JSON.parse(readFileSync(openapiFile, 'utf8'))
      if (!openapi || typeof openapi.paths !== 'object') throw new Error('в openapi нет paths')
      plugins.push({
        dir,
        ...m,
        permissions: Array.isArray(m.permissions) ? m.permissions : [],
        routes: Array.isArray(m.routes) ? m.routes : [],
        openapiData: openapi,
      })
    } catch (err) {
      errors.push(`${dir}: ${messageText(err)}`)
    }
  }
  plugins.sort((a, b) => a.name.localeCompare(b.name))
  return { plugins, errors }
}

/** Aggregate OpenAPI slices; paths are prefixed by the plugin's manifest prefix. */
export function buildOpenApi(root, { version = '1' } = {}) {
  const { plugins, errors } = readApiManifests(root)
  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'Stratum API',
      version: String(version),
      description: 'Read-only contract facade over Stratum plugin routes. Authentication and authorization are handled by the DSH host; do not expose publicly without the host auth layer.',
    },
    servers: [{ url: '/' }],
    tags: [],
    paths: {},
    components: { schemas: {} },
  }
  for (const p of plugins) {
    spec.tags.push({ name: p.name, description: `${p.package} ${p.version}` })
    const base = p.prefix.replace(/\/+$/, '')
    for (const [path, item] of Object.entries(p.openapiData.paths || {})) {
      const full = base + (path.startsWith('/') ? path : '/' + path)
      spec.paths[full] = {
        ...item,
        'x-stratum-plugin': p.name,
        'x-stratum-upstream': p.upstream || '',
      }
    }
    for (const [name, schema] of Object.entries(p.openapiData.components?.schemas || {})) {
      spec.components.schemas[`${p.name}.${name}`] = schema
    }
  }
  if (errors.length) spec['x-stratum-manifest-errors'] = errors
  return spec
}

/** Plugin catalog for clients and integrations. */
export function buildCatalog(root, { version = '1' } = {}) {
  const { plugins, errors } = readApiManifests(root)
  return {
    ok: errors.length === 0,
    apiVersion: API_V1_VERSION,
    version: String(version),
    count: plugins.length,
    plugins: plugins.map((p) => ({
      name: p.name,
      package: p.package,
      version: p.version,
      prefix: p.prefix,
      upstream: p.upstream || '',
      readOnly: p.readOnly === true,
      permissions: p.permissions,
      routes: p.routes,
    })),
    errors,
  }
}

/** Read-only facade endpoints; handlers are existing host route fetchers, never domain reimplementation. */
const FACADE = [
  { path: '/spiral-home/state', handler: 'state', methods: ['GET'] },
  { path: '/spiral-home/i18n', handler: 'i18n', methods: ['GET'] },
  { path: '/dispatcher/queue', handler: 'dispatcherQueue', methods: ['GET'] },
  { path: '/spiral-home/guards', handler: 'guards', methods: ['GET'] },
  { path: '/spiral-home/noai', handler: 'noai', methods: ['GET'] },
  { path: '/spiral-home/reglament', handler: 'reglament', methods: ['GET'] },
  { path: '/spiral-home/models-health', handler: 'modelsHealth', methods: ['GET'] },
]

function withVersion(res) {
  if (!(res instanceof Response)) return json({ ok: false, error: 'bad-handler-response' }, 500)
  const headers = new Headers(res.headers)
  headers.set('x-stratum-api-version', '1')
  return new Response(res.body, { status: res.status, headers })
}

export function registerStratumApiV1(ctx, { root, version = '1', handlers = {} } = {}) {
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/spiral-home: нет ctx.connection.fetch — Stratum API v1 не зарегистрирован')
    return []
  }
  const routes = []
  const add = (route, label) => {
    ctx.effect?.(() => ctx.connection.fetch.register(route), `${label}`)
    routes.push(route)
  }
  add({
    path: `${API_V1_PREFIX}/openapi.json`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json(buildOpenApi(root, { version })) }
      catch (err) { return json({ ok: false, error: 'openapi', message: messageText(err) }, 500) }
    },
  }, '@stratum/spiral-home: Stratum API v1 openapi')
  add({
    path: `${API_V1_PREFIX}/plugins`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try { return json(buildCatalog(root, { version })) }
      catch (err) { return json({ ok: false, error: 'plugins', message: messageText(err) }, 500) }
    },
  }, '@stratum/spiral-home: Stratum API v1 plugins')
  add({
    path: `${API_V1_PREFIX}/health`,
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch() {
      try {
        const { plugins, errors } = readApiManifests(root)
        return json({
          ok: errors.length === 0,
          apiVersion: API_V1_VERSION,
          version: String(version),
          checkedAt: new Date().toISOString(),
          count: plugins.length,
          plugins: plugins.map((p) => ({ name: p.name, package: p.package, version: p.version, prefix: p.prefix, routes: p.routes.length })),
          handlers: Object.keys(handlers).sort(),
          errors,
        }, errors.length === 0 ? 200 : 503)
      } catch (err) { return json({ ok: false, error: 'health', message: messageText(err) }, 500) }
    },
  }, '@stratum/spiral-home: Stratum API v1 health')
  for (const f of FACADE) {
    add({
      path: `${API_V1_PREFIX}${f.path}`,
      methods: f.methods,
      requestBody: 'buffered',
      async fetch(request) {
        const handler = handlers[f.handler]
        if (typeof handler !== 'function') return json({ ok: false, error: 'not-configured', route: f.path }, 503)
        try { return withVersion(await handler(request)) }
        catch (err) { return json({ ok: false, error: 'facade', route: f.path, message: messageText(err) }, 500) }
      },
    }, `@stratum/spiral-home: Stratum API v1 ${f.path}`)
  }
  // Read-only proxy for plugin manifests with proxy:true: v1 path forwards to the plugin's upstream route with the caller cookie.
  const { plugins: allPlugins } = readApiManifests(root)
  for (const p of allPlugins.filter((x) => x.proxy === true && typeof x.upstream === 'string' && x.upstream !== '')) {
    for (const r of p.routes) {
      const [method, sub] = String(r).trim().split(/\s+/)
      if (method !== 'GET' || !sub || !sub.startsWith('/')) continue
      add({
        path: p.prefix.replace(/\/+$/, '') + sub,
        methods: ['GET'],
        requestBody: 'buffered',
        async fetch(request) {
          try {
            const url = new URL(request.url)
            const target = new URL(p.upstream.replace(/\/+$/, '') + sub + url.search, url.origin)
            const cookie = request.headers.get('cookie')
            const res = await fetch(target, { headers: { accept: 'application/json', ...(cookie ? { cookie } : {}) } })
            const body = await res.text()
            return new Response(body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-stratum-api-version': '1', 'x-stratum-upstream': p.upstream } })
          } catch (err) { return json({ ok: false, error: 'proxy', route: p.name + sub, message: messageText(err) }, 502) }
        },
      }, '@stratum/spiral-home: Stratum API v1 proxy ' + p.name + sub)
    }
  }
  ctx.logger?.info?.(`@stratum/spiral-home: Stratum API v1 — ${routes.length} маршрутов под ${API_V1_PREFIX}`)
  return routes
}
