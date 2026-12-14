# Portainer 2.45.4 → 2.45.5 (2026-12-13)

## Что и зачем

Обновление панели до патч-версии 2.45.5. Снапшот hostkey (`66 ГБ`, 13.12 16:49)
сделан заранее; окно выбрано, когда guard не видел чужих ходов
(`node scripts/dsh-restart-guard.mjs` — только своя сессия).

## Как сделано

Контейнер Portainer запущен не из стека (исключение из правила «только стеки»:
панель сама ставится до стека), поэтому обновление — пересоздание с тем же
набором параметров:

```
docker pull portainer/portainer-ce:2.45.5
docker rename portainer portainer-bak-20261213-163714
docker stop portainer-bak-20261213-163714
docker run -d --name portainer --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v portainer_data:/data \
  --network proxy_net \
  portainer/portainer-ce:2.45.5
```

Данные лежат в томе `portainer_data` — обновление их не касается.

## Проверки

- `GET /api/system/status` → `{"Version":"2.45.5"}` (было 2.45.4);
- вход `https://infra.offlinenet.io/` → 200;
- endpoint 3 отвечает: `/api/endpoints/3/docker/containers/json?all=1` → 39 контейнеров;
- старый контейнер сохранён остановленным: `portainer-bak-20261213-163714`
  (**14.12 удалён** после «зелёного» периода — см.
  [журнал выкладок](../journal-deploy-log.md), запись от 14.12).

## Как откатить

До 14.12 (пока жил бэкап):

```
docker rm -f portainer
docker rename portainer-bak-20261213-163714 portainer
docker start portainer
```

С 14.12 бэкап-контейнера больше нет, поэтому откат — из реестра тем же
пересозданием, но с образом `2.45.4`:

```
docker rm -f portainer
docker run -d --name portainer --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v portainer_data:/data \
  --network proxy_net \
  portainer/portainer-ce:2.45.4
```

Том `portainer_data` не удаляется, данные остаются на месте. Но сам даунгрейд
2.45.5 → 2.45.4 на уже мигрированном томе не проверяли: рецепт выше сверен по
конфигу и повторяет запуск 13.12, прогона не было.

## Что стало видно

- Панель поднялась без замечаний, стеки и endpoint на месте.
- Урок: обновление Portainer — не «Update stack», а пересоздание контейнера;
  это надо помнить, когда появится соблазн искать кнопку в UI.
