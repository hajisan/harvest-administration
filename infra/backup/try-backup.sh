#!/bin/bash
# Tries whether a backup can be used, without touching stage, prod or the server: opens it, restores it in
# a throwaway PostgreSQL without a network, counts rows, and removes it all again. It shows only numbers.
#
#   infra/backup/try-backup.sh ~/harvest-backup/prod/<file>
#
# Needs Docker and age. It asks for the private key, which is not shown and not saved. The opened data is
# only in memory. Works with the bash that comes with macOS.
set -euo pipefail
umask 077

here="$(cd "$(dirname "$0")" && pwd)"
file="${1:?Which backup?}"
[[ -f "$file" ]] || { echo "There is no file $file" >&2; exit 2; }
command -v age >/dev/null || { echo "age is not installed: brew install age" >&2; exit 2; }
image="$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' "$here/../deploy/compose.yml")"
name="harvest-try-backup-$$"

[[ ! -t 0 ]] || printf 'Private key (AGE-SECRET-KEY-...): ' >&2
read -rs private_key || true
[[ ! -t 0 ]] || echo >&2
[[ "$private_key" == AGE-SECRET-KEY-1* ]] || { echo "That is not a private key from age." >&2; exit 2; }

trap 'docker rm -fv "$name" >/dev/null 2>&1 || true' EXIT
# Nobody can reach it, so it needs no password.
docker run -d --name "$name" --network none --tmpfs /var/lib/postgresql \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_USER=trial -e POSTGRES_DB=trial "$image" >/dev/null
# Over TCP, because the first, temporary server of the image only answers on its socket.
for _ in $(seq 60); do
  docker exec "$name" pg_isready -q -h 127.0.0.1 -U trial && break
  sleep 1
done

if ! printf '%s\n' "$private_key" | age -d -i - "$file" |
  docker exec -i "$name" pg_restore --exit-on-error --single-transaction --no-owner --no-privileges -U trial -d trial; then
  echo "FAILED: the backup cannot be used. Wrong key, or a damaged file?" >&2
  exit 1
fi
unset private_key

count() { docker exec "$name" psql -qtAX -v ON_ERROR_STOP=1 -U trial -d trial -c "$1"; }
echo "The backup can be opened and restored."
echo "Newest migration: $(count 'SELECT max(version::int) FROM flyway_schema_history WHERE success')"
for table in organisation app_user customer crop crop_price customer_price harvest_plan_item order_line weighing unweighed_line; do
  rows="$(count "SELECT count(*) FROM $table")" || { echo "FAILED: the table $table is missing." >&2; exit 1; }
  printf '%-18s %8s rows\n' "$table" "$rows"
done
