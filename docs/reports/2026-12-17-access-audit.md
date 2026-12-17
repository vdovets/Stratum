# Аудит доступа, патчей и сертификатов — срез 17.12.2026

Read-only срез по handoff 17.12 (P1.4–P1.5). Скрипт — `scripts/access-audit.sh`
(на хосте root или через ssh stdin; ничего не меняет, секреты/ключи не печатает).
Живой прогон: 17.12.2026, контейнер dsh → хост stratum.

## Факты

- **ufw**: active; открыты 2222/tcp, 80/tcp, 443/tcp и 172.20.0.1:8099/tcp с
  172.20.0.0/16. Лишних публичных портов в выводе нет.
- **Службы**: fail2ban active/enabled; unattended-upgrades active/enabled;
  **auditd установлен 17.12** (active/enabled, 6 правил; см. `docs/history/2026-12-17-auditd.md`).
- **SSH**: `passwordauthentication no`, `pubkeyauthentication yes`,
  `permitrootlogin prohibit-password`, `permitemptypasswords no`,
  `kbdinteractiveauthentication no`, `maxauthtries 6`.
- **Ключи**: `/root/.ssh/authorized_keys` — 1 ключ (600); у `agent` — 2 (600). Ревизия 17.12 по отпечаткам/комментариям (без ключей): оба ключа `agent` известны
  — `agent@hk-de-01` (он же в root) и `dsh-agent@stratum`; неизвестных/временных нет, отзывать нечего.
- **fail2ban**: 2 jail — `sshd`, `npm-auth`.
- **auditd**: было 0 правил (службы нет); 17.12 установлен скриптом `scripts/auditd-install.sh`, active/enabled, rules=6; бэкап `20261217T085413Z-auditd`.
- **Патчи**: apt upgradable=22, security=3, `reboot_required=yes`;
  unattended-upgrades включён (Periodic Update-Package-Lists=1,
  Unattended-Upgrade=1), авто-перезагрузка в выводе не задана.
- **Сканеры образов**: trivy и docker-scout не установлены.
- **Сертификаты NPM** (`letsencrypt/live/*/fullchain.pem`, 20 сертификатов):
  минимум **70 дней** до истечения, `expiring_lt14=0` — срочных нет.

## Что делать (P1/P2, НЕ выполнено в этом PR)

1. **auditd**: ✅ выполнено 17.12 — установлен и включён скриптом
   `scripts/auditd-install.sh` (`active=enabled`, 6 правил), бэкап
   `20261217T085413Z-auditd`; история — `docs/history/2026-12-17-auditd.md`.
2. **Патчи**: применить 3 security-обновления (и остальные 22) с бэкапом,
   затем контролируемо перезагрузить хост в окно (дождаться ответа провайдера по
   RAM/ядрам не требуется); до этого — алерт в дайджест.
3. **Ключи**: сверить 3 authorized_keys с владельцами (agent ×2, root ×1),
   лишние отозвать; хранить реестр ключей без содержимого.
4. **Сканеры**: поставить trivy (или docker scout) и гонять по нашим образам
   в таймере; до установки — не заявлять «образы проверены».
5. **2FA** NPM/Portainer проверяется только в UI/API владельца — в срез не
   входит, отметка «проверить вручную».
6. **Сертификаты**: сроки в норме; алерт <14 дн. добавить в ежедневный дайджест
   (P2), используя `certs_total/min_days/expiring_lt14` из скрипта.

## Проверки

- `bash -n scripts/access-audit.sh`; живой read-only прогон на 17.12 — вывод
  совпадает с фактами выше.
