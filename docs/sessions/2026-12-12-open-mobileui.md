---
topic: Open MobileUI — оценка клиента и выбор альтернативы
branch: docs/open-mobileui-fix-1
date: 2026-12-12
guards: логик 9, навигатор 4, методист 9
status: ждёт мержа
---
# Сессия 2026-12-12: Open MobileUI — стоит ли ставить

## Цель

Вердикт «можно ли ставить» по исходникам и выбор лучшего клиента. Контракт: ничего не
устанавливаем и не разворачиваем; сервера Open WebUI в контуре нет.

Сделано: разбор `RonasIT/open-webui-react-native` (@106e8d5) — своего бэкенда нет, SDK
аналитики нет, токен по origin, MMKV с ключом `'mobile'`, ATS и cleartext открыты, OTA
через Expo; поиск альтернатив (Conduit, Open Relay, PWA, Desktop); `open-mobileui.md`
(DC-71) и `webui-clients.md` (DC-78).

## Проверки

`links-check` — чисто; `check-branch` — 0 ошибок; `check-secrets` — чисто; `preflight`
краснеет на чужом `docs/tasks/host-status.json` — в ветку не тащили. CI поймал карточку
и `sessions-index` — исправлено в этом же PR.

## Дифф

`docs/open-mobileui.md`, `docs/webui-clients.md`, `docs/backlog.md`, `docs/recon/*`, `docs/sessions/*`, `docs/knowledge-map.md`.

## Сомнения

Исходники, не бинарь из магазина; трафик с телефона не снимали; Conduit не запускался,
пуш-релей не поднимали.

## Публикация

c703590

Простыми словами: ставить можно с оговорками, но есть клиент лучше — Conduit, и сервер
Open WebUI для «модели в кармане» не обязателен.
