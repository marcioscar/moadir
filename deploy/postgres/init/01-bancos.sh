#!/bin/bash
# Roda uma única vez, quando o volume está vazio: produção e homologação separadas.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -U postgres -v app="$APP_PASSWORD" -v hom="$HOMOLOG_PASSWORD" <<'SQL'
CREATE ROLE moadir LOGIN PASSWORD :'app';
CREATE ROLE moadir_homolog LOGIN PASSWORD :'hom';
CREATE DATABASE moadir OWNER moadir;
CREATE DATABASE moadir_homolog OWNER moadir_homolog;
REVOKE CONNECT ON DATABASE moadir, moadir_homolog FROM PUBLIC;
SQL
