# 2026-12-07 — бренд Stratum: пиктограмма на весь контур

Тема: одна пиктограмма (планета с кольцом) на всех наших сайтах и площадках.
Ветки: `feat/brand-icons-everywhere-1`, `fix/brand-stub-manifest-1`,
`fix/brand-journal-root-1`, `docs/brand-deploy-1`; PR #160, #176, #178, #188.
Итог и проверки — `docs/brand.md`, состояние сессии —
`docs/sessions/2026-12-07-brand-icons.md`.

## Что влито

| PR | Что | Итог |
|---|---|---|
| #160 | один генератор иконок, favicon/PWA/OG на портале, в журнале, BTC и заглушке, плагин DSH 0.2.0 | влит squash `a7ca937` |
| #176 | заглушка ссылалась на удалённый `icons/site.webmanifest` | влит `1759666` |
| #178 | журнал на reg.ru: `favicon.ico` и `site.json` — в корне, `/icons/` отдаёт только картинки | влит `4777419` |
| #188 | запись выкладки: проверки живыми запросами, откаты, DC-25 | влит `e6f2488` |

## Выложено 2026-12-07

- `stratum.is` (+ `stratumuniverse.com`, `stratumworld.com`) — favicon, apple-touch,
  manifest `site.json`, OG-карточка; бэкап `html.bak-20261207-011446`.
- `core.offlinenet.io` — 14 файлов бренда в `/icons`, favicon и manifest, `og:image`;
  бэкап `html.bak-20261207-011654`.
- `offlinenet.tech` — `favicon.ico` и `site.json` в корне, картинки в `/icons`.
- `btc.offlinenet.io` — образ `stratum/btc-dashboard:0.2.1` пересобран, контейнер
  пересоздан (`--no-deps`), db и collector не тронуты; бэкап-тег
  `stratum/btc-dashboard:0.2.1-bak-20261207`.
- DSH `agents.offlinenet.io` — `@stratum/pwa-brand` 0.2.0 (remove + install),
  `/favicon.svg` и `/favicon.ico` отдаёт плагин, манифест «Стратум».

## Найденное по ходу

1. **MIME манифеста.** В `mime.types` nginx:1.27 нет типа для `.webmanifest` —
   манифест уходил как `octet-stream`. Все сайты перешли на `site.json`
   (`application/json` спека принимает).
2. **Заглушка и удалённое имя.** После переименования осталась ссылка на
   `site.webmanifest` — 404; поправлено и перевыложено (#176).
3. **reg.ru и `/icons/`.** Живые запросы показали 404 на `.ico`, `.json`, `.txt`
   в `/icons/` при 200 на png/svg; `favicon.ico` и `site.json` переехали в корень (#178).
4. **Дубли лишних файлов.** Из docker-контекста BTC убраны ненужные Windows-плитки
   и OG-копия; мастер-набор остаётся один.

## Уборка

Деревья `.worktrees/brand-icons-1` и `.worktrees/brand-deploy-1` удалены, локальные
ветки `feat/brand-icons-everywhere-1`, `fix/brand-stub-manifest-1`,
`fix/brand-journal-root-1`, `docs/brand-deploy-1` удалены; строка сессии убрана из
`docs/sessions/active.md`. Это дерево (`.worktrees/brand-history-1`, ветка
`docs/brand-history-1`) удаляется после мержа этого файла. Remote-ветки удалены
GitHub после мержа.

## Осталось владельцу

- Аватары Telegram: `@stratumagent_bot`, `@stratum_ai`, `@stratum_test_bot` —
  BotFather/настройки канала, файл `infra/pwa/assets/telegram-avatar-512.png`.
- GitHub: аватар организации (`github-avatar-512.png`) и соц-превью
  (`github-social-preview-1280x640.png`) — загрузка в Settings.
- Uptime Kuma: иконка страницы статуса — `https://stratum.is/icons/icon-192.png`.
- Portainer: «Custom logo», если поле есть в CE.
