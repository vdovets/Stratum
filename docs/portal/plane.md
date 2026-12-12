# Планер: пространства, люди и доступ

Plane живёт на `plane.offlinenet.io` и связан с DSH и Telegram в один контур
(`docs/planedhs.md`). Эта страница — про то, что в нём есть сейчас, кто кем
является и где что включается. Факты проверяются живыми вызовами API; снимок
состояния — ниже.

## Пространства

| Пространство | Slug | Проект | Кто участник | Зачем |
|---|---|---|---|---|
| workspace | `workspace` | Сессии (`SES`, 18 задач — канон 12.12), workspace (`WORKS`, онбординг-демо) | владелец (Admin), агент (Admin) | рабочие дела: каждая сессия DSH — задача |
| Crypto project | `crypto-project` | Crypto project (`CRYPT`, демо) | владелец (Admin), агент (Admin) | BTC-проект |

Пространство `stratum` (`SO`/`SPIRAL`/`ND`) **удалено владельцем 12.12** после снимка
(`docs/plane-archive/stratum-2026-12-12.json`); задачи пересозданы в `workspace/Сессии`.

Правило: **имя рабочего пространства DSH = имя пространства Plane**
(`docs/planedhs.md` §2). Проект в каждом пространстве — «папка» под задачи.

## Люди и доступ

- **Владелец** — админ инстанса (god-mode) и админ обоих пространств.
- **Агент** — учётная запись `agent@stratum.is` («DSH Агент»), **Admin в `workspace`
  и `Crypto project`** (приглашения приняты 11.12, рецепт — «Приглашения» ниже).
  Вход — свой пароль из `secrets/plane-agent.env`, не токен. **12.12 вход восстановлен:**
  пароль пересброшен по рецепту ниже и проверен (`/api/users/me/` → `agent@stratum.is`);
  агент дополнительно добавлен **Admin в проекты** `WORKS`, `SES`, `CRYPT` — без
  проектного членства интерфейс отвечает `409 You are not a member of this project`.
- **Служебный бот «Plane»** — создаётся вместе с пространством, наружу ничего
  не делает; его роль не трогаем.
- **Пиктограммы.** Аватар агента — наш знак с ракетой
  (`stratum.is/icons/telegram-avatar-agent-512.png`); он появится в участниках
  каждого пространства сразу после принятия приглашения. Логотип самого
  пространства (круг в переключателе) в CE задаётся только в интерфейсе —
  `Workspace settings → логотип`; в urlconf этого сборка маршрута загрузки не нашли — задаётся в интерфейсе.
  Обложки и эмодзи проектов — наши (`🪐`, `stratum.is/icons/og-image.png`).

Агент ходит в API по **PAT** (личный токен владельца из
`/run/secrets/plane.env`, 600): скрипты `scripts/plane-task.mjs`,
`scripts/plane-digest.mjs` и MCP `infra/dsh-plane-mcp`. Токен наружу не выводится.

## Что включено в проектах

Функции проекта живут в его настройках (`Project settings → Features`) и видны
в левом меню проекта:

| Функция | Состояние 11.12 | Где смотреть |
|---|---|---|
| Проекты | Циклы | Модули | Pages | Где смотреть |
|---|---|---|---|---|
| `WORKS`, `CRYPT` | включены | включены | включены | `Project settings → Features`, меню проекта |
| `SES` | выключены | выключены | включены | там же (проект-список сессий) |

Обложки и пиктограммы: у проектов в новых пространствах стоят наш эмодзи 🪐
и обложка `stratum.is/icons/og-image.png`; логотип пространства (кружок
в переключателе) задаётся только в интерфейсе — `Workspace settings → логотип`.

## Приглашения: как это работает

| Путь | Что делает | Письмо |
|---|---|---|
| Интерфейс: `Members → Add member` | создаёт приглашение через веб-вью и вызывает задачу `workspace_invitation` с токеном | **да**, приходит на адрес |
| v1-API: `POST /api/v1/workspaces/{slug}/invitations/` | только сохраняет приглашение (`accepted: false`) | **нет** — маршрут письмо не отправляет |

Поэтому агент приглашается из интерфейса, а «нет письма» — не сбой SMTP:
почта в Plane настроена (`smtp.yandex.ru:465`, `EMAIL_FROM=stratum@stratum.is`)
и проверена живой авторизацией из контейнера. Разбор — `docs/incidents.md`,
запись 2026-12-11.

**Состояние 11.12 (закрыто вечером): агент — Admin в обоих пространствах.**
Приглашения из интерфейса пришли в Plane («Pending invites», роль Admin), но
письма-приглашения в ящик `stratum@` так и не пришли (Inbox/Spam/Trash проверены).
Принять всё равно можно: в Plane 1.5.1 сработал self-service-маршрут, токен из
письма не нужен.

