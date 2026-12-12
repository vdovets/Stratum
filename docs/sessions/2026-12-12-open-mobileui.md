---
topic: Open MobileUI — оценка мобильного клиента Open WebUI
branch: docs/open-mobileui-fix-1
worktree: .agents/worktrees/docs/open-mobileui-fix-1
pr: "#440 (влит), правки — второй PR"
status: ждёт мержа
date: 2026-12-12
---
# Сессия 2026-12-12: Open MobileUI — можно ли ставить

- Тема: владелец прислал скриншот App Store с приложением Open MobileUI
  (клиент к своему серверу Open WebUI), просил разобрать и дать вывод
- Цель: «Проверить Open MobileUI по исходникам и дать вердикт: можно ли ставить
  на телефон»
- Ветки: `docs/open-mobileui-1` (влита, PR #440), правки после стражей —
  `docs/open-mobileui-fix-1`
- Итог: документ [open-mobileui.md](../open-mobileui.md) — вердикт «ставить можно
  при трёх условиях»; ничего не устанавливали и не разворачивали

## Что проверено

- Клон [RonasIT/open-webui-react-native](https://github.com/RonasIT/open-webui-react-native),
  коммит `106e8d5` от 11.12.2026, история углублена до 1047 коммитов.
- Прочитаны: `package.json` (корень и `apps/mobile`), `app.config.ts`, слой
  `libs/shared/data-access/{storage,cookie,api-client,auth,local-db,chat-sync}`,
  `libs/shared/utils/{supabase-service,config}`, `patches/`, `PRIVACY_POLICY.md`,
  `LICENSE`, форма входа `sign-in-to-api`.
- Найдено и записано: своего бэкенда нет; сторонних SDK аналитики нет; Sentry с
  редактированием тел и обрезкой origin; токен привязан к origin сервера; MMKV с
  ключом `'mobile'`; кэш чатов в открытом SQLite; `NSAllowsArbitraryLoads` и
  `usesCleartextTraffic`; OTA через `u.expo.dev`; `expo-insights` шлёт холодные
  старты; резервный адрес `ai.ronas.cloud`.
- Не делали: разбор бинаря из App Store, собственную сборку, снятие трафика с
  телефона — записано как граница вердикта.

## Проверки

- `node scripts/links-check.mjs` — чисто; `node scripts/check-branch.mjs` — 0 ош.;
  `bash scripts/check-secrets.sh` — чисто.
- `scripts/preflight.sh` краснеет на чужом `docs/tasks/host-status.json` в `/workspace`
  (его пишет таймер хоста) — в свою ветку не тащили, долг записан в бэклог.

## Стражи (2026-12-12)

- Логик: 9 замечаний (P2 — 3). Верно поймал: «демо-сервер в поле адреса» — ложь
  (поле пустое, кнопка заблокирована); «аналитики нет» — неточно (`expo-insights`
  отправляет холодные старты); противоречие «строки в реестре нет» против добавленного
  DC-71. Все три исправлены во второй версии документа.
- Навигатор: 4 замечания (P2 — 2). Нет строки в `active.md` и файла сессии; документ
  противоречит диффу. Исправлено: этот файл + строка на доске.
- Методист: 9 замечаний. Верное: PR влит до стражей (надо было `--no-auto`);
  «Простыми словами» в чате не было; долги не в бэклоге. Ложное: «цели нет» — цель
  была создана, форк её не видит.

## Открыто

- Нужен ли в контуре сервер Open WebUI — решение владельца (строки в бэклоге).
- Три мелких долга к издателю (Sentry `title`/`query`, лишние зависимости, MIT против
  GPL-3.0) — при желании оформить issue.
- Ревизия `docs/sessions/active.md`: накопилось 21 строка, доска устарела.
