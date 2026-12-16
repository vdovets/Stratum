#!/usr/bin/env bash
# Установка XRDP + лёгкого XFCE на хост stratum (только после «да» владельца).
#
# Запуск на хосте от root (обычно по ssh из контейнера dsh):
#   ssh -o StrictHostKeyChecking=accept-new -i ops/ssh/id_ed25519_stratum \
#     -p 2222 agent@82.23.177.216 'sudo -n bash -s' < infra/xrdp/install-xrdp.sh
#
# Что делает: бэкап /etc/xrdp и списка пакетов -> apt install xrdp/xorgxrdp/xfce4 ->
#   xrdp.ini port=tcp://127.0.0.1:3389 -> startwm.sh запускает startxfce4 ->
#   systemctl enable/start -> проверка, что 3389 слушает только loopback.
# При ошибке установки/проверки — автоматический откат. После успеха печатает
# путь rollback.sh в бэкапе (бэкап лежит в inbox/backups, в git не попадает).
# Пароль/учётку пользователя XRDP задаёт владелец в системе сам: секретов тут нет.
set -Eeuo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "run as root" >&2
  exit 2
fi

STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP="/srv/stratum/volume/inbox/backups/${STAMP}-xrdp"
PKGS=(xrdp xorgxrdp xfce4 xfce4-terminal dbus-x11 ssl-cert)
mkdir -p "$BACKUP" && chmod 700 "$BACKUP"

had_xrdp_conf=0
if [[ -d /etc/xrdp ]]; then
  cp -a /etc/xrdp "$BACKUP/etc-xrdp"
  had_xrdp_conf=1
fi
ss -ltn > "$BACKUP/ss-before.txt" 2>&1 || true
ufw status > "$BACKUP/ufw-before.txt" 2>&1 || true
if grep -Eq '^3389(/tcp)?[[:space:]]+ALLOW' "$BACKUP/ufw-before.txt"; then
  echo "ошибка: в ufw уже есть ALLOW для 3389 — уберите правило до установки" >&2
  exit 3
fi
dpkg-query -W -f='${binary:Package}\n' | sort > "$BACKUP/dpkg-before.txt"

rollback_now() {
  trap - ERR
  set +e
  systemctl disable --now xrdp xrdp-sesman >/dev/null 2>&1
  if [[ $had_xrdp_conf -eq 1 && -d "$BACKUP/etc-xrdp" ]]; then
    rm -rf /etc/xrdp
    cp -a "$BACKUP/etc-xrdp" /etc/xrdp
  fi
  dpkg-query -W -f='${binary:Package}\n' | sort > "$BACKUP/dpkg-now.txt"
  comm -13 "$BACKUP/dpkg-before.txt" "$BACKUP/dpkg-now.txt" > "$BACKUP/new-packages.txt" || true
  if [[ -s "$BACKUP/new-packages.txt" ]]; then
    if xargs -r apt-get purge -y < "$BACKUP/new-packages.txt" >/dev/null 2>&1; then
      echo "rollback: пакеты установки удалены, /etc/xrdp возвращён (бэкап $BACKUP)" >&2
    else
      echo "rollback: purge части пакетов не удался — разобрать вручную ($BACKUP/new-packages.txt)" >&2
    fi
  else
    echo "rollback: новых пакетов не было, /etc/xrdp возвращён при наличии (бэкап $BACKUP)" >&2
  fi
}
trap 'echo "ошибка установки XRDP — откат" >&2; rollback_now; exit 1' ERR

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends "${PKGS[@]}"

# ssl-cert — Recommends пакета xrdp; без него нет snakeoil-ключа и проверка
# чтения key.pem пользователем xrdp падает (находка 16.12).
if [[ ! -e /etc/ssl/certs/ssl-cert-snakeoil.pem || ! -e /etc/ssl/private/ssl-cert-snakeoil.key ]]; then
  make-ssl-cert generate-default-snakeoil
