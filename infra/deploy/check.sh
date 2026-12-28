#!/usr/bin/env bash
# Runs stage and prod together behind the proxy on this machine, as on the server, and checks what
# they promise: HTTPS, login, separation, no open ports, caching, limits, the first administrator, and that
# a backup can be restored in an empty database with another password.
#
#   infra/deploy/check.sh          build the images, check, and take everything down again
#   infra/deploy/check.sh --keep   leave it running afterwards, e.g. to look at it in a browser
#
# Needs Docker, curl, jq and openssl. The proxy gets free ports here, so it does not matter what else
# uses 80 and 443. All data is fictional. Passwords are random for each run and are never printed.
# MAVEN_DOWNLOADS=<folder> gives the build Maven and the libraries (infra/README.md). It is not needed.
set -euo pipefail
umask 077

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../.." && pwd)"
keep=false
[[ "${1:-}" == "--keep" ]] && keep=true

export APP_VERSION=check
registry=ghcr.io/hajisan/harvest-administration
tools=harvest-verify-tools

# The networks have the same names as on the server. Never run into a real installation.
if [[ -n "$(docker network ls -q --filter 'name=^harvest-(stage|prod)-edge$')" ]]; then
  echo "The networks harvest-stage-edge or harvest-prod-edge exist already. Is a stack running here?" >&2
  exit 2
fi

work="$(mktemp -d)"
# Docker chooses the ports. On the server they are 80 and 443, which is checked below.
cat >"$work/free-ports.yml" <<'EOF'
services:
  caddy:
    ports: !override ["127.0.0.1::80", "127.0.0.1::443"]
EOF
proxy() {
  DOMAIN=localhost docker compose -p harvest-verify-proxy -f "$root/infra/proxy/compose.yml" -f "$work/free-ports.yml" "$@"
}
environment() {
  local name="$1"
  shift
  docker compose -p "harvest-verify-$name" -f "$here/compose.yml" --env-file "$work/$name.env" "$@"
}
containers() { docker ps -aq --filter "label=com.docker.compose.project=harvest-verify-$1"; }

