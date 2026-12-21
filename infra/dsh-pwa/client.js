/**
 * Клиентская часть @stratum/pwa-brand.
 * Бренд сайдбара возвращён штатному DSH (DeepSeek-лого и надпись): слоты
 * sidebar.brand.mark / sidebar.brand.name больше не перекрываются.
 * PWA-ассеты (манифест/иконки/имя домашнего экрана) остаются в index.js.
 */
window.__ModuleLoader__.load({
  id: '@stratum/pwa-brand',
  factory() {
    return {
      inject: [],
      apply() {},
    }
  },
})
