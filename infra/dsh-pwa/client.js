/** Клиентский бренд Spiral UI: слоты sidebar.brand.mark / sidebar.brand.name. */
window.__ModuleLoader__.load({
  id: '@stratum/pwa-brand',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    // Ниже официального 0 и фолбэка: слоты единичные, перекрываем штатную марку.
    const PRIORITY = -10
    function SpiralMark({ size }) {
      const s = typeof size === 'number' && size > 0 ? size : 20
      return h('img', {
        src: '/favicon.svg',
        width: s,
        height: s,
        alt: '',
        'data-spiral-mark': 'true',
        style: { display: 'block', borderRadius: '4px', flex: '0 0 auto' },
      })
    }
    function SpiralName() {
      return h('span', {
        'data-spiral-brand': 'true',
        style: { display: 'inline-flex', flexDirection: 'column', lineHeight: 1.1, minWidth: 0 },
      },
        h('span', { style: { fontWeight: 600, whiteSpace: 'nowrap' } }, 'Spiral UI'),
        h('span', { style: { fontSize: '10px', opacity: 0.7, whiteSpace: 'nowrap' } }, 'Математика внутри'),
      )
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.brand.mark', () =>
          ctx.slots.inject('sidebar.brand.name', function* () {
            yield ctx.slots.register({ name: 'sidebar.brand.mark', priority: PRIORITY }, SpiralMark)
            yield ctx.slots.register({ name: 'sidebar.brand.name', priority: PRIORITY }, SpiralName)
          }))
      },
    }
  },
})