take_down() {
  local status=$?
  if ((status != 0)) && [[ -f "$work/prod.env" ]]; then
    echo "--- Last log lines of the APIs"
    { environment stage logs --tail 30 api; environment prod logs --tail 30 api; } 2>&1 | without_passwords || true
  fi
  docker rm -fv "$tools" >/dev/null 2>&1 || true
  docker image rm "$tools" >/dev/null 2>&1 || true
  if $keep && ((status == 0)); then
    echo "Still running: https://stage.localhost:${https##*:} and https://app.localhost:${https##*:}. Passwords and .env files: $work"
    echo "Take it down: docker compose -p <project> down -v, for harvest-verify-stage, -prod and then -proxy"
    return
  fi
  if [[ -f "$work/prod.env" ]]; then
    environment stage down -v >/dev/null 2>&1 &
    environment prod down -v >/dev/null 2>&1 &
    wait
    proxy down -v >/dev/null 2>&1 || true
    docker image rm "$registry-api:$APP_VERSION" "$registry-web:$APP_VERSION" >/dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap take_down EXIT

passed() { echo "ok    $1"; }
failed() {
  echo "FAIL  $1" >&2
  exit 1
}
# Docker's messages and the containers' logs can quote a password, so they are only shown through this.
without_passwords() {
  local text secret
  text="$(cat)"
  while read -r secret; do
    [[ -z "$secret" ]] || text="${text//"$secret"/<password>}"
  done < <(
    sed -n 's/^[A-Z_]*PASSWORD=//p' "$work"/*.env 2>/dev/null
    for file in "$work"/*.bootstrap "$work"/*.chosen; do [[ ! -f "$file" ]] || { cat "$file"; echo; }; done
  )
  printf '%s\n' "$text"
}
# docker_step <what> <command>: quiet when it works. Otherwise it shows what Docker said and stops.
docker_step() {
  local what="$1" log
  shift
  log="$(mktemp "$work/docker.XXXXXX")"
  "$@" >"$log" 2>&1 && return
  without_passwords <"$log" >&2
  failed "$what"
}
# expect <what> <expected> <actual>
expect() { if [[ "$2" == "$3" ]]; then passed "$1"; else failed "$1: expected '$2', got '$3'"; fi; }

host() { if [[ "$1" == prod ]]; then echo app.localhost; else echo stage.localhost; fi; }

# The addresses are the same as on the server, and only the connection goes to the proxy's free ports.
request() { curl -sS --max-time 20 --connect-to ":80:$http" --connect-to ":443:$https" "$@"; }
# get <url> [curl options]: headers in $work/headers, body in $work/body, prints the status.
get() {
  local url="$1"
  shift
  request --cacert "$work/root.crt" -D "$work/headers" -o "$work/body" -w '%{http_code}' "$@" "$url"
}
header() { tr -d '\r' <"$work/headers" | awk -v name="$1" 'tolower($0) ~ "^" tolower(name) ":" { sub(/^[^:]*: */, ""); print }'; }

# send <environment> <browser> <method> <path> [curl options]: JSON body on stdin, so no password
# is in an argument. Each browser has its own cookies per environment, and the CSRF token is
# copied from the cookie as the web app does.
send() {
  local name="$1" jar="$work/$1-$2.jar" method="$3" path="$4" token
  shift 4
  touch "$jar"
  get "https://$(host "$name")/api/v1/auth/me" -b "$jar" -c "$jar" >/dev/null
  token="$(awk '$6 == "XSRF-TOKEN" { print $7 }' "$jar")"
  get "https://$(host "$name")$path" -X "$method" -b "$jar" -c "$jar" \
    -H "X-XSRF-TOKEN: $token" -H 'Content-Type: application/json' --data-binary @- "$@"
}
login() { # login <environment> <browser> <e-mail> <password file> [curl options]
  local name="$1" browser="$2" email="$3" file="$4"
  shift 4
  jq -n --arg email "$email" --rawfile password "$file" '{$email, $password}' |
    send "$name" "$browser" POST /api/v1/auth/login "$@"
}

write_env() {
  local name="$1"
  openssl rand -hex 24 | tr -d '\n' >"$work/$name.bootstrap"
  openssl rand -hex 24 | tr -d '\n' >"$work/$name.chosen"
  cat >"$work/$name.env" <<EOF
ENVIRONMENT=$name
APP_VERSION=$APP_VERSION
POSTGRES_DB=harvest_$name
POSTGRES_USER=harvest_$name
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BOOTSTRAP_ORGANISATION_NAME=Example Farm $name
BOOTSTRAP_ADMIN_NAME=Example Admin
BOOTSTRAP_ADMIN_EMAIL=$name-admin@example.com
BOOTSTRAP_ADMIN_PASSWORD=$(cat "$work/$name.bootstrap")
EOF
}

build() {
  # Not -q: it hides what the failing step said.
  docker build --progress=plain -t "$registry-$1:$APP_VERSION" \
    ${MAVEN_DOWNLOADS:+--build-context "downloads=$MAVEN_DOWNLOADS"} "$root/apps/$1" >"$work/build-$1.log" 2>&1 ||
    { tail -n 60 "$work/build-$1.log" >&2; failed "The $1 image builds"; }
  passed "The $1 image builds"
  # Where Maven and the libraries came from. BuildKit writes each line as "#<step> <seconds> <text>".
  sed -nE 's/^#[0-9]+ [0-9.]+ ((Maven|Libraries)[:,] .*)/      \1/p' "$work/build-$1.log"
}

echo "--- Build and start"
build api & api_build=$!
build web & web_build=$!
wait "$api_build"
wait "$web_build"

if ENVIRONMENT=stage docker compose --env-file "$here/.env.example" -f "$here/compose.yml" config >/dev/null 2>&1; then
  failed "An empty .env is refused"
fi
passed "An empty .env is refused"

write_env stage
write_env prod
# On its own, so a registry that does not answer is not mistaken for a proxy that does not start.
fetch() {
  local attempt
  for attempt in 1 2 3; do
    echo "Attempt $attempt"
    if proxy pull && environment stage pull db; then return; fi
    sleep 5
  done
  return 1
}
docker_step "The images of Caddy and PostgreSQL are fetched" fetch
docker_step "The proxy starts" proxy up -d
http="$(proxy port caddy 80)"
https="$(proxy port caddy 443)"
docker_step "stage starts and is healthy" environment stage up -d --wait & stage_up=$!
docker_step "prod starts and is healthy" environment prod up -d --wait & prod_up=$!
wait "$stage_up" || exit 1
wait "$prod_up" || exit 1
passed "stage and prod start together and are healthy"

for _ in $(seq 30); do
  proxy cp caddy:/data/caddy/pki/authorities/local/root.crt "$work/root.crt" >/dev/null 2>&1 &&
    get https://app.localhost/ >/dev/null 2>&1 && get https://stage.localhost/ >/dev/null 2>&1 && break
  sleep 1
done

echo "--- Containers"
# shellcheck disable=SC2046 # one argument per container
docker inspect $(containers stage) $(containers prod) $(containers proxy) >"$work/containers.json"
expect "On the server the proxy opens 80 and 443" "80:80 443:443" "$(
  DOMAIN=localhost docker compose -f "$root/infra/proxy/compose.yml" config --format json |
    jq -r '[.services[].ports[]? | [.host_ip, .published, "\(.target)"] | map(select(.)) | join(":")] | join(" ")')"
