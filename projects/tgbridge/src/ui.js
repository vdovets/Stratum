/**
 * @file src/ui.js
 * @role Тексты и клавиатуры интерфейса: справка, меню по разделам, реестр команд для Telegram.
 * @exports BOT_COMMANDS, MENU_GROUPS, helpText, menuKeyboard, menuGroupText, helpKeyboard
 * @uses config
 * @invariants Реестр команд — единственный источник и для setMyCommands, и для страницы портала.
 */
const { MINIAPP } = require('./config');


function helpText() {
  return [
    '🖥 Stratum agent — тонкий клиент DSH',
    'Тема здесь = сессия в вебе: один и тот же разговор с двух сторон.',
    '',
    '**Проект**',
    '/new <название> — создать тему и сессию',
    '/sessions — все сессии с названиями',
    '/open <id|название> — привязать тему к сессии (--alias, --move)',
    '/rebind <id|название> — перепривязать эту тему',
    '/unbind — снять привязку темы',
    '/bindings — таблица привязок: статус, primary, проверка, кнопки действий',
    '/title <название> — переименовать тему и сессию',
    '/area <каталог> — в какой области создать сессию темы',
    '/sync — создать темы для сессий без привязки',
    '/sync auto <каталог> — авто-темы для области (off — выключить)',
    '/files — что изменилось в репозитории',
    '/export — сохранить сессию файлом',
    '/file <путь> — отправить файл',
    '',
    '**Работа с ИИ**',
    '/model — модель и переключение',
    '/usage — токены этой сессии и занятость контекста',
    '/goal — цель сессии',
    '/plugins — что установлено в DSH',
    '/vet <пакет> — проверить плагин перед установкой',
    '/queue — очередь бота и занятость агента',
    '/metrics — доставка зеркала, реконнекты, привязки',
    '/stop — отменить текущий ход (и очередь темы)',
    '',
    '**Сервер**',
    '/status — сервисы и доступность',
    '/server — нагрузка, диск, контейнеры',
    '/health — CPU, память, диск',
    '/containers — состояние контейнеров',
    '/backup — статус бэкапов · /backup watch — отчёт в эту тему',
    '/logs <контейнер> — последние строки логов',
    '/certs — сроки сертификатов',
    '/alerts — проблемные мониторы',
    '/alerts_topic — назначить тему алертов',
    '/searches [N] — история поиска',
    '/remind <когда> <что> — напоминание (10m, 2h, 18:30)',
    '/reminders · /forget <id> — список и удаление',
    '/restart <контейнер> · /update <стек> — с подтверждением',
    '/deploy — Portainer',
    '',
    '**Яндекс 360**',
    '/mail [N] — письма · /calendar — календарь',
    '/disk — files на Диске · /meetings — Телемост · /org — организация',
    '',
    'Кнопки меню работают как команды. Просто пишите задачу — она уйдёт агенту.',
  ].join('\n');
}

// Меню по группам: в Telegram у команд нет подменю, поэтому группы — кнопками.
const MENU_GROUPS = ['Проект', 'ИИ', 'Сервер', '360', 'Прочее'];

function menuKeyboard() {
  return { inline_keyboard: MENU_GROUPS.map((g) => ([{ text: g, callback_data: 'menu:' + g }])) };
}

function menuGroupText(group) {
  const rows = BOT_COMMANDS
    .map(([cmd, desc]) => ({ cmd, desc }))
    .filter((x) => x.desc.startsWith(group + ' · ') || (group === 'Справка' && x.cmd === 'help'));
  if (!rows.length) return 'Пусто.';
  return group + '\n\n' + rows.map((r) => `/${r.cmd} — ${r.desc.split(' · ')[1] || r.desc}`).join('\n');
}

