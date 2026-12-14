/**
 * Client half of Spiral Home: the top sidebar entry and the full-page home panel.
 * v0 is a read-only hub: six portal sections and a fullscreen toggle. It declares
 * no network, no profile access and no session or plugin mutations.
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
        maxWidth: '820px',
        margin: '14px 0 0',
        color: 'var(--dsw-alias-label-secondary, #444)',
        fontSize: '13.5px',
      },
      grid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
        gap: '12px',
        marginTop: '20px',
      },
      card: {
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        minHeight: '118px',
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

    function SpiralHomePage() {
      const [fullscreen, setFullscreen] = useState(false)
      const rootRef = useRef(null)
      const canFullscreen = typeof document !== 'undefined' &&
        Boolean(document.documentElement && document.documentElement.requestFullscreen)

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

      return h('div', { ref: rootRef, style: S.page, 'data-spiral-home': true },
        h('header', { style: S.head },
          h('div', {},
            h('h1', { style: S.title }, 'Spiral'),
            h('p', { style: S.subtitle }, 'Дом проекта'),
          ),
          h('div', { style: S.actions },
            h('button', {
              type: 'button',
              style: S.button,
              onClick: toggleFullscreen,
              disabled: !canFullscreen,
              'aria-pressed': fullscreen,
              title: fullscreen ? 'Выйти из полного экрана' : 'Полный экран',
            }, fullscreen ? 'Свернуть' : 'Полный экран'),
            h('a', {
              href: PORTAL + '/',
              target: '_blank',
              rel: 'noreferrer',
              style: S.linkButton,
            }, 'Открыть портал'),
          ),
        ),
        h('p', { style: S.lead },
          'Комбайн проекта: пока — быстрые входы в шесть разделов портала. ' +
          'Встроенные панели, заявки и заметки добавим следующим слоем, после проверки DSH-слотов.'),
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
        h('footer', { style: S.foot },
          'Spiral Home v0 · только чтение и переходы. Установлен как DSH-плагин; снимается через «Плагины».'),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: ORDER,
          label: 'Spiral',
        }, SpiralIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, SpiralHomePage))
      },
    }
  },
})
