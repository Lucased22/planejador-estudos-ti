#!/bin/sh
# Exercício de restauração: copia o banco local para um banco isolado e compara o conteúdo.
# Uso: docker exec -i supabase_db_planejador-estudos-ti sh < scripts/restore-drill.sh
set -eu
TARGET=restore_drill
DUMP=/tmp/restore-drill.dump
export PGUSER=supabase_admin PGPASSWORD="${POSTGRES_PASSWORD}" PGHOST=127.0.0.1

cleanup() {
  dropdb --if-exists "$TARGET"
  rm -f "$DUMP"
}
trap cleanup EXIT

fingerprint() {
  psql -d "$1" -At -v ON_ERROR_STOP=1 -c "
    select table_schema || '.' || table_name || ' ' ||
      (xpath('/row/h/text()', query_to_xml(format(
        'select count(*) || '':'' || md5(coalesce(string_agg(t::text, ''|'' order by t::text), '''')) h from %I.%I t',
        table_schema, table_name), false, true, '')))[1]::text
    from information_schema.tables
    where table_type = 'BASE TABLE'
      and (table_schema = 'public' or (table_schema = 'auth' and table_name = 'users'))
    order by 1"
}

cleanup
pg_dump -d postgres -Fc -f "$DUMP"
createdb -T template0 "$TARGET"
pg_restore -d "$TARGET" --exit-on-error "$DUMP"

BEFORE=$(fingerprint postgres)
AFTER=$(fingerprint "$TARGET")
if [ "$BEFORE" != "$AFTER" ]; then
  echo "Falha: o conteúdo restaurado difere do original." >&2
  exit 1
fi
echo "$AFTER" | awk '{print $1, $2}' | cut -d: -f1
echo "Restauração conferida em $(echo "$AFTER" | wc -l) tabelas."
