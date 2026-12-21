#!/bin/bash
# Instala/atualiza o PostgreSQL e o backup diário. Idempotente; rodar como root na VPS.
set -euo pipefail
ORIG="$(cd "$(dirname "$0")" && pwd)"
DEST=/opt/postgres
install -d -m 755 "$DEST" "$DEST/init"
install -d -m 700 /root/backups-diarios
if [[ "$ORIG" != "$DEST" ]]; then
  install -m 644 "$ORIG/compose.yml" "$DEST/"
  install -m 755 "$ORIG/init/01-bancos.sh" "$DEST/init/"
  install -m 755 "$ORIG/backup.sh" "$DEST/"
  install -m 644 "$ORIG/moadir-backup.service" "$ORIG/moadir-backup.timer" /etc/systemd/system/
fi
if [[ ! -f "$DEST/.env" ]]; then
  ( umask 077
    printf 'POSTGRES_PASSWORD=%s\nAPP_PASSWORD=%s\nHOMOLOG_PASSWORD=%s\n' \
      "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > "$DEST/.env" )
fi
cd "$DEST"
docker compose up -d --wait --wait-timeout 120
systemctl daemon-reload
systemctl enable --now moadir-backup.timer

# O site lê o endereço do banco de secrets.env (só root e o systemd leem).
SEGREDOS=/opt/moadir/secrets.env
if [[ -f "$SEGREDOS" ]] && ! grep -q '^DATABASE_URL=' "$SEGREDOS"; then
  printf 'DATABASE_URL=postgres://moadir:%s@127.0.0.1:5432/moadir\n' \
    "$(grep '^APP_PASSWORD=' "$DEST/.env" | cut -d= -f2)" >> "$SEGREDOS"
  echo "DATABASE_URL gravada em $SEGREDOS; reinicie o moadir"
fi