### Рецепт: вход агентом и приём приглашений (проверен 11.12)

1. Сброс пароля: `POST /auth/forgot-password/` с `{"email":"agent@stratum.is"}` —
   письмо «A new password to your Plane account has been requested» приходит
   на `agent@` = ящик `stratum@` за ~30 секунд. Фоновая задача приглашения письмо
   в тот же ящик не отправила — это разные очереди.
2. Ссылка в письме другой формы, чем у старых версий:
   `/accounts/reset-password/?uidb64=…&token=…&email=…`; сам POST — на
   `/auth/reset-password/<uidb64>/<token>/`.
3. **Нужен CSRF.** JSON-тело без токена даёт **200 со страницей «CSRF Verification
   Failed»** — тихая неудача; после неё вход отвечает `302 … AUTHENTICATION_FAILED`.
   Рабочий рецепт: `GET /auth/get-csrf-token/` (cookie `csrftoken`) → заголовок
   `X-CSRFTOKEN` → `application/x-www-form-urlencoded`. Признак успеха —
   `302 /sign-in?success=True`.
4. Вход: `POST /auth/sign-in/` (форма) → `302 /` + cookie `session-id`. Проверка —
   `GET /api/users/me/` → `agent@stratum.is`.
5. Приём: `GET /api/users/me/workspaces/invitations/` (фильтр по email) →
   `POST` туда же с `{"invitations":[<id>, …]}` → **204**. Строки приглашений при
   этом **удаляются** — «accepted: true» в списке не появится; проверка результата —
   только `GET /api/workspaces/<slug>/members/` и `GET /api/users/me/workspaces/`.
6. Адресность соблюдена: принять мог только сам `agent@stratum.is` — вход под ним
   и есть «вход агентом»; базу не правили (`docs/planedhs.md` §10).

Пароль агента лежит в `secrets/plane-agent.env` (вне git, права 600) — он нужен
для повторного входа; ссылка сброса после смены пароля недействительна. Запись
о CSRF-токене в выводе — `docs/incidents.md` (2026-12-11).

**Проверено 11.12:** `members` обоих пространств содержат `agent@stratum.is`,
`role=20` (Admin), `is_active=true`; `invitations` — 0.

## Pages: страницы проекта и «Законы»

`Pages` — функция проекта, а не пространства: «папка» — проект, «лист» — страница
внутри него. Включена во всех трёх проектах (`page_view: true`, проверено 12.12).