expect "Only the proxy publishes ports" "caddy 443/tcp,80/tcp" "$(jq -r '
  [.[] | {service: .Config.Labels["com.docker.compose.service"], ports: (.HostConfig.PortBindings // {} | keys | sort)}
   | select(.ports != [])] | map("\(.service) \(.ports | join(","))") | join("; ")' "$work/containers.json")"
expect "The databases are only on their own data network" "harvest-verify-prod_data harvest-verify-stage_data" "$(jq -r '
  [.[] | select(.Config.Labels["com.docker.compose.service"] == "db") | .NetworkSettings.Networks | keys[]] | sort | join(" ")
  ' "$work/containers.json")"
expect "The data networks have no way out" "true true" \
  "$(docker network inspect harvest-verify-stage_data harvest-verify-prod_data | jq -r 'map(.Internal | tostring) | join(" ")')"
expect "Every container restarts, has a memory limit and rotates its log" "7 of 7" "$(jq -r '
  "\([.[] | select(.HostConfig.RestartPolicy.Name == "unless-stopped" and .HostConfig.Memory > 0
     and .HostConfig.LogConfig.Config["max-size"] == "10m" and .HostConfig.LogConfig.Config["max-file"] == "3")] | length) of \(length)"
  ' "$work/containers.json")"
environment stage exec -T api curl -sS --max-time 5 -o /dev/null http://stage-web:8080/ ||
  failed "The stage API reaches stage's own network"
if environment stage exec -T api curl -sS --max-time 5 -o /dev/null http://prod-api:8080/ 2>/dev/null; then
  failed "stage cannot reach prod"
fi
passed "stage cannot reach prod"

echo "--- The web app"
expect "HTTP is redirected to HTTPS" "308 https://app.localhost/" \
  "$(request -o /dev/null -w '%{http_code} %{redirect_url}' http://app.localhost/)"
for path in / /index.html /sw.js /registerSW.js /manifest.webmanifest /a/page/in/the/app; do
  expect "$path is served and never used without asking" "200 no-cache" "$(get "https://app.localhost$path") $(header Cache-Control)"
done
expect "The page has its security headers" "nosniff same-origin frame-ancestors 'none'" \
  "$(header X-Content-Type-Options) $(header Referrer-Policy) $(header Content-Security-Policy)"
