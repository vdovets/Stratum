# Сервер Stratum

Обновлено: 2026-12-03.

| Параметр | Значение |
|---|---|
| Провайдер | Hostkey (Германия) |
| Конфигурация | 6 vCore / 12 ГБ RAM / 160 ГБ SSD |
| ОС | Ubuntu 26.04 LTS |
| Hostname | stratum |
| IP | _уточнить_ |
| SSH | порт 22 → 2222, только ключи |
| Ключ | `C:\Users\vdove\.ssh\id_ed25519_hostkey_de` |

## Роли

- веб-проекты и дашборды;
- Portainer как единственная точка управления контейнерами;
- позднее — DSH как постоянный агент.

## Доступ

Проверка:

```powershell
ssh -i "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de" agent@<IP> "hostname; id; uptime"
```
