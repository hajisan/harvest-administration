#!/usr/bin/env bash
# Adds the lines that are missing in an environment's .env, and never changes one that is there.
# So the password is made once, and the version from the last deploy and the operator's BOOTSTRAP_*
# values are kept. Prints the name of each line it adds.
set -euo pipefail
umask 077

environment="$1"
cd "/opt/harvest/$environment"
touch .env

missing() { ! grep -q "^$1=" .env; }
add() {
  missing "$1" || return 0
  echo "$1=$2" >>.env
  echo "$1"
}

# PostgreSQL only reads the password when it creates the database, so a new one would lock the API out.
if missing POSTGRES_PASSWORD && docker volume inspect "harvest-${environment}_db-data" >/dev/null 2>&1; then
  echo "$environment has a database, but its password is not in /opt/harvest/$environment/.env. Restore the file." >&2
  exit 1
fi

add ENVIRONMENT "$environment"
add APP_VERSION ''
add POSTGRES_DB harvest
add POSTGRES_USER harvest
add POSTGRES_PASSWORD "$(openssl rand -hex 32)"
add BOOTSTRAP_ORGANISATION_NAME ''
add BOOTSTRAP_ADMIN_NAME ''
add BOOTSTRAP_ADMIN_EMAIL ''
add BOOTSTRAP_ADMIN_PASSWORD ''
