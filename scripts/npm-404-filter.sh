#!/usr/bin/env bash
# NPM 404 scanner log filter (0 AI): не пускает шумные 404-сканеры в access-логи.
# Запросы не блокируются и не меняются — только access_log для scanner-путей
# получает if=$stratum_access_log (map 0 для известных scanner-паттернов).
# Защита: бэкап proxy_host + custom до изменения → nginx -t → reload →
# при ошибке авто-откат; ручной откат скриптом.
# Запуск (на хосте stratum, root):
#   bash scripts/npm-404-filter.sh --status
#   bash scripts/npm-404-filter.sh --check
#   bash scripts/npm-404-filter.sh --apply
#   bash scripts/npm-404-filter.sh --rollback [<backup-dir>]
#   bash scripts/npm-404-filter.sh --smoke
# Переменные для тестов: NPM_DATA_DIR, NPM_BACKUP_ROOT,
#   NPM_NGINX_TEST_CMD, NPM_NGINX_RELOAD_CMD, NPM_NGINX_T_CMD.
set -euo pipefail

MODE="${1:-}"; shift || true
BACKUP_DIR_ARG=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --rollback) MODE="--rollback"; BACKUP_DIR_ARG="${2:-}"; [ "$#" -ge 2 ] && shift 2 || shift ;;
    --*) [ -z "$MODE" ] && MODE="$1"; shift ;;
    *) [ "$MODE" = "--rollback" ] && [ -z "$BACKUP_DIR_ARG" ] && BACKUP_DIR_ARG="$1"; shift ;;
  esac
done

DATA="${NPM_DATA_DIR:-/opt/stacks/infra/npm/data}"
PROXY_DIR="$DATA/nginx/proxy_host"
CUSTOM_DIR="$DATA/nginx/custom"
HTTP_TOP="$CUSTOM_DIR/http_top.conf"
FILTER_CONF="$CUSTOM_DIR/404-filter.conf"
BACKUP_ROOT="${NPM_BACKUP_ROOT:-/srv/stratum/volume/inbox/backups}"
INCLUDE_LINE='include /data/nginx/custom/404-filter.conf;'
MAP_CONTENT='map $request_uri $stratum_access_log {
    default 1;
    ~*/(wp-login\.php|wp-admin(/|$)|wp-cron\.php|xmlrpc\.php|wp-content/|wp-includes/|wp-json/wp/v2/users) 0;
    ~*/(phpmyadmin|pma|adminer\.php|myadmin|\.env|\.git/|\.svn/|\.hg/|\.DS_Store|vendor/phpunit|phpunit/|cgi-bin/|shell\.php|setup\.php|config\.php|dump\.sql|backup\.(zip|tar|gz|sql)) 0;
    ~*/(actuator|server-status|jmx-console|manager/html|solr|druid|nacos|jenkins|owa/|autodiscover) 0;
}'

nginx_test() {
  if [ -n "${NPM_NGINX_TEST_CMD:-}" ]; then eval "$NPM_NGINX_TEST_CMD"; else docker exec npm nginx -t; fi
}
nginx_reload() {
  if [ -n "${NPM_NGINX_RELOAD_CMD:-}" ]; then eval "$NPM_NGINX_RELOAD_CMD"; else docker exec npm nginx -s reload; fi
}
latest_backup() { ls -dt "$BACKUP_ROOT"/npm-404-filter-* 2>/dev/null | head -1; }
restore_from() {
  local b="$1"
  [ -d "$b/proxy_host" ] || return 1
  mkdir -p "$PROXY_DIR" "$CUSTOM_DIR"
  cp -a "$b/proxy_host/." "$PROXY_DIR/"
  if [ -f "$b/custom/http_top.conf" ]; then cp -a "$b/custom/http_top.conf" "$HTTP_TOP"; fi
  if [ -f "$b/custom/404-filter.conf.before" ]; then
    cp -a "$b/custom/404-filter.conf.before" "$FILTER_CONF"
  elif [ ! -f "$b/had_404_filter" ]; then
    rm -f "$FILTER_CONF"
  fi
}

