/**
 * Host half of @stratum/spiral-notes: transcribe an explicit voice recording
 * through the local STT service. Notes themselves stay in the browser store;
 * this route never reads or writes them and sends audio only to STT_URL.
 */
export const name = 'stratum-spiral-notes'
export const inject = ['connection']

const ROUTE = '/api/stratum-notes/transcribe'
const MAX_BYTES = 25 * 1024 * 1024

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  if (typeof ctx.connection?.fetch?.register !== 'function') {
    ctx.logger?.warn?.('@stratum/spiral-notes: в этой сборке DSH нет ctx.connection.fetch — голос не распознаётся')
    return
  }
  const sttUrl = String(config.sttUrl || process.env.STT_URL || 'http://stt:9000').replace(/\/+$/, '')
  const route = {
    path: ROUTE,
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      try {
        const declared = Number(request.headers?.get?.('content-length') || 0)
        if (declared > MAX_BYTES) return json({ ok: false, error: 'аудио больше 25 МБ' }, 413)
        const bytes = await request.arrayBuffer()
        if (!bytes || bytes.byteLength === 0) return json({ ok: false, error: 'пустое аудио' }, 400)
        if (bytes.byteLength > MAX_BYTES) return json({ ok: false, error: 'аудио больше 25 МБ' }, 413)
        const contentType = request.headers?.get?.('content-type') || 'application/octet-stream'
        const res = await fetch(`${sttUrl}/asr?language=ru&output=json`, {
          method: 'POST',
          headers: { 'content-type': contentType, accept: 'application/json' },
          body: bytes,
          signal: AbortSignal.timeout(120000),
        })
        if (!res.ok) return json({ ok: false, error: `STT недоступен: HTTP ${res.status}` }, 502)
        const data = await res.json().catch(() => ({}))
        const raw = data?.text ?? (Array.isArray(data?.segments) ? data.segments.map((s) => s?.text || '').join(' ') : '')
        const text = String(raw).replace(/\s+/g, ' ').trim()
        if (!text) return json({ ok: false, error: 'STT не распознал речь' }, 422)
        return json({ ok: true, text: text.slice(0, 8000) })
      } catch (error) {
        return json({ ok: false, error: `STT недоступен: ${String(error?.message || error)}` }, 502)
      }
    },
  }
  ctx.effect?.(() => ctx.connection.fetch.register(route), '@stratum/spiral-notes: голос→текст')
  ctx.logger?.info?.(`@stratum/spiral-notes: маршрут ${ROUTE} → ${sttUrl}/asr`)
}
