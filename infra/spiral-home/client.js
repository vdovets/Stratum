/**
 * Client half of Spiral UI: the sidebar entry and the live project panel.
 * It reads same-origin snapshots and, только по кнопкам «Саморазвитие»/«Обновления»,
 * пишет через POST /selfdev/set и /updates/set (границы — var/spiral/); внешние API
 * не вызывает. Refresh is a timer or the explicit button.
 */
window.__ModuleLoader__.load({
  id: '@stratum/spiral-home',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const PANEL_ID = 'spiral'
    const ORDER = -10
    const PORTAL = 'https://core.offlinenet.io'
    const API = '/api/stratum-spiral-home/state'
    const FINANCE_API = '/api/stratum-spiral-home/finance'
    const FINANCE_REFRESH_API = '/api/stratum-spiral-home/finance/refresh'
    const DISPATCHER_API = '/api/stratum-spiral-home/dispatcher'
    const EDITORIAL_API = '/api/stratum-spiral-home/editorial'
    const AUDIT_API = '/api/stratum-spiral-home/audit'
    const GENUI_API = '/api/dsh-genui/prompt'
    const GENUI_AUDIT_API = '/api/stratum-spiral-home/genui/audit'
    const GENUI_SESSION_API = '/api/stratum-genui-session/state'
    const GENUI_SESSION_SET_API = '/api/stratum-genui-session/set'
    const GATE_API = '/api/stratum-spiral-home/gate'
    const DIET_API = '/api/stratum-spiral-home/diet/state'
    const GUARDS_API = '/api/stratum-spiral-home/guards/facts'
    const NOAI_API = '/api/stratum-spiral-home/noai'
    const MCP_SERVERS_API = '/api/stratum-spiral-home/mcp-servers'
    const MCP_TOGGLE_API = '/api/stratum-spiral-home/mcp/toggle'
    const SESSIONS_API = '/api/session/list'
    const I18N_API = '/api/stratum-spiral-home/i18n'
    const APPROVALS_DECIDE_API = '/api/stratum-spiral-home/approvals/decide'
    const REFRESH_MS = 60_000
    const TABS = [
      { id: 'overview', title: 'Обзор' },
      { id: 'claims', title: 'Заявки' },
      { id: 'notes', title: 'Заметки' },
      { id: 'events', title: 'События' },
      { id: 'rules', title: 'Правила' },
      { id: 'skills', title: 'Скилы' },
      { id: 'tasks', title: 'Задачи' },
      { id: 'portal', title: 'Портал' },
      { id: 'selfdev', title: 'Саморазвитие' },
      { id: 'scheme', title: 'Блок-схема' },
      { id: 'scripts', title: 'Скрипты' },
      { id: 'memory', title: 'Память' },
      { id: 'plugins', title: 'Плагины' },
      { id: 'finance', title: 'Финансы' },
      { id: 'audit', title: 'Аудит' },
      { id: 'economy', title: 'Экономия' },
      { id: 'checks', title: 'Проверки' },
      { id: 'updates', title: 'Обновления' },
      { id: 'history', title: 'Журнал изменений' },
      { id: 'handoff', title: 'Переход' },
      { id: 'tweaks', title: 'Твики' },
      { id: 'editorial', title: 'Редакция' },
    ]
    const TAB_IDS = new Set(TABS.map((item) => item.id))
    function tabFromLocation() {
      try {
        const value = new URLSearchParams(window.location.search).get('tab')
        return value && TAB_IDS.has(value) ? value : 'overview'
      } catch { return 'overview' }
    }
    function writeTabToLocation(tab) {
      try {
        const url = new URL(window.location.href)
        if (tab === 'overview') url.searchParams.delete('tab')
        else url.searchParams.set('tab', tab)
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', url.pathname + url.search + url.hash)
        }
      } catch { /* URL может быть недоступен в тесте/встраивании */ }
    }
    const SELFDEV_STAGES = [
      { id: 'select', title: 'Отбор', why: 'Сначала отбираем мысль: откуда она, зачем нам и какая от неё польза.', gain: 'Идея попадает в работу только с понятной причиной и источником-первоисточником.' },
      { id: 'test', title: 'Испытание', why: 'Проверяем на деле с замером до и после: первый источник правды — результат.', gain: 'Видно, что приём реально работает у нас, а не только описан в статье.' },
      { id: 'deploy', title: 'Внедрение', why: 'Переносим проверенное в боевой контур скриптом, с откатом и записью в доки.', gain: 'Приём становится частью системы и переходит на боевую вкладку.' },
    ]
    const actions = { startSession: null, listPresets: null, startSessionPrompt: null, openSession: null }
    const SECTIONS = [
      {
        id: 'program',
        path: '/program.html',
        title: 'Программа',
        text: 'Этапы E0–E5, контуры K1–K7, решения владельца и долги.',
      },
      {
        id: 'coordination',
        path: '/coordination.html',
        title: 'Координация',
        text: 'Заявки на пути, заметки сессий, preflight и гейты.',
      },
      {
        id: 'spiral',
        path: '/spiral.html',
        title: 'Спираль',
        text: 'Шина событий, модули, норма и находки стражей.',
      },
      {
        id: 'journal',
        path: '/journal.html',
        title: 'Журнал',
        text: 'Ночной выпуск, история и следы работы.',
      },
      {
        id: 'tools',
        path: '/tools.html',
        title: 'Инструменты',
        text: 'Что агент может позвать, зачем и сколько это стоит.',
      },
      {
        id: 'sessions',
        path: '/sessions.html',
        title: 'Сессии',
        text: 'Активные сессии, правила и карта живых заявок.',
      },
    ]

    const S = {
      page: {
        boxSizing: 'border-box',
        minHeight: '100%',
        height: '100%',
        overflow: 'auto',
        padding: '24px 28px 40px',
        background: 'var(--dsw-alias-bg-primary, #fff)',
        color: 'var(--dsw-alias-label-primary, #111)',
        font: '14px/1.5 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      },
      head: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '16px',
        flexWrap: 'wrap',
      },
      title: { margin: '0 0 4px', fontSize: '24px', lineHeight: '30px', fontWeight: 650 },
      subtitle: { margin: 0, color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '13px' },
      actions: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
      quickMenu: { float: 'left', width: '136px', margin: '14px 16px 0 0', display: 'flex', flexDirection: 'column', gap: '4px', padding: '8px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', borderRadius: '8px' },
      quickMenuTitle: { fontSize: '12px', marginBottom: '4px', color: 'var(--dsw-alias-label-tertiary, #666)' },
      button: {
        display: 'inline-flex',
        alignItems: 'center',
        minHeight: '32px',
        padding: '5px 12px',
        borderRadius: 'var(--dsw-radius-sm, 6px)',
        border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
      },
      linkButton: {
        display: 'inline-flex',
        alignItems: 'center',
        minHeight: '32px',
        padding: '5px 12px',
        borderRadius: 'var(--dsw-radius-sm, 6px)',
        border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)',
        color: 'inherit',
        textDecoration: 'none',
      },
      lead: {
        maxWidth: '860px',
        margin: '14px 0 0',
        color: 'var(--dsw-alias-label-secondary, #444)',
        fontSize: '13.5px',
      },
      status: {
        margin: '8px 0 0',
        color: 'var(--dsw-alias-label-tertiary, #666)',
        fontSize: '12px',
      },
      error: { color: 'var(--dsw-alias-label-danger, #b00020)', fontSize: '12.5px', marginTop: '8px' },
      tabs: { display: 'flex', gap: '4px', marginTop: '16px', borderBottom: '1px solid var(--dsw-alias-border-l1, #dcdcdc)', flexWrap: 'wrap' },
      tab: { border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-tertiary, #666)', padding: '8px 12px', cursor: 'pointer', borderBottom: '2px solid transparent', font: 'inherit', fontSize: '13px' },
      tabActive: { color: 'var(--dsw-alias-label-primary, #111)', borderBottomColor: 'var(--dsw-alias-label-primary, #111)', fontWeight: 600 },
      map: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' },
      mapRow: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
      mapNode: { padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', minWidth: '150px' },
      mapNodeActive: { borderColor: 'var(--dsw-alias-label-primary, #111)', fontWeight: 600 },
      mapArrow: { color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '18px' },
      mapMeta: { color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '12px' },
      section: { marginTop: '22px' },
      sectionHead: { display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' },
      h2: { margin: '0 0 8px', fontSize: '17px', fontWeight: 600 },
      h3: { margin: '0 0 6px', fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-secondary, #444)' },
      meta: { color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '12px' },
      list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' },
      row: {
        display: 'grid',
        gap: '4px',
        padding: '8px 10px',
        borderRadius: 'var(--dsw-radius-md, 8px)',
        border: '1px solid var(--dsw-alias-border-l1, #dcdcdc)',
        background: 'var(--dsw-alias-bg-secondary, transparent)',
      },
      rowTop: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' },
      itemTitle: { fontSize: '13px' },
      code: {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '11.5px',
        color: 'var(--dsw-alias-label-secondary, #444)',
      },
      badge: {
        display: 'inline-block',
        padding: '1px 6px',
        borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)',
        color: 'var(--dsw-alias-label-tertiary, #666)',
        fontSize: '11px',
        whiteSpace: 'nowrap',
      },
      paths: { wordBreak: 'break-word', color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '12px' },
      noteText: { whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '13px' },
      cols: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' },
      empty: { color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '12.5px', margin: '2px 0' },
      grid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
        gap: '12px',
        marginTop: '10px',
      },
      card: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        minHeight: '110px',
        padding: '16px',
        borderRadius: 'var(--dsw-radius-md, 10px)',
        border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)',
        background: 'var(--dsw-alias-bg-secondary, transparent)',
        color: 'inherit',
        textDecoration: 'none',
      },
      cardTitle: { fontSize: '15px', fontWeight: 600 },
      cardText: { color: 'var(--dsw-alias-label-tertiary, #666)', fontSize: '12.5px', flex: 1 },
      cardLink: { color: 'var(--dsw-alias-label-secondary, #444)', fontSize: '12px' },
      search: {
        width: '100%',
        maxWidth: '460px',
        boxSizing: 'border-box',
        padding: '8px 10px',
        marginTop: '10px',
        borderRadius: 'var(--dsw-radius-sm, 6px)',
        border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
      },
      buttons: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' },
      iconRow: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', margin: '10px 0 0' },
      iconBtn: { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 8px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', background: 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit', fontSize: '12px' },
      iconBtnActive: { borderColor: 'var(--dsw-alias-label-primary, #111)', fontWeight: 600 },
      field: { display: 'grid', gap: '3px', marginTop: '8px' },
      label: { fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--dsw-alias-label-tertiary, #666)' },
      input: { width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', background: 'transparent', color: 'inherit', font: 'inherit' },
      textarea: { width: '100%', minHeight: '58px', boxSizing: 'border-box', padding: '7px 9px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', background: 'transparent', color: 'inherit', font: 'inherit' },
      tree: { marginTop: '10px', display: 'grid', gap: '10px' },
      treeCard: { padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', background: 'var(--dsw-alias-bg-secondary, transparent)' },
      treeChildren: { margin: '8px 0 0', paddingLeft: '14px', borderLeft: '1px solid var(--dsw-alias-border-l1, #dcdcdc)', display: 'grid', gap: '4px' },
      kpi: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '10px' },
      kpiCard: { padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)' },
      kpiValue: { fontSize: '20px', fontWeight: 650, lineHeight: '26px' },
      gateBox: { padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l1, #dcdcdc)', marginTop: '8px' },
      okTag: { color: 'inherit', fontWeight: 600 },
      warnTag: { color: 'var(--dsw-alias-label-danger, #b00020)', fontWeight: 600 },
      box: { padding: '9px 11px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l1, #cfcfd6)', minWidth: 0 },
      boxRoot: { padding: '14px', borderRadius: '10px', border: '2px solid var(--dsw-alias-label-primary, #333)' },
      boxChildren: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginTop: '8px' },
      boxRow: { display: 'grid', gap: '6px', marginTop: '8px' },
      connector: { color: 'var(--dsw-alias-label-tertiary, #888)', fontSize: '16px', lineHeight: 1, textAlign: 'center' },
      flowList: { listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: '4px' },
      savings: { fontSize: '22px', fontWeight: 650, lineHeight: '28px' },
      foot: {
        marginTop: '24px',
        paddingTop: '14px',
        borderTop: '1px solid var(--dsw-alias-border-l1, #e2e2e2)',
        color: 'var(--dsw-alias-label-tertiary, #666)',
        fontSize: '12px',
      },
    }

    function SpiralIcon({ size = 20 } = {}) {
      const edge = Number(size) > 0 ? Number(size) : 20
      return h('svg', {
        width: edge, height: edge, viewBox: '0 0 512 512', 'aria-hidden': true,
        style: { flex: 'none', borderRadius: '28%' },
      }, [
        h('rect', { key: 'sky', width: 512, height: 512, rx: 112, fill: '#0d1631' }),
        h('circle', { key: 'planet', cx: 256, cy: 268, r: 152, fill: '#9fb4e0' }),
        h('ellipse', { key: 'shine', cx: 212, cy: 206, rx: 78, ry: 34, fill: '#ffffff', opacity: 0.18, transform: 'rotate(-18 212 206)' }),
        h('ellipse', { key: 'ring', cx: 256, cy: 268, rx: 206, ry: 62, fill: 'none', stroke: '#cfe0ff', strokeOpacity: 0.88, strokeWidth: 16, transform: 'rotate(-16 256 268)' }),
      ])
    }

    function formatTime(iso) {
      if (!iso) return '—'
      try {
        return new Intl.DateTimeFormat('ru-RU', {
          day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
        }).format(new Date(iso))
      } catch {
        return String(iso)
      }
    }

    function statusText(status) {
      return {
        done: 'готово', doing: 'в работе', todo: 'в плане', blocked: 'блок', waived: 'снято',
      }[status] || status || '—'
    }

    function planRow(row) {
      return h('li', { key: row.id, style: S.row },
        h('div', { style: S.rowTop },
          h('span', { style: S.itemTitle }, h('code', { style: S.code }, row.id), ' ', row.title || ''),
          h('span', { style: S.badge }, statusText(row.status)),
        ),
      )
    }

    function Section({ title, meta, children }) {
      return h('section', { style: S.section },
        h('div', { style: S.sectionHead },
          h('h2', { style: S.h2 }, title),
          meta ? h('span', { style: S.meta }, meta) : null,
        ),
        children,
      )
    }

    function LiveMap({ snapshot }) {
      const plan = snapshot && snapshot.plan
      const stages = (plan && plan.stages) || []
      const current = plan && plan.current
      const next = plan && plan.next
      return h('section', { style: S.section, 'data-spiral-map': true },
        h('h2', { style: S.h2 }, 'Живая блок-схема'),
        h('p', { style: S.meta }, `Сейчас: ${current || '—'} · Далее: ${next || '—'} · Снимок ${formatTime(snapshot && snapshot.generatedAt)}`),
        h('div', { style: S.map }, stages.map((stage, index) => h('div', { style: S.mapRow, key: stage.id },
          h('div', { style: { ...S.mapNode, ...(stage.id === current ? S.mapNodeActive : {}) } },
            h('div', {}, h('code', { style: S.code }, stage.id), ' ', stage.title || ''),
            h('div', { style: S.mapMeta }, `${statusText(stage.status)} · пунктов ${(stage.items || []).length}`),
          ),
          index < stages.length - 1 ? h('span', { style: S.mapArrow, 'aria-hidden': true }, '→') : null,
        ))),
        h('p', { style: S.meta }, `Реальные счётчики снимка: заявок ${(snapshot && snapshot.claims || []).length}, заметок ${(snapshot && snapshot.notes || []).length}, событий ${(snapshot && snapshot.events || []).length}.`),
      )
    }

    function pluginMark(value) {
      return { pass: '✓', findings: '⚠', fail: '✗', pending: '—' }[value] || '—'
    }

    function SimpleListTab({ title, kind, rows, empty, loading, error, loaded, onReload, render }) {
      if (!loaded) {
        return h('section', { style: S.section, ['data-spiral-' + kind]: true },
          h('h2', { style: S.h2 }, title),
          error ? h(RetryError, { error, retryId: kind, onRetry: onReload, disabled: loading }) : h('p', { style: S.empty }, 'Загрузка…'),
        )
      }
      const list = topRows(rows)
      return h('section', { style: S.section, ['data-spiral-' + kind]: true },
        h('h2', { style: S.h2 }, title),
        h('p', { style: S.meta }, list.length ? ('Всего: ' + list.length + ' · вкладка внутри Spiral UI, без отдельной кнопки в меню') : empty),
        error ? h(RetryError, { error, retryId: kind, onRetry: onReload, disabled: loading }) : null,
        list.map(render),
      )
    }
    function topRows(rows) { return Array.isArray(rows) ? rows : [] }

    function RulesTab(props) {
      return h(SimpleListTab, {
        ...props, title: 'Правила', kind: 'rules', rows: props.rules, empty: 'Реестр правил пуст.',
        render: (r) => h('div', { key: r.id, style: { ...S.row, flexDirection: 'column', alignItems: 'stretch' } },
          h('div', null, h('b', null, r.id), r.kind ? h('span', { style: S.meta }, ' · ' + r.kind) : null),
          h('div', null, r.rule),
          h('div', { style: S.meta }, [r.doc ? ('где: ' + r.doc) : '', r.check ? ('проверка: ' + r.check) : ''].filter(Boolean).join(' · ')),
        ),
      })
    }
    function SkillsTab(props) {
      return h(SimpleListTab, {
        ...props, title: 'Скилы', kind: 'skills', rows: props.skills, empty: 'Скилов нет.',
        render: (sk) => h('div', { key: sk.dir || sk.name, style: { ...S.row, flexDirection: 'column', alignItems: 'stretch' } },
          h('div', null, h('b', null, '/' + sk.name)),
          sk.description ? h('div', null, sk.description) : null,
          sk.whenToUse ? h('div', { style: S.meta }, 'Когда: ' + sk.whenToUse) : null,
          sk.path ? h('div', { style: S.meta }, sk.path) : null,
        ),
      })
    }
    function ReglamentPanel() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [confirm, setConfirm] = useState('')
      const [message, setMessage] = useState('')
      async function load() {
        try { setData(await getJson('/api/stratum-spiral-home/reglament')); setError('') } catch (err) { setError(err.message) }
      }
      useEffect(() => { load() }, [])
      async function createPr(p) {
        if (confirm !== p.taskId) { setConfirm(p.taskId); setMessage('Нажмите ещё раз для подтверждения: будет создана ветка и draft-PR с юнитом; дубли таймеров запрещены.'); return }
        setBusy(p.taskId); setMessage('')
        try {
          const j = await postJson('/api/stratum-spiral-home/reglament/propose', { taskId: p.taskId, confirm: true })
          setMessage(j.pr && j.pr.url ? 'Draft-PR создан: ' + j.pr.url : (j.warning || 'Draft-PR создан'))
          setConfirm('')
          await load()
        } catch (err) { setError(err.message); setConfirm('') } finally { setBusy('') }
      }
      return h('section', { style: S.section, 'data-spiral-reglament': true },
        h('h3', { style: S.h3 }, 'Регламент → скрипты'),
        h('p', { style: S.meta }, 'Читает docs/tasks/registry.json, активные DSH-расписания (schedule_list) и журнал запусков; механическая задача — один node scripts/... без суждения. Только чтение, 0 токенов ИИ.'),
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        data ? h('div', null,
          h('p', { style: S.status }, 'Задач: ' + data.counts.tasks + ' · host-таймеров: ' + data.counts.host + ' · DSH-расписаний активно: ' + data.counts.dshActive + ' · механических: ' + data.counts.mechanical + ' · кандидатов: ' + data.counts.candidates),
          data.duplicates && data.duplicates.length
            ? h('p', { style: S.error, role: 'alert' }, 'Дубли: ' + data.duplicates.map((d) => d.title + ' (' + d.task + ')').join('; '))
            : h('p', { style: S.meta }, 'Дублей host-таймеров и DSH-расписаний не найдено.'),
          h('p', { style: S.meta }, 'DSH-расписания: ' + (data.dsh.present ? (data.dsh.active.map((s) => s.title).join(', ') || '—') : 'schedule.json недоступен') + ' · в реестре dsh: ' + data.counts.dsh + ' (если не механика — остаются за ИИ)'),
          h('div', { 'data-spiral-watch': true },
            h('h4', null, 'Лог-сторож'),
            h('p', { style: S.meta }, 'Последняя проверка: ' + (data.watch?.lastCheck || '—') + ' · сигналов в памяти: ' + (data.watch?.seen || 0) + ' · история: ' + ((data.watch?.history || []).length) + ' (watch-history.jsonl; без сырых строк и секретов)'),
            (data.watch?.history || []).map((w, i) => h('div', { key: w.ts + ':' + i, style: S.row, 'data-watch-alert': true },
              h('b', null, w.ts),
              h('span', { style: S.meta }, ' · сигналов ' + (w.anomalies || 0) + ' · классы A/B/C ' + ((w.classes?.A) || 0) + '/' + ((w.classes?.B) || 0) + '/' + ((w.classes?.C) || 0) + ' · ' + ((w.tasks || []).join(', ') || '—')),
              h('span', { style: S.meta }, w.clerk ? (' · клерк ' + (w.clerk.ok ? 'ок' : 'недоступен') + (w.clerk.model ? ' (' + w.clerk.model + ')' : '') + (w.clerk.tokens != null ? ', токенов ' + w.clerk.tokens : '')) : ' · клерк не вызывался'),
              h('span', { style: S.meta }, (w.sent && w.sent.length ? ' · отправлено: ' + w.sent.join(', ') : (w.dry ? ' · dry' : ' · не отправлялось'))),
            )),
            !(data.watch?.history || []).length ? h('p', { style: S.empty }, 'Алертов в истории пока нет — норма: тишина.') : null,
          ),
          (data.proposals || []).map((p) => h('div', { key: p.taskId, style: S.row, 'data-reglament-proposal': p.taskId },
            h('div', { style: S.rowTop }, h('b', null, p.title), h('span', { style: S.badge }, p.mechanical ? 'механика' : 'ИИ')),
            h('div', { style: S.meta }, p.taskId + ' · ' + p.command),
            p.mechanical ? h('div', null,
              h('div', { style: S.meta }, 'Оценка: ' + p.estimate.runsPerMonth + ' прогонов/мес × ' + p.estimate.perRunTokens + ' ток. пробуждения = ' + fmtNum(p.estimate.tokensPerMonth) + ' ток./мес ≈ $' + p.estimate.usdPerMonth + ' (оценка, не счёт)'),
              p.canCreate ? h('div', null,
                h('pre', { style: { ...S.code, whiteSpace: 'pre-wrap' } }, p.serviceText + '\n' + (p.timerText || '')),
                h('p', { style: S.meta }, '⚠️ ' + p.warning),
                h('button', { type: 'button', style: S.button, disabled: busy === p.taskId, 'data-reglament-pr': p.taskId, onClick: () => createPr(p) }, busy === p.taskId ? 'Создаю…' : (confirm === p.taskId ? 'Подтвердить создание PR' : 'Создать PR с юнитом')),
                h('span', { style: S.meta }, ' ' + p.risk),
              ) : h('p', { style: S.meta }, 'PR недоступен: ' + p.blockedReason + (p.risk ? ' · ' + p.risk : '')),
            ) : h('p', { style: S.meta }, 'Остаётся за ИИ: ' + p.blockedReason),
          )),
          message ? h('p', { style: S.status, role: 'status' }, message) : null,
          h('button', { type: 'button', style: S.button, onClick: load }, 'Обновить регламент'),
        ) : (!error ? h('p', { style: S.empty }, 'Загрузка…') : null),
      )
    }
    function ReglamentSavings({ data }) {
      if (!data || !data.savings) return null
      const s = data.savings
      const sched = s.scheduled || {}
      return h('div', { style: S.gateBox, 'data-spiral-savings-reglament': true },
        h('div', { style: S.label }, 'Сэкономлено регламентом (оценка)'),
        h('div', { style: S.savings }, fmtNum(s.runs.total) + ' прогонов без модели (' + fmtNum(s.runs.ok) + ' ок, ' + fmtNum(s.runs.failed) + ' сбоев)'),
        h('div', { style: S.meta }, 'Пробуждение: ~' + fmtNum(s.estimate.wakeTokens) + ' ток. ≈ $' + s.estimate.wakeUsd.toFixed(2) + '; полная оценка по базе: ~' + fmtNum(s.estimate.tokens) + ' ток. ≈ $' + s.estimate.usd.toFixed(2) + ' (' + s.days + ' дн. с ' + String(s.windowSince).slice(0, 10) + ')'),
        h('div', { style: S.meta }, 'token-report --scheduled: до ' + (sched.before ? sched.before.sessions + ' сессий / ' + sched.before.sharePct + '%' : '—') + '; после ' + (sched.after ? sched.after.sessions + ' сессий / ' + sched.after.sharePct + '%' : 'нет снимка — node scripts/reglament-report.mjs --write')),
        h('div', { style: S.meta }, 'Логи: /var/log/reglament-*.log — ' + s.logs.host.length + ', зеркало — ' + s.logs.mirror.length + '; источники: ' + (s.sources || []).join(', ')),
        h('div', { style: S.meta }, s.note),
      )
    }
    function TasksTab(props) {
      return h('div', null,
        h(SimpleListTab, {
          ...props, title: 'Задачи', kind: 'tasks', rows: props.tasks, empty: 'Задач нет.',
          render: (t) => h('div', { key: t.id, style: { ...S.row, flexDirection: 'column', alignItems: 'stretch' } },
            h('div', null, h('b', null, t.title), t.kind ? h('span', { style: S.meta }, ' · ' + t.kind) : null),
            h('div', { style: S.meta }, [t.unit ? ('юнит: ' + t.unit) : '', t.schedule || ''].filter(Boolean).join(' · ')),
            t.note ? h('div', { style: S.meta }, t.note) : null,
          ),
        }),
        h(ReglamentPanel),
      )
    }

    function PluginsTab({ plugins }) {
      const [query, setQuery] = useState('')
      const needle = query.trim().toLowerCase()
      const visible = (plugins || []).filter((row) => !needle || `${row.name} ${row.description} ${row.group} ${row.id}`.toLowerCase().includes(needle))
      const groups = []
      for (const row of visible) {
        let group = groups.find((item) => item.name === row.group)
        if (!group) { group = { name: row.group, rows: [] }; groups.push(group) }
        group.rows.push(row)
      }
      return h('section', { style: S.section, 'data-spiral-plugins': true },
        h('h2', { style: S.h2 }, 'Плагины'),
        h('p', { style: S.meta }, 'Папки плагинов из реального реестра кода; только чтение, новых запросов нет.'),
        h('input', {
          type: 'search',
          value: query,
          style: S.search,
          placeholder: 'Поиск по имени, описанию, группе',
          'aria-label': 'Поиск плагинов',
          onChange: (event) => setQuery(event.target.value),
        }),
        visible.length
          ? groups.map((group) => h('section', { key: group.name, style: S.section, 'aria-label': `Папка ${group.name}` },
            h('h3', { style: S.h3 }, `${group.name} · ${group.rows.length}`),
            h('ul', { style: S.list }, group.rows.map((row) => h('li', { key: row.id, style: S.row },
              h('div', { style: S.rowTop },
                h('b', { style: S.itemTitle }, row.name),
                h('span', { style: S.badge }, row.version || '—'),
              ),
              h('div', { style: S.meta }, [row.id, row.path].filter(Boolean).join(' · ')),
              row.description
                ? h('div', { style: S.noteText }, row.description)
                : h('p', { style: S.empty }, 'Описания нет.'),
              h('div', { style: S.mapRow },
                h('span', { style: S.badge }, `тесты: ${pluginMark(row.tests)}`),
                h('span', { style: S.badge }, `ревьюер: ${pluginMark(row.review)}`),
                h('span', { style: S.badge }, `полигон: ${pluginMark(row.polygon)}`),
                h('a', { href: PORTAL + row.link, target: '_blank', rel: 'noreferrer', style: S.cardLink }, 'Открыть в реестре →'),
              ),
            ))),
          ))
          : h('p', { style: S.empty }, (plugins && plugins.length) ? 'Ничего не найдено.' : 'Реестр плагинов пуст или недоступен.'),
      )
    }

    function fmtNum(n) { return Number(n || 0).toLocaleString('ru-RU') }
    function fmtCost(n) { return n == null ? 'нет цены' : '$' + Number(n).toFixed(4) }
    function fmtPct(n) { return n == null ? '—' : Math.round(Number(n) * 100) + '%' }
    function financeClassShare(row, classTotal) {
      if (!row || row.costUsd == null) return null
      const part = Number(row.costUsd)
      if (!Number.isFinite(part)) return null
      return classTotal > 0 ? part / classTotal : 0
    }
    function RingSegment({ r, color, from, to, label }) {
      const c = 2 * Math.PI * r
      const start = Math.max(0, Math.min(1, Number(from) || 0))
      const end = Math.max(start, Math.min(1, Number(to) || 0))
      const span = end - start
      if (span <= 0) return null
      return h('circle', {
        cx: 80, cy: 80, r, fill: 'none', stroke: color, strokeWidth: 10,
        strokeDasharray: `${span * c} ${c}`, strokeDashoffset: `${-start * c}`,
        transform: 'rotate(-90 80 80)', strokeLinecap: 'butt', 'aria-hidden': 'true',
        'data-ring-segment': label,
      })
    }
    function ringTable(rows) {
      const cell = { padding: '3px 6px', textAlign: 'left', borderTop: '1px solid var(--dsw-alias-border-l1, #ddd)' }
      return h('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: '12px' }, 'aria-label': 'Таблица колец' },
        h('thead', {}, h('tr', {}, ['Кольцо', 'Значение', 'Доля'].map((x) => h('th', { key: x, style: cell }, x)))),
        h('tbody', {}, rows.map((row, i) => h('tr', { key: `${row.ring}-${row.label}-${i}` },
          h('td', { style: cell }, row.ring),
          h('td', { style: cell }, row.label),
          h('td', { style: cell }, row.share),
        ))),
      )
    }

    const MEMORY_TONE = { ok: '#54a24b', warn: '#f58518', bad: '#e45756', neutral: '#4c78a8' }
    const MEMORY_STATUS = { ok: 'в норме', warn: 'внимание', bad: 'сбой', missing: 'нет данных', building: 'идёт сборка' }
    function MemoryRings({ rings, center, ariaLabel }) {
      const list = (rings || []).slice(0, 3)
      const radii = list.length === 1 ? [52] : list.length === 2 ? [58, 40] : [58, 46, 34]
      return h('svg', { viewBox: '0 0 160 160', width: 190, height: 190, role: 'img', 'aria-label': ariaLabel || 'Кольца памяти' },
        radii.map((r) => h('circle', { key: 'track-' + r, cx: 80, cy: 80, r, fill: 'none', stroke: 'var(--dsw-alias-border-l1, #ddd)', strokeWidth: 10 })),
        list.map((ring, i) => h(RingSegment, {
          key: (ring.label || 'ring') + '-' + i, r: radii[i], color: MEMORY_TONE[ring.tone] || MEMORY_TONE.neutral,
          from: 0, to: ring.share, label: ring.label,
        })),
        center ? h('text', { x: 80, y: 74, textAnchor: 'middle', fontSize: 8, fill: 'var(--dsw-alias-label-secondary)' }, center.label) : null,
        center ? h('text', { x: 80, y: 91, textAnchor: 'middle', fontSize: 13, fontWeight: 600, fill: 'var(--dsw-alias-label-primary)' }, center.value) : null,
      )
    }
    function MemoryRingTable({ rings, name }) {
      const rows = rings || []
      if (!rows.length) return null
      return h('ul', { style: S.list, 'aria-label': name || 'Показатели колец' }, rows.map((ring, i) => h('li', {
        key: (ring.label || 'ring') + '-' + i, style: { ...S.row, padding: '5px 8px' },
      },
        h('div', { style: S.rowTop },
          h('span', { style: S.itemTitle }, ring.label),
          h('span', { style: S.meta }, `${ring.value} · ${fmtPct(ring.share)}`),
        ),
      )))
    }
    function MemoryAttention({ health }) {
      const attention = health.attention || (health.checks || []).filter((check) => !check.ok)
      const [copied, setCopied] = useState('')
      const copy = (id, text) => {
        if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') return
        navigator.clipboard.writeText(text).then(() => {
          setCopied(id)
          setTimeout(() => setCopied(''), 1500)
        }).catch(() => {})
      }
      return h('section', {
        style: { ...S.section, marginTop: '12px', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l1, #d0d0d0)', borderRadius: '8px' },
        'data-memory-attention': true,
        'aria-label': 'Требует внимания',
      },
        h('div', { style: S.rowTop },
          h('h3', { style: S.h3 }, 'Требует внимания'),
          h('span', { style: S.badge }, attention.length ? `${attention.length} ${attention.length % 10 === 1 && attention.length % 100 !== 11 ? 'проверка' : [2, 3, 4].includes(attention.length % 10) && ![12, 13, 14].includes(attention.length % 100) ? 'проверки' : 'проверок'}` : 'всё в норме'),
        ),
        attention.length
          ? h('ul', { style: S.list }, attention.map((check) => h('li', { key: check.id, style: { ...S.row, padding: '6px 8px' } },
            h('div', {},
              h('b', { style: S.itemTitle }, check.label),
              h('span', { style: S.meta }, ` · ${check.value} · цель ${check.target}`),
            ),
            check.command ? h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', marginTop: '4px' } },
              h('code', { key: 'cmd', style: S.code }, check.command),
              h('button', {
                key: 'copy', type: 'button', style: S.button,
                'aria-label': 'Скопировать команду ' + check.label,
                onClick: () => copy(check.id, check.command),
              }, copied === check.id ? 'Скопировано' : 'Копировать'),
            ) : null,
          )))
          : h('p', { style: S.empty }, 'Проваленных проверок нет — все цели выполнены.'),
      )
    }
    function MemorySparkline({ trend }) {
      const points = Array.isArray(trend && trend.points) ? trend.points : []
      if (!points.length) return null
      const w = 220
      const height = 48
      const pad = 5
      const min = Math.min(...points)
      const max = Math.max(...points)
      const span = max - min || 1
      const coords = points.map((value, index) => {
        const x = points.length === 1 ? w / 2 : pad + (index * (w - 2 * pad)) / (points.length - 1)
        const y = height - pad - ((value - min) / span) * (height - 2 * pad)
        return { x, y }
      })
      return h('div', { style: { marginTop: '8px' }, 'data-memory-sparkline': true },
        h('p', { style: S.meta }, `${trend.label || 'история'} · сейчас ${points[points.length - 1]}${trend.unit || ''} · замеров ${points.length}`),
        h('svg', { viewBox: `0 0 ${w} ${height}`, width: w, height, role: 'img', 'aria-label': trend.label || 'История' },
          h('polyline', {
            points: coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '),
            fill: 'none', stroke: MEMORY_TONE.neutral, strokeWidth: 2,
          }),
          coords.map((point, index) => h('circle', { key: 'dot-' + index, cx: point.x, cy: point.y, r: 2.5, fill: MEMORY_TONE.neutral })),
        ),
      )
    }
    function MemoryDataRows({ title, rows, kind }) {
      const list = Array.isArray(rows) ? rows : []
      if (!list.length) return null
      return h('div', { style: { marginTop: '10px' }, [kind]: true },
        h('h3', { style: S.h3 }, title),
        h('div', { style: { display: 'grid', gap: '3px', minWidth: 240 } },
          list.map((item) => h('div', { key: item.label, style: { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12.5px' } },
            h('span', { style: S.meta }, item.label),
            h('span', { style: { textAlign: 'right', wordBreak: 'break-word' } }, item.value),
          )),
        ),
      )
    }
    function MemoryStaleFiles({ files }) {
      const list = Array.isArray(files) ? files : []
      if (!list.length) return null
      return h('div', { style: { marginTop: '10px' }, 'data-memory-stale-files': true },
        h('h3', { style: S.h3 }, 'Файлы к пересборке'),
        h('ul', { style: S.list }, list.map((file, index) => h('li', { key: `${file.path}-${index}`, style: { ...S.row, padding: '4px 8px', wordBreak: 'break-all' } },
          h('span', { style: S.badge }, file.kind), ' ', file.path,
        ))),
      )
    }
    function MemoryTranslations({ rows }) {
      const list = Array.isArray(rows) ? rows : []
      if (!list.length) return null
      const cell = { padding: '3px 6px', textAlign: 'left', borderTop: '1px solid var(--dsw-alias-border-l1, #ddd)' }
      return h('div', { style: { marginTop: '10px' }, 'data-memory-translations': true },
        h('h3', { style: S.h3 }, 'Переводы'),
        h('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: '12px' }, 'aria-label': 'Помеченные переводы' },
          h('thead', {}, h('tr', {}, ['Исходник', 'Перевод', 'Язык', 'Статус', 'Причина'].map((x) => h('th', { key: x, style: cell }, x)))),
          h('tbody', {}, list.map((row) => h('tr', { key: row.key || `${row.source}-${row.translation}` },
            h('td', { style: cell }, row.source),
            h('td', { style: cell }, row.translation),
            h('td', { style: cell }, row.lang || '—'),
            h('td', { style: cell }, row.status === 'ok' ? 'ок' : row.status === 'stale' ? 'устарел' : 'пропал'),
            h('td', { style: cell }, (row.reasons || []).join(', ') || '—'),
          ))),
        ),
      )
    }
    function MemoryTypePanel({ type }) {
      if (!type) return h('p', { style: S.empty }, 'Данных о типе памяти нет.')
      const history = type.history || []
      const cell = { padding: '3px 6px', textAlign: 'left', borderTop: '1px solid var(--dsw-alias-border-l1, #ddd)' }
      return h('section', { style: { ...S.section, marginTop: '14px' }, 'data-memory-type': type.id, role: 'tabpanel', 'aria-label': type.title },
        h('div', { style: S.rowTop },
          h('div', {},
            h('h3', { style: S.h3 }, type.title),
            h('p', { style: S.meta }, type.question),
          ),
          h('span', { style: S.badge }, MEMORY_STATUS[type.status] || type.status || '—'),
        ),
        h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center', marginTop: '8px' } },
          MemoryRings({ rings: type.rings, center: type.center, ariaLabel: 'Кольца: ' + type.title }),
          h('div', { style: { display: 'grid', gap: '3px', minWidth: 240, flex: '1 1 260px' } },
            (type.stats || []).map((item) => h('div', { key: item.label, style: { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12.5px' } },
              h('span', { style: S.meta }, item.label),
              h('span', { style: { textAlign: 'right' } }, item.value),
            )),
          ),
        ),
        h('div', { style: { marginTop: '8px' } }, MemoryRingTable({ rings: type.rings, name: 'Легенда колец: ' + type.title })),
        h(MemorySparkline, { trend: type.trend }),
        h(MemoryDataRows, { title: 'Здоровье индексных таблиц', rows: type.tables, kind: 'data-memory-tables' }),
        h(MemoryDataRows, { title: 'Телеметрия сборки', rows: type.telemetry, kind: 'data-memory-telemetry' }),
        h(MemoryStaleFiles, { files: type.staleFiles }),
        h(MemoryTranslations, { rows: type.translations }),
        (type.notes || []).length ? h('ul', { style: S.list },
          type.notes.map((note, i) => h('li', { key: 'note-' + i, style: { ...S.row, padding: '6px 8px' } }, note)),
        ) : null,
        history.length ? h('div', { style: { marginTop: '10px' } },
          h('h3', { style: S.h3 }, 'Последние замеры'),
          h('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: '12px' }, 'aria-label': 'История замеров качества' },
            h('thead', {}, h('tr', {}, ['Когда', 'Hit@1', 'Hit@5', 'MRR', 'Токенов'].map((x) => h('th', { key: x, style: cell }, x)))),
            h('tbody', {}, history.map((run, i) => h('tr', { key: 'run-' + i },
              h('td', { style: cell }, formatTime(run.at)),
              h('td', { style: cell }, `${run.hit1}/${run.questions}`),
              h('td', { style: cell }, `${run.hit5}/${run.questions}`),
              h('td', { style: cell }, String(run.mrr)),
              h('td', { style: cell }, '~' + fmtNum(run.tokens_per_query)),
            ))),
          ),
        ) : null,
        type.command ? h('p', { style: S.meta }, ['Проверка: ', h('code', { key: 'cmd', style: S.code }, type.command)]) : null,
      )
    }
    function MemoryTab({ data, error, onReload, loading }) {
      const [sub, setSub] = useState('vector')
      if (!data) {
        return h('section', { style: S.section, 'data-spiral-memory': true },
          h('h2', { style: S.h2 }, 'Память'),
          error ? h('p', { style: S.error, role: 'alert' }, 'Память недоступна: ' + error) : h('p', { style: S.empty }, 'Снимок памяти не загружен.'),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Повторить'),
        )
      }
      const health = data.health || {}
      const types = data.types || []
      const active = types.find((type) => type.id === sub) || types[0]
      return h('section', { style: S.section, 'data-spiral-memory': true },
        h('div', { style: S.rowTop },
          h('div', {},
            h('h2', { style: S.h2 }, 'Память'),
            h('p', { style: S.meta }, 'Здоровье памяти и все слои: смысловой индекс, лёгкая память, карта знаний, история сессий. Только чтение.'),
          ),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'),
        ),
        error ? h('p', { style: S.error, role: 'alert' }, 'Не удалось обновить: ' + error) : null,
        h(MemoryAttention, { health }),
        h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'center', marginTop: '10px' }, 'data-memory-health': true },
          MemoryRings({ rings: health.rings, center: health.center, ariaLabel: 'Кольца здоровья памяти' }),
          h('div', { style: { display: 'grid', gap: '4px', minWidth: 260, flex: '1 1 300px' } },
            h('div', {}, ['Здоровье: ', h('b', { key: 'level' }, MEMORY_STATUS[health.level] || health.level || '—'), ` · ${health.score ?? '—'}%`]),
            (health.checks || []).map((check) => h('div', { key: check.id, style: { display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '12.5px' } },
              h('span', { style: S.meta }, `${check.ok ? '✓' : '✗'} ${check.label}`),
              h('span', {}, `${check.value} · цель ${check.target}`),
            )),
          ),
        ),
        h('div', { style: { marginTop: '8px' } }, MemoryRingTable({ rings: health.rings, name: 'Легенда колец здоровья памяти' })),
        h('h3', { style: S.h3 }, `Типы памяти · ${types.length}`),
        h('nav', { style: S.tabs, role: 'tablist', 'aria-label': 'Типы памяти' },
          types.map((type) => h('button', {
            key: type.id, type: 'button', role: 'tab', 'aria-selected': Boolean(active && active.id === type.id),
            style: { ...S.tab, ...(active && active.id === type.id ? S.tabActive : {}) },
            onClick: () => setSub(type.id),
          }, type.title)),
        ),
        h(MemoryTypePanel, { type: active }),
      )
    }

    function FinanceTab({ data, error, loading, onReload, onRefresh }) {
      if (!data || !data.snapshot) {
        return h('section', { style: S.section },
          h('h2', { style: S.h2 }, 'Финансы'),
          error ? h('p', { style: S.error, role: 'alert' }, 'Финансы недоступны: ' + error) : null,
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Считаю…' : 'Повторить'),
        )
      }
      const s = data.snapshot
      const t = s.totals || {}
      const tokens = t.tokens || {}
      const m = s.scheduled || {}
      const un = s.unclassified || {}
      const sub = s.subagents || {}
      const bal = data.balances || []
      const ex = data.extras || {}
      const rows = (s.byModel || []).slice(0, 10)
      const top = (s.sessions || []).slice(0, 6)
      const byClass = s.byClass || {}
      const classes = [
        ['input', 'вход без кэша', '#4c78a8'], ['cacheRead', 'кэш-чтение', '#54a24b'],
        ['cacheWrite', 'запись кэша', '#f58518'], ['output', 'выход', '#e45756'],
      ]
      const classTotal = classes.reduce((n, [k]) => n + (Number(byClass[k]?.costUsd) || 0), 0)
      const costKnown = classes.some(([k]) => byClass[k]?.costUsd != null)
      let cursor = 0
      const classArcs = classes.map(([k, label, color]) => {
        const row = byClass[k] || {}
        const share = financeClassShare(row, classTotal)
        const arcShare = share == null ? 0 : share
        const arc = { k, label, color, from: cursor, to: cursor + arcShare, share, row }
        cursor += arcShare
        return arc
      })
      const totalTokens = Number(tokens.total) || 0
      const load = [
        ['Регламент', Number(m.tokens) || 0, '#54a24b'],
        ['Интерактивные', Math.max(0, (Number(un.tokens) || 0) - (Number(sub.tokens) || 0)), '#4c78a8'],
        ['Субагенты', Number(sub.tokens) || 0, '#f58518'],
      ]
      let lc = 0
      const loadArcs = load.map(([label, tok, color]) => {
        const share = totalTokens > 0 ? tok / totalTokens : 0
        const arc = { label, tok, color, from: lc, to: lc + share, share }
        lc += share
        return arc
      })
      const tableRows = [
        { ring: 'бюджет', label: 'бюджет не задан', share: '—' },
        ...classArcs.map((a) => ({ ring: 'классы', label: `${a.label}: ${a.row.costUsd == null ? 'нет цены' : fmtCost(a.row.costUsd)} (${fmtNum(a.row.tokens)} токенов)`, share: fmtPct(a.share) })),
        ...loadArcs.map((a) => ({ ring: 'нагрузка', label: `${a.label}: ${fmtNum(a.tok)} токенов`, share: fmtPct(a.share) })),
      ]
      const center = t.costUsd == null ? 'нет цены' : '$' + Number(t.costUsd).toFixed(2)
      const staleNote = data.snapshotStale ? ' Снимок устарел (>15 мин): нажмите «Пересобрать снимок».' : ''
      return h('section', { style: S.section, 'data-spiral-finance': true },
        h('div', { style: S.rowTop },
          h('h2', { style: S.h2 }, 'Финансы'),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Считаю…' : 'Обновить'),
          h('button', { type: 'button', style: S.button, 'data-spiral-finance-refresh': true, onClick: onRefresh, disabled: loading || !onRefresh }, loading ? 'Считаю…' : 'Пересобрать снимок'),
        ),
        error ? h('div', { role: 'alert', style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { style: S.error }, 'Не удалось обновить: ' + error),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, 'Повторить'),
        ) : null,
        h('p', { style: S.meta }, `Снимок за ${s.period?.days || 30} дн., МСК; сгенерирован ${formatTime(s.generatedAt)}. ${data.pricing?.source ? 'Прайс: ' + data.pricing.source + ' (' + data.pricing.checkedAt + ').' : 'Прайс не задан.'}${staleNote}`),
        data.pricing?.note ? h('p', { style: S.meta }, data.pricing.note) : null,
        h('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' } },
          h('svg', { viewBox: '0 0 160 160', width: 180, height: 180, role: 'img', 'aria-label': 'Кольца финансов: бюджет не задан, классы стоимости и нагрузка' },
            h('circle', { cx: 80, cy: 80, r: 58, fill: 'none', stroke: 'var(--dsw-alias-border-l1, #ddd)', strokeWidth: 10 }),
            h('circle', { cx: 80, cy: 80, r: 46, fill: 'none', stroke: 'var(--dsw-alias-border-l1, #ddd)', strokeWidth: 10 }),
            h('circle', { cx: 80, cy: 80, r: 34, fill: 'none', stroke: 'var(--dsw-alias-border-l1, #ddd)', strokeWidth: 10 }),
            costKnown ? classArcs.map((a) => h(RingSegment, { key: a.k, r: 46, color: a.color, from: a.from, to: a.to, label: a.label })) : null,
            totalTokens > 0 ? loadArcs.map((a) => h(RingSegment, { key: a.label, r: 34, color: a.color, from: a.from, to: a.to, label: a.label })) : null,
            h('text', { x: 80, y: 76, textAnchor: 'middle', fontSize: 9, fill: 'var(--dsw-alias-label-secondary)' }, 'стоимость'),
            h('text', { x: 80, y: 90, textAnchor: 'middle', fontSize: 11, fontWeight: 600, fill: 'var(--dsw-alias-label-primary)' }, center),
          ),
          h('div', { style: { display: 'grid', gap: '4px', minWidth: 230 } },
            h('div', {}, `Сессий: ${fmtNum(t.sessions)} · запросов: ${fmtNum(t.requests)}`),
            h('div', {}, `Токенов: ${fmtNum(tokens.total)} (вход ${fmtNum(tokens.input)}, кэш ${fmtNum(tokens.cacheRead)}, выход ${fmtNum(tokens.output)})`),
            h('div', {}, `Стоимость: ${fmtCost(t.costUsd)}${t.partialCostUsd != null ? ` (частично $${Number(t.partialCostUsd).toFixed(4)})` : ''}`),
            h('div', { style: S.meta }, `Внешнее кольцо — бюджет (не задан, шкала нейтральная); среднее — доли стоимости классов; внутреннее — нагрузка.`),
            h('div', { style: S.meta }, `Кэш-чтение: ${fmtPct(t.cacheReadShare)} · регламент: ${fmtPct(m.share)} · субагенты: ${fmtPct(sub.share)} · вне регламента: ${fmtPct(un.share)}`),
          ),
        ),
        ringTable(tableRows),
        h('div', { 'data-spiral-finance-extra': true, style: S.section },
          h('h3', { style: S.h3 }, 'Бюджет, ROI, аномалии и экспорт'),
          h('p', { style: S.meta }, `Бюджет: ${ex.budget && ex.budget.status || 'не задан'}${ex.budget && ex.budget.monthlyUsd != null ? ' · лимит $' + ex.budget.monthlyUsd + ' · остаток ' + (ex.budget.remainingUsd == null ? '—' : '$' + Number(ex.budget.remainingUsd).toFixed(2)) + ' · runway ' + (ex.budget.runwayDays == null ? '—' : ex.budget.runwayDays + ' дн.') : ' · 2× медианы (ориентир 0019): ' + (ex.budget && ex.budget.referenceUsd != null ? '$' + Number(ex.budget.referenceUsd).toFixed(4) : 'не рассчитан')}`),
          (ex.alerts || []).length ? h('ul', { style: S.list }, ex.alerts.map((a, i) => h('li', { key: 'a' + i }, (a.level === 'warn' ? '⚠ ' : '') + a.message))) : null,
          h('p', { style: S.meta }, `ROI/экономия: эффект кэша ${fmtCost(ex.savings && ex.savings.cacheEffectUsd)} (${ex.savings && ex.savings.cacheNote || 'нет данных'}) · плагин: ${ex.savings && ex.savings.pluginEffect && ex.savings.pluginEffect.status || 'не измерено'}${ex.savings && ex.savings.pluginEffect && ex.savings.pluginEffect.note ? ' — ' + ex.savings.pluginEffect.note : ''}`),
          h('p', { style: S.meta }, `Аномалии (2× медианы, ${ex.timezone || 'Europe/Moscow'}): ${ex.anomaliesCount != null ? ex.anomaliesCount + ' шт.' : '—'}`),
          (ex.anomalies || []).length ? h('ul', { style: S.list }, ex.anomalies.map((a, i) => h('li', { key: 'n' + i }, (a.level === 'warn' ? '⚠ ' : '') + a.message))) : null,
          h('p', { style: S.meta }, 'Экспорт (периоды МСК): ', h('a', { href: (data.export && data.export.csv) || '/api/stratum-spiral-home/finance/export?format=csv&days=30', style: { color: 'inherit', textDecoration: 'underline' } }, 'CSV'), ' · ', h('a', { href: (data.export && data.export.json) || '/api/stratum-spiral-home/finance/export?format=json&days=30', style: { color: 'inherit', textDecoration: 'underline' } }, 'JSON'), ' · CLI: node scripts/finance-export.mjs --format csv --out finance.csv'),
        ),
        h('h3', { style: S.h3 }, 'По моделям'),
        rows.length ? h('ul', { style: S.list }, rows.map((row) => h('li', { key: row.key, style: S.row },
          h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, row.key), h('span', { style: S.badge }, fmtCost(row.costUsd))),
          h('div', { style: S.meta }, `${fmtNum(row.requests)} запросов · ${fmtNum(row.tokens.total)} токенов${row.unpriced ? ' · есть запросы без цены' : ''}`),
        ))) : h('p', { style: S.empty }, 'Моделей в периоде нет.'),
        h('h3', { style: S.h3 }, 'Баланс у провайдеров'),
        bal.length ? h('ul', { style: S.list }, bal.map((b) => h('li', { key: b.provider, style: S.row },
          h('b', {}, b.provider),
          b.provider === 'deepseek-official'
            ? (b.balances || []).map((x) => h('div', { key: x.currency, style: S.meta }, `${x.currency}: всего ${x.total} (грант ${x.granted}, пополнено ${x.toppedUp})`))
            : h('div', { style: S.meta }, `кредиты: ${b.credits ?? '—'} · использовано: ${b.usage ?? '—'} · остаток: ${b.remaining ?? '—'}`),
        ))) : h('p', { style: S.empty }, 'Баланс не получен: ключ/API недоступны; ручной журнал пополнений — var/finance/topups.json.'),
        (data.errors || []).length ? h('p', { style: S.meta }, 'Замечания: ' + data.errors.join('; ')) : null,
        h('h3', { style: S.h3 }, 'Топ сессий'),
        top.length ? h('ul', { style: S.list }, top.map((row) => h('li', { key: row.id, style: S.row },
          h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, row.title || row.id), h('span', { style: S.badge }, fmtCost(row.costUsd))),
          h('div', { style: S.meta }, `${row.model || '—'} · ${fmtNum(row.requests)} запросов · ${fmtNum(row.tokens.total)} токенов${row.subagent ? ' · субагент' : ''}${row.scheduled ? ' · регламент' : ''}`),
        ))) : h('p', { style: S.empty }, 'Сессий в периоде нет.'),
        (data.accounts || s.accounts || []).length ? h('div', {}, h('h3', { style: S.h3 }, 'Ручные пополнения (USD)'), h('ul', { style: S.list }, (data.accounts || s.accounts).map((a) => h('li', { key: `${a.provider}|${a.account}|${a.currency}`, style: S.row }, h('div', { style: S.meta }, `${a.provider}/${a.account} (${a.currency}): пополнено ${a.topups}, расход $${Number(a.spentUsd || 0).toFixed(4)}, остаток ${a.remainingUsd == null ? 'нет данных' : '$' + Number(a.remainingUsd).toFixed(4)}`))))) : null,
      )
    }

    const GENUI_MODES = [
      { id: 'off', title: 'Off', hint: 'Без GenUI-промпта; рендерер карточек остаётся установленным.' },
      { id: 'mini', title: 'Mini', hint: 'Формы, таблицы и карточки — дефолт.' },
      { id: 'standard', title: 'Standard', hint: 'Добавляет вкладки и графики; для интерфейсных сессий.' },
      { id: 'plus', title: 'Plus', hint: 'Добавляет деревья, диалоги и остальной набор.' },
    ]

    async function genuiRequest(method, body) {
      const res = await fetch(GENUI_API, {
        method,
        credentials: 'same-origin',
        headers: method === 'POST' ? { accept: 'application/json', 'content-type': 'application/json' } : { accept: 'application/json' },
        body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
      return payload
    }

    function GenuiTierSection() {
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [pending, setPending] = useState('')
      const [saving, setSaving] = useState(false)
      const [message, setMessage] = useState('')
      const load = async () => {
        setLoading(true); setError('')
        try {
          const payload = await genuiRequest('GET')
          if (!payload || typeof payload.mode !== 'string') throw new Error('нет поля mode')
          setState(payload); setPending(payload.mode)
        } catch (e) {
          setState(null); setError('нет данных: dsh-genui не отвечает (' + String(e && e.message || e) + ').')
        } finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      const apply = async () => {
        if (!state || !pending || pending === state.mode || saving) return
        setSaving(true); setMessage('')
        try {
          const payload = await genuiRequest('POST', { mode: pending })
          const next = payload && typeof payload.mode === 'string' ? payload.mode : pending
          let auditNote = 'записано в журнал'
          try {
            await fetch(GENUI_AUDIT_API, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: state.mode, to: next }) })
          } catch { auditNote = 'аудит не записан' }
          setState({ ...state, ...payload, mode: next }); setPending(next)
          setMessage(`Тир: ${next}; кэш префикса сброшен для следующих запросов; ${auditNote}.`)
        } catch (e) { setError('не удалось переключить: ' + String(e && e.message || e)); }
        finally { setSaving(false) }
      }
      const active = state && state.mode === pending
      return h('div', { style: S.section, 'data-spiral-genui': true },
        h('h3', { style: S.h3 }, 'GenUI-тир'),
        h('p', { style: S.meta }, 'Смена тира меняет системный GenUI-промпт и сбрасывает prefix-кэш провайдера; применится к следующим запросам. Off — 0 символов GenUI-промпта; Mini/Standard/Plus — авторский промпт GenUI (точную цену покажет token-report после смены; не выдумываем).'),
        loading ? h('p', { style: S.meta }, 'Читаю текущий тир…') : null,
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        state ? h('div', null,
          h('p', { style: S.meta }, `Сейчас: ${state.mode}${state.showPromptToggle === false ? ' · искра в композере скрыта' : ''}`),
          h('div', { style: S.mapRow }, GENUI_MODES.map((m) => h('button', { key: m.id, type: 'button', 'aria-pressed': pending === m.id, style: { ...S.button, ...(pending === m.id ? { outline: '2px solid currentColor' } : {}) }, onClick: () => { setPending(m.id); setMessage('') }, title: m.hint }, m.title))),
          h('p', { style: S.noteText }, (GENUI_MODES.find((m) => m.id === pending) || {}).hint || ''),
          h('button', { type: 'button', style: S.button, disabled: active || saving, 'data-genui-apply': true, onClick: apply }, saving ? 'Переключаю…' : active ? 'Уже выбран' : `Подтвердить: ${pending} → ${pending}`),
          message ? h('p', { style: S.meta, role: 'status', 'aria-live': 'polite' }, message) : null,
        ) : (!loading && !error ? h('button', { type: 'button', style: S.button, onClick: load }, 'Повторить') : null),
      )
    }

    const GENUI_SESSION_MODES = [
      { id: 'inherit', title: 'Как глобально', hint: 'Персональный тир снят — сессия снова берёт глобальный GenUI-промпт.' },
      ...GENUI_MODES,
    ]

    function GenuiSessionSection() {
      const [data, setData] = useState(null)
      const [sessions, setSessions] = useState([])
      const [selected, setSelected] = useState('')
      const [pending, setPending] = useState('inherit')
      const [loading, setLoading] = useState(false)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [message, setMessage] = useState('')
      const load = async () => {
        setLoading(true); setError('')
        try {
          const res = await fetch(GENUI_SESSION_API, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok || !payload || typeof payload.overrides !== 'object') throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
          setData(payload)
          let items = []
          try { items = await requestSessionList(fetch) } catch { items = [] }
          const rows = (Array.isArray(items) ? items : []).map((session) => ({
            id: session.sessionId || '',
            title: (session.projections && session.projections.values && session.projections.values.title) || session.sessionId || 'без названия',
            updatedAt: session.updatedAt || 0,
            running: session.running === true,
          })).filter((row) => row.id)
          rows.sort((a, b) => b.updatedAt - a.updatedAt)
          const top = rows.slice(0, 24)
          for (const id of Object.keys(payload.overrides || {})) {
            if (!top.some((row) => row.id === id)) top.push({ id, title: 'сессия с тиром', updatedAt: 0, running: false })
          }
          setSessions(top)
          if (!selected && top[0]) {
            setSelected(top[0].id)
            setPending((payload.overrides || {})[top[0].id] || 'inherit')
          }
        } catch (e) {
          setData(null); setError('нет данных: плагин @stratum/genui-session не отвечает (' + String(e && e.message || e) + ').')
        } finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      const pick = (id) => { setSelected(id); setPending(((data && data.overrides) || {})[id] || 'inherit'); setMessage(''); setError('') }
      const apply = async () => {
        if (!data || !selected || saving) return
        const current = (data.overrides || {})[selected] || 'inherit'
        if (current === pending) return
        setSaving(true); setMessage(''); setError('')
        try {
          const res = await fetch(GENUI_SESSION_SET_API, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ sessionId: selected, mode: pending, confirm: true }),
          })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
          const overrides = { ...(data.overrides || {}) }
          if (pending === 'inherit') delete overrides[selected]
          else overrides[selected] = pending
          setData({ ...data, overrides })
          setMessage(`Сессия ${selected}: ${pending === 'inherit' ? 'как глобально' : pending}; применится со следующего запроса, prefix-кэш сессии сброшен, аудит записан.`)
        } catch (e) { setError('не удалось переключить: ' + String(e && e.message || e)) }
        finally { setSaving(false) }
      }
      const current = data ? (((data.overrides || {})[selected]) || 'inherit') : 'inherit'
      return h('div', { style: S.section, 'data-spiral-genui-session': true },
        h('h3', { style: S.h3 }, 'GenUI-тир для сессии'),
        h('p', { style: S.meta }, 'Персональный тир меняет системный GenUI-промпт только у выбранной сессии (рендерер карточек не трогается); смена сбрасывает prefix-кэш сессии и пишется в var/spiral/genui-sessions.jsonl. Новые сессии наследуют глобальный тир; субагенты — тир родителя.'),
        loading ? h('p', { style: S.meta }, 'Читаю сессии и персональные тиры…') : null,
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        data ? h('div', null,
          sessions.length
            ? h('div', { style: S.mapRow }, sessions.map((row) => h('button', { key: row.id, type: 'button', 'aria-pressed': selected === row.id, style: { ...S.button, ...(selected === row.id ? { outline: '2px solid currentColor' } : {}) }, onClick: () => pick(row.id), title: row.id }, `${row.title}${row.running ? ' · идёт' : ''}`)))
            : h('p', { style: S.empty }, 'Список сессий не получен — персональный тир можно задать по id через POST /api/stratum-genui-session/set.'),
          selected ? h('div', null,
            h('p', { style: S.meta }, `Сессия: ${selected} · сейчас: ${current}`),
            h('div', { style: S.mapRow }, GENUI_SESSION_MODES.map((m) => h('button', { key: m.id, type: 'button', 'aria-pressed': pending === m.id, style: { ...S.button, ...(pending === m.id ? { outline: '2px solid currentColor' } : {}) }, onClick: () => { setPending(m.id); setMessage('') }, title: m.hint }, m.title))),
            h('p', { style: S.noteText }, (GENUI_SESSION_MODES.find((m) => m.id === pending) || {}).hint || ''),
            h('button', { type: 'button', style: S.button, disabled: current === pending || saving, 'data-genui-session-apply': true, onClick: apply }, saving ? 'Сохраняю…' : current === pending ? 'Уже выбран' : `Подтвердить: ${pending}`),
            message ? h('p', { style: S.meta, role: 'status', 'aria-live': 'polite' }, message) : null,
          ) : null,
        ) : (!loading && !error ? h('button', { type: 'button', style: S.button, onClick: load }, 'Повторить') : null),
      )
    }

    function McpServersSection() {
      const [servers, setServers] = useState([])
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [message, setMessage] = useState('')
      const load = async () => {
        setLoading(true); setError('')
        try {
          const payload = await getJson(MCP_SERVERS_API)
          setServers(Array.isArray(payload.servers) ? payload.servers : [])
        } catch (e) {
          setError(e && e.message ? e.message : String(e)); setServers([])
        } finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      const toggle = async (server, enabled) => {
        setBusy(server); setMessage(''); setError('')
        try {
          const payload = await postJson(MCP_TOGGLE_API, { server, enabled })
          setServers((rows) => rows.map((row) => row.name === payload.server ? { ...row, enabled: payload.enabled } : row))
          setMessage(`${payload.server}: ${payload.enabled ? 'включён' : 'выключен'} (действует для новых вызовов)`)
        } catch (e) { setError(e && e.message ? e.message : String(e)) } finally { setBusy('') }
      }
      return h('section', { style: S.section, 'data-spiral-mcp-servers': true },
        h('h3', { style: S.h3 }, 'MCP-серверы шлюза'),
        h('p', { style: S.meta }, 'Тумблеры только для серверов, которыми управляет шлюз (из его конфига). Выключение убирает инструменты сервера из mcp_servers/mcp_tools/mcp_call для новых вызовов; схема шлюза (3 мета-инструмента) не меняется, prefix-кэш не сбрасывается. Настройка живёт в памяти шлюза до его рестарта.'),
        error ? h('p', { style: S.meta, role: 'alert' }, error) : null,
        message ? h('p', { style: S.meta, role: 'status', 'aria-live': 'polite' }, message) : null,
        loading && !servers.length ? h('p', { style: S.empty }, 'Загружаю…') : servers.length ? h('ul', { style: S.list }, servers.map((row) => h('li', { key: row.name, style: S.row, 'data-mcp-server': row.name },
          h('div', { style: S.rowTop },
            h('b', { style: S.itemTitle }, row.name),
            h('span', { style: S.badge }, row.enabled ? 'включён' : 'выключен'),
          ),
          h('div', { style: S.mapRow },
            h('button', {
              type: 'button', style: S.button, disabled: busy === row.name,
              'data-mcp-server-toggle': row.name,
              onClick: () => toggle(row.name, !row.enabled),
              title: row.enabled ? 'Выключить сервер шлюза' : 'Включить сервер шлюза',
            }, row.enabled ? 'Выключить' : 'Включить'),
          ),
        ))) : (!loading && !error ? h('p', { style: S.empty }, 'Шлюз не вернул серверы') : null),
        h('button', { type: 'button', style: S.button, onClick: load, disabled: loading }, loading ? 'Обновляю…' : 'Обновить список'),
      )
    }

    function ModelsHealthSection() {
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const load = async () => {
        setLoading(true); setError('')
        try {
          const res = await fetch('/api/stratum-spiral-home/models-health', { credentials: 'same-origin', headers: { accept: 'application/json' } })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : 'хост ответил ' + res.status)
          setData(payload)
        } catch (e) { setData(null); setError('нет данных: ' + String(e && e.message || e)) }
        finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      const models = data && data.models
      const cache = data && data.cache
      const skills = data && data.skills
      return h('div', { style: S.section, 'data-spiral-models-health': true },
        h('div', { style: S.row }, h('h3', { style: S.h3 }, 'Модели по задачам'), h('button', { type: 'button', style: S.button, onClick: load, disabled: loading }, loading ? 'Обновляю…' : 'Обновить')),
        error ? h('p', { style: S.meta, role: 'status' }, error) : null,
        data && models && models.present ? h('div', null,
          h('p', { style: S.meta }, 'В DSH-расписании нет поля model: ' + (models.scheduleNote || 'модель не выбирается') + '; Gemini: ' + (models.gemini && models.gemini.used ? 'включён' : 'не используется') + ' (' + (models.gemini && models.gemini.note || '') + ').'),
          h('p', { style: S.meta }, 'Бесплатные OpenRouter: ' + (models.freeOpenRouter && models.freeOpenRouter.allowed || '') + '; лимиты: ' + (models.freeOpenRouter && models.freeOpenRouter.limits || '') + '; секреты: ' + (models.freeOpenRouter && models.freeOpenRouter.secretsAllowed ? 'нельзя' : 'запрещены') + '.'),
          h('ul', { style: S.list }, (models.rows || []).map((r, i) => h('li', { key: i }, r.task + ' → ' + r.model + ' [класс ' + r.class + ']' + (r.note ? ' — ' + r.note : '')))),
          (models.rules || []).length ? h('ul', { style: S.list }, models.rules.map((r, i) => h('li', { key: i }, r))) : null
        ) : h('p', { style: S.meta }, models && !models.present ? ('Нет таблицы: ' + (models.note || 'docs/models-by-task.json отсутствует')) : (data ? 'Модели не загружены.' : 'Загрузка…')),
        h('h3', { style: S.h3 }, 'Кэш-здоровье'),
        cache && cache.present ? h('div', null,
          h('p', { style: S.meta }, 'Окно ' + (cache.windowDays || '?') + ' дн.: запросов ' + (cache.requests || 0) + ', доля кэш-чтения ' + (cache.cacheReadSharePct ?? '—') + '%, оценка попаданий ' + (cache.hitPct ?? '—') + '% (input ' + (cache.inputSharePct ?? '—') + '%, write ' + (cache.cacheWriteSharePct ?? '—') + '%); ' + (cache.note || '')),
          h('p', { style: S.meta }, 'Формулы: ' + (cache.formulas && cache.formulas.cacheReadSharePct || '') + '; ' + (cache.formulas && cache.formulas.hitPct || '') + '; checkedAt ' + (cache.checkedAt || '?')),
          (cache.prefixWarnings || []).length ? h('ul', { style: S.list }, cache.prefixWarnings.map((w, i) => h('li', { key: i }, w))) : null,
          (cache.rules || []).length ? h('ul', { style: S.list }, cache.rules.map((r, i) => h('li', { key: i }, r))) : null
        ) : h('p', { style: S.meta }, cache ? (cache.note || 'нет данных кэша') : 'Загрузка…'),
        data && data.note ? h('p', { style: S.meta }, data.note) : null,
      )
    }

    function LanguageSection({ lang, onLangChange, strings }) {
      const labels = (strings && strings.labels) || {}
      const cur = lang === 'en' ? 'English' : 'Русский'
      return h('div', { 'data-spiral-lang': true, style: S.section },
        h('h3', { style: S.h3 }, labels.languageTitle || 'Язык интерфейса'),
        h('p', { style: S.meta }, labels.languageHint || 'Язык оболочки навигации; ядро, математика и данные от языка не зависят.'),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
          h('button', { type: 'button', style: S.button, 'aria-pressed': lang === 'ru', onClick: () => onLangChange('ru') }, labels.languageRu || 'Русский'),
          h('button', { type: 'button', style: S.button, 'aria-pressed': lang === 'en', onClick: () => onLangChange('en') }, labels.languageEn || 'English'),
          h('span', { style: S.meta, 'aria-live': 'polite' }, (labels.languageCurrent || 'Текущий язык') + ': ' + cur),
        ),
      )
    }

    function TweaksTab({ presets, roster, message, onStart, lang, onLangChange, strings }) {
      const live = roster ? new Map(roster.map((row) => [row.id, row])) : null
      return h('section', { style: S.section, 'data-spiral-tweaks': true },
        h('h2', { style: S.h2 }, 'Твики'),
        h(LanguageSection, { lang, onLangChange, strings }),
        h(ModelsHealthSection),
        h(GenuiTierSection),
        h(GenuiSessionSection),
        h('h3', { style: S.h3 }, 'Пресеты'),
        h('p', { style: S.meta }, 'Смена набора инструментов сбрасывает prefix-кэш провайдера; пресет применяется только к новой сессии.'),
        message ? h('p', { style: S.meta, role: 'status', 'aria-live': 'polite' }, message) : null,
        presets.length
          ? h('ul', { style: S.list }, presets.map((preset) => {
            const row = live ? live.get(preset.id) : undefined
            const unavailable = Boolean(live) && !row
            const broken = Boolean(row && row.broken)
            return h('li', { key: preset.id, style: S.row, 'data-preset': preset.id },
              h('div', { style: S.rowTop },
                h('b', { style: S.itemTitle }, preset.name),
                h('span', { style: S.badge }, `≈ ${fmtNum(preset.tokens)} токенов (оценка)`),
              ),
              h('div', { style: S.meta }, [preset.id, `инструментов ${preset.tools}`, preset.mcp ? 'MCP-шлюз' : 'без MCP'].join(' · ')),
              preset.description ? h('div', { style: S.noteText }, preset.description) : null,
              h('div', { style: S.mapRow },
                h('button', {
                  type: 'button', style: S.button, disabled: unavailable || broken,
                  onClick: () => onStart(preset.id),
                  title: unavailable ? 'Пресет не подключён в профиль — вставьте patch в профиль и перезапустите DSH' : '',
                }, `Новая сессия в режиме ${preset.name}`),
                live ? h('span', { style: S.badge }, unavailable ? 'не подключён' : broken ? 'сломан' : 'подключён') : null,
              ),
            )
          }))
          : h('p', { style: S.empty }, 'Каталог пресетов не найден.'),
        h(McpServersSection),
      )
    }

    async function getJson(url) {
      const res = await fetch(url, { credentials: 'same-origin', headers: { accept: 'application/json' } })
      const payload = await res.json()
      if (!res.ok || payload.ok !== true) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
      return payload
    }
    async function postJson(url, body) {
      const res = await fetch(url, {
        method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      })
      const payload = await res.json()
      if (!res.ok || payload.ok !== true) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
      return payload
    }

    function RetryError({ error, retryId, onRetry, disabled }) {
      return h('div', null,
        h('p', { style: S.error, role: 'alert' }, error),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, 'data-spiral-retry': retryId, onClick: onRetry, disabled: Boolean(disabled) }, 'Повторить'),
        ),
      )
    }
    function EconomyTab() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [group, setGroup] = useState('economy')
      const [eco, setEco] = useState(null)
      const [reg, setReg] = useState(null)
      const [loading, setLoading] = useState(false)
      async function load() {
        setLoading(true)
        try {
          try { setState(await getJson('/api/stratum-token-tweaks/state')); setError('') } catch (err) { setError(err.message) }
          try { setEco(await getJson('/api/stratum-spiral-home/economy')) } catch { /* значок экономии необязателен */ }
          try { setReg(await getJson('/api/stratum-spiral-home/reglament')) } catch { /* регламент необязателен */ }
        } finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      async function toggle(key, value) {
        setBusy(key); setError('')
        try {
          const j = await postJson('/api/stratum-token-tweaks/set', { key, value })
          setState((s) => ({ ...s, settings: j.settings, applied: j.applied }))
        } catch (err) { setError(err.message) } finally { setBusy('') }
      }
      if (!state) return h('section', { style: S.section, 'data-spiral-economy': true },
        h('h2', { style: S.h2 }, 'Экономия'),
        error ? h(RetryError, { error, retryId: 'economy', onRetry: load, disabled: loading }) : h('p', { style: S.empty }, 'Загрузка…'),
      )
      const settings = state.settings || {}
      const all = state.catalog || []
      const items = all.filter((item) => (item.group || 'economy') === group)
      const aiOn = all.filter((item) => item.group === 'ai' && settings[item.key] === true).length
      return h('section', { style: S.section, 'data-spiral-economy': true },
        h('h2', { style: S.h2 }, 'Экономия'),
        h('div', { style: S.gateBox, 'data-spiral-savings': true },
          h('div', { style: S.label }, 'Сэкономлено токенов схемы'),
          h('div', { style: S.savings }, eco && eco.savedTokens != null ? fmtNum(eco.savedTokens) + ' токенов' : 'нет данных'),
          h('div', { style: S.meta }, eco && eco.savedTokens != null
            ? `${fmtNum(eco.requests)} запросов за ${eco.days} дн. · схема сейчас ≈${fmtNum(eco.schemaTokens)} токенов против базовой ${fmtNum(eco.baselineSchema)} (замер docs/decisions/0019-token-economy.md)`
            : 'Нужны журналы сессий за 7 дней и хотя бы одна шапка запроса с инструментами.'),
          eco && eco.formula ? h('div', { style: S.meta }, 'Формула: ' + eco.formula) : null,
        ),
        h(ReglamentSavings, { data: reg }),
        h('p', { style: S.meta }, 'Галки экономии и локальной мини-ИИ перенесены сюда из отдельной панели. Компакция и обрезка применяются сразу, hot-list — в новой сессии.'),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: { ...S.iconBtn, ...(group === 'economy' ? S.iconBtnActive : {}) }, onClick: () => setGroup('economy') }, 'Экономия'),
          h('button', { type: 'button', style: { ...S.iconBtn, ...(group === 'ai' ? S.iconBtnActive : {}) }, onClick: () => setGroup('ai') }, 'ИИ-разгрузка' + (aiOn ? ' · ' + aiOn : '')),
        ),
        group === 'ai' ? h('p', { style: S.meta }, 'Локальная мини-ИИ (qwen2.5:1.5b, 0 токенов облака): черновики вне критического пути, при сбое детерминированный фолбэк.') : null,
        items.map((item) => h('div', { key: item.key, style: S.row },
          h('label', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start', cursor: 'pointer' } },
            h('input', { type: 'checkbox', checked: settings[item.key] === true, disabled: busy === item.key, 'aria-label': item.title, onChange: (e) => toggle(item.key, e.target.checked) }),
            h('span', null, h('b', null, item.title), h('div', { style: S.meta }, item.note)),
          ),
        )),
        error ? h(RetryError, { error, retryId: 'economy', onRetry: load, disabled: loading }) : null,
        h('p', { style: S.meta }, `Компакция: ${state.live?.compaction ? 'подключена' : 'нет'} · Прунер: ${state.live?.pruner ? 'подключён' : 'нет'} · файл var/token-tweaks.json · плагин ${state.version || '—'}`),
      )
    }

    const NO_AI_FIELDS = [
      ['verdict', 'Вердикт'], ['ruleGain', 'Что даст правило'], ['cost', 'Затрата'],
      ['analysis', 'Анализ'], ['maxWithoutAi', 'Максимально без ИИ'], ['needsAi', 'Где нужен ИИ'],
    ]

    function ChecksTab() {
      const [gate, setGate] = useState(null)
      const [gateError, setGateError] = useState('')
      const [busy, setBusy] = useState(false)
      const [text, setText] = useState('')
      const [win, setWin] = useState(null)
      const [noAiError, setNoAiError] = useState('')
      const [noAiBusy, setNoAiBusy] = useState(false)
      const [diet, setDiet] = useState(null)
      const [facts, setFacts] = useState(null)
      const [factsBusy, setFactsBusy] = useState(false)
      async function load() {
        try { const j = await getJson(GATE_API + '/state'); setGate(j.last || null); setGateError('') } catch (err) { setGateError(err.message) }
        try { const j = await getJson(NOAI_API + '/state'); if (j.window) setWin(j.window); if (!text && j.request) setText(j.request) } catch (err) { setNoAiError(err.message) }
        try { const j = await getJson(DIET_API); setDiet(j) } catch { setDiet(null) }
      }
      useEffect(() => { load() }, [])
      async function run(only) {
        setBusy(true); setGateError('')
        try { setGate(await postJson(GATE_API + '/run', only ? { only } : {})) } catch (err) { setGateError(err.message) } finally { setBusy(false) }
      }
      async function check() {
        setNoAiBusy(true); setNoAiError('')
        try { const j = await postJson(NOAI_API + '/check', { request: text }); setWin(j.window) } catch (err) { setNoAiError(err.message) } finally { setNoAiBusy(false) }
      }
      async function gather() {
        setFactsBusy(true); setFacts(null)
        try { setFacts(await getJson(GUARDS_API)) } catch (err) { setFacts({ ok: false, error: err.message }) } finally { setFactsBusy(false) }
      }
      const result = gate && gate.result ? gate.result : (gate && gate.total != null ? gate : null)
      const dietA = diet && diet.ok ? diet.analysis : null
      const factRows = facts && facts.ok && facts.facts ? [
        ['Карточка', String(facts.facts.cardPath || '—') + (Array.isArray(facts.facts.cardErrors) && facts.facts.cardErrors.length ? ' · ошибки: ' + facts.facts.cardErrors.join('; ') : '') + ' · пункт «Портал» в плане: ' + (facts.facts.planPortal ? 'есть' : 'НЕТ')],
        ['Портал', facts.facts.portal && facts.facts.portal.ok ? 'зелёный' : 'КРАСНЫЙ'],
        ['Ссылки', facts.facts.links && facts.facts.links.ok ? 'зелёные' : 'КРАСНЫЕ'],
        ['Простыми словами', facts.facts.blocks ? `шагов ${facts.facts.blocks.steps}, строк ${facts.facts.blocks.blocks}, без полной пары ${Array.isArray(facts.facts.blocks.unchecked) ? facts.facts.blocks.unchecked.length : 0}` : 'журнал сессии не найден'],
        ['Дерево', String(facts.facts.status || 'чисто')],
      ] : []
      return h('section', { style: S.section, 'data-spiral-checks': true },
        h('h2', { style: S.h2 }, 'Проверки'),
        h('p', { style: S.meta }, 'Бывшие «Гейт», «Красное окно», «Диета AGENTS» и «Факты стражей» — в одном месте. Без модели и без сети.'),
        h('h3', { style: S.h3 }, 'Проверка системы одним вызовом'),
        h('p', { style: S.meta }, 'Проверяет тесты плагинов, секреты, ссылки, каталог, реестр, бюджет, память, сессии, портал и AGENTS. Без модели и без сети.'),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => run() }, busy ? 'Проверяю…' : 'Проверить всё'),
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: () => run(['agents', 'agents-diet']) }, busy ? 'Проверяю…' : 'Только AGENTS'),
        ),
        gateError ? h('p', { style: S.error, role: 'alert' }, gateError) : null,
        result ? h('div', null,
          h('p', { style: S.status }, `Итог: ${result.passed}/${result.total} ok · ${result.wallMs != null ? result.wallMs + ' мс' : '—'} · ${result.ok ? 'зелёный' : 'есть ошибки'}`),
          (result.results || []).map((r) => h('div', { key: r.id, style: S.row },
            h('div', { style: S.rowTop }, h('span', null, (r.ok ? '✓ ' : '✗ ') + r.id), h('span', { style: S.meta }, r.summary || '')),
          )),
        ) : h('p', { style: S.empty }, 'Запусков ещё не было — нажмите «Проверить всё».'),
        h('h3', { style: S.h3 }, 'Можно ли без ИИ (красное окно)'),
        h('p', { style: S.meta }, 'Автоокно приходит само при запросе; здесь — ручной черновик. Красный — не запрет, а внимание: 1 токен — как 1 биткоин.'),
        h('textarea', { style: S.textarea, value: text, placeholder: 'Опишите просьбу…', 'aria-label': 'Текст просьбы', onChange: (e) => setText(e.target.value) }),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, disabled: noAiBusy || !text.trim(), onClick: check }, noAiBusy ? 'Проверяю…' : 'Проверить без ИИ'),
          h('span', { style: S.meta }, 'Локально, 0 токенов модели'),
        ),
        noAiError ? h('p', { style: S.error, role: 'alert' }, noAiError) : null,
        win ? h('div', { style: S.gateBox }, NO_AI_FIELDS.map(([key, label]) => h('div', { key, style: { display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px' } },
          h('span', { style: S.label }, label), h('span', { style: S.noteText }, String(win[key] ?? '—'))))) : h('p', { style: S.empty }, 'Введите просьбу — окно покажет вердикт, затрату и путь без ИИ.'),
        h('h3', { style: S.h3 }, 'Диета AGENTS.md'),
        h('p', { style: S.meta }, 'Недельный страж главного файла правил: размер, разделы и тренд — детерминированный отчёт, без модели.'),
        dietA ? h('div', null,
          h('p', { style: S.status }, `🧮 ${dietA.bytes} байт ≈ ${dietA.tokens} токенов, ${dietA.lines}/${dietA.maxLines} строк, ${dietA.sections} разделов — ${dietA.ok ? 'в норме' : 'РАЗДУТ'}`),
          diet.report ? h('pre', { style: { ...S.code, whiteSpace: 'pre-wrap', marginTop: '8px' } }, diet.report) : null,
        ) : h('p', { style: S.empty }, 'Нет данных — AGENTS.md не прочитан или маршрут недоступен.'),
        h('h3', { style: S.h3 }, 'Факты для стражей'),
        h('p', { style: S.meta }, 'Детерминированный бриф Логика, Навигатора и Методиста: карточка, портал, ссылки, «Простыми словами», дифф — собрано скриптом, судит только модель.'),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, disabled: factsBusy, onClick: gather }, factsBusy ? 'Собираю…' : 'Собрать факты'),
        ),
        facts && !facts.ok ? h('p', { style: S.error, role: 'alert' }, facts.error || 'не удалось собрать факты') : null,
        facts && facts.ok && facts.facts ? h('div', { style: S.gateBox }, factRows.map(([label, value]) => h('div', { key: label, style: { display: 'grid', gridTemplateColumns: '150px 1fr', gap: '8px' } },
          h('span', { style: S.label }, label), h('span', { style: S.noteText }, String(value))))) : null,
      )
    }

    function HandoffTab() {
      const [info, setInfo] = useState(null)
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')
      const [error, setError] = useState('')
      let sid = ''
      try { sid = new URLSearchParams(window.location.search).get('session') || '' } catch { sid = '' }
      useEffect(() => {
        const q = sid ? '?session=' + encodeURIComponent(sid) : ''
        getJson('/api/stratum-session-handoff/state' + q).then((j) => setInfo(j)).catch((err) => setError(err.message))
      }, [sid])
      async function reopen() {
        setBusy(true); setError(''); setMessage('')
        try {
          if (!actions.startSessionPrompt) throw new Error('uiWorkspace недоступен')
          const j = await postJson('/api/stratum-session-handoff/make', { sessionId: sid, target: 'docs' })
          actions.startSessionPrompt(j.prompt)
          setMessage('Новая сессия открыта; промт из handoff уже в поле ввода — нажмите Enter. Файл: ' + j.path)
        } catch (err) { setError(err.message) } finally { setBusy(false) }
      }
      const many = info && (info.reminder || info.messages >= 3 || info.requests >= 12)
      const threshold = info && info.thresholdPct ? info.thresholdPct : 65
      const why = info && info.reason === 'context' ? `контекст ${info.contextPct || 0}% (порог ${threshold}%)` : info && info.reason === 'window-tokens' ? `токены ${info.pressure || 0} / ${info.contextWindow || 0}` : info && info.reason === 'compacted' ? `контекст уже сжимался (${info.compactions || 1})` : info && info.reason === 'requests' ? `${info.requests || 0} запросов при ${info.pressure || 0} ток.` : info && info.reason === 'savings' ? `экономия ≈ ${info.savingsPerStep || 0} ток./шаг` : ''
      const budget = info ? `Контекст: ${info.contextPct || 0}% (${info.pressure || 0} / ${info.contextWindow || 0} ток., порог ${threshold}%) · кэш ${info.cachePct || 0}% · сообщений ${info.messages || 0} · запросов ${info.requests || 0} · сжатий ${info.compactions || 0}` : ''
      return h('section', { style: S.section, 'data-spiral-handoff': true },
        h('h2', { style: S.h2 }, 'Переход'),
        h('p', { style: S.meta }, 'Лайфхак: 1 вопрос = 1 сессия (1–3 шага). Переносите этап в новую сессию коротким handoff — старый контекст не потащится.'),
        h('div', { style: S.gateBox },
          info && info.verdict === 'time' ? `Пора переносить: ${why || 'порог достигнут'}.` : info && info.verdict === 'nudge' ? `Скоро переносить: ${why || 'близко к порогу'}.` : many ? 'Похоже, сессия уже длинная — хороший момент перейти.' : 'Можно переходить в любой момент.',
          info ? h('div', { style: S.meta }, budget) : null,
        ),
        h('button', { type: 'button', style: S.button, disabled: busy, onClick: reopen }, busy ? 'Готовлю handoff…' : 'Сделать переход'),
        message ? h('p', { style: S.status, role: 'status' }, message) : null,
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        h('p', { style: S.meta }, 'Handoff — карточка ≤40 строк в docs/sessions/YYYY-MM-DD-<тема>.md с полями «Цель/Сделано/Ветка-PR/Следующий шаг/Не трогать» и коротким промтом «Прочитай файл … и продолжай»; проходит check-session-card. Метрика — из журнала сессии (usage + contextWindow): DSH не отдаёт /context/token-meter. Модель — только если включена галка localAiHandoff (таймаут 12 с, иначе детерминированный фолбэк).'),
      )
    }

    function ScriptsTab({ scripts }) {
      const [query, setQuery] = useState('')
      const data = scripts || { total: 0, groups: [], switches: [], state: {} }
      const needle = query.trim().toLowerCase()
      const groups = (data.groups || []).map((g) => ({ name: g.name, items: (g.items || []).filter((item) => !needle || `${item.path} ${item.desc} ${item.kind}`.toLowerCase().includes(needle)) })).filter((g) => g.items.length)
      const totalVisible = groups.reduce((n, g) => n + g.items.length, 0)
      return h('section', { style: S.section, 'data-spiral-scripts': true },
        h('h2', { style: S.h2 }, 'Скрипты'),
        h('p', { style: S.meta }, `Каталог scripts/ из docs/scripts/registry.json: ${data.total || 0} файлов, выключателей ${(data.switches || []).length}. Только чтение; переключатели — на странице портала «Скрипты».`),
        h('input', { type: 'search', value: query, style: S.search, placeholder: 'Поиск по пути, виду, назначению', 'aria-label': 'Поиск скриптов', onChange: (e) => setQuery(e.target.value) }),
        (data.switches || []).length ? h('div', { style: { marginTop: '10px' } },
          h('h3', { style: S.h3 }, 'Выключатели'),
          h('ul', { style: S.list }, data.switches.map((sw) => h('li', { key: sw.id, style: S.row },
            h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, sw.title || sw.id), h('span', { style: S.badge }, data.state && data.state[sw.id] === false ? 'выкл' : 'вкл')),
            h('div', { style: S.meta }, `${sw.kind || '—'} · ${sw.entry || ''}`),
          ))),
        ) : null,
        h('h3', { style: S.h3 }, `Все скрипты · ${totalVisible}`),
        groups.length ? groups.map((group) => h('div', { key: group.name, style: { marginTop: '10px' } },
          h('b', null, `${group.name} · ${group.items.length}`),
          h('ul', { style: S.list }, group.items.slice(0, 400).map((item) => h('li', { key: item.path, style: S.row },
            h('div', { style: S.rowTop }, h('code', { style: S.code }, item.path), h('span', { style: S.badge }, item.kind || '—')),
            item.desc ? h('div', { style: S.meta }, item.desc) : null,
          ))),
        )) : h('p', { style: S.empty }, 'Ничего не найдено или каталог пуст.'),
      )
    }

    function SelfdevTab({ initial }) {
      const [data, setData] = useState(initial || null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [form, setForm] = useState({ title: '', url: '', why: '', gain: '' })
      const [view, setView] = useState('candidates')
      async function load() {
        try { setData(await getJson('/api/stratum-spiral-home/selfdev')); setError('') } catch (err) { setError(err.message) }
      }
      useEffect(() => { load() }, [])
      async function send(payload, tag) {
        setBusy(tag || 'add'); setError('')
        try { setData(await postJson('/api/stratum-spiral-home/selfdev/set', payload)); return true } catch (err) { setError(err.message); return false } finally { setBusy('') }
      }
      const stages = (data && data.stages && data.stages.length) ? data.stages : SELFDEV_STAGES
      const items = (data && data.items) || []
      const analysis = (data && data.analysis) || { events: { total: 0, sessions: 0, topTypes: [] }, suggestions: [], debts: [], notes: [] }
      const onSubmit = async (e) => {
        if (e && e.preventDefault) e.preventDefault()
        if (!form.title.trim()) return
        const ok = await send({ action: 'add', title: form.title, url: form.url, why: form.why, gain: form.gain })
        if (ok) setForm({ title: '', url: '', why: '', gain: '' })
      }
      const onGate = (id, stage, checked) => send({ action: 'gate', id, stage, checked }, `${id}:${stage}`)
      const live = items.filter((i) => i.gates && i.gates.deploy && i.gates.deploy.done)
      const visible = view === 'live' ? live : items
      return h('section', { style: S.section, 'data-spiral-selfdev': true },
        h('h2', { style: S.h2 }, 'Саморазвитие'),
        h('p', { style: S.meta }, 'Поток: отбор мыслей → испытание → внедрение → боевая вкладка. На каждом этапе нужна галка человека; у каждой галки написано, почему она нужна и что даст. Источники — только первоисточники (документация, RFC, код, научные публикации).'),
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        h('h3', { style: S.h3 }, 'Анализ работы с чатами (0 ИИ)'),
        h('p', { style: S.meta }, `Событий за ${analysis.days || 7} дн.: ${analysis.events?.total || 0} · сессий: ${analysis.events?.sessions || 0} · подсказок: ${(analysis.suggestions || []).length}. Разбор детерминированный: события шины, заметки сессий, открытые долги.`),
        (analysis.suggestions || []).length ? h('ul', { style: S.list }, analysis.suggestions.map((row) => h('li', { key: row.id, style: S.row },
          h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, row.title), h('span', { style: S.badge }, row.source || 'подсказка')),
          h('div', { style: S.meta }, row.why),
          h('div', { style: S.meta }, `Что даст: ${row.gain} · ${row.evidence || ''}`),
          h('button', { type: 'button', style: S.button, disabled: Boolean(busy), onClick: () => send({ action: 'add', title: row.title, url: '', why: row.why, gain: row.gain }, 'suggest:' + row.id) }, 'В отбор'),
        ))) : h('p', { style: S.empty }, 'Подсказок пока нет: нужны повторяющиеся события или открытые долги.'),
        h('h3', { style: S.h3 }, 'Добавить кандидата'),
        h('form', { onSubmit },
          h('div', { style: S.field }, h('label', { style: S.label }, 'Что за приём или функция'),
            h('input', { style: S.input, 'aria-label': 'Что за приём или функция', value: form.title, placeholder: 'Например: кэш ответов для повторных проверок', 'onChange': (e) => setForm({ ...form, title: e.target.value }) })),
          h('div', { style: S.field }, h('label', { style: S.label }, 'Ссылка на первоисточник (необязательно)'),
            h('input', { style: S.input, 'aria-label': 'Ссылка на первоисточник', value: form.url, placeholder: 'https://…', 'onChange': (e) => setForm({ ...form, url: e.target.value }) })),
          h('div', { style: S.field }, h('label', { style: S.label }, 'Зачем нам это'),
            h('textarea', { style: S.textarea, 'aria-label': 'Зачем нам это', value: form.why, placeholder: 'Почему отобрали и какую проблему решает', 'onChange': (e) => setForm({ ...form, why: e.target.value }) })),
          h('div', { style: S.field }, h('label', { style: S.label }, 'Что даст'),
            h('textarea', { style: S.textarea, 'aria-label': 'Что даст', value: form.gain, placeholder: 'Ожидаемая польза и как её измерим', 'onChange': (e) => setForm({ ...form, gain: e.target.value }) })),
          h('div', { style: S.buttons }, h('button', { type: 'submit', style: S.button, disabled: Boolean(busy) || !form.title.trim() }, busy === 'add' ? 'Добавляю…' : 'Добавить в отбор')),
        ),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: { ...S.iconBtn, ...(view === 'candidates' ? S.iconBtnActive : {}) }, onClick: () => setView('candidates'), 'data-selfdev-view': 'candidates' }, `Кандидаты · ${items.length}`),
          h('button', { type: 'button', style: { ...S.iconBtn, ...(view === 'live' ? S.iconBtnActive : {}) }, onClick: () => setView('live'), 'data-selfdev-view': 'live' }, `Боевая · ${live.length}`),
        ),
        h('h3', { style: S.h3 }, view === 'live' ? `Боевая вкладка · ${live.length}` : `Кандидаты · ${items.length}`),
        visible.length ? h('ul', { style: S.list }, visible.map((item) => h('li', { key: item.id, style: S.row },
          h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, item.title), h('span', { style: S.badge }, item.sourceKind || 'источник не указан')),
          item.url ? h('a', { href: item.url, target: '_blank', rel: 'noreferrer', style: S.cardLink }, item.url) : h('span', { style: S.meta }, 'без ссылки'),
          item.why ? h('div', { style: S.meta }, 'Зачем: ' + item.why) : null,
          item.gain ? h('div', { style: S.meta }, 'Что даст: ' + item.gain) : null,
          h('div', { style: S.gateBox }, stages.map((stage, i) => {
            const gate = (item.gates && item.gates[stage.id]) || { done: false, at: '' }
            const locked = i > 0 && !(item.gates && item.gates[stages[i - 1].id] && item.gates[stages[i - 1].id].done)
            return h('div', { key: stage.id, style: { marginTop: i ? '8px' : '0' } },
              h('label', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start', cursor: locked ? 'not-allowed' : 'pointer' } },
                h('input', { type: 'checkbox', checked: Boolean(gate.done), disabled: Boolean(busy) || locked, 'aria-label': `${stage.title}: ${item.title}`, onChange: (e) => onGate(item.id, stage.id, e.target.checked) }),
                h('span', null,
                  h('b', null, `${i + 1}. ${stage.title}`), gate.at ? h('span', { style: S.meta }, ` · ${formatTime(gate.at)}`) : null,
                  h('div', { style: S.meta }, `Почему: ${stage.why}`),
                  h('div', { style: S.meta }, `Что даст: ${stage.gain}`),
                  locked ? h('div', { style: S.meta }, 'Сначала галка предыдущего этапа.') : null,
                ),
              ),
            )
          })),
          item.gates && item.gates.deploy && item.gates.deploy.done ? h('span', { style: S.badge }, 'на боевой вкладке') : null,
        ))) : h('p', { style: S.empty }, view === 'live' ? 'Внедрённых приёмов пока нет.' : 'Кандидатов пока нет — добавьте из подсказок или формой.'),
        h('p', { style: S.meta }, `Источники правды: ${(data && data.truthSources || []).join(' · ') || 'официальная документация, RFC, код, научные публикации'}.`),
      )
    }

    function HistoryTab({ history }) {
      const data = history || { ops: [], files: [] }
      return h('section', { style: S.section, 'data-spiral-history': true },
        h('h2', { style: S.h2 }, 'Журнал изменений'),
        h('p', { style: S.meta }, 'Выкладки и откаты — из реального var/ops-journal.log; карточки изменений — из docs/history. Только чтение.'),
        h('h3', { style: S.h3 }, 'Выкладки и откаты'),
        (data.ops || []).length ? h('ul', { style: S.list }, data.ops.map((row, i) => h('li', { key: `${row.at}-${i}`, style: S.row },
          h('div', { style: S.rowTop }, h('code', { style: S.code }, row.status || '—'), h('span', { style: S.badge }, row.rollback ? 'откат/сбой' : 'операция')),
          h('div', { style: S.meta }, `${row.name || '—'} · ${formatTime(row.at)}`),
        ))) : h('p', { style: S.empty }, 'Записей о выкладках пока нет.'),
        h('h3', { style: S.h3 }, 'Карточки изменений'),
        (data.files || []).length ? h('ul', { style: S.list }, data.files.map((row) => h('li', { key: row.name, style: S.row },
          h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, row.title), h('span', { style: S.badge }, row.date)),
          h('div', { style: S.meta }, row.name),
        ))) : h('p', { style: S.empty }, 'Карточек docs/history пока нет.'),
      )
    }

    function UpdatesTab() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState('')
      const [msg, setMsg] = useState('')
      const [loading, setLoading] = useState(false)
      async function load() {
        setLoading(true)
        try { setData(await getJson('/api/stratum-spiral-home/updates')); setError('') } catch (err) { setError(err.message) } finally { setLoading(false) }
      }
      useEffect(() => { load() }, [])
      async function act(action) {
        setBusy(action); setError(''); setMsg('')
        try {
          const j = await postJson('/api/stratum-spiral-home/updates/set', { action })
          setData(j)
          if (action === 'prepare') setMsg(j.prepared && j.prepared.ok ? 'Система готова к обновлению — проверки зелёные.' : 'Подготовка записана; есть незакрытые проверки.')
          else setMsg(j.request ? 'Заявка записана. Обновление DSH выполняется скриптом на хосте после подтверждения владельца.' : '')
        } catch (err) { setError(err.message) } finally { setBusy('') }
      }
      if (!data) return h('section', { style: S.section, 'data-spiral-updates': true },
        h('h2', { style: S.h2 }, 'Обновления DSH'),
        error ? h(RetryError, { error, retryId: 'updates', onRetry: load, disabled: Boolean(busy) || loading }) : h('p', { style: S.empty }, 'Загрузка…'),
      )
      const news = data.news
      const checks = data.checks || []
      return h('section', { style: S.section, 'data-spiral-updates': true },
        h('div', { style: S.rowTop },
          h('div', {}, h('h2', { style: S.h2 }, 'Обновления DSH'), h('p', { style: S.meta }, 'Готовим систему к обновлению ядра DSH заранее: что нового, что планируют, что мешает и что уже проверено.')),
          h('button', { type: 'button', style: S.button, onClick: load, disabled: Boolean(busy) || loading }, 'Обновить данные'),
        ),
        error ? h(RetryError, { error, retryId: 'updates', onRetry: load, disabled: Boolean(busy) || loading }) : null,
        h('div', { style: S.kpi },
          h('div', { style: S.kpiCard }, h('div', { style: S.label }, 'Сейчас'), h('div', { style: S.kpiValue }, data.current ? data.current.version : '—'), h('div', { style: S.meta }, data.current?.node ? `Node: ${data.current.node}` : 'версия DSH не прочитана')),
          h('div', { style: S.kpiCard }, h('div', { style: S.label }, 'Доступно'), h('div', { style: S.kpiValue }, data.target || '—'), h('div', { style: S.meta }, news && news.fetchedAt ? `npm-новости ${formatTime(news.fetchedAt)}` : 'новости ещё не собраны')),
          h('div', { style: S.kpiCard }, h('div', { style: S.label }, 'Готовность'), h('div', { style: S.kpiValue }, data.ready ? 'готова' : 'не готова'), h('div', { style: S.meta }, data.canUpdate ? 'можно запрашивать обновление' : 'сначала «Подготовить систему»')),
        ),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, disabled: Boolean(busy), onClick: () => act('prepare') }, busy === 'prepare' ? 'Готовлю…' : 'Подготовить систему к обновлению'),
          h('button', { type: 'button', style: S.button, disabled: Boolean(busy) || !data.canUpdate, onClick: () => act('update'), title: data.canUpdate ? 'Запросить обновление DSH' : 'Активна после зелёной подготовки системы' }, busy === 'update' ? 'Записываю…' : 'Обновить DSH'),
        ),
        msg ? h('p', { style: S.status, role: 'status' }, msg) : null,
        h('h3', { style: S.h3 }, 'Что нового и что планируют'),
        news ? h('div', { style: S.gateBox },
          h('div', { style: S.meta }, `npm: latest ${news.latest || '—'} · next ${news.next || '—'} · собрано ${formatTime(news.fetchedAt)}`),
          (news.versions || []).length ? h('ul', { style: S.list }, news.versions.slice(0, 8).map((v) => h('li', { key: v.version, style: S.row }, h('code', { style: S.code }, v.version), h('span', { style: S.meta }, v.time ? ' ' + formatTime(v.time) : '')))) : null,
        ) : h('p', { style: S.empty }, 'Новостей npm ещё нет: выполните node scripts/dsh-update-news.mjs (0 ИИ, сеть только к npm-реестру).'),
        (data.docs || []).map((row) => h('div', { key: row.file, style: S.gateBox }, h('b', null, row.title), h('div', { style: S.meta }, row.excerpt), h('div', { style: S.meta }, row.file))),
        h('h3', { style: S.h3 }, 'Проверки готовности'),
        h('ul', { style: S.list }, checks.map((c) => h('li', { key: c.id, style: S.row },
          h('div', { style: S.rowTop }, h('span', { style: c.ok ? S.okTag : S.warnTag }, (c.ok ? '✓ ' : '✗ ') + c.label), h('span', { style: S.meta }, c.detail || '')),
        ))),
        (data.caps || []).length ? h('div', null,
          h('h3', { style: S.h3 }, 'Ограничения плагинов на ядро DSH'),
          h('ul', { style: S.list }, data.caps.map((c, i) => h('li', { key: `${c.plugin}-${c.dep}-${i}`, style: S.row },
            h('div', { style: S.rowTop }, h('b', { style: S.itemTitle }, c.plugin), h('span', { style: c.blocks ? S.warnTag : S.badge }, c.blocks ? 'блокирует цель' : 'проверить')),
            h('div', { style: S.meta }, `${c.dep} ${c.range}${c.target ? ` · цель ${c.target}` : ''}`),
          ))),
        ) : null,
        data.prepared ? h('p', { style: S.meta }, `Подготовка: ${formatTime(data.prepared.at)} · ${data.prepared.ok ? 'зелёная' : 'есть замечания'}`) : null,
        data.request ? h('p', { style: S.meta }, `Заявка на обновление: ${formatTime(data.request.at)} · ${data.request.status || ''}`) : null,
        h('p', { style: S.meta }, data.command || ''),
      )
    }

    function SchemeBlock({ block, depth }) {
      const children = block.children || []
      const level = depth || 0
      const items = []
      children.forEach((child, i) => {
        if (i > 0) items.push(h('span', { key: `conn-${child.id || i}`, style: S.connector, 'aria-hidden': true }, level === 0 ? '↓' : '→'))
        items.push(h(SchemeBlock, { key: child.id || child.title || i, block: child, depth: level + 1 }))
      })
      return h('div', { style: level === 0 ? S.boxRoot : S.box, 'data-scheme-box': block.id || block.title },
        h('div', { style: S.rowTop },
          h('b', { style: S.itemTitle }, block.title),
          block.meta ? h('span', { style: S.badge }, block.meta) : null,
        ),
        block.note ? h('div', { style: S.meta }, block.note) : null,
        children.length ? h('div', { style: level === 0 ? S.boxRow : S.boxChildren }, items) : null,
      )
    }

    function SchemeTab() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const [healthMsg, setHealthMsg] = useState('')
      async function load() {
        try { setData(await getJson('/api/stratum-spiral-home/scheme')); setError('') } catch (err) { setError(err.message) }
      }
      useEffect(() => { load() }, [])
      async function runHealth() {
        setBusy(true); setHealthMsg('')
        try {
          const j = await postJson('/api/stratum-one-gate/run', {})
          const r = j.result || {}
          setHealthMsg(`Проверка системы: ${r.passed || 0}/${r.total || 0} ok · ${r.ok ? 'зелёный' : 'есть ошибки'} · ${r.wallMs || 0} мс`)
          await load()
        } catch (err) { setError(err.message) } finally { setBusy(false) }
      }
      if (!data) return h('section', { style: S.section, 'data-spiral-scheme': true }, h('h2', { style: S.h2 }, 'Блок-схема Spiral UI'), error ? h('p', { style: S.error, role: 'alert' }, 'Блок-схема недоступна: ' + error) : h('p', { style: S.empty }, 'Загрузка…'))
      const math = data.mathShare || {}
      const health = data.health || { checks: [], passed: 0, total: 0 }
      const one = data.oneGate
      return h('section', { style: S.section, 'data-spiral-scheme': true },
        h('div', { style: S.rowTop },
          h('div', {},
            h('h2', { style: S.h2 }, 'Блок-схема Spiral UI'),
            h('p', { style: S.meta }, `${data.site?.domain || 'spiral.stratum.is'} · «${sloganOf(data)}» · версия ${data.version || '—'} · коммит ${data.stamp?.short || '—'} · ${data.stamp?.date ? formatTime(data.stamp.date) : formatTime(data.generatedAt)}`),
          ),
          h('button', { type: 'button', style: S.button, onClick: load }, 'Обновить схему'),
        ),
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
        h('div', { style: S.kpi },
          h('div', { style: S.kpiCard },
            h('div', { style: S.label }, 'Математика вместо ИИ'),
            h('div', { style: S.kpiValue, 'data-math-share': true }, math.percent == null ? 'нет данных' : math.percent + '%'),
            h('div', { style: S.meta }, math.percent == null ? (math.reason || 'журналы недоступны') : `локальных операций ${math.localOps} · запросов к модели ${math.aiRequests} за ${math.days} дн.`),
          ),
          h('div', { style: S.kpiCard },
            h('div', { style: S.label }, 'Здоровье модулей'),
            h('div', { style: S.kpiValue }, `${health.passed}/${health.total}`),
            h('div', { style: S.meta }, health.ok ? 'все автопроверки зелёные' : 'есть замечания — смотрите список ниже'),
          ),
          h('div', { style: S.kpiCard },
            h('div', { style: S.label }, 'Последняя проверка системы'),
            h('div', { style: S.kpiValue }, one ? `${one.passed}/${one.total}` : '—'),
            h('div', { style: S.meta }, one ? `${one.ok ? 'зелёная' : 'есть ошибки'} · ${formatTime(one.at)}` : 'ещё не запускалась'),
          ),
        ),
        h('div', { style: S.gateBox },
          h('b', null, 'Как считается доля математики'),
          h('div', { style: S.meta }, math.formula || 'localOps / (localOps + aiRequests) × 100'),
          h('div', { style: S.meta }, math.explain || ''),
          h('div', { style: S.meta }, 'Источник: фактические журналы проекта и сессий; нет данных — показываем «нет данных», а не ноль.'),
        ),
        h('h3', { style: S.h3 }, 'Автопроверка здоровья'),
        h('div', { style: S.buttons },
          h('button', { type: 'button', style: S.button, disabled: busy, onClick: runHealth }, busy ? 'Проверяю…' : 'Проверить здоровье сейчас'),
          healthMsg ? h('span', { style: S.meta, role: 'status' }, healthMsg) : null,
        ),
        h('ul', { style: S.list }, (health.checks || []).map((check) => h('li', { key: check.id, style: S.row },
          h('div', { style: S.rowTop }, h('span', { style: check.ok ? S.okTag : S.warnTag }, (check.ok ? '✓ ' : '✗ ') + check.label), h('span', { style: S.meta }, check.detail || '')),
        ))),
        h('p', { style: S.meta }, `Автопроверка: ${formatTime(health.at)} · без модели и без сети.`),
        h('h3', { style: S.h3 }, 'Логическая блок-схема проекта'),
        h('p', { style: S.meta }, 'Большая внешняя рамка — DeepSeek Harness (DSH). Внутри — блоки, в блоках — ещё блоки; стрелки показывают, что откуда идёт.'),
        h('div', { style: S.tree, 'data-scheme-diagram': true }, data.root ? h(SchemeBlock, { block: data.root, depth: 0 }) : h('p', { style: S.empty }, 'Корень схемы не получен.')),
        h('h3', { style: S.h3 }, 'Связки и потоки'),
        h('ul', { style: S.flowList }, (data.flows || []).map((flow, i) => h('li', { key: i, style: S.meta }, flow))),
        h('p', { style: S.meta }, 'DeepSeek Harness (DSH) и его логотип остаются на своём месте — на нём система и работает.')
      )
    }
    function sloganOf(data) { return (data && data.site && data.site.slogan) || 'Математика внутри' }
    function sessionCandidates(sessions, work) {
      const stop = new Set(['сессия', 'сессии', 'сессию', 'работа', 'работы', 'карточка', 'карточки', 'диспетчер', 'спираль', 'spiral', 'docs', 'sessions', '2026', 'декабря', 'ноября'])
      const words = (text) => String(text || '').toLowerCase().replace(/[^a-zа-яё0-9]+/g, ' ').split(/\s+/).filter((word) => word.length > 3 && !stop.has(word))
      const target = new Set(words([work && work.title, work && work.file].join(' ')))
      if (!target.size) return []
      const scored = []
      for (const session of Array.isArray(sessions) ? sessions : []) {
        const values = (session.projections && session.projections.values) || {}
        const goal = values.goal && values.goal.goal && values.goal.goal.objective
        const title = values.title || ''
        const set = new Set(words([title, goal, session.sessionId].join(' ')))
        let score = 0
        for (const word of target) if (set.has(word)) score++
        if (!score) continue
        scored.push({ id: session.sessionId || '', title: title || 'без названия', goal: goal || '', updatedAt: session.updatedAt || 0, running: session.running === true, score })
      }
      scored.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
      return scored.slice(0, 8)
    }

    async function requestSessionList(fetchImpl) {
      const res = await fetchImpl(SESSIONS_API, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: 'spiral-sessions', method: 'session/list', payload: { args: { _request: {} } } }),
      })
      const payload = await res.json().catch(() => null)
      const items = payload && payload.type === 'server-response' && payload.result && payload.result.ok === true && payload.result.value && Array.isArray(payload.result.value.items) ? payload.result.value.items : null
      if (!res.ok || !items) {
        const reason = payload && payload.result && payload.result.error ? (payload.result.error.message || payload.result.error.code || 'ошибка session/list') : `session/list ответил ${res.status}`
        throw new Error(String(reason))
      }
      return items
    }

    function renderDispatcherBody(data, ui = {}) {
      const q = data.quotas || {}
      const limits = data.limits || {}
      const works = Array.isArray(data.works) ? data.works : []
      const questions = Array.isArray(data.questions) ? data.questions : []
      const claims = Array.isArray(data.claims) ? data.claims : []
      const prs = Array.isArray(data.prs) ? data.prs : []
      const ledger = data.ledger || { present: false, open: 0, items: [], source: 'inbox/duty/ledger.md' }
      const debts = Array.isArray(ledger.items) ? ledger.items : []
      const states = q.byState || {}
      const openQuestionsCount = questions.filter((item) => (item.status || 'open') === 'open').length
      const expiredQuestionsCount = questions.filter((item) => item.status === 'expired').length
      const active = ui.filter || 'all'
      const onFilter = typeof ui.onFilter === 'function' ? ui.onFilter : () => {}
      const onOpenWork = typeof ui.onOpenWork === 'function' ? ui.onOpenWork : () => {}
      const onOpenClaim = typeof ui.onOpenClaim === 'function' ? ui.onOpenClaim : () => {}
      const onOpenSession = typeof ui.onOpenSession === 'function' ? ui.onOpenSession : () => {}
      const pick = ui.pick || null
      const message = ui.message || ''
      const rowDouble = (handler) => (event) => {
        if (event && event.target && typeof event.target.closest === 'function' && event.target.closest('button')) return
        handler()
      }
      const filterButton = (id, label, value, limit, count) => {
        const bad = Number.isFinite(limit) && value > limit
        const selected = active === id
        const shown = count == null ? value : count
        const text = `${label} ${shown}` + (Number.isFinite(limit) ? `/${limit}` : '') + (count != null && count !== value ? ` (счётчик ${value})` : '') + (bad ? ' — превышено' : '')
        return h('button', {
          key: id, type: 'button', 'data-dispatcher-filter': id, 'aria-pressed': selected,
          style: { ...S.button, minHeight: '28px', padding: '3px 10px', fontSize: '12.5px', fontWeight: selected || bad ? 600 : 400, borderColor: selected || bad ? 'var(--dsw-alias-label-primary, #111)' : 'var(--dsw-alias-border-l1, #d0d0d0)', ...(bad ? { color: 'var(--dsw-alias-label-danger, #b00020)' } : {}) },
          onClick: () => onFilter(selected ? 'all' : id),
          title: selected ? 'Показать все работы' : 'Фильтр: ' + label,
        }, text)
      }
      const openButton = (label, onClick, disabled, key) => h('button', {
        key: key || 'open', type: 'button', style: S.button, onClick, disabled: !!disabled, 'data-dispatcher-open': true,
      }, label)
      const candidateBlock = (key) => {
        if (!pick || pick.key !== key) return null
        if (pick.loading) return h('p', { style: S.meta, 'data-dispatcher-candidates': true, 'aria-live': 'polite' }, 'Загружаю список сессий…')
        if (pick.error) return h('p', { style: S.error, role: 'alert', 'data-dispatcher-candidates': true }, pick.error)
        const list = Array.isArray(pick.candidates) ? pick.candidates : []
        return h('div', { 'data-dispatcher-candidates': true, style: { display: 'grid', gap: '6px', marginTop: '6px' } },
          h('p', { style: S.meta }, 'Карточка не хранит id сессии. Похожие сессии — выберите вручную:'),
          list.length
            ? h('ul', { style: S.list }, list.map((item) => h('li', { key: item.id, style: S.row, 'data-dispatcher-candidate': item.id },
              h('div', { style: S.rowTop },
                h('b', { style: S.itemTitle }, `${item.running ? '● ' : ''}${item.title}`),
                h('span', { style: S.meta }, `${item.id.slice(0, 18)}… · ${formatTime(item.updatedAt)} · совпадений ${item.score}`),
              ),
              item.goal ? h('div', { style: S.meta }, item.goal) : null,
              h('div', {}, openButton('Открыть сессию', () => onOpenSession(item.id, item.title), false, 'candidate-open')),
            )))
            : h('p', { style: S.empty }, 'Похожих сессий не найдено — откройте нужную сессию из списка DSH вручную.'),
        )
      }
      const worksView = works.length
        ? h('ol', { style: S.list }, works.map((work) => {
          const key = work.file || ('pr-' + (work.prNumber || work.order))
          return h('li', {
            key, style: S.row, 'data-dispatcher-work': key,
            onDoubleClick: rowDouble(() => onOpenWork(work)),
            title: work.session ? 'Двойной клик — открыть чат сессии' : 'Двойной клик — выбрать сессию вручную',
          },
            h('div', { style: { ...S.rowTop, flexWrap: 'wrap', minWidth: 0 } },
              h('b', {}, `${work.order || work.rank}. ${work.title}`),
              h('span', { style: S.meta }, [`шаг ${work.order || work.rank}`, `приоритет ${work.rank}`, work.kind, work.state, work.lastTouched].filter(Boolean).join(' · ')),
            ),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, work.reason || ''),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, [
              work.debts && work.debts.present ? `долги ${work.debts.open ? 'открыты: ' + work.debts.open : '0'}` : 'долги: нет раздела «Долги»',
              `PR: ${work.pr || 'нет'}${work.prState ? ' (' + work.prState + ')' : ''}`,
              `карточка: ${work.cardMissing ? 'нет' : (work.state === 'archived' ? 'архив' : (work.state || 'не архив'))}`,
              `заявка: ${Array.isArray(work.claim) && work.claim.length ? work.claim.join(', ') : 'нет'}`,
              `ветка/дерево: ${work.branch ? (work.worktreeExists ? 'дерево есть' : 'дерева нет') : 'нет данных'}`,
            ].join(' · ')),
            h('div', { style: S.mapRow },
              openButton(work.session ? 'Открыть сессию' : 'Выбрать сессию', () => onOpenWork(work), false, 'work-open'),
              work.session ? null : h('span', { style: S.meta }, 'id сессии не записан в карточке'),
            ),
            candidateBlock(key),
          )
        }))
        : h('p', { style: S.empty }, 'Очередь работ пуста.')
      const prsView = prs.length
        ? h('ul', { style: S.list }, prs.map((pr) => {
          const key = 'pr-' + pr.number
          const work = { key, title: 'PR #' + pr.number + ' ' + pr.title, file: pr.card, session: pr.session, order: pr.number }
          return h('li', { key, style: S.row, 'data-dispatcher-pr': pr.number, onDoubleClick: rowDouble(() => onOpenWork(work)), title: 'Двойной клик — открыть сессию или выбрать вручную' },
            h('div', { style: { ...S.rowTop, flexWrap: 'wrap', minWidth: 0 } },
              h('b', {}, `#${pr.number} · ${pr.title || 'без названия'}`),
              h('span', { style: S.meta }, [pr.draft ? 'черновик' : '', pr.checks ? 'проверки: ' + pr.checks : '', pr.review ? 'ревью: ' + pr.review : ''].filter(Boolean).join(' · ')),
            ),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere' } }, [pr.branch, pr.card].filter(Boolean).join(' · ')),
            h('div', { style: S.mapRow },
              pr.url ? h('a', { href: pr.url, target: '_blank', rel: 'noreferrer', style: S.linkButton }, 'PR на GitHub') : null,
              openButton(pr.session ? 'Открыть сессию' : 'Выбрать сессию', () => onOpenWork(work), false, 'pr-open'),
            ),
            candidateBlock(key),
          )
        }))
        : h('p', { style: S.empty }, 'Открытых PR в снимке нет.')
      const claimsView = claims.length
        ? h('ul', { style: S.list }, claims.map((claim) => {
          const key = 'claim-' + claim.id
          const work = { key, title: claim.topic || 'заявка', session: claim.session || '' }
          return h('li', {
            key, style: S.row, 'data-dispatcher-claim': claim.id,
            onDoubleClick: rowDouble(() => onOpenClaim(work)), title: 'Двойной клик — открыть чат сессии или выбрать вручную',
          },
            h('div', { style: S.rowTop }, h('b', {}, claim.topic || 'без темы'), h('span', { style: S.meta }, `${claim.ageMin ?? '—'} мин · осталось ${claim.remainingMin ?? '—'} мин`)),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere' } }, [claim.session, (claim.paths || []).join(', ')].filter(Boolean).join(' · ')),
            h('div', {}, openButton(claim.session ? 'Открыть сессию' : 'Выбрать сессию', () => onOpenClaim(work), false, 'claim-open')),
            candidateBlock(key),
          )
        }))
        : h('p', { style: S.empty }, 'Живых заявок нет.')
      const debtsView = debts.length
        ? h('ul', { style: S.list }, debts.map((item) => h('li', { key: 'debt-' + item.line, style: S.row, 'data-dispatcher-debt': item.line },
            h('div', { style: { ...S.rowTop, flexWrap: 'wrap', minWidth: 0 } },
              h('b', {}, (item.priority || 'без приоритета') + ' · ' + (item.date || 'без даты') + ' · строка ' + item.line),
              h('span', { style: S.meta }, item.importance || ''),
            ),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere' } }, 'Что это: ' + (item.what || item.text || '—')),
            h('div', { style: { ...S.meta, overflowWrap: 'anywhere' } }, 'Подробности и что сделать: ' + (item.details || '—')),
            h('div', { style: S.meta }, item.purpose || ('Источник: строка ' + item.line + ' в ' + (ledger.source || 'inbox/duty/ledger.md'))),
          )))
        : h('p', { style: S.meta }, ledger.present ? 'Открытых долгов нет.' : 'Хост не передал данные о долгах (ledger).')
      const questionsView = questions.length
        ? h('ul', { style: S.list }, questions.map((item, index) => {
          const key = 'q-' + (item.id || index)
          const work = { key, title: item.text || 'вопрос', session: item.session || '' }
          return h('li', { key, style: S.row, 'data-dispatcher-question': item.id || String(index), onDoubleClick: rowDouble(() => onOpenWork(work)), title: 'Двойной клик — открыть чат сессии или выбрать вручную' },
            h('div', { style: S.rowTop }, h('b', {}, item.text || 'вопрос'), h('span', { style: S.meta }, `${item.status || 'open'} · TTL ${item.ttlDays ?? '—'} дн.`)),
            item.card ? h('div', { style: S.meta }, item.card) : null,
            Array.isArray(item.options) && item.options.length ? h('div', { style: S.meta }, 'варианты: ' + item.options.join(' | ')) : null,
            item.recommend ? h('div', { style: S.meta }, 'рекомендация: ' + item.recommend) : null,
            h('div', {}, openButton(item.session ? 'Открыть сессию' : 'Выбрать сессию', () => onOpenWork(work), false, 'q-open')),
            candidateBlock(key),
          )
        }))
        : h('p', { style: S.meta }, 'Открытых вопросов нет.')
      const listView = active === 'pr' ? prsView : active === 'claims' ? claimsView : active === 'questions' ? questionsView : active === 'debts' ? debtsView : worksView
      const watchdog = data.watchdog || { present: false }
      const watchdogView = watchdog.present
        ? (Array.isArray(watchdog.alerts) && watchdog.alerts.length
            ? h('div', { style: { ...S.row, borderLeft: '3px solid #b91c1c' }, 'data-dispatcher-watchdog': 'alerts' },
                h('div', { style: S.rowTop },
                  h('b', {}, `Страж сессий: ${watchdog.alerts.length} подозрительных (running > ${watchdog.thresholdMin} мин)`),
                  h('span', { style: S.meta }, `снимок ${formatTime(watchdog.checkedAt)}` + (watchdog.stale ? ' · устарел' : '')),
                ),
                h('ul', { style: S.list }, watchdog.alerts.map((a) => h('li', { key: a.id, style: S.row },
                  h('div', { style: S.rowTop },
                    h('b', {}, a.title || a.id),
                    h('span', { style: S.meta }, `${String(a.id || '').slice(0, 18)}… · ${a.ageMin} мин`),
                  ),
                ))),
              )
            : h('p', { style: S.meta, 'data-dispatcher-watchdog': 'clean' }, `Страж сессий: чисто (${watchdog.total} сессий, снимок ${formatTime(watchdog.checkedAt)}${watchdog.stale ? ', данные устарели' : ''})`))
        : h('p', { style: S.meta, 'data-dispatcher-watchdog': 'absent' }, 'Страж сессий не запускался: node scripts/session-watchdog.mjs')
      return h('div', { style: { display: 'grid', gap: '8px' } },
        watchdogView,
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' }, role: 'group', 'aria-label': 'Фильтры диспетчерской' },
          filterButton('all', 'Все', works.length, null, works.length),
          filterButton('pr', 'PR', prs.length, limits.openPrs, prs.length),
          filterButton('claims', 'Заявки', claims.length, limits.activeClaims, claims.length),
          filterButton('questions', 'Вопросы', openQuestionsCount, limits.openQuestions, openQuestionsCount),
          filterButton('debts', 'Долги', debts.length, null, debts.length),
        ),
        message ? h('p', { style: S.meta, role: 'status', 'aria-live': 'polite' }, message) : null,
        h('h3', { style: S.h3 }, active === 'pr' ? `Открытые PR: ${prs.length}` : active === 'claims' ? `Живые заявки: ${claims.length}` : active === 'questions' ? `Вопросы владельцу: ${openQuestionsCount} открытых` + (expiredQuestionsCount ? `, просрочено ${expiredQuestionsCount}` : '') + ` (в списке ${questions.length})` : active === 'debts' ? `Открытые долги: ${debts.length} · ${ledger.source || 'inbox/duty/ledger.md'}` : `Реестр работ: ${works.length} из ${data.worksTotal || works.length}`),
        listView,
        active === 'all' ? h('p', { style: S.meta }, `Карточки: активных ${states.active || 0}, ready ${states.ready || 0}, parked ${states.parked || 0}, архив ${states.archived || 0} · без «Долги» ${q.withoutDebts || 0} · долгов ledger ${q.ledgerOpen || 0} · просрочено вопросов ${q.expiredQuestions || 0} · карточек с деревом ${q.worktreeCards || 0}`) : null,
        h('p', { style: S.meta }, `Снимок ${formatTime(data.generatedAt)} · ${data.source || 'session-dispatcher'} · 0 токенов ИИ` + (data.report && data.report.present ? ` · отчёт: ${data.report.path} от ${formatTime(data.report.updatedAt)}` : ' · отчёт не найден')),
        data.errors && data.errors.length ? h('p', { style: S.error }, data.errors.join('; ')) : null,
      )
    }
    function NoAiTab({ data, loading, error, onReload, loaded }) {
      const ready = Boolean(data)
      const d = data || {}
      const rule = d.rule
      const tool = d.tool
      if (!ready) {
        return h('section', { style: S.section, 'data-spiral-no-ai': true },
          h('h2', { style: S.h2 }, 'Без ИИ'),
          error
            ? h('div', {}, h('p', { style: S.meta }, 'Снимок не прочитан — подробности в сообщении выше.'), h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'))
            : loaded
              ? h('div', {}, h('p', { style: S.empty }, 'Вкладка недоступна в этой версии хоста.'), h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'))
              : h('p', { style: S.empty }, loading ? 'Читаю снимок…' : 'Снимок ещё не загружен.'),
        )
      }
      return h('section', { style: S.section, 'data-spiral-no-ai': true },
        h('h2', { style: S.h2 }, 'Без ИИ'),
        h('p', { style: S.meta }, 'Правило R-27 и инструмент session-ai-review: в каждом шаге план содержит пункт про анализ без ИИ, в чате — строка «Без ИИ: …»; факты собирает скрипт, суждение — модель.'),
        h('div', { style: S.grid },
          h('a', { href: PORTAL + '/rules.html', target: '_blank', rel: 'noreferrer', style: S.card },
            h('span', { style: S.cardTitle }, 'Правило R-27'),
            h('span', { style: S.cardText }, rule ? rule.rule : 'Правило R-27 не найдено в реестре.')),
          h('a', { href: PORTAL + '/tools.html', target: '_blank', rel: 'noreferrer', style: S.card },
            h('span', { style: S.cardTitle }, 'Инструмент session-ai-review'),
            h('span', { style: S.cardText }, tool ? `${tool.title} · ${tool.entry} · ${tool.cost}` : 'Инструмент session-ai-review не найден в реестре.')),
        ),
        d.latest
          ? h('div', { style: S.section },
            h('h3', { style: S.h3 }, 'Последний итог сессии'),
            h('p', { style: S.meta }, d.latest.file),
            h('pre', { style: { ...S.code, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 480, overflow: 'auto' } }, d.latest.excerpt),
          )
          : h('p', { style: S.empty }, 'Итогов сессий пока нет — запустите node scripts/session-ai-review.mjs --write.'),
      )
    }

    function EditorialTab({ data, error, loading, onReload }) {
      const items = data && Array.isArray(data.items) ? data.items : []
      return h('section', { style: S.section, 'data-spiral-editorial': true },
        h('div', { style: S.sectionHead },
          h('h2', { style: S.h2 }, 'Редакция: очередь статей'),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'),
        ),
        error ? h('p', { style: S.error, role: 'alert' }, 'Редакция не загрузилась: ' + error) : null,
        data && data.present
          ? h('div', { style: { display: 'grid', gap: '8px', marginTop: '8px' } },
              h('p', { style: S.meta }, `${data.path} · всего ${data.total || 0}, в очереди ${data.queued || 0}, опубликовано ${data.published || 0} · только чтение`),
              h('ul', { style: S.list },
                items.map((item) => h('li', { key: item.id, style: S.row },
                  h('div', { style: { ...S.rowTop, flexWrap: 'wrap', minWidth: 0 } },
                    h('b', {}, `#${item.id} · ${item.title}`),
                    h('span', { style: S.meta }, item.status || ''),
                  ),
                  item.about ? h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, item.about) : null,
                  item.sources ? h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, item.sources) : null,
                )),
              ),
            )
          : h('p', { style: S.empty, 'aria-live': 'polite' }, loading ? 'Читаю очередь…' : ((data && data.note) || 'Очередь статей не найдена')),
      )
    }
    function AuditTab() {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const load = () => { getJson(AUDIT_API).then((j) => { setData(j); setError('') }).catch((e) => setError(e.message)) }
      useEffect(() => { load() }, [])
      if (error) return h('section', { style: S.section, 'data-spiral-audit': true }, h('h2', { style: S.h2 }, 'Аудит контекста'), h('p', { style: S.error, role: 'alert' }, error), h('button', { type: 'button', style: S.button, onClick: load }, 'Повторить'))
      if (!data) return h('section', { style: S.section, 'data-spiral-audit': true }, h('h2', { style: S.h2 }, 'Аудит контекста'), h('p', { style: S.empty }, 'Читаю снимок…'))
      if (!data.ok) return h('section', { style: S.section, 'data-spiral-audit': true }, h('h2', { style: S.h2 }, 'Аудит контекста'), h('p', { style: S.empty }, data.empty || 'нет данных'))
      const t = data.totals
      const pct = (n) => n === null || n === undefined ? '—' : (n * 100).toFixed(1) + '%'
      return h('section', { style: S.section, 'data-spiral-audit': true },
        h('h2', { style: S.h2 }, 'Аудит контекста'),
        h('div', { style: S.row }, h('span', { style: S.meta }, `окно ${data.windowDays} дн. · снимок ${formatTime(data.generatedAt)} · только чтение`), h('button', { type: 'button', style: S.button, onClick: load }, 'Обновить')),
        h('div', { style: S.grid },
          h('div', { style: S.row }, h('b', {}, 'Сессий'), h('span', { style: S.meta }, t.sessions)),
          h('div', { style: S.row }, h('b', {}, 'Запросов'), h('span', { style: S.meta }, t.requests)),
          h('div', { style: S.row }, h('b', {}, 'Токенов'), h('span', { style: S.meta }, t.total.toLocaleString('ru-RU'))),
          h('div', { style: S.row }, h('b', {}, 'Кэш-чтение'), h('span', { style: S.meta }, pct(data.cacheHitRate))),
          h('div', { style: S.row }, h('b', {}, 'Средний промпт'), h('span', { style: S.meta }, String(t.avgPrompt ?? '—'))),
        ),
        h('h3', { style: S.h3 }, 'Серверы и инструменты'),
        data.byServer.length ? h('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: '12px' }, 'aria-label': 'Токены по серверам' },
          h('thead', {}, h('tr', {}, h('th', { style: { textAlign: 'left' } }, 'сервер'), h('th', {}, 'инструментов'), h('th', {}, 'токенов'), h('th', {}, 'доля'))),
          h('tbody', {}, data.byServer.map((row) => h('tr', { key: row.name }, h('td', {}, row.name), h('td', {}, row.tools), h('td', {}, row.tokens), h('td', {}, pct(row.share))))),
        ) : h('p', { style: S.empty }, 'Серверов нет в снимке.'),
        h('h3', { style: S.h3 }, 'Части промпта'),
        h('ul', { style: S.list }, Object.entries(data.byPromptPart).filter(([k]) => k !== 'note').map(([k, v]) => h('li', { key: k, style: S.row }, h('b', {}, k), h('span', { style: S.meta }, v === null ? '—' : v)))),
        h('p', { style: S.meta }, data.costEstimate && data.costEstimate.usd !== null ? `Оценка стоимости: ${data.costEstimate.usd}, средняя за ход ${data.costEstimate.perRequest === null || data.costEstimate.perRequest === undefined ? '—' : Number(data.costEstimate.perRequest).toFixed(4)} (источник: ${data.costEstimate.source}; ${data.costEstimate.note})` : 'Оценка стоимости: нет цены/снимка — не оцениваем.'),
        h('h3', { style: S.h3 }, 'Советы'),
        h('ul', { style: S.list }, data.advice.map((a) => h('li', { key: a, style: S.row }, a))),
        h('p', { style: S.meta }, 'Данные — из снимка scripts/context-audit.mjs; ничего не пишется и не отправляется.'),
      )
    }

    function ApprovalsCard({ approvals, storeError, busy, message, error, onDecide }) {
      const list = Array.isArray(approvals) ? approvals : []
      return h('section', { style: S.section, 'data-spiral-approvals': true },
        h('div', { style: S.sectionHead },
          h('h2', { style: S.h2 }, 'Подтверждения API v1'),
          h('span', { style: S.meta }, list.length ? ('ожидают решения: ' + list.length) : 'ожидающих нет'),
        ),
        h('p', { style: S.meta }, 'Запросы на запись через HTTP API v1. Разрешение одноразовое; решение из веба, Telegram или CLI.'),
        storeError ? h('p', { style: S.error, role: 'alert' }, 'Хранилище approval недоступно: ' + storeError) : null,
        list.length
          ? h('div', { style: S.list }, list.map((a) => h('div', { key: a.id, style: S.row, 'data-approval': a.id },
            h('div', { style: S.rowTop },
              h('b', null, a.action),
              h('span', { style: S.badge }, a.expired ? 'истёк' : 'ждёт решения'),
            ),
            h('div', { style: S.meta }, 'id ' + a.id + ' · до ' + formatTime(a.expiresAt)),
            a.reason ? h('div', { style: S.noteText }, a.reason) : null,
            h('div', { style: S.buttons },
              h('button', { type: 'button', style: S.button, disabled: Boolean(busy) || Boolean(a.expired), 'data-approval-allow': a.id, onClick: () => onDecide && onDecide(a.id, 'allow') }, busy === a.id ? 'Отправляю…' : 'Разрешить'),
              h('button', { type: 'button', style: S.button, disabled: Boolean(busy) || Boolean(a.expired), 'data-approval-reject': a.id, onClick: () => onDecide && onDecide(a.id, 'reject') }, 'Отклонить'),
            ),
          )))
          : h('p', { style: S.empty }, 'Ожидающих подтверждений нет.'),
        message ? h('p', { style: S.status, role: 'status' }, message) : null,
        error ? h('p', { style: S.error, role: 'alert' }, error) : null,
      )
    }

    function SpiralHomePage() {
      const [fullscreen, setFullscreen] = useState(false)
      const [tab, setTabState] = useState(tabFromLocation)
      const [lang, setLang] = useState(() => {
        try { const saved = window.localStorage.getItem('spiral.lang'); if (saved === 'en' || saved === 'ru') return saved } catch {}
        try { const doc = (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) || ''; if (String(doc).toLowerCase().startsWith('en')) return 'en' } catch {}
        return 'ru'
      })
      const [i18nStrings, setI18nStrings] = useState(null)
      const loadLanguage = async (next, syncHost = false) => {
        const want = next === 'en' ? 'en' : 'ru'
        try {
          const res = await fetch(I18N_API + '?lang=' + want, { credentials: 'same-origin', headers: { accept: 'application/json' } })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok || !payload || payload.ok === false || !payload.strings) return
          const got = payload.lang === 'en' ? 'en' : 'ru'
          setI18nStrings(payload.strings); setLang(got)
          try { window.localStorage.setItem('spiral.lang', got) } catch {}
          if (syncHost) { try { actions.setLocale?.(got) } catch {} }
        } catch { /* остаёмся на ru-фолбэке */ }
      }
      useEffect(() => { loadLanguage(lang, true) }, [])
      const setTab = (id) => {
        if (!TAB_IDS.has(id)) return
        setTabState(id)
        writeTabToLocation(id)
      }
      const [snapshot, setSnapshot] = useState(null)
      const [loading, setLoading] = useState(false)
      const [error, setError] = useState('')
      const [finance, setFinance] = useState(null)
      const [financeError, setFinanceError] = useState('')
      const [financeLoading, setFinanceLoading] = useState(false)
      const [roster, setRoster] = useState(null)
      const [presetMessage, setPresetMessage] = useState('')
      const [dispatcherOpen, setDispatcherOpen] = useState(false)
      const [dispatcher, setDispatcher] = useState(null)
      const [dispatcherError, setDispatcherError] = useState('')
      const [dispatcherLoading, setDispatcherLoading] = useState(false)
      const [dispatcherFilter, setDispatcherFilter] = useState('all')
      const [dispatcherPick, setDispatcherPick] = useState(null)
      const [dispatcherMessage, setDispatcherMessage] = useState('')
      const [editorial, setEditorial] = useState(null)
      const [editorialError, setEditorialError] = useState('')
      const [editorialLoading, setEditorialLoading] = useState(false)
      const [approvalBusy, setApprovalBusy] = useState('')
      const [approvalMessage, setApprovalMessage] = useState('')
      const [approvalError, setApprovalError] = useState('')
      const rootRef = useRef(null)
      const inflight = useRef(false)
      const dispatcherBtnRef = useRef(null)
      const sessionListRef = useRef(null)
      const openRef = useRef({ id: '', ts: 0 })
      const pickSeqRef = useRef(0)
      const pickKeyRef = useRef({ key: '', ts: 0 })
      const canFullscreen = typeof document !== 'undefined' &&
        Boolean(document.documentElement && document.documentElement.requestFullscreen)

      const load = async () => {
        if (inflight.current) return
        inflight.current = true
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 5000)
        setLoading(true)
        try {
          const res = await fetch(API, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
          const payload = await res.json()
          if (!res.ok || payload.ok !== true) {
            throw new Error(payload && payload.message ? String(payload.message) : `хост ответил ${res.status}`)
          }
          setSnapshot(payload)
          setError('')
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        } finally {
          clearTimeout(timeout)
          inflight.current = false
          setLoading(false)
        }
      }

      const decideApproval = async (id, decision) => {
        setApprovalBusy(id); setApprovalMessage(''); setApprovalError('')
        try {
          await postJson(APPROVALS_DECIDE_API, { id, decision })
          setApprovalMessage(decision === 'allow' ? 'Разрешено (одноразово): ' + id : 'Отклонено: ' + id)
          await load()
        } catch (err) {
          setApprovalError(err instanceof Error ? err.message : String(err))
        } finally { setApprovalBusy('') }
      }

      const loadFinance = async () => {
        setFinanceLoading(true)
        try {
          const res = await fetch(FINANCE_API, { headers: { accept: 'application/json' } })
          const payload = await res.json()
          if (!res.ok || payload.ok !== true) throw new Error(payload && payload.message ? String(payload.message) : `хост ответил ${res.status}`)
          setFinance(payload)
          setFinanceError('')
        } catch (err) {
          setFinanceError(err instanceof Error ? err.message : String(err))
        } finally {
          setFinanceLoading(false)
        }
      }

      const refreshFinance = async () => {
        setFinanceLoading(true)
        try {
          const res = await fetch(FINANCE_REFRESH_API, { method: 'POST', credentials: 'same-origin', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: '{}' })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok || payload.ok !== true) throw new Error(payload && (payload.message || payload.error) ? String(payload.message || payload.error) : `хост ответил ${res.status}`)
          await loadFinance()
        } catch (err) {
          setFinanceError(err instanceof Error ? err.message : String(err))
        } finally {
          setFinanceLoading(false)
        }
      }

      const loadDispatcher = async (force = false) => {
        setDispatcherLoading(true)
        try {
          const res = await fetch(DISPATCHER_API + (force ? '?refresh=1' : ''), { headers: { accept: 'application/json' } })
          const payload = await res.json()
          if (!res.ok || payload.ok !== true) {
            const message = payload && (payload.message || (Array.isArray(payload.errors) && payload.errors[0]))
            throw new Error(message ? String(message) : `хост ответил ${res.status}`)
          }
          setDispatcher(payload)
          setDispatcherError('')
        } catch (err) {
          setDispatcherError(err instanceof Error ? err.message : String(err))
        } finally {
          setDispatcherLoading(false)
        }
      }
      const loadEditorial = async () => {
        setEditorialLoading(true)
        try {
          const res = await fetch(EDITORIAL_API, { headers: { accept: 'application/json' } })
          const payload = await res.json()
          if (!res.ok || payload.ok !== true) throw new Error(payload && payload.message ? String(payload.message) : `хост ответил ${res.status}`)
          if (payload && payload.error) throw new Error(String(payload.error))
          setEditorial(payload)
          setEditorialError('')
        } catch (err) {
          setEditorialError(err instanceof Error ? err.message : String(err))
        } finally {
          setEditorialLoading(false)
        }
      }
      useEffect(() => {
        const onPop = () => setTabState(tabFromLocation())
        window.addEventListener('popstate', onPop)
        writeTabToLocation(tabFromLocation())
        return () => window.removeEventListener('popstate', onPop)
      }, [])

      useEffect(() => {
        if (tab === 'finance' && !finance && !financeLoading) loadFinance()
      }, [tab])

      useEffect(() => {
        if (tab === 'editorial' && !editorial && !editorialLoading) loadEditorial()
      }, [tab])

      useEffect(() => {
        if (!dispatcherOpen) return
        const onKey = (event) => {
          if (event.key === 'Escape') {
            setDispatcherOpen(false)
            if (dispatcherBtnRef.current && dispatcherBtnRef.current.focus) dispatcherBtnRef.current.focus()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [dispatcherOpen])

      useEffect(() => {
        if (tab !== 'tweaks' || roster || !actions.listPresets) return
        let alive = true
        actions.listPresets()
          .then((rows) => { if (alive && Array.isArray(rows)) setRoster(rows) })
          .catch((err) => {
            if (!alive) return
            setPresetMessage('Живой список пресетов недоступен: ' + (err instanceof Error ? err.message : String(err)))
          })
        return () => { alive = false }
      }, [tab, roster])

      useEffect(() => {
        load()
        const timer = setInterval(load, REFRESH_MS)
        return () => clearInterval(timer)
      }, [])

      useEffect(() => {
        const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current)
        document.addEventListener('fullscreenchange', onChange)
        return () => document.removeEventListener('fullscreenchange', onChange)
      }, [])

      const toggleFullscreen = async () => {
        try {
          if (document.fullscreenElement === rootRef.current) await document.exitFullscreen()
          else {
            if (document.fullscreenElement) await document.exitFullscreen()
            await (rootRef.current || document.documentElement).requestFullscreen()
          }
        } catch {
          // Fullscreen may be refused by the host; the panel stays usable.
        }
      }

      const plan = snapshot && snapshot.plan
      const claims = (snapshot && snapshot.claims) || []
      const notes = (snapshot && snapshot.notes) || []
      const events = (snapshot && snapshot.events) || []
      const plugins = (snapshot && snapshot.plugins) || []
      const presets = (snapshot && snapshot.presets) || []

      const startPreset = (id) => {
        if (!actions.startSession) {
          setPresetMessage('Создание сессии недоступно: uiWorkspace не подключён.')
          return
        }
        try {
          actions.startSession(id)
          setPresetMessage('Открываю новую сессию в выбранном режиме…')
        } catch (err) {
          setPresetMessage('Не удалось создать сессию: ' + (err instanceof Error ? err.message : String(err)))
        }
      }
      const openSessionById = (sessionId, title) => {
        if (!sessionId) { setDispatcherMessage('У сессии нет id — открыть чат нельзя.'); return }
        if (!actions.openSession) { setDispatcherMessage('Переход недоступен: uiWorkspace.openSession не подключён.'); return }
        const now = Date.now()
        if (openRef.current.id === sessionId && now - openRef.current.ts < 1000) return
        openRef.current = { id: sessionId, ts: now }
        try {
          actions.openSession(sessionId)
          setDispatcherMessage('Открываю сессию' + (title ? ': ' + title : '') + '…')
        } catch (err) {
          setDispatcherMessage('Не удалось открыть сессию: ' + (err instanceof Error ? err.message : String(err)))
        }
      }
      const loadSessionList = async () => {
        if (sessionListRef.current && Date.now() - sessionListRef.current.at < 30000) return sessionListRef.current.items
        const items = await requestSessionList(fetch)
        sessionListRef.current = { at: Date.now(), items }
        return items
      }
      const openWork = async (work) => {
        if (!work) return
        const key = work.key || work.file || ('pr-' + (work.prNumber || work.order || work.title))
        if (work.session) { openSessionById(work.session, work.title); return }
        const now = Date.now()
        if (pickKeyRef.current.key === key && now - pickKeyRef.current.ts < 1000) return
        pickKeyRef.current = { key, ts: now }
        const seq = ++pickSeqRef.current
        setDispatcherPick({ key, loading: true, error: '', candidates: [] })
        try {
          const sessions = await loadSessionList()
          if (seq !== pickSeqRef.current) return
          const candidates = sessionCandidates(sessions, work)
          setDispatcherPick({ key, loading: false, error: '', candidates })
        } catch (err) {
          if (seq !== pickSeqRef.current) return
          pickKeyRef.current = { key: '', ts: 0 }
          setDispatcherPick({ key, loading: false, error: 'Список сессий недоступен: ' + (err instanceof Error ? err.message : String(err)), candidates: [] })
        }
      }
      const openClaimSession = (claim) => {
        if (!claim) return
        openWork({ key: claim.key || ('claim-' + claim.id), title: claim.title || claim.topic || 'заявка', session: claim.session || '' })
      }
      const openDispatcher = () => {
        setDispatcherOpen(!dispatcherOpen)
        if (!dispatcherOpen) {
          setDispatcherMessage('')
          setDispatcherPick(null)
          if (!dispatcher && !dispatcherLoading) loadDispatcher(false)
        }
      }
      const dispatcherBlock = dispatcherOpen
        ? h('section', { id: 'spiral-dispatcher-registry', style: { position: 'absolute', top: '100%', right: 0, zIndex: 30, width: 'min(720px, 88vw)', maxHeight: '70vh', overflow: 'auto', marginTop: '6px', padding: '12px 14px', border: '1px solid var(--dsw-alias-border-l1, #dcdcdc)', borderRadius: 'var(--dsw-radius-md, 8px)', background: 'var(--dsw-alias-bg-primary, #fff)', display: 'grid', gap: '10px' }, 'data-spiral-dispatcher': true },
            h('div', { style: S.sectionHead },
              h('h2', { style: S.h2 }, 'Диспетчерская: работы и квоты'),
              h('button', { type: 'button', style: S.button, onClick: () => loadDispatcher(true), disabled: dispatcherLoading }, dispatcherLoading ? 'Считаю…' : 'Обновить'),
              h('button', { type: 'button', style: S.button, onClick: () => { setDispatcherOpen(false); if (dispatcherBtnRef.current && dispatcherBtnRef.current.focus) dispatcherBtnRef.current.focus() } }, 'Закрыть'),
            ),
            dispatcherError ? h('p', { style: S.error, role: 'alert' }, 'Диспетчерская: ' + dispatcherError) : null,
            !dispatcher && dispatcherLoading ? h('p', { style: S.meta, 'aria-live': 'polite' }, 'Считаю очередь и квоты…') : null,
            dispatcher ? renderDispatcherBody(dispatcher, {
              filter: dispatcherFilter,
              onFilter: setDispatcherFilter,
              pick: dispatcherPick,
              message: dispatcherMessage,
              onOpenWork: openWork,
              onOpenSession: openSessionById,
              onOpenClaim: openClaimSession,
            }) : null,
          )
        : null
      const L = (key, fallback) => (i18nStrings && i18nStrings.labels && i18nStrings.labels[key]) || fallback
      const T = (item) => (i18nStrings && i18nStrings.nav && i18nStrings.nav[item.id]) || item.title
      const H = (item) => (i18nStrings && i18nStrings.hints && i18nStrings.hints[item.id]) || item.hint
      return h('div', { ref: rootRef, style: S.page, 'data-spiral-home': true },
        h('header', { style: S.head },
          h('div', { 'data-spiral-brand': true, style: { display: 'flex', alignItems: 'center', gap: '12px' } },
            h(SpiralIcon, { size: 44 }),
            h('div', {},
              h('h1', { style: S.title }, 'Spiral UI'),
              h('p', { style: S.subtitle, 'data-spiral-slogan': true }, L('subtitle', 'Математика внутри')),
            ),
          ),
          h('div', { style: S.actions },
            h('button', {
              type: 'button', style: S.button, 'data-spiral-lang-toggle': true,
              onClick: () => loadLanguage(lang === 'en' ? 'ru' : 'en', true),
              'aria-label': L('language', 'Язык интерфейса'),
              title: lang === 'en' ? 'Переключить на русский' : 'Switch to English',
            }, lang === 'en' ? 'RU' : 'EN'),
            h('button', {
              type: 'button', style: S.button, onClick: load, disabled: loading,
              'aria-busy': loading, title: L('refreshHint', 'Перечитать снимок'),
            }, loading ? L('refreshing', 'Читаю…') : L('refresh', 'Обновить')),
            h('button', {
              type: 'button', style: S.button, onClick: toggleFullscreen, disabled: !canFullscreen,
              'aria-pressed': fullscreen,
              title: fullscreen ? 'Выйти из полного экрана' : 'Полный экран',
            }, fullscreen ? 'Свернуть' : 'Полный экран'),
            h('a', { href: PORTAL + '/', target: '_blank', rel: 'noreferrer', style: S.linkButton }, 'Открыть портал'),
          ),
        ),
        h('p', { style: S.lead },
          'Дом проекта: план, заявки, заметки, события, саморазвитие, блок-схема, скрипты, экономия, проверки и переход — всё вкладками. Снимок обновляется раз в минуту или кнопкой.'),
        h('nav', { style: S.tabs, role: 'tablist', 'aria-label': L('navLabel', 'Разделы Spiral') },
          TABS.map((item) => h('button', {
            key: item.id, type: 'button', role: 'tab', 'aria-selected': tab === item.id,
            style: { ...S.tab, ...(tab === item.id ? S.tabActive : {}) }, onClick: () => setTab(item.id),
          }, T(item)))),
        error ? h('p', { style: S.error, role: 'alert' }, 'Хост не ответил: ' + error) : null,
        snapshot
          ? h('p', { style: S.status },
            `Снимок ${formatTime(snapshot.generatedAt)} · версия ${snapshot.version || '—'} · заявок ${claims.length}, заметок ${notes.length}, событий ${events.length}, плагинов ${plugins.length}`)
          : h('p', { style: S.status }, loading ? 'Читаю живой снимок…' : 'Снимок ещё не загружен.'),

        tab === 'overview' ? h('div', {},
          h(ApprovalsCard, {
            approvals: snapshot && snapshot.approvals && Array.isArray(snapshot.approvals.items) ? snapshot.approvals.items : [],
            storeError: snapshot && snapshot.approvals && snapshot.approvals.ok === false ? String(snapshot.approvals.error || 'ошибка') : '',
            busy: approvalBusy, message: approvalMessage, error: approvalError, onDecide: decideApproval,
          }),
          h(Section, { title: 'План', meta: plan ? `сейчас ${plan.current || '—'} · далее ${plan.next || '—'}` : '' },
            plan
              ? h('div', { style: S.cols },
                h('div', {},
                  h('h3', { style: S.h3 }, 'Этапы'),
                  plan.stages.length
                    ? h('ul', { style: S.list }, plan.stages.map(planRow))
                    : h('p', { style: S.empty }, 'Этапов нет.'),
                ),
                h('div', {},
                  h('h3', { style: S.h3 }, 'Контуры'),
                  plan.contours.length
                    ? h('ul', { style: S.list }, plan.contours.map(planRow))
                    : h('p', { style: S.empty }, 'Контуров нет.'),
                  plan.pulse && plan.pulse.now
                    ? h('p', { style: S.meta }, plan.pulse.now)
                    : null,
                ),
              )
              : h('p', { style: S.empty }, 'План не найден на хосте.'),
          ),
          h('p', { style: S.meta }, 'Заявки, заметки, события, разделы портала, саморазвитие, блок-схема, скрипты, экономия, проверки и переход — теперь отдельные вкладки выше.'),
        )
        : tab === 'claims' ? h('section', { style: S.section, 'data-spiral-claims': true },
          h('h2', { style: S.h2 }, 'Заявки'),
          h('p', { style: S.meta }, 'Живые заявки сессий на файлы — кто что держит прямо сейчас.'),
          claims.length
            ? h('ul', { style: S.list }, claims.map((claim) => h('li', { key: claim.id, style: S.row },
              h('div', { style: S.rowTop },
                h('b', {}, claim.topic || 'без темы'),
                h('span', { style: S.meta }, `${claim.age_min} мин · осталось ${Math.max(0, claim.ttl - claim.age_min)} мин`),
              ),
              h('div', { style: S.meta }, claim.session || claim.id),
              h('div', { style: S.paths },
                claim.paths.slice(0, 3).join(', ') + (claim.paths.length > 3 ? ` … ещё ${claim.paths.length - 3}` : '')),
            )))
            : h('p', { style: S.empty }, 'Живых заявок нет.'),
        )
        : tab === 'notes' ? h('section', { style: S.section, 'data-spiral-notes': true },
          h('h2', { style: S.h2 }, 'Заметки'),
          h('p', { style: S.meta }, 'Живые заметки сессий; истёкшие скрыты.'),
          notes.length
            ? h('ul', { style: S.list }, notes.map((note) => h('li', { key: note.id, style: S.row },
              h('div', { style: S.rowTop },
                h('b', {}, note.topic || 'без темы'),
                h('span', { style: S.meta }, `${note.read ? '✓' : '•'} ${formatTime(note.ts)}`),
              ),
              h('div', { style: S.meta }, `${note.from || '—'} → ${note.to === 'all' ? 'всем' : (note.to || '—')}`),
              h('div', { style: S.noteText }, note.text),
            )))
            : h('p', { style: S.empty }, 'Живых заметок нет.'),
        )
        : tab === 'rules' ? h(RulesTab, { rules: snapshot && snapshot.rules, loading, error, loaded: Boolean(snapshot), onReload: load })
        : tab === 'skills' ? h(SkillsTab, { skills: snapshot && snapshot.skills, loading, error, loaded: Boolean(snapshot), onReload: load })
        : tab === 'tasks' ? h(TasksTab, { tasks: snapshot && snapshot.tasks, loading, error, loaded: Boolean(snapshot), onReload: load })
        : tab === 'events' ? h('section', { style: S.section, 'data-spiral-events': true },
          h('h2', { style: S.h2 }, 'События'),
          h('p', { style: S.meta }, events.length ? `${events.length} последних событий шины` : ''),
          events.length
            ? h('ul', { style: S.list }, events.map((event, index) => h('li', {
              key: `${event.ts}-${event.type}-${index}`, style: S.row,
            },
              h('div', { style: S.rowTop },
                h('code', { style: S.code }, event.type),
                h('span', { style: S.meta }, formatTime(event.ts)),
              ),
              h('div', { style: S.meta }, event.module || '—'),
            )))
            : h('p', { style: S.empty }, 'Событий нет.'),
        )
        : tab === 'portal' ? h('section', { style: S.section, 'data-spiral-portal': true },
          h('h2', { style: S.h2 }, 'Разделы портала'),
          h('p', { style: S.meta }, 'Ссылки на живые разделы core.offlinenet.io.'),
          h('div', { style: S.grid },
            SECTIONS.map((section) => h('a', {
              key: section.id, href: PORTAL + section.path, target: '_blank', rel: 'noreferrer', style: S.card,
            },
              h('span', { style: S.cardTitle }, section.title),
              h('span', { style: S.cardText }, section.text),
              h('span', { style: S.cardLink }, 'Открыть →'),
            )),
          ),
        )
        : tab === 'selfdev' ? h(SelfdevTab, { initial: snapshot && snapshot.selfdev })
        : tab === 'scheme' ? h(SchemeTab)
        : tab === 'scripts' ? h(ScriptsTab, { scripts: snapshot && snapshot.scripts })
        : tab === 'memory' ? h(MemoryTab, { data: snapshot && snapshot.memory, error, onReload: load, loading })
        : tab === 'plugins' ? h(PluginsTab, { plugins })
        : tab === 'audit' ? h(AuditTab)
        : tab === 'finance' ? h(FinanceTab, { data: finance, error: financeError, loading: financeLoading, onReload: loadFinance, onRefresh: refreshFinance })
        : tab === 'editorial' ? h(EditorialTab, { data: editorial, error: editorialError, loading: editorialLoading, onReload: loadEditorial })
        : tab === 'economy' ? h(EconomyTab)
        : tab === 'checks' ? h(ChecksTab)
        : tab === 'handoff' ? h(HandoffTab)
        : tab === 'updates' ? h(UpdatesTab)
        : tab === 'history' ? h(HistoryTab, { history: snapshot && snapshot.history })
        : h(TweaksTab, { presets, roster, message: presetMessage, onStart: startPreset, lang, onLangChange: (next) => loadLanguage(next, true), strings: i18nStrings }),
        h('footer', { style: S.foot },
          'Spiral UI v' + ((snapshot && snapshot.version) || '—') + ' · снимок /state (+ history); экономия /api/stratum-token-tweaks и /api/stratum-spiral-home/economy; проверки /api/stratum-spiral-home/gate, /noai, /diet и /guards; переход /api/stratum-session-handoff; саморазвитие, блок-схема и обновления — /api/stratum-spiral-home/selfdev, /scheme, /updates.'),
      )
    }

    const ONLY_SPIRAL_MENU_CSS = [
      'nav [class*="panelEntry"]:not(:has(button[aria-label="Spiral UI"])):not(:has(button[aria-label="Диспетчерская"])):not(:has(button[aria-label="Dispatcher"])):not(:has(button[aria-label*="сессий"])):not(:has(button[aria-label*="Сессий"])) { display: none !important; }',
      'nav[class*="panelList"]:has(button[aria-label="Spiral UI"]):has(button[aria-label="Диспетчерская"]) { border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; padding: 4px; }',
      'nav button[aria-label="Spiral UI"] { flex-wrap: wrap; height: auto !important; min-height: 48px; row-gap: 1px; }',
      'nav button[aria-label="Spiral UI"]::after { content: "Математика внутри"; flex-basis: 100%; padding-left: 28px; font-size: 10px; line-height: 12px; opacity: .65; }',
      'nav button[aria-label="Диспетчерская"] { flex-wrap: wrap; height: auto !important; min-height: 40px; row-gap: 1px; }',
      'nav button[aria-label="Диспетчерская"]::after { content: "Очередь и сессии"; flex-basis: 100%; padding-left: 28px; font-size: 10px; line-height: 12px; opacity: .65; }',
      '[class*="collapsed"] nav button[aria-label="Spiral UI"]::after, [class*="collapsed"] nav button[aria-label="Диспетчерская"]::after { display: none; }',
      'nav [class*="moreAnchor"] { display: none !important; }',
      'nav button[aria-haspopup="menu"] { display: none !important; }',
    ].join('\n')
    function installOnlySpiralMenu() {
      if (typeof document === 'undefined' || !document.head) return
      let style = document.getElementById('stratum-only-spiral-menu')
      if (!style) {
        style = document.createElement('style')
        style.id = 'stratum-only-spiral-menu'
        style.textContent = ONLY_SPIRAL_MENU_CSS
        document.head.appendChild(style)
      }
    }

    return {
      __test: { actions, sessionCandidates, GenuiSessionSection, McpServersSection, renderDispatcherBody, requestSessionList, tabFromLocation, writeTabToLocation, RetryError, ApprovalsCard, financeClassShare },
      inject: ['slots', 'uiWorkspace', 'remote'],
      apply(ctx) {
        installOnlySpiralMenu()
        actions.startSession = (id) => {
          const workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
          if (!workspace || typeof workspace.startSession !== 'function') throw new Error('uiWorkspace недоступен')
          workspace.startSession(undefined, { clearPreviousDraft: false, agentPreset: id })
        }
        actions.startSessionPrompt = (prompt) => {
          const workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
          if (!workspace || typeof workspace.startSession !== 'function') throw new Error('uiWorkspace недоступен')
          workspace.startSession(undefined, { clearPreviousDraft: true, prompt })
        }
        actions.openSession = (sessionId) => {
          const workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
          if (!workspace || typeof workspace.openSession !== 'function') throw new Error('uiWorkspace.openSession недоступен')
          workspace.openSession(sessionId)
        }
        actions.setLocale = (code) => {
          try {
            const locale = ctx.locale || (typeof ctx.get === 'function' ? ctx.get('locale') : null)
            if (locale && typeof locale.setLocale === 'function') locale.setLocale(code === 'en' ? 'en' : 'ru')
          } catch {}
        }
        actions.listPresets = async () => {
          const remote = ctx.remote || (typeof ctx.get === 'function' ? ctx.get('remote') : null)
          if (!remote || !remote.agentPresets || typeof remote.agentPresets.list !== 'function') return null
          const result = await remote.agentPresets.list()
          if (!result || result.ok !== true) throw new Error(result && result.error ? result.error.message : 'список пресетов недоступен')
          return (result.value && result.value.presets) || []
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: ORDER,
          label: 'Spiral UI',
        }, SpiralIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, SpiralHomePage))
      },
    }
  },
})
