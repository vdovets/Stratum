/**
 * Клиентская половина виртуальных папок сессий.
 *
 * Папки — это подписи поверх штатного списка: мы Не двигаем сессии между
 * рабочими областями (у открытых сессий это отказ `session-live`) и не трогаем
 * их cwd. Вместо этого в сайдбаре под заголовком рабочей области рисуются
 * складные папки с назначенными сессиями, а штатные строки этих сессий
 * прячутся, чтобы не было дублей.
 *
 * Данные о сессиях/областях приходят от штатных хуков через renderless-мост в
 * слоте `shell.overlay`; реестр папок живёт на хосте (JSON в DSH_HOME).
 */
window.__ModuleLoader__.load({
  id: '@stratum/session-folders',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect } = React

    const API = '/api/stratum-folders'
    const BRIDGE_SLOT = 'shell.overlay'
    const BRIDGE_ID = 'stratum-session-folders-bridge'
    const CSS_ID = 'stratum-session-folders-style'
    const REFRESH_MS = 20_000
    const RENDER_DEBOUNCE_MS = 60

    const state = {
      folders: [],
      assignments: {},
      workspaces: [],
      sessionsById: {},
      archivedIds: new Set(),
      loaded: false,
    }

    const css = `
.ssf-row{box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:32px;padding:5px 8px 5px 22px;border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-primary,#222);font:inherit;line-height:22px;cursor:pointer;user-select:none}
.ssf-row:hover{background-color:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.ssf-session{padding-left:44px;font-size:13px}
.ssf-session .ssf-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.ssf-folder .ssf-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;font-weight:500}
.ssf-chevron{width:12px;flex:none;text-align:center;color:var(--dsw-alias-label-tertiary,#888);font-size:11px}
.ssf-glyph{width:16px;flex:none;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary,#666)}
.ssf-count{flex:none;color:var(--dsw-alias-label-tertiary,#888);font-size:11px;padding-right:2px}
.ssf-actions{flex:none;display:inline-flex;gap:2px;opacity:0}
.ssf-row:hover .ssf-actions,.ssf-row:focus-within .ssf-actions{opacity:1}
.ssf-iconbtn{width:22px;height:22px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#888);cursor:pointer;font-size:12px;line-height:22px}
.ssf-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.08));color:var(--dsw-alias-label-primary,#222)}
.ssf-empty{box-sizing:border-box;padding:4px 8px 6px 44px;font-size:11px;color:var(--dsw-alias-label-tertiary,#888)}
.ssf-add{box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:28px;padding:3px 8px 3px 22px;border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:12px;line-height:20px;cursor:pointer;opacity:1}
.ssf-add:hover{background-color:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.ssf-add-session{box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:26px;padding:2px 8px 2px 22px;border-radius:var(--dsw-radius-md,8px);color:var(--dsw-alias-label-secondary,#666);font:inherit;font-size:12px;line-height:20px;cursor:pointer}
.ssf-add-session:hover{background-color:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#222)}
.ssf-modal-mask{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.28)}
.ssf-modal{width:min(380px,94vw);padding:16px;border-radius:14px;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#222);box-shadow:0 18px 48px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:10px}
.ssf-modal-title{font-size:14px;font-weight:600;line-height:20px}
.ssf-modal-text{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#666)}
.ssf-modal-input{width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2,#ccc);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px}
.ssf-modal-error{font-size:12px;line-height:17px;color:var(--dsw-alias-state-danger,#c33)}
.ssf-modal-buttons{display:flex;justify-content:flex-end;gap:8px}
.ssf-btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#ccc);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.ssf-btn-primary{border-color:var(--dsw-alias-state-business-primary,#3b82f6);background:var(--dsw-alias-state-business-primary,#3b82f6);color:#fff}
.ssf-btn-danger{border-color:var(--dsw-alias-state-danger,#c33);background:var(--dsw-alias-state-danger,#c33);color:#fff}
`

    const folderIconSvg = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 4.2h4l1.2 1.4h7.2v6.6H1.8z"/><path d="M1.8 6.6h12.4"/></svg>'
    const openFolderIconSvg = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M1.8 4.2h4l1.2 1.4h7.2v1.4H4.4L2.2 12.8V4.2z"/><path d="M4.4 7h9.8l-1.5 5.2H1.8z"/></svg>'

    function injectStyles() {
      if (typeof document === 'undefined') return
      if (document.getElementById(CSS_ID) === null) {
        const style = document.createElement('style')
        style.id = CSS_ID
        style.dataset.plugin = '@stratum/session-folders'
        style.textContent = css
        document.head.appendChild(style)
      }
    }

    function collapseKey(folderId) {
      return `stratum-session-folders:collapsed:${folderId}`
    }
    function isCollapsed(folderId) {
      try { return window.localStorage.getItem(collapseKey(folderId)) === '1' } catch { return false }
    }
    function setCollapsed(folderId, collapsed) {
      try {
        if (collapsed) window.localStorage.setItem(collapseKey(folderId), '1')
        else window.localStorage.removeItem(collapseKey(folderId))
      } catch { /* localStorage недоступен — просто не запоминаем */ }
    }

    function sessionTitle(session) {
      if (!session) return 'Без названия'
      return String(session.title || session.displayTitle || session.id || 'Без названия')
    }

    function workspaceTitle(workspaceId) {
      const ws = state.workspaces.find(item => item.workspaceId === workspaceId)
      return ws ? ws.title : 'Рабочая область'
    }

    function workspaceForSession(sessionId) {
      // Владелец сессии — запись рабочего пространства (реестр DSH). cwd не подходит:
      // сессия с cwd=/workspace вне реестра показывается DSH в «Разгруппировано».
      return state.workspaces.find(item => Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId))
    }

    function folderShowsSession(folder, sessionId) {
      if (!folder) return false
      const session = state.sessionsById[sessionId]
      if (!session) return false
      if (session.blank === true) return false
      if (state.archivedIds.has(sessionId)) return false
      const owner = workspaceForSession(sessionId)
      return owner !== undefined && owner.workspaceId === folder.workspaceId
    }

    function sessionsInFolder(folderId) {
      const result = []
      const folder = state.folders.find(item => item.id === folderId)
      for (const [sessionId, assigned] of Object.entries(state.assignments)) {
        if (assigned !== folderId) continue
        if (!folderShowsSession(folder, sessionId)) continue
        result.push({ sessionId, session: state.sessionsById[sessionId] })
      }
      result.sort((a, b) => Number(b.session.updatedAt || 0) - Number(a.session.updatedAt || 0))
      return result
    }

    function applyHostState(payload) {
      if (!payload || payload.ok !== true) return
      if (Array.isArray(payload.folders)) state.folders = payload.folders
      if (payload.assignments && typeof payload.assignments === 'object') state.assignments = payload.assignments
      state.loaded = true
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        if (typeof document === 'undefined') return
        injectStyles()

        let disposed = false
        let renderTimer
        let renderScheduled = false
        let applying = false
        let lastSignature = ''
        let observer
        const openDialogs = new Set()

        function scheduleRender() {
          if (disposed || renderScheduled) return
          renderScheduled = true
          renderTimer = window.setTimeout(() => {
            renderScheduled = false
            if (!disposed) applyDom()
          }, RENDER_DEBOUNCE_MS)
        }

        async function apiAction(body) {
          const response = await fetch(`${API}/action`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          })
          let payload
          try { payload = await response.json() } catch { payload = { ok: false, error: `HTTP ${response.status}` } }
          if (payload?.ok !== true) throw new Error(payload?.error || `HTTP ${response.status}`)
          applyHostState(payload)
          scheduleRender()
          return payload
        }

        async function refreshFromHost() {
          try {
            const response = await fetch(`${API}/state`, { credentials: 'same-origin' })
            const payload = await response.json()
            if (payload?.ok === true) {
              applyHostState(payload)
              scheduleRender()
            }
          } catch { /* сеть/хост недоступны — повторим на следующем тике */ }
        }

        function closeDialog(el) {
          if (el) el.remove()
          openDialogs.delete(el)
        }

        function openModal({ title, text, initial, placeholder, submitLabel, danger, onOk }) {
          const mask = document.createElement('div')
          mask.className = 'ssf-modal-mask'
          mask.dataset.ssfModal = '1'
          const card = document.createElement('div')
          card.className = 'ssf-modal'
          card.addEventListener('click', event => event.stopPropagation())
          const titleEl = document.createElement('div')
          titleEl.className = 'ssf-modal-title'
          titleEl.textContent = title
          card.appendChild(titleEl)
          if (text) {
            const textEl = document.createElement('div')
            textEl.className = 'ssf-modal-text'
            textEl.textContent = text
            card.appendChild(textEl)
          }
          let input
          if (initial !== undefined) {
            input = document.createElement('input')
            input.className = 'ssf-modal-input'
            input.type = 'text'
            input.value = initial
            input.placeholder = placeholder || ''
            input.maxLength = 80
            card.appendChild(input)
          }
          const errorEl = document.createElement('div')
          errorEl.className = 'ssf-modal-error'
          card.appendChild(errorEl)
          const buttons = document.createElement('div')
          buttons.className = 'ssf-modal-buttons'
          const cancel = document.createElement('button')
          cancel.type = 'button'
          cancel.className = 'ssf-btn'
          cancel.textContent = 'Отмена'
          const ok = document.createElement('button')
          ok.type = 'button'
          ok.className = `ssf-btn ${danger ? 'ssf-btn-danger' : 'ssf-btn-primary'}`
          ok.textContent = submitLabel || 'Сохранить'
          buttons.appendChild(cancel)
          buttons.appendChild(ok)
          card.appendChild(buttons)
          mask.appendChild(card)
          let busy = false
          const submit = async () => {
            if (busy) return
            const value = input ? input.value.trim() : undefined
            if (input && value === '') {
              errorEl.textContent = 'Нужно непустое имя'
              input.focus()
              return
            }
            busy = true
            try {
              await onOk(value)
              closeDialog(mask)
            } catch (error) {
              errorEl.textContent = String(error?.message || error)
              busy = false
            }
          }
          cancel.addEventListener('click', () => closeDialog(mask))
          ok.addEventListener('click', () => { void submit() })
          mask.addEventListener('click', () => closeDialog(mask))
          if (input) input.addEventListener('keydown', event => {
            if (event.key === 'Enter') { event.preventDefault(); void submit() }
            if (event.key === 'Escape') { event.preventDefault(); closeDialog(mask) }
          })
          document.body.appendChild(mask)
          openDialogs.add(mask)
          if (input) { input.focus(); input.select() } else ok.focus()
          return mask
        }

        function openCreateFolder(workspaceId, assignSessionId) {
          openModal({
            title: 'Новая папка',
            text: assignSessionId ? 'Папка появится в рабочей области, и сессия сразу ляжет в неё.' : 'Папка группирует сессии в сайдбаре и не меняет их рабочую папку.',
            initial: 'Регламентные сессии',
            placeholder: 'Название папки',
            submitLabel: 'Создать',
            onOk: async (name) => {
              const payload = await apiAction({ action: 'create-folder', workspaceId, name })
              if (assignSessionId) {
                const folder = payload.folder || state.folders.find(item => item.workspaceId === workspaceId && item.name === name)
                if (folder === undefined) throw new Error('папка не найдена после создания')
                await apiAction({ action: 'assign', sessionId: assignSessionId, folderId: folder.id })
              }
            },
          })
        }

        function openRenameFolder(folder) {
          openModal({
            title: 'Переименовать папку',
            initial: folder.name,
            placeholder: 'Название папки',
            submitLabel: 'Сохранить',
            onOk: async (name) => {
              await apiAction({ action: 'rename-folder', folderId: folder.id, name })
            },
          })
        }

        function openDeleteFolder(folder) {
          openModal({
            title: `Удалить папку «${folder.name}»?`,
            text: 'Сессии останутся на месте и вернутся в обычный список. Ничего не удаляется.',
            submitLabel: 'Удалить',
            danger: true,
            onOk: async () => {
              await apiAction({ action: 'delete-folder', folderId: folder.id })
            },
          })
        }

        function assignSession(sessionId, folderId) {
          const body = folderId === undefined
            ? { action: 'unassign', sessionId }
            : { action: 'assign', sessionId, folderId }
          void apiAction(body).catch(error => console.warn('[stratum-folders] assign failed:', String(error)))
        }
        function assignSessionWithRetry(sessionId, folderId, attempt = 0) {
          void apiAction({ action: 'assign', sessionId, folderId }).catch(error => {
            if (attempt < 2) {
              setTimeout(() => assignSessionWithRetry(sessionId, folderId, attempt + 1), 1000)
              return
            }
            console.warn('[stratum-folders] assign new session failed:', String(error))
          })
        }

        const PENDING_KEY = 'stratum-folders-pending-session'
        const PENDING_TTL_MS = 20 * 1000
        function readPending() {
          try { const parsed = JSON.parse(localStorage.getItem(PENDING_KEY) || '[]'); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
        }
        function writePending(list) {
          try { localStorage.setItem(PENDING_KEY, JSON.stringify(list)) } catch { /* хранилище недоступно */ }
        }
        function checkPendingSessions() {
          const pending = readPending()
          if (!pending.length) return
          const ids = Object.keys(state.sessionsById || {})
          const keep = []
          let changed = false
          for (const item of pending) {
            if (!item || !item.folderId || Date.now() - Number(item.at || 0) > PENDING_TTL_MS) { changed = true; continue }
            const seen = new Set(item.seen || [])
            const fresh = ids.find(id => !seen.has(id) && (() => {
              const owner = workspaceForSession(id)
              return owner !== undefined && owner.workspaceId === item.workspaceId
            })())
            if (fresh) {
              changed = true
              void apiAction({ action: 'assign', sessionId: fresh, folderId: item.folderId })
                .catch(error => console.warn('[stratum-folders] assign new session failed:', String(error)))
            } else {
              keep.push(item)
            }
          }
          if (changed) writePending(keep)
        }
        function startSessionInFolder(folder) {
          const uiWorkspace = ctx.get('uiWorkspace')
          if (!uiWorkspace) return
          // Штатный путь: DSH сам создаёт/открывает сессию в нужном workspace и отдаёт точный id
          // в beforeOpen. Pending «по любой новой сессии» больше не нужен и не ловит чужие handoff-сессии.
          if (typeof uiWorkspace.openWorkspace === 'function') {
            try {
              writePending(readPending().filter(item => item && item.workspaceId !== folder.workspaceId))
              Promise.resolve(uiWorkspace.openWorkspace(folder.workspaceId, (sessionId) => {
                if (!sessionId) return
                assignSessionWithRetry(sessionId, folder.id)
              })).catch(error => console.warn('[stratum-folders] openWorkspace failed:', String(error)))
              return
            } catch (error) {
              console.warn('[stratum-folders] openWorkspace failed:', String(error))
            }
          }
          if (typeof uiWorkspace.startSession !== 'function') return
          // Старый DSH без openWorkspace: короткое окно (20 с), а не 30 минут.
          const seen = Object.keys(state.sessionsById || {})
          const pending = readPending()
          pending.push({ folderId: folder.id, workspaceId: folder.workspaceId, seen, at: Date.now() })
          writePending(pending)
          try { uiWorkspace.startSession(folder.workspaceId) } catch (error) {
            console.warn('[stratum-folders] startSession failed:', String(error))
            writePending(pending.slice(0, -1))
            return
          }
          for (let i = 0; i < 20; i += 1) {
            setTimeout(() => checkPendingSessions(), 500 * (i + 1))
          }
        }

        function makeFolderRow(folder) {
          const collapsed = isCollapsed(folder.id)
          const row = document.createElement('div')
          row.className = 'ssf-row ssf-folder'
          row.setAttribute('role', 'treeitem')
          row.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
          row.dataset.ssfFolder = folder.id
          const chevron = document.createElement('span')
          chevron.className = 'ssf-chevron'
          chevron.textContent = collapsed ? '▸' : '▾'
          const glyph = document.createElement('span')
          glyph.className = 'ssf-glyph'
          glyph.innerHTML = collapsed ? folderIconSvg : openFolderIconSvg
          const title = document.createElement('span')
          title.className = 'ssf-title'
          title.textContent = folder.name
          title.title = folder.name
          const count = document.createElement('span')
          count.className = 'ssf-count'
          count.textContent = String(sessionsInFolder(folder.id).length)
          const actions = document.createElement('span')
          actions.className = 'ssf-actions'
          const rename = document.createElement('button')
          rename.type = 'button'
          rename.className = 'ssf-iconbtn'
          rename.textContent = '✎'
          rename.title = 'Переименовать папку'
          rename.setAttribute('aria-label', `Переименовать папку ${folder.name}`)
          rename.addEventListener('click', event => { event.stopPropagation(); openRenameFolder(folder) })
          const remove = document.createElement('button')
          remove.type = 'button'
          remove.className = 'ssf-iconbtn'
          remove.textContent = '×'
          remove.title = 'Удалить папку'
          remove.setAttribute('aria-label', `Удалить папку ${folder.name}`)
          remove.addEventListener('click', event => { event.stopPropagation(); openDeleteFolder(folder) })
          actions.appendChild(rename)
          actions.appendChild(remove)
          row.appendChild(chevron)
          row.appendChild(glyph)
          row.appendChild(title)
          row.appendChild(count)
          row.appendChild(actions)
          row.addEventListener('click', () => {
            setCollapsed(folder.id, !collapsed)
            scheduleRender()
          })
          const nodes = [row]
          if (!collapsed) {
            const addSession = document.createElement('div')
            addSession.className = 'ssf-add-session'
            addSession.setAttribute('role', 'button')
            addSession.tabIndex = 0
            addSession.textContent = '＋ Сессия'
            addSession.title = 'Новая сессия в этой папке'
            const startIt = event => {
              if (event) event.stopPropagation()
              void startSessionInFolder(folder)
            }
            addSession.addEventListener('click', startIt)
            addSession.addEventListener('keydown', event => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); startIt(event) }
            })
            nodes.push(addSession)
            const sessions = sessionsInFolder(folder.id)
            if (sessions.length === 0) {
              const empty = document.createElement('div')
              empty.className = 'ssf-empty'
              empty.textContent = 'пусто — положите сюда сессию через меню «…» → «В папку»'
              nodes.push(empty)
            } else {
              for (const { sessionId, session } of sessions) {
                const item = document.createElement('div')
                item.className = 'ssf-row ssf-session'
                item.setAttribute('role', 'treeitem')
                item.dataset.ssfSession = sessionId
                const titleSpan = document.createElement('span')
                titleSpan.className = 'ssf-title'
                titleSpan.textContent = `${session.running === true ? '● ' : ''}${sessionTitle(session)}`
                titleSpan.title = sessionTitle(session)
                item.appendChild(titleSpan)
                item.tabIndex = 0
                const openIt = () => {
                  const uiWorkspace = ctx.get('uiWorkspace')
                  if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
                    try { uiWorkspace.openSession(sessionId); return } catch { /* fallback ниже */ }
                  }
                  const native = document.querySelector(`[data-row-key="session:${CSS.escape(sessionId)}"]`)
                  if (native) native.click()
                }
                item.addEventListener('click', openIt)
                item.addEventListener('keydown', event => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openIt() }
                })
                item.addEventListener('contextmenu', event => {
                  const menus = ctx.get('contextMenus')
                  if (!menus || typeof menus.open !== 'function') return
                  event.preventDefault()
                  try {
                    menus.open({ kind: 'session', value: { sessionId, displayTitle: sessionTitle(session) } }, { x: event.clientX, y: event.clientY })
                  } catch (error) { console.warn('[stratum-folders] open menu failed:', String(error)) }
                })
                nodes.push(item)
              }
            }
          }
          return nodes
        }

        function applyDom() {
          if (disposed || typeof document === 'undefined') return
          const listArea = document.querySelector('[data-sidebar-list-area]')
          if (!listArea) return
          const headers = Array.from(listArea.querySelectorAll('[data-row-key^="workspace:"]'))
          const signature = JSON.stringify({
            folders: state.folders,
            collapsed: state.folders.map(folder => isCollapsed(folder.id)),
            assignments: state.assignments,
            headers: headers.map(header => [header.getAttribute('data-row-key'), header.getAttribute('aria-expanded')]),
            sessions: Object.keys(state.assignments).map(sessionId => {
              const session = state.sessionsById[sessionId]
              const ws = workspaceForSession(sessionId)
              return [sessionId, session ? [session.title, session.displayTitle, session.updatedAt, session.running, state.archivedIds.has(sessionId), ws ? ws.workspaceId : ''] : null]
            }),
          })
          const folderIds = new Set(state.folders.map(folder => folder.id))
          let intact = Array.from(listArea.querySelectorAll('[data-ssf-wrapper]')).length
            === headers.filter(header => String(header.getAttribute('data-row-key') || '').slice('workspace:'.length) !== '').length
          if (intact) {
            for (const header of headers) {
              const key = String(header.getAttribute('data-row-key') || '').slice('workspace:'.length)
              if (key !== '' && header.nextElementSibling?.dataset?.ssfWrapper !== key) { intact = false; break }
            }
          }
          if (intact) {
            for (const [sessionId, folderId] of Object.entries(state.assignments)) {
              const folder = state.folders.find(item => item.id === folderId)
              if (folder === undefined) continue
              const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(sessionId) : sessionId.replace(/"/g, '\\"')
              const native = listArea.querySelector(`[data-row-key="session:${escaped}"]`)
              if (native) {
                const hidden = native.hasAttribute('data-ssf-hidden')
                if (folderShowsSession(folder, sessionId) !== hidden) { intact = false; break }
              }
            }
          }
          if (intact && signature === lastSignature) return
          lastSignature = signature
          applying = true
          try {
            for (const node of Array.from(document.querySelectorAll('[data-ssf-wrapper]'))) node.remove()
            for (const row of Array.from(document.querySelectorAll('[data-ssf-hidden]'))) {
              row.style.display = ''
              delete row.dataset.ssfHidden
            }
            const foldersByWorkspace = new Map()
            for (const folder of state.folders) {
              if (!foldersByWorkspace.has(folder.workspaceId)) foldersByWorkspace.set(folder.workspaceId, [])
              foldersByWorkspace.get(folder.workspaceId).push(folder)
            }
            for (const header of headers) {
              const key = String(header.getAttribute('data-row-key') || '').slice('workspace:'.length)
              if (key === '') continue
              const folders = foldersByWorkspace.get(key) || []
              const wrapper = document.createElement('div')
              wrapper.dataset.ssfWrapper = key
              wrapper.style.display = header.getAttribute('aria-expanded') === 'false' ? 'none' : 'contents'
              folders.sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
              for (const folder of folders) {
                for (const node of makeFolderRow(folder)) wrapper.appendChild(node)
              }
              const add = document.createElement('div')
              add.className = 'ssf-add'
              add.setAttribute('role', 'button')
              add.tabIndex = 0
              add.textContent = '＋ Папка'
              add.title = 'Создать папку в этой рабочей области'
              const startCreate = event => {
                event.stopPropagation()
                openCreateFolder(key)
              }
              add.addEventListener('click', startCreate)
              add.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); startCreate(event) }
              })
              wrapper.appendChild(add)
              header.insertAdjacentElement('afterend', wrapper)
            }
            // Прячем штатные строки сессий, лежащих в существующих папках.
            for (const [sessionId, folderId] of Object.entries(state.assignments)) {
              const folder = state.folders.find(item => item.id === folderId)
              if (folder === undefined) continue
              // Скрываем штатную строку только если сессия реально показана в папке;
              // архивные/пустые/вне реестра остаются видны штатным списком.
              if (!folderShowsSession(folder, sessionId)) continue
              const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(sessionId) : sessionId.replace(/"/g, '\\"')
              const native = listArea.querySelector(`[data-row-key="session:${escaped}"]`)
              if (native) {
                native.style.display = 'none'
                native.dataset.ssfHidden = '1'
              }
            }
          } finally {
            applying = false
          }
        }

        // Мост к штатным данным: сессии, рабочие области, архив.
        function Bridge(props) {
          const sessionsSnapshot = typeof props.useSessions === 'function' ? props.useSessions(value => value) : undefined
          const workspacesSnapshot = typeof props.useWorkspaces === 'function' ? props.useWorkspaces(value => value) : undefined
          useEffect(() => {
            if (sessionsSnapshot && sessionsSnapshot.byId) {
              state.sessionsById = sessionsSnapshot.byId
            }
            if (workspacesSnapshot) {
              if (Array.isArray(workspacesSnapshot.items)) state.workspaces = workspacesSnapshot.items
              state.archivedIds = new Set(Array.isArray(workspacesSnapshot.archivedSessionIds) ? workspacesSnapshot.archivedSessionIds : [])
            }
            scheduleRender()
          }, [sessionsSnapshot, workspacesSnapshot])
          return null
        }

        ctx.slots.inject(BRIDGE_SLOT, () => ctx.slots.register(
          { name: BRIDGE_SLOT, id: BRIDGE_ID },
          Bridge,
        ))

        // Контекстное меню: «…» → «В папку» с подменю папок и созданием новой.
        function sessionIdFromTarget(target) {
          if (typeof target === 'string') return target || undefined
          if (!target || typeof target !== 'object') return undefined
          for (const candidate of [target.sessionId, target.id, target.value?.sessionId, target.node?.id, target.row?.id]) {
            if (typeof candidate === 'string' && candidate !== '') return candidate
          }
          return undefined
        }

        function makeContribution() {
          return {
            id: 'stratum-session-folders.move',
            target: 'session',
            order: 640,
            observe: () => [],
            resolve: (target) => {
              const sessionId = sessionIdFromTarget(target)
              if (sessionId === undefined) return []
              const workspace = workspaceForSession(sessionId)
              const workspaceId = workspace?.workspaceId
              if (workspaceId === undefined) return []
              const folders = state.folders.filter(folder => folder.workspaceId === workspaceId)
              const current = state.assignments[sessionId]
              const children = folders.map(folder => ({
                id: folder.id,
                label: folder.name,
                disabled: current === folder.id,
                run: () => { assignSession(sessionId, folder.id) },
              }))
              if (current && folders.some(folder => folder.id === current)) {
                children.push({
                  id: '__unassign',
                  label: 'Без папки',
                  run: () => { assignSession(sessionId, undefined) },
                })
              }
              if (workspaceId !== undefined) {
                children.push({
                  id: '__create',
                  label: 'Новая папка…',
                  run: () => { openCreateFolder(workspaceId, sessionId) },
                })
              }
              if (children.length === 0) return []
              return [{
                id: 'folders',
                label: 'В папку',
                children,
                run: () => {},
              }]
            },
          }
        }

        ctx.effect(() => {
          let offContribution
          let timer
          let tries = 0
          let stopped = false
          const mount = (cm) => {
            try {
              offContribution = cm.register(makeContribution(), 'stratum-session-folders: session menu')
            } catch (error) {
              console.warn('[stratum-folders] context menu registration failed:', String(error))
            }
          }
          const read = () => {
            try { return ctx.get('contextMenus') } catch { return undefined }
          }
          const first = read()
          if (first && typeof first.register === 'function') {
            mount(first)
          } else {
            timer = window.setInterval(() => {
              if (stopped) return
              const cm = read()
              if (cm && typeof cm.register === 'function') {
                window.clearInterval(timer)
                mount(cm)
              } else if (++tries > 80) {
                window.clearInterval(timer)
              }
            }, 300)
          }
          return () => {
            stopped = true
            if (timer !== undefined) window.clearInterval(timer)
            try { offContribution?.() } catch { /* dispose 尽力 */ }
          }
        }, 'stratum-session-folders: context menu')

        // Наблюдаем за перерисовками штатного сайдбара.
        observer = new MutationObserver(mutations => {
          if (applying || disposed) return
          let relevant = false
          for (const mutation of mutations) {
            const el = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement
            if (el && el.closest && el.closest('[data-ssf-wrapper],[data-ssf-modal]')) continue
            if (mutation.type === 'childList') {
              const nodes = [...mutation.addedNodes, ...mutation.removedNodes]
              if (nodes.length > 0 && nodes.every(node => node.nodeType === 1 && (node.matches?.('[data-ssf-wrapper]') || node.closest?.('[data-ssf-wrapper]')))) continue
            }
            relevant = true
            break
          }
          if (relevant) scheduleRender()
        })
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['aria-expanded'],
        })

        const refreshTimer = window.setInterval(refreshFromHost, REFRESH_MS)
        const pendingTimer = window.setInterval(checkPendingSessions, 1000)
        const fallbackTimer = window.setInterval(() => {
          if (!disposed) applyDom()
        }, 1500)

        void refreshFromHost()
        scheduleRender()

        ctx.effect(() => () => {
          disposed = true
          window.clearTimeout(renderTimer)
          window.clearInterval(refreshTimer)
          window.clearInterval(pendingTimer)
          window.clearInterval(fallbackTimer)
          try { observer?.disconnect() } catch { /* уже отключён */ }
          for (const node of Array.from(document.querySelectorAll('[data-ssf-wrapper]'))) node.remove()
          for (const row of Array.from(document.querySelectorAll('[data-ssf-hidden]'))) {
            row.style.display = ''
            delete row.dataset.ssfHidden
          }
          for (const dialog of Array.from(openDialogs)) closeDialog(dialog)
        }, 'stratum-session-folders: cleanup')
      },
    }
  },
})
