# IT-проект: штаб

<p align="center"><img src="infra/pwa/assets/icon-192.png" width="72" alt="Stratum"></p>
<p align="center">
<a href="https://github.com/vdovets/Stratum/actions/workflows/tgbridge-ci.yml"><img alt="tgbridge" src="https://github.com/vdovets/Stratum/actions/workflows/tgbridge-ci.yml/badge.svg?branch=main"></a>
<a href="https://github.com/vdovets/Stratum/actions/workflows/plugins-ci.yml"><img alt="plugins" src="https://github.com/vdovets/Stratum/actions/workflows/plugins-ci.yml/badge.svg?branch=main"></a>
<a href="https://core.offlinenet.io"><img alt="portal" src="https://img.shields.io/badge/portal-core.offlinenet.io-2f6fed"></a>
</p>

Рабочее пространство проекта: серверы, сайты, дашборды, развёртывание софта.
Этот файл — точка входа. Правила для агента — в [AGENTS.md](AGENTS.md), детали — в `docs/`.

## Карта

| Путь | Назначение |
|---|---|
| `docs/` | архитектура, чеклисты, решения |
| `docs/decisions/` | ADR: что решили и почему (нумерованные файлы) |
| `infra/` | IaC, `docker-compose`, конфиги nginx/systemd, Ansible/Terraform |
| `projects/` | код приложений, по папке на проект |
| `scripts/` | утилиты и разовые операции |
| `ops/` | доступы: `ssh/config`, `known_hosts` (ключи — локально, вне git) |
| `secrets/` | локальные секреты, полностью вне git |

## Этап 0 — подготовка

- [x] рабочее пространство и правила агента
- [ ] модель доступа к серверу — [docs/decisions/0001-access-model.md](docs/decisions/0001-access-model.md)
- [ ] базовый hardening сервера — [docs/security.md](docs/security.md)
- [ ] репозиторий, стек, первые проекты

## Принципы

1. **Инфраструктура как код.** Руками в проде — только в аварии и с записью в `docs/`.
2. **Секреты не ходят через чат и git.** Пароли, ключи, токены — только в локальных файлах.
3. **Один шаг — одна проверка.** Сначала staging, потом прод; снапшот перед изменениями.
4. **Всё важное — в файлы.** Решение, принятое в чате и не записанное, считается потерянным.
