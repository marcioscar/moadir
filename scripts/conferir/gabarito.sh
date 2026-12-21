#!/bin/bash
# Gera o gabarito das regras numa CÓPIA do banco MUMPS, dentro da VPS.
# uso (na VPS): gabarito.sh <globais.zwr> <pasta de trabalho nova>   (CONFERE.m ao lado)
# Nunca abre o banco de produção: usa outro .gld, outro .dat e cópia das rotinas.
set -eo pipefail
ZWR=$(realpath "$1"); DIR="$2"; AQUI=$(cd "$(dirname "$0")" && pwd)
[[ -n "$DIR" && ! -e "$DIR" ]] || { echo "a pasta de trabalho precisa ser nova" >&2; exit 1; }
umask 077; mkdir -p "$DIR/r" "$DIR/o"; DIR=$(realpath "$DIR")
source /root/ydb-api-env.sh
cp /root/routines/*.m "$AQUI/CONFERE.m" "$DIR/r/"
export ydb_gbldir="$DIR/c.gld" gtmgbldir="$DIR/c.gld"
export ydb_routines="$DIR/o($DIR/r) $ydb_dist/libyottadbutil.so" gtmroutines=
cd "$DIR"
printf 'change -segment DEFAULT -file=%s/c.dat -allocation=20000\nchange -region DEFAULT -record_size=32000 -key_size=512 -stdnull -null_subscripts=always\nexit\n' "$DIR" | "$ydb_dist/yottadb" -run GDE >gde.log 2>&1
"$ydb_dist/mupip" create >create.log 2>&1
"$ydb_dist/mupip" load -format=ZWR "$ZWR" >load.log 2>&1
tail -3 load.log >&2
export CONFERE_COPIA=1
PIGMENTO=$("$ydb_dist/yottadb" -run %XCMD 'S (a,b,c)="" F  S a=$O(^EPR(a)) Q:a=""!$D(z)  F  S b=$O(^EPR(a,b)) Q:b=""!$D(z)  F  S c=$O(^EPR(a,b,c)) Q:c=""!$D(z)  I $D(^(c))#2,$P(^(c),"^",6,8)="1^3^13" S z=c W c')
export PIGMENTO
# consultas sai em arquivo próprio
nice "$ydb_dist/yottadb" -run CONFERE consultas </dev/null | gzip > consultas.gz
nice "$ydb_dist/yottadb" -run CONFERE planilha </dev/null | gzip >> consultas.gz
# fechada, guia e consumo gravam: base e planilha vêm antes
for p in base planilha fechada orcamento guia consumo; do nice "$ydb_dist/yottadb" -run CONFERE $p </dev/null; done | gzip > gabarito.gz
if zcat consultas.gz gabarito.gz | grep -aqE '^(YDB>|%YDB)'; then echo "erro do YottaDB no gabarito" >&2; exit 1; fi
