# Активные сессии

Одна строка на сессию. Свою строку правит только её сессия; при конфликте —
rebase и обе строки сохранить (`docs/parallel-sessions.md`, п. 11).
Одновременно не больше двух строк; 2026-12-07 владелец открыл ещё сессии по отдельным
промтам — строки снимаются своими сессиями после мержа.

## Как заполнять

- Ветка — та, что создана этой сессией (`feat|fix|chore|docs/…`), не чужая.
- Дерево — `.worktrees/<тема>`; после мержа строку удалить.
- PR — номер и ссылка, как только открыт.
- Статус: `в работе`, `ждёт ревью`, `влито`, `припарковано`.

<!-- sessions:start -->
> Сгенерировано `node scripts/sessions-index.mjs` из `docs/sessions/*.md`.
> Правьте **файл своей сессии** (шапку `---`), а не этот файл: индекс перезаписывается.

| Тема | Ветка | Дерево | PR | Статус | Обновлено |
|---|---|---|---|---|---|
| портал 1.47.2: бамп версии и выкладка по «да» | `chore/portal-1472-1` | `.worktrees/portal-1472-1` | — | в работе | 2026-12-19 |
| DNS/IP-устойчивость стеков — аудит, сеть, исследование, статья | `fix/network-dns-guard-1218` | `.worktrees/network-dns-guard-1218` | — | в работе | 2026-12-18 |
| NPM dynamic DNS — защита от смены IP контейнеров | `fix/npm-dynamic-dns-1218` | `.worktrees/npm-dynamic-dns-1218` | — | в работе | 2026-12-18 |
| P1-долги дежурства: journal-check stale, снимки gh-pr, регламент выпуска | `fix/duty-p1-1218` | `.worktrees/duty-p1-1218` | #1061 | в работе | 2026-12-18 |
| P2 495 — pr-ready проверяет реестр скриптов и карты портала | `fix/pr-ready-artifacts-1` | `.worktrees/fix-pr-ready-artifacts-1` | — | в работе | 2026-12-18 |
| P3 484 — проверка R-27 по репликам, снимок фактов, дифф от базы | `fix/guard-facts-484` | `.worktrees/fix-guard-facts-484` | — | в работе | 2026-12-18 |
| P3 491 — ограничить knowledge-map --write --force приёмкой recall | `fix/knowledge-map-force-1` | `.worktrees/fix-knowledge-map-force-1` | — | в работе | 2026-12-18 |
| P3 496 — карточка сессии с планом до первого коммита кода | `fix/card-before-code-1` | `.worktrees/fix-card-before-code-1` | — | в работе | 2026-12-18 |
| P3 503 — сторож слотов журнала и причина упавшего scheduled-хода | `fix/journal-slot-check-1` | `.worktrees/fix-journal-slot-check-1` | — | в работе | 2026-12-18 |
| R-28 автоматизация — check-file решений в pr-ready и дрейф глобального AGENTS (478) | `feat/r28-automation-1` | `.worktrees/feat-r28-automation-1` | — | в работе | 2026-12-18 |
| R-28 — воспроизводимый stack-audit-inventory (P2 477) | `feat/stack-audit-inventory-1` | `.worktrees/feat-stack-audit-inventory-1` | — | в работе | 2026-12-18 |
| Spiral UI 0.9.2 — live-вкладки и «Без ИИ» в origin/main и live | `feat/spiral-live-tabs-1218` | `.worktrees/spiral-live-tabs-1218` | — | в работе | 2026-12-18 |
| Spiral UI 0.9.3 — вкладка в URL и кнопки «Повторить» (P3 долгов 1218) | `fix/spiral-ui-p3-1219` | `.worktrees/spiral-ui-p3-1219` | — | в работе | 2026-12-18 |
| journal-slot-check — авто-PR пропуска слота с карточкой и обходом guards | `fix/journal-slot-auto-pr-1` | `.worktrees/fix-journal-slot-auto-pr-1` | — | в работе | 2026-12-18 |
| Диспетчер сессий и автопилот 1 — очередь, долги, 20 сессий | `feat/session-dispatcher-1` | `.worktrees/session-dispatcher-1` | — | в работе | 2026-12-18 |
| Прод-действия 18.12: portal 1.47.0, Spiral UI 0.9.2, pwm3 | `chore/prod-actions-1218` | `.worktrees/prod-actions-1218` | — | в работе | 2026-12-18 |
| Экспертный шлюз хотелок (R-28), токен-политика, аудит стеков | `feat/expert-gate-1218` | `.worktrees/expert-gate-1218` | — | в работе | 2026-12-18 |
| журнал — дневной выпуск 2026-12-18 | `journal/2026-12-18-12` | `.worktrees/journal-2026-12-18-12` | — | в работе | 2026-12-18 |
| журнал — ночной выпуск 2026-12-18 | `journal/2026-12-18-00` | `.worktrees/journal-2026-12-18-00` | — | в работе | 2026-12-18 |
| ротация Plane MinIO и beszel — закрытие долгов 453/454 | `fix/ops-debts-1218` | `.worktrees/fix-ops-debts-1218` | — | в работе | 2026-12-18 |
| установка journal-slot-check.timer на хост скриптом с бэкапом/откатом | `feat/journal-slot-timer-install-1` | `.worktrees/feat-journal-slot-timer-install-1` | — | в работе | 2026-12-18 |
| 404-фильтр NPM и canary/smoke | `fix/npm404-smoke-1` | `.worktrees/npm-404-filter-1` | — | в работе | 2026-12-17 |
| Handoff 17.12 — budget, NPM keepalive, drift и secrets | `feat/session-budget-1` | `.worktrees/session-budget-1` | — | в работе | 2026-12-17 |
| Handoff 17.12 — live-выкладка, auditd, бренд Spiral UI | `feat/handoff-part2-1` | `.worktrees/handoff-part2-1` | — | в работе | 2026-12-17 |
| Handoff 17.12 — миграция секретов (итог), патчи хоста, ревизия ключей | `feat/handoff-part3-1` | `.worktrees/handoff-part3-1` | — | в работе | 2026-12-17 |
| Handoff-рамка — динамический размер и видимый кеш | `feat/handoff-banner-ui-1` | `.worktrees/handoff-banner-ui-1` | — | в работе | 2026-12-17 |
| Literal-секреты live-compose → Portainer Env (P1.1) | `feat/secrets-migrate-1` | `.worktrees/secrets-migrate-1` | — | в работе | 2026-12-17 |
| NPM upstream keepalive — фикс дубля proxy_http_version | `fix/npm-upstream-keepalive-1` | `.worktrees/npm-upstream-fix-1` | — | в работе | 2026-12-17 |
| Restore-drill из restic — скрипт, таймер, проверка | `feat/restore-drill-1` | `.worktrees/restore-drill-1` | — | в работе | 2026-12-17 |
| Restore-drill — живой прогон и отчёт | `docs/restore-drill-live-1` | `.worktrees/restore-drill-live-1` | — | в работе | 2026-12-17 |
| Spiral UI — бренд в сайдбаре (плагин pwa-brand 0.4.0) | `feat/brand-spiral-ui-1` | `.worktrees/brand-spiral-ui-1` | — | в работе | 2026-12-17 |
| Trivy triage fixable=2613 | `feat/trivy-triage-1` | `.worktrees/trivy-triage-1` | — | в работе | 2026-12-17 |
| Trivy — установка, еженедельный скан, отчёт | `feat/trivy-1` | `.worktrees/trivy-1` | — | в работе | 2026-12-17 |
| follow-up после ревью PR #981 — защита vision-guard и проверка итога без ИИ | `fix/no-ai-step-followup-1217` | `.worktrees/session-ai-visible-1217` | — | в работе | 2026-12-17 |
| runtime-барьер vision/read_image и образ DSH с OCR | `feat/vision-guard-1216` | `.worktrees/vision-guard-1216` | — | в работе | 2026-12-17 |
| Автоматика патчей и сертификаты на админ-странице | `feat/ops-auto-1` | `.worktrees/ops-auto-1` | — | в работе | 2026-12-17 |
| Админ-страница портала (ОС, ядро, патчи, firewall, автоматика) | `feat/admin-page-1` | `.worktrees/admin-page-1` | — | в работе | 2026-12-17 |
| Админ-страница — проверка доступа, inode/SMART, SLO и тренды | `feat/admin-plus-1` | `.worktrees/admin-plus-1` | — | в работе | 2026-12-17 |
| История 404-фильтра NPM и canary/smoke | `docs/history-npm404-1` | `.worktrees/history-npm404-1` | — | в работе | 2026-12-17 |
| История Plane — ротация секретов и restart-политика | `docs/history-plane-1` | `.worktrees/history-plane-1` | — | в работе | 2026-12-17 |
| История Trivy, Spiral UI, autoContinue и рамки handoff | `docs/history-live-1` | `.worktrees/history-live-1` | — | в работе | 2026-12-17 |
| История автоматики патчей, сертификатов и firewall | `docs/history-ops-auto-1` | `.worktrees/history-ops-auto-1` | — | в работе | 2026-12-17 |
| История админ-страницы плюс (доступ, inode, SLO, тренды) | `docs/history-admin-plus-1` | `.worktrees/history-admin-plus-1` | — | в работе | 2026-12-17 |
| История админ-страницы портала | `docs/history-admin-1` | `.worktrees/history-admin-1` | — | в работе | 2026-12-17 |
| История дайджеста 05:00 МСК и runbook’ов | `docs/history-digest-1` | `.worktrees/history-digest-1` | — | в работе | 2026-12-17 |
| История ротаций MinIO/AWS и beszel | `docs/history-rotate-1` | `.worktrees/history-rotate-1` | — | в работе | 2026-12-17 |
| История самообучения firewall | `docs/history-fw-learn-1` | `.worktrees/history-fw-learn-1` | — | в работе | 2026-12-17 |
| Патчи хоста stratum — применение и история | `docs/patches-live-1` | `.worktrees/patches-live-1` | — | в работе | 2026-12-17 |
| Перезагрузка хоста stratum — итог и история | `docs/host-reboot-1` | `.worktrees/host-reboot-1` | — | в работе | 2026-12-17 |
| Политика restart: unless-stopped для Plane | `chore/plane-restart-1` | `.worktrees/plane-restart-1` | — | в работе | 2026-12-17 |
| Правка ротации Plane после инцидента AMQP_URL | `fix/plane-rotate-live-1` | `.worktrees/plane-rotate-fix-1` | — | в работе | 2026-12-17 |
| Ротация MinIO/AWS Plane и beszel KEY/TOKEN | `feat/plane-minio-rotate-1` | `.worktrees/plane-minio-rotate-1` | — | в работе | 2026-12-17 |
| Ротация секретов Plane — postgres и rabbitmq | `feat/plane-rotate-1` | `.worktrees/plane-rotate-1` | — | в работе | 2026-12-17 |
| Самообучение firewall и админ-наблюдения без авто-применения | `feat/fw-learn-1` | `.worktrees/fw-learn-1` | — | в работе | 2026-12-17 |
| Твик с галкой — тихие рестарты и разрывы | `feat/auto-continue-tweak-1` | `.worktrees/auto-continue-tweak-1` | — | в работе | 2026-12-17 |
| Утренний дайджест 05:00 МСК и runbook’и инцидентов | `feat/digest-runbook-1` | `.worktrees/digest-runbook-1` | — | в работе | 2026-12-17 |
| Фикс корня дайджеста для таймера | `fix/digest-root-1` | `.worktrees/fix-digest-root-1` | — | в работе | 2026-12-17 |
| журнал — дневной выпуск 2026-12-17 | `journal/2026-12-17-12` | `.worktrees/journal-2026-12-17-12` | — | в работе | 2026-12-17 |
| картинки из чата — вложения владельца проходят к модели | `fix/chat-image-ocr-1217` | `.agents/worktrees/fix-chat-image-ocr-1217` | — | в работе | 2026-12-17 |
| Deferred loading v0.2 — tool_search для Flash | `feat/deferred-tool-search-1216` | `.worktrees/deferred-v2-1216` | — | в работе | 2026-12-16 |
| L4 живой прогон tgbridge-test | `docs/l4-live-results-31` | `.worktrees/l4-live-results-31` | — | в работе | 2026-12-16 |
| P3 — счёт ссылок в guard-facts и проверка строки 0025 в карте | `fix/guard-facts-links-1` | `.worktrees/guard-facts-links-1` | — | в работе | 2026-12-16 |
| bridge.bat в base64 и CRLF — один файл без ошибок cmd | `fix/bridge-bat-encoding-1216` | `.worktrees/fix-bridge-bat-1216` | — | в работе | 2026-12-16 |
| op-guard и реестр опыта — универсальные стражи из аудита | `feat/experience-op-guard-1216` | `.worktrees/feat-experience-1216` | — | в работе | 2026-12-16 |
| read-only каталог админ-скриптов во вкладке «Инструменты» | `feat/admin-scripts-catalog-1216` | `.worktrees/admin-scripts-catalog-1216` | 931 | в работе | 2026-12-16 |
| tool-restrict: снятие ограничения через ctx.effect | `fix/tool-restrict-dispose-1216` | `.worktrees/tool-restrict-dispose-1216` | — | в работе | 2026-12-16 |
| «Простыми словами»: норма ceil(шагов/40) сведена с правилами и тестом | `docs/blocks-threshold-1216` | `.worktrees/blocks-threshold-1216` | — | в работе | 2026-12-16 |
| Админ-операции скриптами и мост ноутбука одной кнопкой | `fix/admin-scripts-bridge-1216` | `.worktrees/admin-scripts-1216` | #918 | в работе | 2026-12-16 |
| Глобальное правило без ИИ и стражи-скрипты | `feat/no-ai-rule-1216` | `.worktrees/no-ai-rule-1216` | — | в работе | 2026-12-16 |
| Деплой резервного VPN Xray/3x-ui и XRDP на stratum | `feat/vpn-inbound-1217` | `.worktrees/vpn-inbound-1217` | — | в работе | 2026-12-16 |
| Долг S-2026-12-0112 — guard-facts видит рабочее дерево; промт итогов пилота маячков | `fix/guard-facts-worktree-1` | `.worktrees/guard-facts-worktree-1` | — | в работе | 2026-12-16 |
| ИИ-твики галками, статья «мини-ИИ часть 2», handoff | `feat/local-ai-tweaks-1216` | `.worktrees/local-ai-tweaks-1216` | — | в работе | 2026-12-16 |
| Карта знаний — сверка разделов с документами и строка 0025 | `fix/knowledge-map-sections-1` | `.worktrees/knowledge-map-sections-1` | #949 | в работе | 2026-12-16 |
| Карта правил портала — обновляемая вкладка | `feat/rules-map-1216` | `.worktrees/rules-map-1216` | — | в работе | 2026-12-16 |
| Один гейт, авто-красное окно, локальная ИИ и A/B | `feat/one-gate-1216` | `.worktrees/one-gate-1216` | — | в работе | 2026-12-16 |
| Память Spiral — «да» владельца: пилот маячков и Аватар отдельной сессией | `docs/spiral-memory-owner-yes-1` | `.worktrees/spiral-memory-owner-yes-1` | — | в работе | 2026-12-16 |
| Память Spiral — границы и пилот маячков | `docs/spiral-memory-1` | `.worktrees/spiral-memory-1` | — | в работе | 2026-12-16 |
| Плагин стражей на математике | `feat/guard-plugin-1216` | `.worktrees/guard-plugin-1216` | — | в работе | 2026-12-16 |
| Регламент — один открытый долг на задачу (шум host-pulse) | `fix/reglament-dedup-1216` | `.worktrees/reglament-dedup-1216` | — | в работе | 2026-12-16 |
| Уборка долгов: школа в расписание, напоминание A/B, inventory | `chore/debts-cleanup-1216` | `.worktrees/spiral-ui-tabs-1` | #920 | в работе | 2026-12-16 |
| Фикс версии token-tweaks 0.2.2 и установщика live-плагинов | `fix/dsh-install-version-1216` | `.worktrees/fix-dsh-install-1216` | — | в работе | 2026-12-16 |
| Школа ИТ Stratum и учитель в окне одобрения | `fix/control-hooks-1217` | `.worktrees/control-hooks-1217` | 922 | в работе | 2026-12-16 |
| автообновление карт портала (инструменты, правила, каталог админ-скриптов) | `feat/maps-auto-refresh-1216` | `.worktrees/maps-auto-refresh-1216` | — | в работе | 2026-12-16 |
| вкладка «Скрипты», каталог всех скриптов и выключатели | `feat/scripts-catalog-switches-1216` | `.worktrees/scripts-catalog-switches-1216` | — | в работе | 2026-12-16 |
| журнал — ночной выпуск 2026-12-16 | `journal/2026-12-16-00` | `.worktrees/journal-2026-12-16-00` | — | в работе | 2026-12-16 |
| кнопка «Проверить AGENTS» и карта инструментов (комбайн one-gate) | `feat/tools-map-agents-button-1216` | `.worktrees/feat-tools-map-1216` | — | в работе | 2026-12-16 |
| лёгкая локальная память и инструмент memory_search | `feat/memory-lexical-1216` | `.worktrees/memory-lexical-1216` | #940 — ждёт мержа владельца | в работе | 2026-12-16 |
| правило «сначала софт, ИИ — только для анализа» и OCR | `feat/software-first-rule-ocr-1216` | `.worktrees/software-first-rule-ocr-1216` | — | в работе | 2026-12-16 |
| пресеты Spiral UI в живой профиль DSH — скрипт вставки с бэкапом и откатом | `feat/dsh-profile-presets-1216` | `.worktrees/dsh-profile-presets-1216` | #937 — ждёт мержа владельца | в работе | 2026-12-16 |
| софт-читалки для сайтов и картинок (экономия токенов) | `feat/software-first-readers-1216` | `.worktrees/software-first-readers-1216` | 936 | в работе | 2026-12-16 |
| страж AGENTS, помощник ритуалов и шаблон внешнего моста | `feat/rituals-agents-bridge-1216` | `.worktrees/feat-rituals-1216` | — | в работе | 2026-12-16 |
| GitHub-цикл 15.12 — аудит, метрики, отчёт и письмо | `docs/github-loop-2026-12-15` | `.worktrees/github-loop-2026-12-15` | — | в работе | 2026-12-15 |
| Пульс портала 15.12 — четыре проверки и окно pulse | `chore/pulse-20261215` | `.worktrees/pulse-20261215` | — | в работе | 2026-12-15 |
| журнал — ночной выпуск 2026-12-15 | `journal/2026-12-15-00` | `.worktrees/journal-2026-12-15-00` | — | в работе | 2026-12-15 |
| Bat «дверь управления» на ноутбук (OpenSSH для агента) | `feat/laptop-control-bat-1` | `.agents/worktrees/feat/laptop-control-bat-1` | — | в работе | 2026-12-14 |
| E2.4.3 — guards вторым модулем и один change record | `feat/e2-guards-1` | `.worktrees/e2-guards-1` | — | в работе | 2026-12-14 |
| E2.4.4 — снять диспетчерскую, сохранить контроль | `feat/e2-dispatcher-1` | `.worktrees/e2-dispatcher-1` | — | в работе | 2026-12-14 |
| E6 — портал и сайт Spiral: зафиксировать текущее | `docs/spiral-portal-site-1` | `.worktrees/spiral-portal-site-1` | — | в работе | 2026-12-14 |
| E6.1 — вкладки Spiral UI; E6.5 — плагины как папки; E6.11 — реестр кода; E6.9 — заметки → память; закладки и контекст; реестр сущностей; обязательный ревьюер после прогона; инвентаризация и точка сборки | `docs/spiral-ui-plan-1` | `.worktrees/spiral-ui-tabs-1` | #869 | в работе | 2026-12-14 |
| GitHub-цикл 14.12 — аудит, метрики, отчёт и письмо | `docs/github-loop-2026-12-14` | `.worktrees/github-loop-2026-12-14` | — | в работе | 2026-12-14 |
| Portainer 2.45.5 — уборка бэкап-контейнера | `docs/portainer-bak-cleanup-1` | `.agents/worktrees/docs/portainer-bak-cleanup-1` | — | в работе | 2026-12-14 |
| Закрытие полигона T490, теги/plane и мелкие долги | `docs/laptop-polygon-close-1` | `.agents/worktrees/docs/laptop-polygon-close-1` | — | в работе | 2026-12-14 |
| Контроль dgs на Windows: пути с \ больше не обходят границу чтения | `fix/control-windows-paths-14` | `.agents/worktrees/fix/control-windows-14` | #788 | в работе | 2026-12-14 |
| Контроль: аудит подтверждений ядра и Windows-команды (долги dgs) | `fix/control-debts-14` | `.agents/worktrees/fix/control-debts-14` | — | в работе | 2026-12-14 |
| Математика Spiral — отдельный раздел | `docs/spiral-math-1` | `.worktrees/spiral-math-1` | — | в работе | 2026-12-14 |
| Математика Spiral — правки по второму мнению | `docs/spiral-math-2` | `.worktrees/spiral-math-2` | — | в работе | 2026-12-14 |
| Мост «ноутбук → сервер»: Perplexity Pro как сенсор | `docs/bridge-debts` | `.worktrees/laptop-bridge-1` | — | в работе | 2026-12-14 |
| Мост ноутбук → сервер 2: проверка сенсора через прокси | `docs/laptop-sensor-ok-1` | `.agents/worktrees/docs/laptop-sensor-ok-1` | — | в работе | 2026-12-14 |
| Паритет dgs: S4 — карточка и отказ работают, аудит только своих перехватов | `docs/dgs-s4-audit-14` | `.agents/worktrees/docs/dgs-s4-audit-14` | — | в работе | 2026-12-14 |
| Паритет dgs: слепок под Windows и честная страница плагинов | `docs/dgs-debts-14` | `.agents/worktrees/docs/dgs-debts-14` | — | в работе | 2026-12-14 |
| Паритет dgs: слепок снят — факты десктопа занесены, S1 закрыт | `docs/dgs-snapshot-14` | `.agents/worktrees/docs/dgs-snapshot-14` | — | в работе | 2026-12-14 |
| Паритет dgs: сценарий S4 исправлен — подтверждение на записи вне папки | `docs/dgs-s4-fix-14` | `.agents/worktrees/docs/dgs-s4-fix-14` | — | в работе | 2026-12-14 |
| Пульс портала 14.12 — четыре проверки и окно pulse | `chore/pulse-20261214` | `.worktrees/pulse-20261214` | — | в работе | 2026-12-14 |
| Реестр тем: витрина в вебе и PWA | `feat/registry-pwa-1` | `.worktrees/registry-pwa-1` | — | в работе | 2026-12-14 |
| Реестр тем: ссылки, МСК и флаги | `feat/registry-showcase-2` | `.worktrees/registry-showcase-2` | — | в работе | 2026-12-14 |
| Реестр тем: страница на портале | `feat/registry-portal-1` | `.worktrees/registry-portal-1` | — | в работе | 2026-12-14 |
| Слоган Mathematics Inside на сайте Spiral | `docs/spiral-site-slogan-1` | `.worktrees/spiral-site-slogan-1` | — | в работе | 2026-12-14 |
| журнал — дневной выпуск 2026-12-14 | `journal/2026-12-14-12` | `.worktrees/journal-2026-12-14-12` | — | в работе | 2026-12-14 |
| GitHub-цикл 13.12 — аудит, метрики, отчёт и письмо | `docs/github-loop-2026-12-13` | `.worktrees/github-loop-2026-12-13` | — | в работе | 2026-12-13 |
| Бэкап, память по смыслу, свежесть и Kuma | `fix/backup-memory-1` | `.worktrees/backup-memory-1` | — | в работе | 2026-12-13 |
| Восстановленная тема получает карточку и закреп | `feat/topic-pin-1` | `.worktrees/topic-pin-1` | — | в работе | 2026-12-13 |
| Граница чтения — шелл (профиль DSH и приватные ключи) | `feat/control-bash-guard-1` | `.worktrees/control-bash-guard-1` | — | в работе | 2026-12-13 |
| Замок сборки индекса внутри скрипта | `fix/memory-lock-1` | `.worktrees/memory-lock-1` | — | в работе | 2026-12-13 |
| Индекс памяти — чекпоинт в partial, тревога и таймаут | `fix/memory-index-1` | `.worktrees/memory-index-1` | — | в работе | 2026-12-13 |
| Интервал монитора бэкапа и правка Kuma без UI | `fix/kuma-interval-1` | `.worktrees/kuma-interval-1` | — | в работе | 2026-12-13 |
| Метрика круга: недельный свод не должен выглядеть ростом долгов | `fix/circle-import-1` | `.worktrees/circle-import` | — | в работе | 2026-12-13 |
| Мост: живой /topics.json для реестра | `feat/bridge-topics-endpoint-1` | `.worktrees/bridge-topics-1` | — | в работе | 2026-12-13 |
| Очередь долгов — статус монитора, push с комплектом, дрейф и --verify | `fix/ops-debts-1` | `.worktrees/ops-debts-1` | — | в работе | 2026-12-13 |
| Подтверждения: токен моста и гибридный адресат | `feat/approval-bridge-1` | `.worktrees/approval-bridge-1` | — | в работе | 2026-12-13 |
| Приёмка после кода — ошибка, а не предупреждение | `fix/acceptance-gate-1` | `.worktrees/acceptance-gate-1` | — | в работе | 2026-12-13 |
| Пульс портала 13.12 — четыре проверки и окно pulse | `chore/pulse-20261213` | `.worktrees/pulse-20261213` | — | в работе | 2026-12-13 |
| Реестр тем: живой источник с моста | `feat/registry-bridge-1` | `.worktrees/registry-bridge-1` | — | в работе | 2026-12-13 |
| Реестр тем: связь с темами Telegram | `feat/registry-topics-1` | `.worktrees/registry-topics-1` | — | в работе | 2026-12-13 |
| Реестр тем: снимок по таймеру и метки | `feat/registry-live-1` | `.worktrees/registry-live-1` | — | в работе | 2026-12-13 |
| Реестр: исправление пути снимка | `fix/registry-run-path-1` | `.worktrees/registry-fix-1` | — | в работе | 2026-12-13 |
| Реестр: таймер берёт темы с моста | `chore/registry-run-bridge-1` | `.worktrees/registry-live-bridge-1` | — | в работе | 2026-12-13 |
| Свежесть бэкапа в Kuma | `chore/backup-freshness-1` | `.worktrees/backup-freshness-1` | — | в работе | 2026-12-13 |
| Сверка бэклога с очередью — что уже закрыто | `docs/debts-refresh-1` | `.worktrees/debts-refresh` | — | в работе | 2026-12-13 |
| Служебные темы: закрытую тоже открываем | `feat/topic-reopen-1` | `.worktrees/topic-reopen-1` | — | в работе | 2026-12-13 |
| Служебные темы: проверка живости и авто-восстановление | `feat/topic-health-1` | `.worktrees/topic-health-1` | — | в работе | 2026-12-13 |
| Статус сессии после суток: регистр правил без «manual» | `docs/session-status-1` | `.worktrees/status-1` | — | в работе | 2026-12-13 |
| Страница памяти и замер качества поиска | `docs/memory-portal-1` | `.worktrees/memory-portal` | — | в работе | 2026-12-13 |
| Триплекс 11 — долги «Триплекс 10»: журнал в индексе, теги релизов, маяк | `docs/triplex-11-close` | `.worktrees/triplex-11-close` | — | в работе | 2026-12-13 |
| журнал — воскресный выпуск 2026-12-13 | `journal/2026-12-13-12` | `.worktrees/journal-2026-12-13-12` | — | в работе | 2026-12-13 |
| Аналитика портала: восемь графиков из настоящих данных | `feat/analytics-30` | `.worktrees/analytics-30` | — | в работе | 2026-12-12 |
| Все карточки сессий приведены к скелету | `docs/cards-skeleton-33` | `.worktrees/cards-skeleton-33` | — | в работе | 2026-12-12 |
| Выжимка истории, приёмка до кода, карта в preflight | `feat/recall-and-gates-1` | `.worktrees/recall-and-gates-1` | #494 | в работе | 2026-12-12 |
| Долги сессии аналитики и расписание обновления снимка | `docs/session-debts-31` | `.worktrees/session-debts-31` | — | в работе | 2026-12-12 |
| Журнал выкладки портала и правило «хвастаться» | `docs/history-catalog-21` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Закрытие долгов аналитики: реестр, карта, пагинация, свежесть | `docs/close-debts-32` | `.worktrees/close-debts-32` | — | в работе | 2026-12-12 |
| Каталог плагинов, скиллов и промтов на портале | `docs/catalog-20` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Локальный ИИ на ноутбуке и полигон на втором узле | `docs/local-ai-laptop-1` | `.worktrees/local-ai-laptop-1` | — | в работе | 2026-12-12 |
| Мост: темы не переименовываются без владельца | `fix/topic-guard-1` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Настоящий трафик портала вместо демо-данных | `recover-traffic` | `.worktrees/portal-traffic-29` | — | в работе | 2026-12-12 |
| Обход гейта в CI с причиной в теле PR | `fix/ci-guards-bypass-28` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Пояснения на странице «Команды» | `docs/commands-notes-19` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Приёмник внешних событий: дверь, ключи, карантин | `feat/ingress-receiver-1` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Приёмник: границы двери (внутри сети, предел, карантин) | `feat/ingress-guard-1` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Промт Спирали, второе мнение и одна страница сессий | `docs/spiral-prompt-1` | `.worktrees/spiral-prompt-1` | — | в работе | 2026-12-12 |
| Протокол §7 и страница «Замок публикации» про форму карточки | `docs/protocol-card-gate-24` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Скилл карты — только в проекте | `docs/km-scope-1` | `.worktrees/km-scope-1` | — | в работе | 2026-12-12 |
| Страница Spiral — блок «Замок публикации» | `docs/spiral-gate-16` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Страница «Команды» на портале | `docs/commands-page-18` | `не зафиксировано` | — | в работе | 2026-12-12 |
| Терминал: вставка и подсказка секрета; правило второго мнения на портале | `docs/second-opinion-portal-1` | `.worktrees/second-opinion-portal-1` | — | в работе | 2026-12-12 |
| Тест шага «карта знаний» в preflight | `feat/preflight-map-test-1` | `.worktrees/preflight-map-test-1` | — | в работе | 2026-12-12 |
| Бренд: знак агента с ракетой, обложки и вкладка Plane | `feat/agent-icon-1` | `не зафиксировано` | в работе | в работе | 2026-12-09 |
| Параллельные сессии 3 — претензии, мерж, уборка | `feat/parallel-sessions-3` | `не зафиксировано` | #204, #205, #206, #208, #210, #211 | в работе | 2026-12-08 |
| Диспетчерская Spiral UI — проверка живой выкладки и журнал | `docs/spiral-dispatcher-live-1` | `.worktrees/spiral-dispatcher-live-1` | #1055 | ждёт ревью | 2026-12-18 |
| Диспетчерская Spiral UI — этап 1: порядок, фильтры, переход в сессию | `feat/spiral-dispatcher-stage1-1` | `.worktrees/spiral-dispatcher-stage1-1` | #1057 | ждёт ревью | 2026-12-18 |
| Долг 473 — машинная приёмка лёгкой памяти и проверка force | `fix/memory-accept-gate-1218` | `.worktrees/memory-accept-gate-1218` | 1060 | ждёт ревью | 2026-12-18 |
| авто-откат Spiral UI при рестарте DSH — скрипт и тест (долг P3 1219) | `fix/spiral-restart-rollback-1219` | `.worktrees/spiral-rollback-1219` | #1084 | ждёт ревью | 2026-12-18 |
| Spiral UI — здоровье таблиц и телеметрия памяти, чистка долгов | `feat/spiral-ui-memory-1217` | `.worktrees/spiral-ui-memory-1217` | 977 | ждёт ревью | 2026-12-17 |
| Долги журнала, регламента и minimum — закрытие | `fix/debt-close-1216-1` | `.worktrees/debt-close-1216` | #919 | ждёт ревью | 2026-12-16 |
| Экономия токенов — пресеты, вкладка, скиллы | `feat/token-presets-1216` | `.worktrees/token-presets-1216` | #894 | ждёт ревью | 2026-12-16 |
| Экономия токенов — хвост работ | `docs/handoff-ekonom-1216` | `.worktrees/handoff-ekonom-1216` | — | ждёт ревью | 2026-12-16 |
| Зодчий — протокол, карта spiral-ui и страница портала | `docs/zodchy-mechanics-1` | `.worktrees/zodchy-mechanics-1` | #839 | ждёт ревью | 2026-12-15 |
| Стандарт цели и плана — видимый на каждом ходу | `docs/goal-plan-standard-1` | `.worktrees/goal-plan-standard-1` | #840 | ждёт ревью | 2026-12-15 |
| Спираль: события — контракт и шина | `feat/spiral-events-1` | `.worktrees/spiral-events-1` | — | ждёт ревью | 2026-12-13 |
| Долги сессии: страница портала и носитель приёмки | `feat/memory-followups-1` | `.worktrees/memory-followups-1` | #500 | ждёт ревью | 2026-12-12 |
| Планер: Stratum One 5 — движок статусов, окно 5 минут, имя сессии | `feat/plane-engine-1` | `.worktrees/plane-engine-1` | #522 | ждёт ревью | 2026-12-12 |
| Система задач: Битрикс24 или своё | `docs/bitrix24-crm-2` | `не зафиксировано` | #226 | ждёт ревью | 2026-12-08 |
| Perplexity MCP 2 — мост Stratum | `feat/inbox-slice-2-1 + docs/mcp-2-1` | `не зафиксировано` | #168, #170 | ждёт ревью | 2026-12-07 |
| Handoff — Диспетчерская Spiral UI: после этапа 1 (выкладка и этап 2) | `—` | `—` | — | handoff | 2026-12-18 |
| Диспетчерская в Spiral UI — кнопка, реестр работ и квот, статья в редакционной очереди | `feat/spiral-dispatcher-ui-1` | `.worktrees/spiral-dispatcher-ui-1` | #1052 | влито (PR #1052, squash edcc0929) | 2026-12-18 |
| Долги памяти и пресетов — recall, FTS5, memory-local, allow пресетов | `fix/memory-debts-1217` | `.worktrees/memory-debts-1217` | — | active | 2026-12-17 |
| Пресеты после рестарта — tool_search, allow и live-замер | `fix/presets-live-1217` | `.worktrees/presets-live-1217` | — | active | 2026-12-17 |
| видимый итог «без ИИ» в плане и чате, правило R-27, инструмент и твик | `feat/session-ai-visible-1217` | `.worktrees/session-ai-visible-1217` | 981 | выложено | 2026-12-17 |
| Handoff — оставшиеся долги после журнала, регламента и minimum | `—` | `—` | — | handoff | 2026-12-16 |
| Handoff — память, пресеты и memory_search после мержа | `—` | `—` | — | handoff | 2026-12-16 |
| Handoff — резервный VPN Xray/3x-ui, SSH-тоннели и XRDP | `—` | `—` | — | handoff | 2026-12-16 |
| Память Spiral 2 — вернуть Hit@1 ≥ 8/12 на живом индексе | `—` | `—` | — | handoff | 2026-12-16 |
| Память Spiral — вкладки типов, здоровье и возврат качества | `feat/memory-tabs-1216` | `.worktrees/memory-tabs-1216` | 946 | влито (PR #946, squash dad5f4df) | 2026-12-16 |
| Плагины окна/стражей/диеты, диета AGENTS и статьи | `feat/token-plugins-1216` | `.worktrees/token-plugins-1216` | — | PR | 2026-12-16 |
| Пресеты и memory-local в живом профиле (после мержа) | `docs/memory-live-1216` | `.worktrees/memory-live-1216` | #948 — влит 16.12 | active | 2026-12-16 |
| Твики экономии, окно перехода и диета AGENTS | `feat/token-tweaks-1216` | `.worktrees/opt-review-1216` | — | PR | 2026-12-16 |
| Виртуальные папки сессий в DSH (SES-65) | `feat/session-folders-65` | `.worktrees/session-folders-65` | — | готово | 2026-12-14 |
| Норма — пакеты, проверки и срез долгов, этап N2 | `feat/norma-refs-1` | `.agents/worktrees/norma-refs-1` | 726 | N2 закрыт — 48 находок, живых мёртвых ссылок 15 (записаны), выложено v1.30.1 | 2026-12-14 |
| Норма — сканер корпуса, этап N0 | `feat/norma-1` | `.agents/worktrees/norma-1` | — | N0 готов, ждёт стражей | 2026-12-14 |
| Память Spiral — модуль: приёмка | `docs/memory-final-1` | `.worktrees/memory-final-1` | — | готово | 2026-12-14 |
| Портал (реестр, дерево, слияния) + Норма N3 (рецизия) | `docs/portal-n3-debt-1` | `.agents/worktrees/portal-n3-debt-1` | — | всё влито; портал 1.37.1 выложен (тег portal-v1.37.1) | 2026-12-14 |
| Спираль: программа 1.28.0 — карта и пять страниц | `feat/spiral-program-1` | `.worktrees/spiral-program-1` | — | выложено 1.28.0 | 2026-12-14 |
| Планер · SES-5 Пульт: контракт синхронизации | `docs/plane-debts-14` | `.agents/worktrees/feat/plane-pult-5` | #554 (влит) | влито (#551, #553, #554); долги — ledger и docs/backlog.md | 2026-12-13 |
| Linux и настройка серверов — 2-я часть PDF про хост | `feat/secrets-read-guard-1` | `.worktrees/secrets-read-guard-1` | #456 | сделано, ждёт мержа владельца | 2026-12-12 |
| Open MobileUI — оценка клиента и выбор альтернативы | `docs/open-mobileui-fix-1` | `не зафиксировано` | — | ждёт мержа | 2026-12-12 |
| dsh-genui — аудит и установка карточек в чате | `docs/genui-1` | `не зафиксировано` | — | установлено, ждёт мержа записи | 2026-12-12 |
| Бот как мини-компьютер — разбор исследования | `docs/bot-minicomputer-1 → docs/bot-minicomputer-2` | `не зафиксировано` | #432 влит, #433 — карточка и правки после стражей (влит) | влито, стражи пройдены | 2026-12-12 |
| Видео про плагины DSH — сверка отчёта Perplexity | `docs/plugins-video-13 → docs/plugins-video-13b` | `не зафиксировано` | #446 влит, исправления после стражей — этот PR | разбор в docs, ничего не установлено | 2026-12-12 |
| Вход внешних событий — проект решения (Б-1) | `docs/ingress-1` | `не зафиксировано` | #— (открывается этим PR) | проект решения, код не начат | 2026-12-12 |
| Вход внешних событий — промт сессии «События: приёмник 1» | `docs/ingress-plan-1` | `не зафиксировано` | #— (открывается этим PR) | промт готов к передаче | 2026-12-12 |
| Мост: адресат уведомления по имени темы | `feat/notify-target-1` | `не зафиксировано` | — | архив | 2026-12-12 |
| Мост: кнопки «Разобрать/Отклонить» и решение по событию | `feat/notify-buttons-1` | `не зафиксировано` | — | архив | 2026-12-12 |
| Мост: служебная тема не превращается в сессию | `fix/service-topics-1 → fix/alias-visibility-1 → fix/service-threads-1` | `.worktrees/service-threads-1` | #512, #513–#514, #523, #524 (влито); 1.23.4 — этот PR | выложено 1.23.3, 1.23.4 в PR | 2026-12-12 |
| Плагины для DSH — разбор совета Яндекс Нейро | `docs/plugins-advice-12, docs/plugins-advice-12b, docs/plugins-advice-12c` | `не зафиксировано` | #443, #444 влиты; карточки стражей — #445 | разбор в main, находки стражей записаны, ничего не установлено | 2026-12-12 |
| Проверка имён плагинов — scripts/plugin-verify.mjs | `feat/plugin-verify-14` | `не зафиксировано` | — | скрипт и тесты готовы, ждёт мержа владельцем (.github) | 2026-12-12 |
| Сессия 2026-12-12: Навигатор по Perplexity | `docs/perplexity-portal-4, docs/perplexity-portal-5, docs/perplexity-practice-1, docs/perplexity-practice-2` | `не зафиксировано` | — | архив | 2026-12-12 |
| Снижение расхода токенов | `docs/token-economy-2` | `не зафиксировано` | #419 | ждёт мержа | 2026-12-12 |
| Spiral Stratum 2 — версии страниц, цели задач и модули | `feat/spiral-stratum-2` | `не зафиксировано` | #389 | ждёт мержа | 2026-12-11 |
| Версии всех сайтов в /versions.html | `feat/versions-all-1` | `не зафиксировано` | #392 | влито и выложено | 2026-12-11 |
| Планер: Stratum One 4 — движок, сверка, приглашения | `feat/plane-reconcile-1` | `не зафиксировано` | #411 | ждёт мержа (владелец; авто-мерж снят) | 2026-12-11 |
| Планер: Stratum One 3 — раздел «Stratum One» на портале | `feat/one-portal-1` | `не зафиксировано` | #377 — влит squash c7bedf3 | выложено — портал 1.15.0 в проде, 48 страниц (+versions), «Мысли» удалены | 2026-12-10 |
| Триплекс 10 — хвосты после авто-реконнекта и долг DSH | `feat/triplex-10` | `не зафиксировано` | #374 — влит squash e42f743 | влито и выложено — мост 1.21.1 в проде, артефакт DSH ждёт отправки | 2026-12-10 |
| Триплекс 9 — тесты и долги после авто-реконнекта | `feat/triplex-9` | `не зафиксировано` | #360 — влит squash f34a1e8 | влито и выложено — 0.1.1 в графе, PWA-прогон записан | 2026-12-10 |
| Spiral Stratum: стражи, Plane-пульт и страница агента | `docs/spiral-1` | `не зафиксировано` | #344 | ждёт мержа | 2026-12-09 |
| Сессия 2026-12-09: окно тегов (задание 3) — закрытие | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-09 |
| Старт сессии «Триплекс 8: авто-реконнект веб/PWA» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-09 |
| Старт сессии «Триплекс 9: тесты и долги» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-09 |
| Триплекс 8 — авто-реконнект веб/PWA после рестарта dsh | `feat/tgbridge-reconnect-8` | `не зафиксировано` | #343 — влит squash 3dee3f4 | влито и выложено — плагин в профиле, живой прогон записан | 2026-12-09 |
| Perplexity MCP 3 — мост Stratum: P2 по порядку | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-08 |
| Perplexity MCP 3 — стартовый промт (хвосты темы) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-08 |
| Сессия 2026-12-08 — «Алиса в Яндекс 360: тарифы, интеграции, навыки, промты» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-08 |
| Сессия 2026-12-08 — теги, задание 2: ядро тегов и P2-долг 429 | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-08 |
| Триплекс — этап 6 (живой прогон S1–S11) | `docs/triplex-6-close` | `не зафиксировано` | #194, #195, #197, #198, #200, #201, #202, #203, #212 — влиты | прогон закрыт 09.12 (хвост проверен в сессии «Триплекс 7») | 2026-12-08 |
| Perplexity MCP 2 — стартовый промт | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Perplexity Pro + Comet: итог сессии и что взяли в разработку | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| «Пиктограмма Stratum везде» — favicon и бренд-набор | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Сессия 2026-12-07 — «Триплекс 3: план/модель/цель, уведомления» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Сессия 2026-12-07 — «Триплекс: веб, PWA, Telegram» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Сессия 2026-12-07 — план и цель, регламентные сессии, долги | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Сессия 2026-12-07 — темы и теги, задание 1: `/topics` и General-дашборд | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| Старт сессии «Доработка Бота — триплекс 2» (2026-12-07) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-07 |
| 2026-12-06 — «Порядок и правила 2» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| 2026-12-06 — «Порядок и правила» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| 2026-12-06 — контроль журнала и починка выпуска | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Долги» — закрыть то, что осталось незакрытым | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Порядок и правила» — глобальная наводка репозитория и GitHub | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Развитие DSH 5» — мобильный вход и напоминания | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Развитие DSH 5» — старт | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Развитие DSH 6» — push в агенте | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Развитие DSH 6» — push в агенте: все уведомления на iPhone | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Передача: сессия прогона тестов (2026-12-06) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Портал: карта и кэш (06.12.2026) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Портал: снимок мониторов Kuma (06.12.2026) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Развитие DSH 7 — MCP-мост: Perplexity/Comet ↔ DSH | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Развитие DSH 7 — MCP-мост: стартовый промт (v2) | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Сессия 2026-12-06 — «Доработка Бота: вопросы агента везде» | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| Сессия 2026-12-06: плагины и скиллы из интернета | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-06 |
| «Развитие DSH 2» — старт | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-05 |
| «Развитие DSH 3» — старт | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-05 |
| «Развитие DSH 4» — долги без новой функциональности | `не зафиксирована` | `не зафиксировано` | — | архив | 2026-12-05 |
<!-- sessions:end -->