get https://app.localhost/ >/dev/null
asset="$(grep -oE '/assets/[^"]+\.js' "$work/body" | head -1)"
expect "A file with a hash in its name is kept" "200 public, max-age=31536000, immutable" "$(get "https://app.localhost$asset") $(header Cache-Control)"
expect "A missing asset is 404 and not kept" "404 no-store" "$(get https://app.localhost/assets/old-version.js) $(header Cache-Control)"
get https://app.localhost/actuator/health >/dev/null
expect "The API's health check is not public" "text/html; charset=utf-8" "$(header Content-Type)"

echo "--- Login"
for name in stage prod; do
  expect "$name: the first administrator logs in over HTTPS" 200 \
    "$(login "$name" admin "$name-admin@example.com" "$work/$name.bootstrap")"
  cookies="$(header Set-Cookie)"
  grep '^JSESSIONID=' <<<"$cookies" | grep -i '; *secure' | grep -i '; *httponly' | grep -qi 'samesite=lax' ||
    failed "$name: the session cookie is Secure, HttpOnly and SameSite=Lax"
  grep '^XSRF-TOKEN=' <<<"$cookies" | grep -qi '; *secure' || failed "$name: the CSRF cookie is Secure"
  if grep -qi 'domain=' <<<"$cookies"; then failed "$name: the cookies belong to the host only"; fi
  passed "$name: the session and CSRF cookies are Secure and belong to the host only"
  expect "$name: the administrator chooses their own password" 200 "$(
    jq -n --rawfile currentPassword "$work/$name.bootstrap" --rawfile newPassword "$work/$name.chosen" \
      '{$currentPassword, $newPassword}' | send "$name" admin PUT /api/v1/auth/password)"
done
expect "A user in stage does not exist in prod" 401 \
  "$(login prod other stage-admin@example.com "$work/stage.chosen")"
session="$(awk '$6 == "JSESSIONID" { print $7 }' "$work/stage-admin.jar")"
expect "A session in stage works in stage" 200 "$(get https://stage.localhost/api/v1/auth/me -H "Cookie: JSESSIONID=$session")"
expect "A session in stage is nothing in prod" 401 "$(get https://app.localhost/api/v1/auth/me -H "Cookie: JSESSIONID=$session")"

echo "--- Behind the proxy"
echo -n wrong-password >"$work/wrong"
for attempt in 1 2 3 4 5; do
  expect "Wrong password, attempt $attempt" 401 \
    "$(login prod guess somebody@example.com "$work/wrong" -H "X-Forwarded-For: 203.0.113.$attempt")"
done
expect "Then the e-mail is blocked, also from another claimed address" "429 yes" "$(
  login prod guess somebody@example.com "$work/wrong" -H 'X-Forwarded-For: 203.0.113.99') $([[ -n "$(header Retry-After)" ]] && echo yes)"
expect "Another user behind the same proxy still logs in" 200 \
  "$(login prod admin prod-admin@example.com "$work/prod.chosen")"
get https://app.localhost/api/v1/auth/me -H 'X-Forwarded-Proto: http' -H 'Forwarded: proto=http' >/dev/null
[[ -n "$(header Strict-Transport-Security)" ]] || failed "The API knows the request came over HTTPS, also when the client claims HTTP"
passed "The API knows the request came over HTTPS, also when the client claims HTTP"

