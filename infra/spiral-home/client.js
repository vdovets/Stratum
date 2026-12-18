/**
 * Client half of Spiral UI: the sidebar entry and the live project panel.
 * It reads one same-origin, read-only snapshot; it never writes and never calls
 * an external API. Refresh is a timer or the explicit button.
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
    const DISPATCHER_API = '/api/stratum-spiral-home/dispatcher'
    const ARTICLE_API = '/api/stratum-spiral-home/article'
    const FINANCE_API = '/api/stratum-spiral-home/finance'
    const REFRESH_MS = 60_000
    const TABS = [
      { id: 'overview', title: 'Обзор' },
      { id: 'map', title: 'Живая схема' },
      { id: 'memory', title: 'Память' },
      { id: 'plugins', title: 'Плагины' },
      { id: 'finance', title: 'Финансы' },
      { id: 'tweaks', title: 'Твики' },
      { id: 'noai', title: 'Без ИИ' },
      { id: 'article', title: 'Статья' },
    ]
    const actions = { startSession: null, listPresets: null }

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
      foot: {
        marginTop: '24px',
        paddingTop: '14px',
        borderTop: '1px solid var(--dsw-alias-border-l1, #e2e2e2)',
        color: 'var(--dsw-alias-label-tertiary, #666)',
        fontSize: '12px',
      },
    }

    function SpiralIcon({ size = 20 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.7,
        strokeLinecap: 'round',
        'aria-hidden': true,
      }, h('path', {
        d: 'M12 12c0-1.8 1.5-3.3 3.3-3.3 2.4 0 4.3 1.9 4.3 4.3 0 3.4-2.8 6.2-6.2 6.2C9 19.2 5.3 15.5 5.3 11.3 5.3 6.5 9.2 2.7 14 2.7c5.2 0 9.4 4.2 9.4 9.4',
      }))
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

    function NoAiTab({ data, loading, error, onReload }) {
      const ready = Boolean(data)
      const d = data || {}
      const rule = d.rule
      const tool = d.tool
      if (!ready) {
        return h('section', { style: S.section, 'data-spiral-no-ai': true },
          h('h2', { style: S.h2 }, 'Без ИИ'),
          error
            ? h('div', {}, h('p', { style: S.error, role: 'alert' }, 'Снимок не прочитан: ' + error), h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'))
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

    function fmtNum(n) { return Number(n || 0).toLocaleString('ru-RU') }
    function fmtCost(n) { return n == null ? 'нет цены' : '$' + Number(n).toFixed(4) }
    function fmtPct(n) { return n == null ? '—' : Math.round(Number(n) * 100) + '%' }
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

    function FinanceTab({ data, error, loading, onReload }) {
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
        const share = (row.costUsd != null && classTotal > 0) ? Number(row.costUsd) / classTotal : 0
        const arc = { k, label, color, from: cursor, to: cursor + share, share, row }
        cursor += share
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
      const staleNote = data.snapshotStale ? ' Снимок устарел (>15 мин): обновите `node infra/spiral-finance/cli.mjs --root /workspace` на хосте.' : ''
      return h('section', { style: S.section, 'data-spiral-finance': true },
        h('div', { style: S.rowTop },
          h('h2', { style: S.h2 }, 'Финансы'),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Считаю…' : 'Обновить'),
        ),
        error ? h('div', { role: 'alert', style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
          h('span', { style: S.error }, 'Не удалось обновить: ' + error),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, 'Повторить'),
        ) : null,
        h('p', { style: S.meta }, `Read-only снимок за ${s.period?.days || 30} дн., МСК; сгенерирован ${formatTime(s.generatedAt)}. ${data.pricing?.source ? 'Прайс: ' + data.pricing.source + ' (' + data.pricing.checkedAt + ').' : 'Прайс не задан.'}${staleNote}`),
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

    function TweaksTab({ presets, roster, message, onStart }) {
      const live = roster ? new Map(roster.map((row) => [row.id, row])) : null
      return h('section', { style: S.section, 'data-spiral-tweaks': true },
        h('h2', { style: S.h2 }, 'Твики'),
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
      )
    }

    function inlineText(text) {
      return String(text || '').split(/\*\*([^*]+)\*\*/g).map((part, index) => (index % 2 === 1 ? h('b', { key: index }, part) : part))
    }
    function articleBlocks(text) {
      const blocks = []
      const lines = String(text || '').split(/\r?\n/)
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]
        if (!line.trim()) continue
        if (line.startsWith('### ')) { blocks.push(h('h4', { key: i, style: { margin: '10px 0 4px', fontSize: '13.5px', fontWeight: 600 } }, inlineText(line.slice(4).trim()))); continue }
        if (line.startsWith('## ')) { blocks.push(h('h3', { key: i, style: { margin: '14px 0 4px', fontSize: '15px', fontWeight: 600 } }, inlineText(line.slice(3).trim()))); continue }
        if (line.startsWith('# ')) { blocks.push(h('h2', { key: i, style: { margin: '4px 0 8px', fontSize: '19px', fontWeight: 600 } }, inlineText(line.slice(2).trim()))); continue }
        if (/^\s*[-*]\s+/.test(line)) { blocks.push(h('p', { key: i, style: { margin: 0, paddingLeft: '14px' } }, '• ' + line.replace(/^\s*[-*]\s+/, ''))); continue }
        blocks.push(h('p', { key: i, style: { margin: 0, lineHeight: 1.5 } }, inlineText(line)))
      }
      return blocks
    }
    function renderDispatcherBody(data) {
      const q = data.quotas || {}
      const limits = data.limits || {}
      const works = data.works || []
      const questions = data.questions || []
      const states = q.byState || {}
      const quotaItem = (label, value, limit) => {
        const bad = Number.isFinite(limit) && value > limit
        const text = Number.isFinite(limit) ? `${label} ${value}/${limit}` : `${label} ${value}`
        return h('span', { key: label, style: bad ? { padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--dsw-alias-label-danger, #b00020)', color: 'var(--dsw-alias-label-danger, #b00020)', fontWeight: 600, fontSize: '12.5px' } : { padding: '2px 8px', borderRadius: '999px', border: '1px solid var(--dsw-alias-border-l1, #dcdcdc)', fontSize: '12.5px' } }, text + (bad ? ' — превышено' : ''))
      }
      return h('div', { style: { display: 'grid', gap: '8px' } },
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
          quotaItem('PR', q.openPrs || 0, limits.openPrs),
          quotaItem('заявки', q.claims || 0, limits.activeClaims),
          quotaItem('вопросы', q.openQuestions || 0, limits.openQuestions),
        ),
        h('p', { style: S.meta }, `Карточки: активных ${states.active || 0}, ready ${states.ready || 0}, parked ${states.parked || 0}, архив ${states.archived || 0} · без «Долги» ${q.withoutDebts || 0} · долгов ledger ${q.ledgerOpen || 0} · просрочено вопросов ${q.expiredQuestions || 0} · карточек с деревом ${q.worktreeCards || 0}`),
        h('h3', { style: S.h3 }, `Реестр работ (${works.length} из ${data.worksTotal || works.length})`),
        works.length
          ? h('ol', { style: S.list }, works.map((work) => h('li', { key: (work.file || work.title) + work.rank, style: S.row },
              h('div', { style: { ...S.rowTop, flexWrap: 'wrap', minWidth: 0 } },
                h('b', {}, `${work.rank}. ${work.title}`),
                h('span', { style: S.meta }, [work.kind, work.state, work.lastTouched].filter(Boolean).join(' · ')),
              ),
              h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, work.reason || ''),
              h('div', { style: { ...S.meta, overflowWrap: 'anywhere', minWidth: 0 } }, [work.branch, work.file, work.pr].filter(Boolean).join(' · ')),
            )))
          : h('p', { style: S.empty }, 'Очередь работ пуста.'),
        h('h3', { style: S.h3 }, `Вопросы владельцу: ${q.openQuestions || 0}`),
        questions.length
          ? h('ul', { style: S.list }, questions.map((item) => h('li', { key: item.id || item.text, style: S.row },
              h('div', { style: S.rowTop }, h('b', {}, item.text), h('span', { style: S.meta }, `${item.status} · TTL ${item.ttlDays} дн.`)),
              item.card ? h('div', { style: S.meta }, item.card) : null,
            )))
          : h('p', { style: S.meta }, 'Открытых вопросов нет.'),
        h('p', { style: S.meta }, `Снимок ${formatTime(data.generatedAt)} · ${data.source || 'session-dispatcher'} · 0 токенов ИИ` + (data.report && data.report.present ? ` · отчёт: ${data.report.path} от ${formatTime(data.report.updatedAt)}` : ' · отчёт не найден')),
        data.errors && data.errors.length ? h('p', { style: S.error }, data.errors.join('; ')) : null,
      )
    }
    function ArticleTab({ data, error, loading, onReload }) {
      return h('section', { style: S.section, 'data-spiral-article': true },
        h('div', { style: S.sectionHead },
          h('h2', { style: S.h2 }, data && data.present ? data.title : 'Статья'),
          h('button', { type: 'button', style: S.button, onClick: onReload, disabled: loading }, loading ? 'Читаю…' : 'Обновить'),
        ),
        error ? h('p', { style: S.error, role: 'alert' }, 'Статья не загрузилась: ' + error) : null,
        data && data.present
          ? h('div', { style: { marginTop: '8px', maxWidth: '900px', display: 'grid', gap: '4px' } }, articleBlocks(data.text))
          : h('p', { style: S.empty }, loading ? 'Читаю статью…' : ((data && data.note) || 'Статья пока не готова')),
        data && data.present ? h('p', { style: S.meta }, `Источник: ${data.path} · только чтение`) : null,
      )
    }
    function SpiralHomePage() {
      const [fullscreen, setFullscreen] = useState(false)
      const [tab, setTab] = useState('overview')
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
      const [article, setArticle] = useState(null)
      const [articleError, setArticleError] = useState('')
      const [articleLoading, setArticleLoading] = useState(false)
      const rootRef = useRef(null)
      const inflight = useRef(false)
      const dispatcherBtnRef = useRef(null)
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
      const loadArticle = async () => {
        setArticleLoading(true)
        try {
          const res = await fetch(ARTICLE_API, { headers: { accept: 'application/json' } })
          const payload = await res.json()
          if (!res.ok || payload.ok !== true) throw new Error(payload && payload.message ? String(payload.message) : `хост ответил ${res.status}`)
          if (payload && payload.error) throw new Error(String(payload.error))
          setArticle(payload)
          setArticleError('')
        } catch (err) {
          setArticleError(err instanceof Error ? err.message : String(err))
        } finally {
          setArticleLoading(false)
        }
      }

      useEffect(() => {
        if (tab === 'finance' && !finance && !financeLoading) loadFinance()
      }, [tab])

      useEffect(() => {
        if (tab === 'article' && !article && !articleLoading) loadArticle()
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
      const openDispatcher = () => {
        setDispatcherOpen(!dispatcherOpen)
        if (!dispatcherOpen && !dispatcher && !dispatcherLoading) loadDispatcher(false)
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
            dispatcher ? renderDispatcherBody(dispatcher) : null,
          )
        : null
      return h('div', { ref: rootRef, style: S.page, 'data-spiral-home': true },
        h('header', { style: S.head },
          h('div', {},
            h('h1', { style: S.title }, 'Spiral UI'),
            h('p', { style: S.subtitle }, 'Дом проекта'),
          ),
          h('div', { style: S.actions },
            h('button', {
              type: 'button', style: S.button, onClick: load, disabled: loading,
              'aria-busy': loading, title: 'Перечитать снимок',
            }, loading ? 'Читаю…' : 'Обновить'),
            h('div', { style: { position: 'relative' } },
              h('button', {
                type: 'button', style: S.button, onClick: openDispatcher, ref: dispatcherBtnRef,
                'aria-expanded': dispatcherOpen, 'aria-controls': 'spiral-dispatcher-registry', title: 'Очередь работ, квоты и вопросы диспетчера',
              }, 'Диспетчерская'),
              dispatcherBlock,
            ),
            h('button', {
              type: 'button', style: S.button, onClick: toggleFullscreen, disabled: !canFullscreen,
              'aria-pressed': fullscreen,
              title: fullscreen ? 'Выйти из полного экрана' : 'Полный экран',
            }, fullscreen ? 'Свернуть' : 'Полный экран'),
            h('a', { href: PORTAL + '/', target: '_blank', rel: 'noreferrer', style: S.linkButton }, 'Открыть портал'),
          ),
        ),
        h('p', { style: S.lead },
          'Живой снимок проекта: план, заявки, заметки и события. Обновляется раз в минуту или кнопкой; только чтение.'),
        h('nav', { style: S.tabs, role: 'tablist', 'aria-label': 'Разделы Spiral' },
          TABS.map((item) => h('button', {
            key: item.id, type: 'button', role: 'tab', 'aria-selected': tab === item.id,
            style: { ...S.tab, ...(tab === item.id ? S.tabActive : {}) }, onClick: () => setTab(item.id),
          }, item.title))),
        error ? h('p', { style: S.error, role: 'alert' }, 'Хост не ответил: ' + error) : null,
        snapshot
          ? h('p', { style: S.status },
            `Снимок ${formatTime(snapshot.generatedAt)} · версия ${snapshot.version || '—'} · заявок ${claims.length}, заметок ${notes.length}, событий ${events.length}, плагинов ${plugins.length}`)
          : h('p', { style: S.status }, loading ? 'Читаю живой снимок…' : 'Снимок ещё не загружен.'),

        tab === 'overview' ? h('div', {}, 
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
  
          h(Section, { title: 'Заявки', meta: claims.length ? `${claims.length} живых` : '' },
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
          ),
  
          h(Section, { title: 'Заметки', meta: notes.length ? `${notes.length} живых` : '' },
            notes.length
              ? h('ul', { style: S.list }, notes.map((note) => h('li', { key: note.id, style: S.row },
                h('div', { style: S.rowTop },
                  h('b', {}, note.topic || 'без темы'),
                  h('span', { style: S.meta }, `${note.read ? '✓' : '•'} ${formatTime(note.ts)}`),
                ),
                h('div', { style: S.meta },
                  `${note.from || '—'} → ${note.to === 'all' ? 'всем' : (note.to || '—')}`),
                h('div', { style: S.noteText }, note.text),
              )))
              : h('p', { style: S.empty }, 'Живых заметок нет.'),
          ),
  
          h(Section, { title: 'События', meta: events.length ? `${Math.min(8, events.length)} из ${events.length}` : '' },
            events.length
              ? h('ul', { style: S.list }, events.slice(0, 8).map((event, index) => h('li', {
                key: `${event.ts}-${event.type}-${index}`, style: S.row,
              },
                h('div', { style: S.rowTop },
                  h('code', { style: S.code }, event.type),
                  h('span', { style: S.meta }, formatTime(event.ts)),
                ),
                h('div', { style: S.meta }, event.module || '—'),
              )))
              : h('p', { style: S.empty }, 'Событий нет.'),
          ),
  ) : tab === 'map' ? h(LiveMap, { snapshot }) : tab === 'memory' ? h(MemoryTab, { data: snapshot && snapshot.memory, error, onReload: load, loading }) : tab === 'tweaks' ? h(TweaksTab, { presets, roster, message: presetMessage, onStart: startPreset }) : tab === 'finance' ? h(FinanceTab, { data: finance, error: financeError, loading: financeLoading, onReload: loadFinance }) : tab === 'noai' ? h(NoAiTab, { data: snapshot && snapshot.noAi, loading, error, onReload: load }) : tab === 'article' ? h(ArticleTab, { data: article, error: articleError, loading: articleLoading, onReload: loadArticle }) : h(PluginsTab, { plugins }),

        h('section', { style: S.section },
          h('h2', { style: S.h2 }, 'Разделы портала'),
          h('div', { style: S.grid },
            SECTIONS.map((section) => h('a', {
              key: section.id,
              href: PORTAL + section.path,
              target: '_blank',
              rel: 'noreferrer',
              style: S.card,
            },
              h('span', { style: S.cardTitle }, section.title),
              h('span', { style: S.cardText }, section.text),
              h('span', { style: S.cardLink }, 'Открыть →'),
            )),
          ),
        ),
        h('footer', { style: S.foot },
          `Spiral UI v${snapshot && snapshot.version ? snapshot.version : '—'} · только чтение; маршруты /api/stratum-spiral-home/state, /dispatcher, /article.`),
      )
    }

    return {
      inject: ['slots', 'uiWorkspace', 'remote'],
      apply(ctx) {
        actions.startSession = (id) => {
          const workspace = ctx.uiWorkspace || (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null)
          if (!workspace || typeof workspace.startSession !== 'function') throw new Error('uiWorkspace недоступен')
          workspace.startSession(undefined, { clearPreviousDraft: false, agentPreset: id })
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