| Пространство | Проект | Что в разделе на 12.12 | Ссылка |
|---|---|---|---|
| `workspace` | `WORKS` | [«Законы»](https://plane.offlinenet.io/workspace/projects/ac7e4132-cd94-4e8d-b18c-86674a738306/pages/e0182fa4-9656-42a0-abf9-601153e49f75) (12.12) + «Project Design Spec» (10.12, авто) | [Pages](https://plane.offlinenet.io/workspace/projects/ac7e4132-cd94-4e8d-b18c-86674a738306/pages/) |
| `workspace` | `SES` | [«Законы»](https://plane.offlinenet.io/workspace/projects/31f67cdb-b140-4217-87e4-de29fa3bee28/pages/dc0aee49-1fc4-4200-8c8d-f519399258e9) (12.12) | [Pages](https://plane.offlinenet.io/workspace/projects/31f67cdb-b140-4217-87e4-de29fa3bee28/pages/) |
| `crypto-project` | `CRYPT` | [«Законы»](https://plane.offlinenet.io/crypto-project/projects/c2a17b49-a3c1-4a07-9a77-321f722c3451/pages/dbadd5c6-40bb-4175-ae7d-51ffbff615df) (12.12) + «Project Design Spec» (10.12, авто) | [Pages](https://plane.offlinenet.io/crypto-project/projects/c2a17b49-a3c1-4a07-9a77-321f722c3451/pages/) |

Правило: **git — источник правды, Plane — зеркало** (`docs/spiral-stratum.md` §5).
На странице «Законы» — заголовки, дата, хеш коммита и ссылка «менять в git»;
полного текста нет. Текст собирает `scripts/plane-laws.mjs`, порядок обновления и
границы — [Законы в Plane](../plane-laws.md).

### Как создаётся страница

В этой сборке Plane страницы есть только в интерфейсе:

| Запрос | Ответ | Что значит |
|---|---|---|
| `GET /api/v1/workspaces/<slug>/projects/<id>/pages/` | **404** | в API v1 страниц нет — во всех трёх проектах |
| `GET /api/v1/workspaces/<slug>/pages/` | **404** | страниц уровня пространства нет |
| MCP `page list` | **403** | MCP смотрит на удалённое `stratum` |
| `GET`/`POST /api/workspaces/<slug>/projects/<id>/pages/` | **401** | маршрут интерфейса есть, нужна сессия браузера |
| то же с `X-API-Key` (PAT) | **401** | токен там не принимается |

Маршруты сборки (из `assets/` самого Plane): `/[workspaceSlug]/projects/[projectId]/pages/`
— список, `.../pages/[pageId]/` — сама страница. API-404 не обходим ни базой,
ни `manage.py shell`.

**Страницы «Законы» заведены 12.12 по этому же маршруту**, только запрос шёл из
сессии агента: `POST /api/workspaces/<slug>/projects/<id>/pages/` с `{name, access: 0}`,
затем `PATCH …/pages/<id>/` с `{description_html}` — те же два вызова, что у кнопки
«+ Add page» и редактора.

Принять приглашение может только тот, кому оно адресовано: вход в Plane
под `agent@stratum.is` и «Принять». В обход базы не идём — `docs/planedhs.md` §10.

## Индикатор расхождений (12.12)

Правило `docs/planedhs.md` §3 — «одна сессия = одна задача» — проверяется машиной,
а не памятью.

| Что | Как |
|---|---|
| Скрипт | `scripts/plane-reconcile.mjs` (+ `scripts/lib/dsh-api.mjs`) — только чтение |
| Ручной прогон | `node scripts/plane-reconcile.mjs --dry-run` — отчёт в терминал |
| Алерт | `node scripts/plane-reconcile.mjs --send` — строка в тему «Планер · алерты» (7450) |
| Расписание | `schedule-252fc5ae` — ежедневно 09:10 МСК, тема 7450 (создано 12.12) |
| Где видно | тема «Планер · алерты»: message 7623 (12.12); числа — в выводе скрипта |
| Тесты | `node --test scripts/plane-reconcile.test.mjs` — 7 тестов, в CI (job `plugins`) |

Три проверки: пара «рабочее пространство Plane ↔ DSH», активные сессии без
номера задачи, задачи «В работе» без сессии. Служебные прогоны (дайджесты,
стражи, аудит, сверка, регламент), субагенты и сессии с закрытой целью в счёт
не идут; задачи онбординга Plane («1. Set up…») — тоже.

Пространство `Stratum` удалено владельцем 12.12 (снимок — `docs/plane-archive/stratum-2026-12-12.json`),
пары по имени — `workspace` и `Crypto project`, нот нет.

Движок статусов и архива (с 12.12): `scripts/plane-engine.mjs` — автостатус
«В работе»/«Готово», окно склейки 5 минут, зеркало цели и плана в задачу;
имя сессии на старте — `scripts/session-name.mjs`. Контракт — `docs/plane-engine.md`.

Откат: удалить задачу расписания (`schedule_edit` → delete); движок запускать
только вручную. Ни один из скриптов не удаляет данные.

## Деньги и ограничения

- Бесплатный self-hosted CE: платим только за VPS; **мест в пространствах
  не покупаем** — агент и владелец, не больше.
- Почтовый адрес для сервисов — алиас `plane@stratum.is` на ящик
  `stratum@stratum.is` (как `alert@`, `github@`, `core@`); теги в теме письма —
  `[PLANE]`, `[PLANE-IDEA]`, `[PLANE-ALERT]`, `[PLANE-MAIL]`, правила —
  `docs/mail-routes.md`.

## Где что проверять

| Что | Как |
|---|---|
| Пространства и проекты | `GET /api/v1/workspaces/{slug}/projects/` (PAT) |
| Участники | `GET /api/v1/workspaces/{slug}/members/` |
| Приглашения | `GET /api/users/me/workspaces/invitations/` до приёма; после приёма строки удаляются — проверять по `GET /api/workspaces/{slug}/members/` (`agent@stratum.is`, role=20) |
| Функции проекта | `GET /api/v1/workspaces/{slug}/projects/{id}/` — `cycle_view`, `module_view` |
| Задачи | `PLANE_WORKSPACE_SLUG=workspace node scripts/plane-task.mjs list --project SES` |
| Pages | только интерфейс; API v1 — 404 (раздел «Pages» выше) |
| Расхождения Plane ↔ DSH | `node scripts/plane-reconcile.mjs --dry-run` |

## Откат и границы

- Снимок базы Plane делается перед обновлениями; настройки пространств
  и проектов — только через API или интерфейс, не правкой базы.
- Если приглашение создано ошибочно — `DELETE /api/v1/workspaces/{slug}/invitations/{id}/`;
  удалённое приглашение не влияет на участников, которые уже приняты.