fi
for pair in "/etc/xrdp/cert.pem:/etc/ssl/certs/ssl-cert-snakeoil.pem" "/etc/xrdp/key.pem:/etc/ssl/private/ssl-cert-snakeoil.key"; do
  path=${pair%%:*}
  target=${pair#*:}
  if [[ ! -e "$path" && ! -L "$path" ]]; then ln -s "$target" "$path"; fi
done

# Версия должна поддерживать port=tcp:// и TLS-ключ должен читаться пользователем xrdp.
xrdp_ver=$(dpkg-query -W -f='${Version}' xrdp)
dpkg --compare-versions "$xrdp_ver" ge "0.10"
getent group ssl-cert >/dev/null
usermod -aG ssl-cert xrdp
id -nG xrdp | grep -qw ssl-cert
runuser -u xrdp -- test -r /etc/xrdp/key.pem

# xrdp поддерживает формат port=tcp://адрес:порт; привязываем только к loopback.
if ! grep -q '^port=tcp://127\.0\.0\.1:3389$' /etc/xrdp/xrdp.ini; then
  if grep -q '^port=3389$' /etc/xrdp/xrdp.ini; then
    sed -i 's/^port=3389$/port=tcp:\/\/127.0.0.1:3389/' /etc/xrdp/xrdp.ini
  else
    echo "xrdp.ini: нет строки port=3389 и нет ожидаемого loopback-порта — остановка" >&2
    false
  fi
fi
grep -q '^port=tcp://127\.0\.0\.1:3389$' /etc/xrdp/xrdp.ini

command -v startxfce4 >/dev/null
# startwm.sh: простая сессия XFCE; переменные D-Bus не тащим между сессиями.
cat > /etc/xrdp/startwm.sh <<'WM'
#!/bin/sh
# Запуск XFCE для XRDP; переменные X11 должны принадлежать новой сессии.
if [ -r /etc/default/locale ]; then
  . /etc/default/locale
  export LANG LANGUAGE
fi
unset DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR
exec startxfce4
WM
chmod 755 /etc/xrdp/startwm.sh

systemctl enable xrdp-sesman xrdp
systemctl restart xrdp
systemctl restart xrdp-sesman
sleep 1
systemctl is-enabled --quiet xrdp-sesman
systemctl is-enabled --quiet xrdp
systemctl is-active --quiet xrdp-sesman
systemctl is-active --quiet xrdp
listen=$(ss -ltnH 2>/dev/null | grep -E ':3389[[:space:]]' || true)
printf '%s\n' "$listen" > "$BACKUP/ss-after.txt"
if ! grep -q '127.0.0.1:3389' <<<"$listen"; then
  echo "xrdp не слушает 127.0.0.1:3389" >&2
  false
fi
if grep -Eq '(0\.0\.0\.0|\*|\[::\]):3389' <<<"$listen"; then
  echo "xrdp слушает не только loopback — остановка" >&2
  false
fi
ufw status > "$BACKUP/ufw-after.txt" 2>&1 || true
if grep -Eq '^3389(/tcp)?[[:space:]]+ALLOW' "$BACKUP/ufw-after.txt"; then
  echo "ошибка: ufw открывает 3389 — остановка" >&2
  false
fi

dpkg-query -W -f='${binary:Package}\n' | sort > "$BACKUP/dpkg-after.txt"
comm -13 "$BACKUP/dpkg-before.txt" "$BACKUP/dpkg-after.txt" > "$BACKUP/new-packages.txt"
cat > "$BACKUP/rollback.sh" <<EOF
#!/usr/bin/env bash
# Откат установки XRDP+XFCE от $STAMP: снять сервис, вернуть /etc/xrdp,
# удалить только пакеты, появившиеся при этой установке.
set -euo pipefail
if [[ \$EUID -ne 0 ]]; then echo "run as root" >&2; exit 2; fi
systemctl disable --now xrdp xrdp-sesman >/dev/null 2>&1 || true
if [[ -d "$BACKUP/etc-xrdp" ]]; then
  rm -rf /etc/xrdp
  cp -a "$BACKUP/etc-xrdp" /etc/xrdp
fi
if [[ -s "$BACKUP/new-packages.txt" ]]; then
  xargs -r apt-get purge -y < "$BACKUP/new-packages.txt"
fi
echo "rollback xrdp: готово (бэкап $BACKUP)"
EOF
chmod 700 "$BACKUP/rollback.sh"
trap - ERR

echo "ok: xrdp активен и слушает 127.0.0.1:3389; ufw не менялся (3389 наружу не открыт)"
echo "бэкап и откат: $BACKUP/rollback.sh"
