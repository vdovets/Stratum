/**
 * @file sw.js
 * @role Service worker of the «Стратум» PWA: turns a Web Push message into a
 *   system notification and opens the exact session on tap. Nothing else — the
 *   app must keep loading exactly as DSH ships it.
 * @exports —
 * @uses Push API, Notification API, Clients API
 * @invariants
 * - No `fetch` handler and no cache: this worker never intercepts app requests,
 *   so a stale cache can never decide what the owner sees.
 * - A malformed payload still produces a notification; silence looks like a bug.
 * - Tapping a notification or its «Открыть сессию» action opens `/?session=<id>`,
 *   the deep link the installed `dsh-deeplink` plugin resolves; without an id it
 *   opens the app root. iOS does not render Web Push actions — tap still works.
 * - Actions only open the app; they never mutate a turn without the user seeing it.
 */

/* eslint-env serviceworker */

const FALLBACK = { title: 'Стратум', body: 'Новое событие в агенте' }
const ICON = '/icon-192.png'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

/**
 * @param {PushEvent} event
 */
self.addEventListener('push', (event) => {
  let payload = FALLBACK
  try {
    const parsed = event.data ? event.data.json() : null
    if (parsed && typeof parsed === 'object') payload = { ...FALLBACK, ...parsed }
  } catch {
    // Тело пришло не JSON (или его нет): показываем общее уведомление.
  }
  const actions = Array.isArray(payload.actions)
    ? payload.actions
      .filter((a) => a && typeof a.action === 'string' && typeof a.title === 'string' && a.action !== '')
      .slice(0, 2)
      .map((a) => ({ action: a.action, title: a.title.slice(0, 30) }))
    : []
  const options = {
    body: String(payload.body ?? FALLBACK.body),
    icon: payload.icon ?? ICON,
    badge: ICON,
    tag: typeof payload.tag === 'string' ? payload.tag : undefined,
    renotify: typeof payload.tag === 'string',
    actions,
    data: { sessionId: payload.sessionId ?? null, url: payload.url ?? null },
  }
  event.waitUntil(self.registration.showNotification(String(payload.title ?? FALLBACK.title), options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  // Кнопка «Открыть сессию» и тап по уведомлению ведут в одну точку (?session=).
  const data = event.notification.data ?? {}
  const target = data.url ?? (typeof data.sessionId === 'string' && data.sessionId !== ''
    ? `/?session=${encodeURIComponent(data.sessionId)}`
    : '/')
  const url = new URL(target, self.registration.scope).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus()
        if (typeof client.navigate === 'function') await client.navigate(url)
        return
      }
    }
    await self.clients.openWindow(url)
  })())
})