echo "--- After the first login, and after a restart of the server"
# As in infra/README.md: empty the password in .env and create the API's container again.
remove_bootstrap_password() {
  sed -i.bak 's/^BOOTSTRAP_ADMIN_PASSWORD=.*/BOOTSTRAP_ADMIN_PASSWORD=/' "$work/stage.env" && rm "$work/stage.env.bak"
  docker_step "stage starts without the bootstrap password" environment stage up -d --wait
}
# After a reboot Docker starts the containers without Compose's order, so the API may come first.
api_before_database() {
  environment prod stop >/dev/null 2>&1
  docker start "$(environment prod ps -aq api)" >/dev/null
  sleep 5
  docker start "$(environment prod ps -aq db)" "$(environment prod ps -aq web)" >/dev/null
  for _ in $(seq 90); do
    [[ "$(get https://app.localhost/api/v1/auth/me 2>/dev/null)" == 401 ]] && return
    sleep 1
  done
  return 1
}
remove_bootstrap_password & removal=$!
api_before_database || failed "prod comes up by itself when the API starts before the database"
passed "prod comes up by itself when the API starts before the database"
wait "$removal" || exit 1
expect "The bootstrap password is gone from the container" "BOOTSTRAP_ADMIN_PASSWORD=" \
  "$(docker inspect "$(environment stage ps -q api)" | jq -r '.[0].Config.Env[] | select(startswith("BOOTSTRAP_ADMIN_PASSWORD="))')"
expect "The bootstrap password no longer works" 401 "$(login stage again stage-admin@example.com "$work/stage.bootstrap")"
expect "The administrator's own password does" 200 "$(login stage again stage-admin@example.com "$work/stage.chosen")"
expect "prod kept its data" 200 "$(login prod again prod-admin@example.com "$work/prod.chosen")"

echo "--- Going back to an earlier version"
# The next version is this one with a migration more. Going back leaves the database as it is.
mkdir "$work/next"
echo 'ALTER TABLE customer ADD COLUMN added_later text;' >"$work/next/V9001__added_later.sql"
chmod 755 "$work/next" && chmod 644 "$work/next/V9001__added_later.sql"
cat >"$work/next.yml" <<EOF
services:
  api:
    environment:
      SPRING_FLYWAY_LOCATIONS: classpath:db/migration,filesystem:/next
    volumes: ["$work/next:/next:ro"]
EOF
in_stage_database() {
  # shellcheck disable=SC2016 # expanded in the container
  environment stage exec -T db sh -c 'psql -qtA -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<<"$1"
}
docker_step "The next version starts" environment stage -f "$work/next.yml" up -d --wait
expect "The next version has changed the database" 9001 \
  "$(in_stage_database "SELECT max(version::int) FROM flyway_schema_history WHERE success")"
docker_step "The version before starts on the newer database" environment stage up -d --wait
passed "The version before starts on the newer database"
expect "and its users can log in" 200 "$(login stage back stage-admin@example.com "$work/stage.chosen")"
in_stage_database 'ALTER TABLE customer DROP COLUMN delivery_fee_applies' >/dev/null
environment stage restart api >/dev/null 2>&1
refused=''
for _ in $(seq 60); do
  refused="$(environment stage logs api 2>&1 | grep -o 'missing column \[delivery_fee_applies\]' | head -1)" || true
  [[ -n "$refused" ]] && break
  sleep 1
done
expect "It does not start when a column it uses is gone" "missing column [delivery_fee_applies]" "$refused"

echo "--- A backup of prod, restored on a new server"
# The server's own scripts, in a container with the tools they use. How they fail, and what the users on
# the server can do, is checked by infra/ansible/check.sh.
build_tools() {
  docker build -t "$tools" - <<'DOCKERFILE'
FROM docker:29-cli
RUN apk add --no-cache age bash coreutils findutils util-linux \
    && addgroup -g 2002 harvest-backup && ln -s /usr/local/bin/docker /usr/bin/docker \
    && mkdir -p /usr/local/sbin /opt/harvest/prod /var/backups/harvest/prod /var/log/harvest /etc/harvest
DOCKERFILE
}
docker_step "The container with the server's tools builds" build_tools
docker run -d --name "$tools" -v /var/run/docker.sock:/var/run/docker.sock \
  -e COMPOSE_PROJECT_NAME=harvest-verify-prod --entrypoint sleep "$tools" infinity >/dev/null