function helpKeyboard(chatId) {
  const isGroup = String(chatId).startsWith('-');
  const mini = isGroup
    ? { text: '🖥 Mini app', url: MINIAPP }
    : { text: '🖥 Mini app', web_app: { url: MINIAPP } };
  return { inline_keyboard: [
    [{ text: '📊 Статус', callback_data: 'h:status' }, { text: '🖥 Сервер', callback_data: 'h:server' }],
    [{ text: '📈 Токены', callback_data: 'h:usage' }, { text: '🧠 Модель', callback_data: 'h:model' }],
    [{ text: '🧩 Плагины', callback_data: 'h:plugins' }, { text: '🗂 Репозиторий', callback_data: 'h:files' }],
    [{ text: '🔐 Сертификаты', callback_data: 'h:certs' }, { text: '🧵 Очередь', callback_data: 'h:queue' }],
    [{ text: '🗃 Сессии', callback_data: 'h:sessions' }, { text: '💾 Бэкап', callback_data: 'h:backup' }],
    [mini, { text: '⏹ Стоп', callback_data: 'stop' }],
  ] };
}

function human(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин ${s % 60} с`;
}

const BOT_COMMANDS = [
  ['help', 'Справка · разделы, кнопки и команды'],
  ['menu', 'Справка · меню команд по разделам'],
  ['new', 'Проект · создать тему и сессию'],
  ['sessions', 'Проект · все сессии с названиями'],
  ['open', 'Проект · привязать тему к сессии'],
  ['rebind', 'Проект · перепривязать эту тему'],
  ['unbind', 'Проект · снять привязку темы'],
  ['bindings', 'Проект · привязки и действия кнопками'],
  ['title', 'Проект · переименовать тему и сессию'],
  ['retitle', 'Проект · подписать темы рабочей областью'],
  ['history', 'Проект · подгрузить историю чата в тему'],
  ['area', 'Проект · область для новой сессии'],
  ['sync', 'Проект · темы для сессий без привязки'],
  ['sync_auto', 'Проект · авто-темы для области'],
  ['reconcile', 'Проект · сверить привязки с сессиями'],
  ['delete', 'Проект · удалить сессию темы'],
  ['cleanup', 'Проект · убрать темы без сессий'],
  ['publish', 'Проект · выложить журнал на сайт'],
  ['files', 'Проект · что изменилось в репозитории'],
  ['file', 'Проект · отправить файл'],
  ['export', 'Проект · сохранить сессию файлом'],
  ['model', 'ИИ · модель и переключение'],
  ['usage', 'ИИ · токены и контекст сессии'],
  ['goal', 'ИИ · цель сессии'],
  ['plugins', 'ИИ · плагины DSH'],
  ['vet', 'ИИ · проверить плагин перед установкой'],
  ['search', 'ИИ · быстрый поиск в интернете'],
  ['searches', 'ИИ · история поиска'],
  ['stop', 'ИИ · отменить текущий ход'],
  ['queue', 'ИИ · очередь бота и занятость агента'],
  ['metrics', 'ИИ · метрики зеркала, очереди и привязок'],
  ['status', 'Сервер · сервисы и доступность'],
  ['server', 'Сервер · нагрузка, диск, контейнеры'],
  ['health', 'Сервер · CPU, память, диск'],
  ['containers', 'Сервер · контейнеры'],
  ['certs', 'Сервер · сроки сертификатов'],
  ['alerts', 'Сервер · проблемные мониторы'],
  ['alerts_topic', 'Сервер · назначить тему алертов'],
  ['logs', 'Сервер · логи контейнера'],
  ['backup', 'Сервер · статус бэкапов (watch — отчёт сюда)'],
  ['restart', 'Сервер · перезапуск контейнера'],
  ['update', 'Сервер · обновить стек'],
  ['deploy', 'Сервер · Portainer'],
  ['mail', '360 · последние письма'],
  ['calendar', '360 · календарь'],
  ['disk', '360 · файлы на Диске'],
  ['meetings', '360 · встречи'],
  ['org', '360 · организация: подразделения и сотрудники'],
  ['role', 'Прочее · выдать роль (owner/viewer)'],
  ['users', 'Прочее · кто имеет доступ'],
  ['id', 'Прочее · ваш telegram id для доступа'],
  ['remind', 'Прочее · напоминание (/remind 30m текст)'],
  ['reminders', 'Прочее · список напоминаний'],
  ['forget', 'Прочее · забыть напоминание'],
  ['link', 'Прочее · ссылка входа в веб'],
];

module.exports = { BOT_COMMANDS, MENU_GROUPS, helpText, menuKeyboard, menuGroupText, helpKeyboard };
