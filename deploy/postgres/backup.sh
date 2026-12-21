#!/bin/bash
# Backup diário: PostgreSQL (com restauração de prova), globais do YottaDB e usuários.
# Só apaga os antigos depois que tudo de hoje deu certo.
set -euo pipefail
umask 077
BASE=/root/backups-diarios
MANTER=14
TS=$(date +%Y%m%d-%H%M%S)
TMP="$BASE/.parcial-$TS"
PROVA="prova_${TS//-/_}"
pg() { docker exec -i moadir-postgres "$@"; }
limpar() {
  rm -rf "$TMP"
  pg dropdb -U postgres --if-exists "$PROVA" >/dev/null 2>&1 || true
}
trap limpar EXIT
mkdir -p "$TMP"

# "tabela|linhas" de cada tabela do banco, para comparar original e restaurado
contagem() {
  pg psql -U postgres -d "$1" -XAtq <<'SQL'
SELECT format('SELECT %L, count(*) FROM %I.%I;', schemaname||'.'||tablename, schemaname, tablename)
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1 \gexec
SQL
}

for DB in moadir moadir_homolog; do
  ANTES=$(contagem "$DB")
  pg pg_dump -U postgres -Fc "$DB" > "$TMP/$DB.dump"
  DEPOIS=$(contagem "$DB")
  pg createdb -U postgres "$PROVA"
  pg pg_restore -U postgres --exit-on-error --no-owner --no-acl -d "$PROVA" < "$TMP/$DB.dump"
  RESTAURADO=$(contagem "$PROVA")
  pg dropdb -U postgres "$PROVA"
  # Se houve gravação durante o dump, vale bater com qualquer um dos dois lados.
  if [[ "$RESTAURADO" != "$ANTES" && "$RESTAURADO" != "$DEPOIS" ]]; then
    echo "ERRO: restauração de $DB não confere com o original" >&2; exit 1
  fi
  echo "$DB: dump restaurado e conferido ($(grep -c . <<<"$RESTAURADO" || true) tabelas)"
done

# YottaDB, enquanto ele for a base de produção
if [[ -f /root/ydb-api-env.sh ]]; then
  set +u; source /root/ydb-api-env.sh; set -u
  "$ydb_dist/mupip" extract -format=ZWR "$TMP/globais.zwr" 2>&1 | grep TOTAL
  gzip "$TMP/globais.zwr"
  gzip -t "$TMP/globais.zwr.gz"
fi
cp -p /opt/moadir/data/users.json "$TMP/users.json"

mv "$TMP" "$BASE/$TS"
find "$BASE" -mindepth 1 -maxdepth 1 -type d -name '20[0-9]*-[0-9]*' | sort | head -n -"$MANTER" | xargs -r rm -rf --
echo "backup concluído: $BASE/$TS ($(du -sh "$BASE/$TS" | cut -f1))"