status() {
  local total=0 patched=0
  for f in "$PROXY_DIR"/*.conf; do
    [ -f "$f" ] || continue
    grep -q 'access_log ' "$f" || continue
    total=$((total + 1))
    grep -q 'if=\$stratum_access_log' "$f" && patched=$((patched + 1))
  done
  echo "proxy_confs=$total"
  echo "patched_confs=$patched"
  echo "filter_conf=$(test -f "$FILTER_CONF" && echo yes || echo no)"
  echo "include=$(grep -Fq "$INCLUDE_LINE" "$HTTP_TOP" 2>/dev/null && echo yes || echo no)"
  echo "backup=$(latest_backup || true)"
}

check() {
  local total=0 need=0 bad=0
  [ -d "$PROXY_DIR" ] || { echo "нет $PROXY_DIR"; exit 1; }
  [ -f "$HTTP_TOP" ] || { echo "нет $HTTP_TOP"; exit 1; }
  for f in "$PROXY_DIR"/*.conf; do
    [ -f "$f" ] || continue
    grep -q 'access_log ' "$f" || continue
    total=$((total + 1))
    if ! grep -q 'if=\$stratum_access_log' "$f"; then need=$((need + 1)); fi
    if grep -q 'access_log .*if=' "$f" && ! grep -q 'if=\$stratum_access_log' "$f"; then bad=$((bad + 1)); fi
  done
  echo "proxy_confs=$total"
  echo "need_patch=$need"
  echo "foreign_if=$bad"
  [ "$total" -gt 0 ] || { echo "в proxy_host нет access_log — нечего патчить"; exit 1; }
}

apply() {
  local stamp b had=0
  stamp="npm-404-filter-$(date -u +%Y%m%dT%H%M%SZ)"
  b="$BACKUP_ROOT/$stamp"
  mkdir -p "$b/proxy_host" "$b/custom"
  cp -a "$PROXY_DIR/." "$b/proxy_host/" 2>/dev/null || true
  [ -f "$HTTP_TOP" ] && cp -a "$HTTP_TOP" "$b/custom/http_top.conf"
  if [ -f "$FILTER_CONF" ]; then cp -a "$FILTER_CONF" "$b/custom/404-filter.conf.before"; had=1; fi
  [ "$had" = 1 ] && : > "$b/had_404_filter"
  printf '%s\n' "$MAP_CONTENT" > "$FILTER_CONF.tmp"
  mv "$FILTER_CONF.tmp" "$FILTER_CONF"
  if ! grep -Fq "$INCLUDE_LINE" "$HTTP_TOP"; then
    printf '\n%s\n' "$INCLUDE_LINE" >> "$HTTP_TOP"
  fi
  for f in "$PROXY_DIR"/*.conf; do
    [ -f "$f" ] || continue
    grep -q 'access_log ' "$f" || continue
    if ! grep -q 'if=\$stratum_access_log' "$f"; then
      sed -i -E "s|^([[:space:]]*access_log[[:space:]]+[^;]*[[:space:]]proxy)([[:space:]]*;)|\1 if=\$stratum_access_log\2|" "$f"
    fi
  done
  if ! nginx_test; then
    echo "nginx -t FAILED — откат" >&2
    restore_from "$b" || true
    nginx_test >/dev/null 2>&1 || true
    exit 1
  fi
  nginx_reload
  echo "APPLIED $b"
}
rollback() {
  local b="${BACKUP_DIR_ARG:-$(latest_backup)}"
  [ -n "$b" ] && [ -d "$b" ] || { echo "нет бэкапа npm-404-filter" >&2; exit 1; }
  restore_from "$b"
  nginx_test
  nginx_reload
  echo "ROLLED_BACK $b"
}
smoke() {
  nginx_test
  local out
  if [ -n "${NPM_NGINX_T_CMD:-}" ]; then
    out=$(eval "$NPM_NGINX_T_CMD")
  else
    out=$(docker exec npm nginx -T 2>/dev/null)
  fi
  case "$out" in
    *stratum_access_log*) ;;
    *) echo "SMOKE FAIL: map не загружен" >&2; exit 1 ;;
  esac
  echo "SMOKE_OK map_loaded=yes"
}

case "$MODE" in
  --status) status ;;
  --check) check ;;
  --apply) apply ;;
  --rollback) rollback ;;
  --smoke) smoke ;;
  *) echo "использование: $0 --status|--check|--apply|--rollback [dir]|--smoke" >&2; exit 2 ;;
esac