docker cp -q "$root/infra/ansible/roles/backup/files/harvest-backup" "$tools:/usr/local/sbin/"
docker cp -q "$root/infra/ansible/roles/backup/files/harvest-restore" "$tools:/usr/local/sbin/"
docker cp -q "$here/compose.yml" "$tools:/opt/harvest/prod/"
docker cp -q "$work/prod.env" "$tools:/opt/harvest/prod/.env"
# The private key stays on this side, as on the operator's Mac.
docker run --rm --entrypoint age-keygen "$tools" -pq=false >"$work/age.key" 2>/dev/null
sed -n 's/^# public key: //p' "$work/age.key" | docker exec -i "$tools" sh -c 'cat >/etc/harvest/backup-public-key'
mkdir "$work/bin"
cat >"$work/bin/age" <<EOF
#!/bin/sh
exec docker run --rm -i --network none -v "$work:$work:ro" --entrypoint age "$tools" "\$@"
EOF
chmod +x "$work/bin/age"

docker_step "prod is backed up" docker exec "$tools" harvest-backup prod nightly
backup="$(docker exec "$tools" find /var/backups/harvest/prod -name '*.dump.age')"
docker cp -q "$tools:$backup" "$work/backup.dump.age"
expect "It is encrypted" age-encryption.org/v1 "$(head -n 1 "$work/backup.dump.age" | LC_ALL=C tr -d '\000')"
trial="$(sed -n '/^AGE-SECRET-KEY-/p' "$work/age.key" | PATH="$work/bin:$PATH" "$root/infra/backup/try-backup.sh" "$work/backup.dump.age" 2>&1)" ||
  failed "The backup can be tried without touching anything: $trial"
newest_migration="$(find "$root/apps/api/src/main/resources/db/migration" -name 'V*.sql' | sed 's/.*\/V\([0-9]*\)__.*/\1/' | sort -n | tail -1)"
expect "The backup can be tried without touching anything" "Newest migration: $newest_migration app_user 1 rows" \
  "$(grep -E '^(Newest|app_user)' <<<"$trial" | xargs)"
expect "and its container is gone" "" "$(docker ps -aq --filter name=harvest-try-backup)"

# A new server: nothing of the old one but the backup.
environment prod down -v >/dev/null 2>&1
rm "$work/prod-admin.jar"
cat >"$work/prod.env" <<EOF
ENVIRONMENT=prod
APP_VERSION=
POSTGRES_DB=harvest_new
POSTGRES_USER=harvest_new
POSTGRES_PASSWORD=$(openssl rand -hex 24)
BOOTSTRAP_ORGANISATION_NAME=
BOOTSTRAP_ADMIN_NAME=
BOOTSTRAP_ADMIN_EMAIL=
BOOTSTRAP_ADMIN_PASSWORD=
EOF
docker cp -q "$work/prod.env" "$tools:/opt/harvest/prod/.env"
open_backup() { "$work/bin/age" -d -i - "$work/backup.dump.age" <"$work/age.key"; }
restore() { open_backup | docker exec -i "$tools" harvest-restore prod; }
docker_step "It is restored in an empty database with another name, user and password" restore
passed "It is restored in an empty database with another name, user and password"
expect "Only the database runs until the version is deployed" db \
  "$(environment prod ps --format '{{.Service}}' 2>/dev/null | xargs)"
docker_step "The API starts on it" environment prod up -d --wait
expect "The administrator logs in with the password from before" 200 "$(login prod admin prod-admin@example.com "$work/prod.chosen")"
expect "and is still logged in" 200 "$(get https://app.localhost/api/v1/auth/me -b "$work/prod-admin.jar")"
docker_step "It is restored again while the API runs" restore
expect "Then everyone has to log in again" 401 "$(get https://app.localhost/api/v1/auth/me -b "$work/prod-admin.jar")"
expect "and can" 200 "$(login prod admin prod-admin@example.com "$work/prod.chosen")"
docker_step "The database from before is deleted" docker exec "$tools" harvest-restore prod delete-old
expect "The app is not disturbed by it" 200 "$(get https://app.localhost/api/v1/auth/me -b "$work/prod-admin.jar")"

echo "All checks passed."
