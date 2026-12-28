#!/usr/bin/env bash
# Runs the playbook against a throwaway Ubuntu container with systemd and its own Docker, and checks
# what it promises: a second run changes nothing, nobody is locked out, and the deploy keys can deploy
# their own environment and nothing else. It makes backups, breaks them in every step, fetches them as the
# operator's Mac does and restores them. Then it takes a version from main to stage and prod and back
# again with the scripts the deploy workflows use (.github/scripts).
#
#   infra/ansible/check.sh          check, and take everything down again
#   infra/ansible/check.sh --keep   leave the container running afterwards
#
# Needs Docker with buildx, git and uv. The images of the app are small stand-ins from a local registry that answers as
# ghcr.io: the real ones are checked by infra/deploy/check.sh. Swap, the real firewall and a restart
# can only be checked on the server.
set -euo pipefail
umask 077

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
keep=false
[[ "${1:-}" == "--keep" ]] && keep=true

name=harvest-ansible-check
work="$(mktemp -d)"
good=1.2.3-0123456789ab
better=1.2.4-0123456789ab
broken=1.3.0-0123456789ab
checksum="$(openssl dgst -sha256 -r "$here/../deploy/compose.yml" | cut -d ' ' -f 1)"

if docker container inspect "$name" >/dev/null 2>&1; then
  echo "The container $name exists already, e.g. from --keep. Remove it: docker rm -fv $name $name-registry && docker network rm $name" >&2
  exit 2
fi

take_down() {
  local status=$?
  ((status == 0)) || tail -n 60 "$work"/*.log "$work"/mac-folder/*.log 2>/dev/null || true
  if $keep; then
    echo "Still running: docker exec -it $name bash. Keys and logs: $work"
    return
  fi
  docker rm -fv "$name" "$name-registry" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker image rm "$name" "$name-age" >/dev/null 2>&1 || true
  [[ -z "${IMAGE_BASE:-}" ]] || docker image ls -q --filter "reference=$IMAGE_BASE-*" | sort -u | xargs docker image rm -f >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap take_down EXIT

passed() { printf 'ok    %s\n' "$1"; }
failed() {
  echo "FAIL  $1" >&2
  exit 1
}
# expect <what> <expected> <actual>
expect() { if [[ "$2" == "$3" ]]; then passed "$1"; else failed "$1: expected '$2', got '$3'"; fi; }
# contains <what> <text> <part>
contains() { if [[ "$2" == *"$3"* ]]; then passed "$1"; else failed "$1: expected '$3' in '$2'"; fi; }
refused() { # refused <what> <command>
  local what="$1"
  shift
  if "$@" >/dev/null 2>&1; then failed "$what"; fi
  passed "$what"
}
on_server() { docker exec "$name" "$@"; }

build_server() {
  docker build -q -t "$name" - >"$work/build-server.log" 2>&1 <<'DOCKERFILE'
FROM ubuntu:26.04
ENV container=docker
RUN apt-get update && apt-get install -y --no-install-recommends \
      systemd systemd-sysv dbus openssh-server python3 sudo iproute2 iptables tzdata cron \
    && rm -rf /var/lib/apt/lists/* && ssh-keygen -A \
    && mkdir -p /root/.ssh /etc/docker && chmod 700 /root/.ssh \
    && echo '{"insecure-registries": ["ghcr.io"]}' >/etc/docker/daemon.json \
    && systemctl enable ssh
VOLUME /var/lib/docker /var/lib/containerd
STOPSIGNAL SIGRTMIN+3
# The clock belongs to the machine around the container. Without this, setting the time zone moves it.
CMD ["setpriv", "--bounding-set=-sys_time", "--inh-caps=-sys_time", "/sbin/init"]
DOCKERFILE
}

# Answers every request on the port the health checks use. The broken one stops at once, as the API
# does when a migration fails.
push_images() {
  local port version command
  port="$(docker port "$name-registry" 80/tcp | head -1 | sed 's/.*://')"
  for version in "$good" "$better" "$broken"; do
    command='["caddy", "respond", "--listen", ":8080", "ok"]'
    [[ "$version" == "$broken" ]] && command='["sh", "-c", "echo secret-in-the-log; exit 1"]'
    for image in api web; do
      printf 'FROM caddy:2.11.9-alpine\nRUN apk add --no-cache curl\nENV VERSION=%s\nCMD %s\n' "$version" "$command" |
        docker build -q -t "localhost:$port/hajisan/harvest-administration-$image:$version" -
      docker push -q "localhost:$port/hajisan/harvest-administration-$image:$version"
      docker image rm "localhost:$port/hajisan/harvest-administration-$image:$version"
    done
  done >"$work/images.log" 2>&1
}

echo "--- Prepare"
for key in ops stage prod mac; do ssh-keygen -q -t ed25519 -N '' -C "$key" -f "$work/$key"; done
docker network create "$name" >/dev/null
docker run -d --name "$name-registry" --network "$name" --network-alias ghcr.io -p 127.0.0.1::80 \
  -e REGISTRY_HTTP_ADDR=:80 registry:3 >/dev/null
# age in a container, so it need not be installed here. It is newer than the server's, as on the Mac. The private key stays on this side, as on the Mac.
docker build -q -t "$name-age" - >"$work/build-age.log" 2>&1 <<<$'FROM alpine:3.24\nRUN apk add --no-cache age' ||
  failed "The container with age builds"
docker run --rm "$name-age" age-keygen -pq=false >"$work/age.key" 2>/dev/null
docker run --rm "$name-age" age-keygen -pq=false >"$work/other-age.key" 2>/dev/null
mkdir "$work/bin"
# What age and osascript are on the Mac.
cat >"$work/bin/age" <<SHIM
#!/bin/sh
exec docker run --rm -i --network none -v "$work:$work:ro" "$name-age" age "\$@"
SHIM
cat >"$work/bin/osascript" <<SHIM
#!/bin/sh
cat >/dev/null
echo "\$2" >>"$work/notifications"
SHIM
chmod +x "$work/bin/"*
build_server & server_build=$!
push_images & images_push=$!
wait "$server_build" || failed "The container builds"
docker run -d --name "$name" --network "$name" --hostname harvest --privileged --cgroupns private \
  --tmpfs /run --tmpfs /run/lock -p 127.0.0.1::22 "$name" >/dev/null
docker cp -q "$work/ops.pub" "$name:/root/.ssh/authorized_keys"
on_server chown root:root /root/.ssh/authorized_keys
ssh_port="$(docker port "$name" 22/tcp | head -1 | sed 's/.*://')"
echo "Swap of the machine around the container: $(on_server tail -n +2 /proc/swaps | awk '{ print $1, $3 / 1024 " MB" }' | xargs)"
echo "[127.0.0.1]:$ssh_port $(on_server cat /etc/ssh/ssh_host_ed25519_key.pub)" >"$work/known_hosts"

ssh_options=(-F /dev/null -o "UserKnownHostsFile=$work/known_hosts" -o GlobalKnownHostsFile=/dev/null
  -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o ConnectTimeout=10)
cat >"$work/inventory.yml" <<YAML
harvest:
  hosts:
    server:
      ansible_host: 127.0.0.1
      ansible_port: $ssh_port
      ansible_ssh_private_key_file: $work/ops
      ansible_ssh_common_args: ${ssh_options[*]}
      domain: localhost
      # The container sees the swap files of the machine around it, and GitHub's can have a /swapfile.
      server_swap_file: /swapfile-harvest-check
      ops_public_key_file: $work/ops.pub
      deploy_public_key_files: { stage: $work/stage.pub, prod: $work/prod.pub }
      backup_ssh_public_key_file: $work/mac.pub
      backup_public_key: $(sed -n 's/^# public key: //p' "$work/age.key")
YAML
playbook() { (cd "$here" && uv run --quiet ansible-playbook -i "$work/inventory.yml" site.yml "$@"); }
# login <key> <user> [ssh arguments]
login() {
  local key="$1" user="$2"
  shift 2
  ssh "${ssh_options[@]}" -i "$work/$key" -p "$ssh_port" "$user@127.0.0.1" "$@"
}
# deploy <key> <line>: output in $output, exit code in $status
deploy() {
  status=0
  output="$(login "$1" deploy -T <<<"$2" 2>&1)" || status=$?
}
version_of() { on_server sed -n 's/^APP_VERSION=//p' "/opt/harvest/$1/.env"; }

for _ in $(seq 30); do login ops root true 2>/dev/null && break; sleep 1; done

echo "--- First run, as root on a new server"
playbook -u root >"$work/first.log" 2>&1 || failed "The playbook runs"
passed "The playbook runs"
wait "$images_push" || failed "The stand-in images are pushed"

echo "--- Users and SSH"
expect "ops logs in with the key and is root with sudo" root "$(login ops ops sudo -n whoami)"
if login ops root true 2>/dev/null; then failed "root cannot log in"; fi
passed "root cannot log in"
sshd="$(on_server sshd -T -C user=ops)"
for setting in "permitrootlogin no" "passwordauthentication no" "kbdinteractiveauthentication no"; do
  contains "SSH: $setting" "$sshd" "$setting"
done
expect "The users have fixed ids that no container uses" "2000 2001 2002" "$(on_server id -u ops) $(on_server id -u deploy) $(on_server id -u harvest-backup)"
expect "deploy is in no other group" deploy "$(on_server id -nG deploy)"

echo "--- Firewall, updates and files"
ufw="$(on_server ufw status verbose)"
contains "ufw is on" "$ufw" "Status: active"
contains "ufw refuses what is not allowed" "$ufw" "deny (incoming)"
expect "ufw allows only 22, 80 and 443" "22/tcp 443/tcp 80/tcp" "$(awk '/ALLOW IN/ { print $1 }' <<<"$ufw" | sort -u | xargs)"
expect "The proxy has opened 80 and 443" "443/tcp -> 0.0.0.0:443 80/tcp -> 0.0.0.0:80" \
  "$(on_server docker port harvest-proxy-caddy-1 | grep -F 0.0.0.0 | sort | xargs)"
updates="$(on_server apt-config dump)"
contains "Security updates are installed automatically" "$updates" 'APT::Periodic::Unattended-Upgrade "1"'
contains "The server restarts when an update needs it" "$updates" 'Automatic-Reboot "true"'
contains "The restart is at 04.30" "$updates" 'Automatic-Reboot-Time "04:30"'
contains "The updates are at 04.00 only" "$(on_server systemctl show apt-daily-upgrade.timer -p TimersCalendar)" "OnCalendar=*-*-* 04:00:00 ;"
expect "The time is Danish" Europe/Copenhagen "$(on_server timedatectl show -p Timezone --value)"
expect "Only root can read the .env files" "600 root:root 600 root:root 600 root:root" \
  "$(on_server stat -c '%a %U:%G' /opt/harvest/proxy/.env /opt/harvest/stage/.env /opt/harvest/prod/.env | xargs)"
# Compared on the server, so no password is printed.
# shellcheck disable=SC2016 # expanded on the server
on_server bash -c '
  password() { sed -n "s/^POSTGRES_PASSWORD=//p" "/opt/harvest/$1/.env"; }
  [[ "$(password stage)" =~ ^[0-9a-f]{64}$ && "$(password prod)" =~ ^[0-9a-f]{64}$ && "$(password stage)" != "$(password prod)" ]]' ||
  failed "Each environment has its own database password"
passed "Each environment has its own database password"
if grep -qE '[0-9a-f]{64}' "$work/first.log"; then failed "The passwords are not in Ansible's output"; fi
passed "The passwords are not in Ansible's output"

echo "--- What a deploy key can do"
deploy stage "$good $checksum"
expect "The stage key deploys to stage" "0 $good" "$status $(version_of stage)"
expect "stage runs the new version" "ghcr.io/hajisan/harvest-administration-api:$good" \
  "$(on_server docker inspect harvest-stage-api-1 --format '{{.Config.Image}}')"
expect "prod is untouched by the stage key" "" "$(version_of prod)$(on_server docker ps -aq --filter label=com.docker.compose.project=harvest-prod)"

echo "--- What it cannot"
for command in id bash "cat /opt/harvest/stage/.env" "sudo -n /usr/local/sbin/harvest-deploy prod"; do
  status=0
  output="$(login stage deploy "$command" </dev/null 2>&1)" || status=$?
  expect "'$command' starts the script instead, which refuses" "1 FAILED: Expected one line" "$status ${output:0:25}"
done
contains "No terminal" "$(login stage deploy -tt <<<x 2>&1 || true)" "PTY allocation request failed"
if login stage deploy -W 127.0.0.1:22 </dev/null >"$work/forward.log" 2>&1; then failed "No forwarding of ports"; fi
contains "No forwarding of ports" "$(cat "$work/forward.log")" "administratively prohibited"
if sftp "${ssh_options[@]}" -i "$work/stage" -P "$ssh_port" deploy@127.0.0.1 </dev/null >/dev/null 2>&1; then failed "No copying of files"; fi
passed "No copying of files"
as_deploy() { on_server setpriv --reuid deploy --regid deploy --init-groups "$@" >/dev/null 2>&1; }
for command in "/usr/bin/id" "/usr/bin/docker ps" "/usr/local/sbin/harvest-deploy" "/usr/local/sbin/harvest-deploy stage prod"; do
  # shellcheck disable=SC2086 # one argument per word
  if as_deploy sudo -n $command; then failed "sudo refuses '$command'"; fi
  # Refused by sudo and not by the script: it is not on the list.
  # shellcheck disable=SC2086
  if as_deploy sudo -n -l $command; then failed "sudo refuses '$command'"; fi
  passed "sudo refuses '$command'"
done
for file in /opt/harvest/stage/.env /var/log/harvest/deploy-stage.log; do
  if as_deploy cat "$file"; then failed "deploy cannot read $file"; fi
  passed "deploy cannot read $file"
done
if as_deploy docker ps; then failed "deploy cannot use Docker"; fi
passed "deploy cannot use Docker"
for file in /etc/ssh/authorized_keys.d/deploy /usr/local/sbin/harvest-deploy /etc/sudoers.d/deploy /opt/harvest/stage /opt/harvest/stage/.deploy.lock; do
  if as_deploy test -w "$file"; then failed "deploy cannot change $file"; fi
  passed "deploy cannot change $file"
done
sed "s/ ssh-ed25519 .*/ $(cut -d ' ' -f 1-2 "$work/prod.pub" | sed 's/[&/\]/\\&/g')/" "$work/known_hosts" >"$work/wrong_hosts"
status=0
output="$(ssh -o "UserKnownHostsFile=$work/wrong_hosts" "${ssh_options[@]}" -i "$work/stage" -p "$ssh_port" deploy@127.0.0.1 </dev/null 2>&1)" || status=$?
contains "A server with another host key is refused" "$output" "Host key verification failed"

echo "--- Deploys that fail"
for line in "latest $checksum" "$good" "$good $checksum more" "$good;id $checksum" "../$good $checksum"; do
  deploy stage "$line"
  expect "'${line//$checksum/<checksum>}' is refused" "1 FAILED: Expected one line" "$status ${output:0:25}"
done
deploy stage "$good ${checksum//[0-9]/0}"
contains "Another compose.yml than the server's is refused" "$status $output" "Run Ansible for stage first"
deploy stage "9.9.9-0123456789ab $checksum"
contains "A version that does not exist is refused" "$status $output" "could not be fetched"
expect "and the old one is kept" "$good" "$(version_of stage)"
deploy stage "$broken $checksum"
expect "A version that does not start fails the deploy" 1 "$status"
contains "and names the version to go back to" "$output" "Version to go back to: $good."
if grep -q secret-in-the-log <<<"$output"; then failed "The API's log is not in the public output"; fi
passed "The API's log is not in the public output"
deploy stage "$better $checksum"
expect "The next version can be deployed right after" "0 $better" "$status $(version_of stage)"

on_server flock /opt/harvest/stage/.deploy.lock sleep 5 & lock_holder=$!
sleep 1
deploy stage "$better $checksum"
contains "A deploy while another one runs is refused" "$status $output" "1 FAILED: Another deploy to stage is running"
wait "$lock_holder"

echo "--- Logs"
on_server logrotate --force /etc/logrotate.d/harvest
expect "The deploy log is rotated, and only root can read the new and the old one" "600 root:root 600 root:root" \
  "$(on_server bash -c 'stat -c "%a %U:%G" /var/log/harvest/deploy-stage.log /var/log/harvest/deploy-stage.log.1.gz' | xargs)"
expect "Rotation runs by itself" active "$(on_server systemctl is-active logrotate.timer)"
deploy stage "$better $checksum"
contains "A deploy after the rotation writes to the new log" "$status $(on_server cat /var/log/harvest/deploy-stage.log)" "Deployed $better to stage"

echo "--- Second run, as ops"
playbook >"$work/second.log" 2>&1 || failed "The playbook runs again"
contains "The second run changes nothing" "$(grep '^server ' "$work/second.log")" "changed=0 "
expect "The deployed version is kept" "$better" "$(version_of stage)"
expect "stage is still running" "healthy" "$(on_server docker inspect harvest-stage-api-1 --format '{{.State.Health.Status}}')"

echo "--- The nightly backup"
# shellcheck disable=SC2016 # expanded in the container
in_database() { on_server docker exec "harvest-$1-db-1" sh -c 'exec psql -qtAX -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$1"' sh "$2"; }
backups() { on_server find "/var/backups/harvest/$1" -name "*.age" -printf '%f\n' | sort | xargs; }
newest_backup() { backups "$1" | awk '{ print $NF }'; }
status_of() { on_server cat "/var/backups/harvest/$1/status" | sed -E 's/^[0-9]{8}T[0-9]{6}Z //; s/ *$//'; }
# Files that are not whole, and dumps that are not encrypted. PGDMP is how every dump begins.
leftovers() {
  on_server bash -c '
    find /var/backups /run /tmp /root /opt -xdev \( -name "*.partial" -o -name "harvest-backup.*" \) 2>/dev/null
    grep -rlaF -D skip PGDMP /var/backups /tmp /root /opt /var/log /run/harvest* /run/lock 2>/dev/null
    true' | xargs
}
backup() { # backup <environment>: output in $output, exit code in $status
  status=0
  output="$(on_server harvest-backup "$1" nightly 2>&1)" || status=$?
}
# Fictional data. More than fits in a pipe, so a step that stops early is noticed by the others.
in_database stage "
  CREATE TABLE flyway_schema_history (version text, success boolean); INSERT INTO flyway_schema_history VALUES ('1', true);
  CREATE TABLE weighing AS SELECT n AS id, md5(n::text) AS note FROM generate_series(1, 20000) n;"

for environment in stage prod; do
  expect "$environment: the timer runs at 01.30, before the updates" "enabled active OnCalendar=*-*-* 01:30:00" \
    "$(on_server systemctl is-enabled "harvest-backup@$environment.timer") $(on_server systemctl is-active "harvest-backup@$environment.timer") $(
      on_server systemctl show "harvest-backup@$environment.timer" -p TimersCalendar | grep -o 'OnCalendar=[^;]*[^; ]')"
  on_server systemctl start "harvest-backup@$environment" || failed "$environment: the service runs"
done
expect "prod is not deployed: skipped and logged, and no error" "not-deployed  yes" \
  "$(status_of prod) $(backups prod) $(on_server grep -q 'not deployed yet' /var/log/harvest/backup-prod.log && echo yes)"
expect "stage has a backup" ok "$(status_of stage)"
first_backup="$(newest_backup stage)"
[[ "$first_backup" =~ ^stage-[0-9]{8}T[0-9]{6}Z-$better-nightly\.dump\.age$ ]] || failed "The name has the time and the version: $first_backup"
passed "The name has the time and the version"
expect "It is encrypted, and only the Mac's user can read it" "age-encryption.org/v1 640 root:harvest-backup" \
  "$(on_server head -n 1 "/var/backups/harvest/stage/$first_backup" | tr -d '\0') $(on_server stat -c '%a %U:%G' "/var/backups/harvest/stage/$first_backup")"
expect "Nothing unencrypted is left" "" "$(leftovers)"
refused "deploy cannot read the backups" as_deploy ls /var/backups/harvest/stage

echo "--- A backup that fails, one step at a time"
# fails <what> <message>: gives an error, keeps the older backups, and nothing gets the name of a backup
fails() {
  local before
  before="$(backups stage)"
  backup stage
  contains "$1: it fails" "$status $output" "1 FAILED: $2"
  expect "$1: the older backups are kept, and there is no new one" "$before" "$(backups stage)"
  expect "$1: nothing half or unencrypted is left" "" "$(leftovers)"
  expect "$1: the Mac is told" failed "$(status_of stage)"
}
steps="The backup of stage was not made. pg_dump, copy, age and check ended with:"
in_stage_container() { on_server docker exec harvest-stage-db-1 sh -c "$1"; }
# replace <program> <script>: a stand-in inside the database's container. The real one gets the ending .real
replace() {
  in_stage_container "cd /usr/local/bin && mv $1 $1.real && printf '%s\n' '#!/bin/sh' '$2' >$1 && chmod +x $1"
}
put_back() { in_stage_container "cd /usr/local/bin && mv $1.real $1"; }

# The dump is whole and only the exit code is wrong, so the check and age have nothing to complain about.
replace pg_dump 'pg_dump.real "$@"; exit 1'
fails "Only pg_dump fails" "$steps 1 0 0 0."
put_back pg_dump
# And here pg_dump says that all is well.
replace pg_dump 'pg_dump.real "$@" | head -c 200000'
fails "Only the check fails, because the dump is cut" "$steps 0 0 0 1."
# shellcheck disable=SC2016 # expanded in the container
in_stage_container 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" >/tmp/cut && pg_restore --list /tmp/cut >/dev/null && rm /tmp/cut' ||
  failed "pg_restore --list would have accepted the cut dump"
passed "pg_restore --list would have accepted the cut dump"
put_back pg_dump
on_server mv /usr/bin/age /usr/bin/age.real
on_server bash -c "printf '%s\n' '#!/bin/sh' 'age.real \"\$@\"; exit 1' >/usr/bin/age && chmod +x /usr/bin/age"
fails "Only age fails" "$steps 0 0 1 0."
on_server mv /usr/bin/age.real /usr/bin/age

# The check has read everything and age is done, but it has not answered yet.
for answer in 1 0; do
  replace pg_restore "pg_restore.real \"\$@\" || exit; touch /tmp/has-read; while [ ! -e /tmp/answer ]; do sleep 0.2; done; exit $answer"
  before="$(backups stage)"
  on_server harvest-backup stage nightly >"$work/slow.log" 2>&1 & slow=$!
  for _ in $(seq 60); do in_stage_container 'test -e /tmp/has-read' 2>/dev/null && break; sleep 0.5; done
  sleep 2
  expect "While the check has not answered, the file is .partial (answer $answer)" "$before 1" \
    "$(backups stage) $(on_server find /var/backups/harvest/stage -name '*.partial' -size +0 | wc -l | xargs)"
  in_stage_container 'touch /tmp/answer'
  status=0
  wait "$slow" || status=$?
  if ((answer == 1)); then
    expect "It says no at the end: the file never gets its name" "1 $before" "$status $(backups stage)"
    contains "and it is the check that failed" "$(cat "$work/slow.log")" "$steps 0 0 0 1."
  else
    expect "It says yes: only now the file gets its name" "0 $before $(newest_backup stage)" "$status $(backups stage)"
    [[ "$before" != "$(backups stage)" ]] || failed "There is a new backup"
  fi
  expect "Nothing half is left (answer $answer)" "" "$(leftovers)"
  put_back pg_restore
  in_stage_container 'rm /tmp/has-read /tmp/answer'
done

echo "--- A backup that fails for other reasons"
public_key=/etc/harvest/backup-public-key
on_server cp "$public_key" "$public_key.kept"
on_server rm "$public_key"
fails "No key" "The public key is not in $public_key"
on_server touch "$public_key"
fails "An empty key" "The public key is not in $public_key"
on_server sh -c "echo age1wrong >$public_key"
fails "A wrong key" "The backup of stage was not made."
on_server mv "$public_key.kept" "$public_key"
on_server docker stop harvest-stage-db-1 >/dev/null
fails "The database is stopped" "The database of stage is not running."
on_server docker start harvest-stage-db-1 >/dev/null
# A small disk in place of the folder, with the same backups and not a byte more.
on_server bash -c '
  cd /var/backups/harvest && cp -a stage /tmp/kept-stage
  mount -t tmpfs -o size=2m,mode=0750,gid=2002 tmpfs stage && cp -a /tmp/kept-stage/. stage/ && rm -r /tmp/kept-stage
  cat /dev/zero >stage/filler 2>/dev/null; true'
fails "The disk is full" "The backup of stage was not made."
on_server umount /var/backups/harvest/stage

echo "--- How long they are kept"
day() { on_server date -u -d "$1 days ago" "+stage-%Y%m%dT%H%M%SZ-1.0.0-0123456789ab-nightly.dump.age"; }
old=("$(day 20)" "$(day 15)" "$(day 13)")
on_server bash -c 'cd /var/backups/harvest/stage && touch "$@"' bash "${old[@]}"
on_server mv "$public_key" "$public_key.kept"
fails "Old backups, and the new one fails" "The public key is not in"
contains "The old ones are all there" "$(backups stage)" "${old[0]} ${old[1]} ${old[2]}"
on_server mv "$public_key.kept" "$public_key"
backup stage
expect "After one that works, those from more than 14 days ago are removed" "0 no no yes yes" "$status $(
  for file in "${old[@]}" "$first_backup"; do on_server test -e "/var/backups/harvest/stage/$file" && echo yes || echo no; done | xargs)"
on_server rm "/var/backups/harvest/stage/${old[2]}"

echo "--- A backup and a deploy at the same time"
on_server flock /opt/harvest/stage/.backup.lock sleep 5 & lock_holder=$!
sleep 1
before="$(backups stage)"
backup stage
expect "The backup waits for the deploy" 0 "$status"
[[ "$before" != "$(backups stage)" ]] || failed "and is then made"
passed "and is then made"
wait "$lock_holder"
on_server flock /opt/harvest/stage/.backup.lock sleep 5 & lock_holder=$!
sleep 1
deploy stage "$better $checksum"
expect "A deploy waits for the backup" 0 "$status"
wait "$lock_holder"

echo "--- What the Mac's key can do"
as_mac() { sftp -q -b - "${ssh_options[@]}" -i "$work/mac" -P "$ssh_port" harvest-backup@127.0.0.1; }
contains "It can list the backups" "$(as_mac <<<"ls -1 stage")" "$first_backup"
as_mac <<<"get stage/$first_backup $work/fetched" >/dev/null || failed "It can fetch a backup"
expect "It can fetch a backup" "$(on_server sha256sum "/var/backups/harvest/stage/$first_backup" | cut -d ' ' -f 1)" "$(openssl dgst -sha256 -r "$work/fetched" | cut -d ' ' -f 1)"
before="$(on_server ls -lR /var/backups/harvest)"
for command in "put $work/fetched stage/new" "put $work/fetched stage/$first_backup" "rm stage/$first_backup" \
  "rename stage/$first_backup stage/other" "mkdir stage/new" "rmdir prod" "chmod 777 stage/$first_backup" "ln -s /etc stage/link"; do
  if as_mac <<<"$command" >/dev/null 2>&1; then failed "It cannot: ${command%% *}"; fi
  passed "It cannot: ${command%% *}"
done
expect "and nothing has changed" "$before" "$(on_server ls -lR /var/backups/harvest)"
expect "It sees nothing but the backups" "/prod /stage" "$(as_mac <<<"ls -1 /" | grep -v '^sftp>' | sort | xargs)"
for file in /etc/passwd ../../../etc/passwd /opt/harvest/stage/.env /var/log/harvest/backup-stage.log; do
  if as_mac <<<"get $file $work/stolen" >/dev/null 2>&1; then failed "It cannot read $file"; fi
  passed "It cannot read $file"
done
on_server install -m 600 /dev/null /var/backups/harvest/stage/x.partial
if as_mac <<<"get stage/x.partial $work/stolen" >/dev/null 2>&1; then failed "It cannot read a file that is not whole"; fi
passed "It cannot read a file that is not whole"
on_server rm /var/backups/harvest/stage/x.partial
for command in "" id "bash -i" "cat /etc/passwd"; do
  # shellcheck disable=SC2086 # no argument at all when it is empty
  output="$(login mac harvest-backup $command <<<"id" 2>&1 | tr -d '\0' || true)"
  if grep -qE 'uid=|root:' <<<"$output"; then failed "No shell for '$command'"; fi
  passed "No shell for '$command'"
done
contains "No terminal" "$(login mac harvest-backup -tt </dev/null 2>&1 | tr -d '\0' || true)" "PTY allocation request failed"
if login mac harvest-backup -W 127.0.0.1:22 </dev/null >"$work/forward.log" 2>&1; then failed "No forwarding of ports"; fi
contains "No forwarding of ports" "$(cat "$work/forward.log")" "administratively prohibited"
as_backup_user() { on_server setpriv --reuid harvest-backup --regid harvest-backup --init-groups "$@"; }
refused "It has no sudo" as_backup_user sudo -n -l /usr/bin/id
refused "The Mac's key does not open ops" login mac ops true
refused "and not deploy" login mac deploy true

echo "--- Fetching to the Mac"
mac="$work/mac-folder"
mkdir "$mac"
cp "$here/../backup/fetch-backups.sh" "$mac/"
echo "127.0.0.1 $ssh_port" >"$mac/server"
echo "harvest $(cut -d ' ' -f 2-3 "$work/known_hosts")" >"$mac/known_hosts"
# fetch: exit code in $status, the notifications of this run in $shown
fetch() {
  : >"$work/notifications"
  status=0
  PATH="$work/bin:$PATH" HARVEST_BACKUP_KEY="$work/mac" /bin/bash "$mac/fetch-backups.sh" || status=$?
  shown="$(cat "$work/notifications")"
}
fetched() { find "$mac/$1" -name '*.age' | sed 's|.*/||' | sort | xargs; }
ago() { on_server date -u -d "$1 days ago" "+$2-%Y%m%dT%H%M%SZ-1.0.0-0123456789ab-nightly.dump.age"; }
# shellcheck disable=SC2016 # a name that would be a command if it was not quoted
strange=("evil.dump.age" "stage-x.dump.age" "stage-20260101T000000Z-1.0.0-0123456789ab-nightly.dump.age.sh"
  "prod-20260101T000000Z-1.0.0-0123456789ab-nightly.dump.age" '$(touch stolen)-nightly.dump.age' 'stage-20260101T000000Z-1.0.0-0123456789ab-nightly.dump.age x')
expected="$(backups stage)"
# shellcheck disable=SC2016 # expanded on the server
on_server bash -c 'cd /var/backups/harvest/stage && for file in "$@"; do echo strange >"$file"; chmod 644 "$file"; done' bash "${strange[@]}"
fetch
expect "The backups are fetched, and no file with another name" "0 $expected" "$status $(fetched stage)"
expect "There is nothing else in the folder" ".status" "$(find "$mac/stage" -type f ! -name '*.age' | sed 's|.*/||' | xargs)"
expect "prod is not deployed, and that gives no notification" "" "$shown$(fetched prod)"
on_server bash -c 'cd /var/backups/harvest/stage && rm "$@"' bash "${strange[@]}"

cp "$mac/known_hosts" "$work/right_hosts"
echo "harvest $(cut -d ' ' -f 1-2 "$work/prod.pub")" >"$mac/known_hosts"
cp "$mac/known_hosts" "$work/wrong_hosts"
rm "$mac/stage/$first_backup"
fetch
expect "A server with another host key is refused, and nothing is fetched" "no 1" \
  "$([[ -e "$mac/stage/$first_backup" ]] && echo yes || echo no) $(grep -c 'Host key verification failed' "$mac/fetch.log" | sed 's/^[1-9][0-9]*$/1/')"
cmp -s "$mac/known_hosts" "$work/wrong_hosts" || failed "The other key is not learned"
passed "The other key is not learned"
expect "No warning while the newest backup is new" "0 " "$status $shown"
rm "$mac/stage/"*.age
touch "$mac/stage/$(ago 3 stage)" "$mac/stage/$(ago 40 stage)"
fetch
contains "A backup from 3 days ago gives a warning, also when the server is not reached" "$status $shown" "1 Den nyeste backup af stage er mere end 2 døgn gammel. Serveren kunne ikke nås"
expect "One from 40 days ago is removed" 1 "$(fetched stage | wc -w | xargs)"
fetch
expect "The same warning is not shown twice in a day" "1 " "$status $shown"
rm "$mac/stage/"*.age
touch "$mac/stage/$(ago 40 stage)"
fetch
expect "The newest is kept, though it is 40 days old" 1 "$(fetched stage | wc -w | xargs)"
rm "$mac/stage/"*.age
cp "$work/right_hosts" "$mac/known_hosts"
# SSH on the server shuts an address out for a short while after many connections that do not log in, as
# those above. The Mac makes two an hour when it refuses the server, which is far from enough.
for _ in $(seq 40); do as_mac <<<"ls" >/dev/null 2>&1 && break; sleep 2; done
fetch
expect "When the server is reached again, all is well" "0 $expected" "$status $shown$(fetched stage)"
on_server mv "$public_key" "$public_key.kept"
backup stage
on_server mv "$public_key.kept" "$public_key"
fetch
expect "A backup that failed on the server gives a warning right away" "1 Den seneste backup af stage fejlede på serveren." "$status $shown"

echo "--- Restoring"
chosen="$first_backup"
# open_backup [private key file]: as the Mac does it, with the key on standard input
open_backup() { "$work/bin/age" -d -i - "$mac/stage/$chosen" <"$work/${1:-age.key}"; }
size="$(open_backup | wc -c | xargs)"
rows() { in_database stage "SELECT count(*), max(id) FROM weighing"; }
databases() { in_database stage "SELECT string_agg(datname, ' ' ORDER BY datname) FROM pg_database WHERE datname LIKE 'harvest%'"; }
api_started() { on_server docker inspect harvest-stage-api-1 --format '{{.State.StartedAt}}'; }
in_database stage "INSERT INTO weighing VALUES (99999, 'registered after the backup')"
started="$(api_started)"
restore() { # restore [arguments of ssh]: a dump on standard input. Output in $output, exit code in $status
  status=0
  output="$(login ops ops -T "$@" 2>&1)" || status=$?
}
unchanged() { expect "$1: nothing is changed" "harvest 20001|99999 $started" "$(databases) $(rows) $(api_started)"; }

restore sudo -n harvest-restore stage < <(open_backup other-age.key 2>/dev/null)
contains "The wrong private key" "$status $output" "1 FAILED: The backup could not be read to the end"
unchanged "The wrong private key"
restore sudo -n harvest-restore stage < <(open_backup | head -c $((size / 2)))
contains "A connection that is lost" "$status $output" "1 FAILED: The backup could not be read to the end"
unchanged "A connection that is lost"
restore sudo -n harvest-restore stage <<<"not a dump"
contains "Something that is not a dump" "$status $output" "1 FAILED"
unchanged "Something that is not a dump"

# ops as it is on the server has no password, and sudo does not ask. If it ever did, it must not read the
# dump as an answer: what is left on standard input is counted.
expect "ops has no password, and sudo asks for none" "ops L root" \
  "$(on_server passwd -S ops | cut -d ' ' -f 1-2) $(login ops ops sudo -n whoami)"
on_server cp -a /etc/sudoers.d/ops /root/sudoers-ops
on_server sh -c "echo 'ops ALL=(ALL:ALL) ALL' >/etc/sudoers.d/ops"
for sudo in "sudo -n" "sudo"; do
  restore "$sudo harvest-restore stage; echo; wc -c" < <(open_backup)
  expect "'$sudo' wants a password: it stops, and has read nothing of the dump" "$size" "$(tail -n 1 <<<"$output" | xargs)"
  contains "'$sudo': it says why" "$output" "password"
  unchanged "'$sudo' wants a password"
done
on_server cp -a /root/sudoers-ops /etc/sudoers.d/ops
on_server rm /root/sudoers-ops

on_server flock /opt/harvest/stage/.deploy.lock sleep 4 & lock_holder=$!
sleep 1
restore sudo -n harvest-restore stage < <(open_backup)
contains "Not while a deploy runs" "$status $output" "1 FAILED: A deploy to stage is running"
wait "$lock_holder"
restore sudo -n harvest-restore stage < <(open_backup)
expect "ops restores the backup through sudo" 0 "$status"
contains "and is told to delete the old database" "$output" "delete-old"
expect "The data is that of the backup, and the old database is kept" "20000|20000 harvest harvest_before_restore" "$(rows) $(databases)"
expect "The API runs, and has started again" "healthy yes" \
  "$(on_server docker inspect harvest-stage-api-1 --format '{{.State.Health.Status}}') $([[ "$(api_started)" != "$started" ]] && echo yes)"
restore sudo -n harvest-restore stage < <(open_backup)
contains "A second restore does not overwrite the old database" "$status $output" "1 FAILED: The database from before the last restore is still there"
restore sudo -n harvest-restore stage undo </dev/null
expect "undo brings the old one back" "0 20001|99999" "$status $(rows)"
restore sudo -n harvest-restore stage undo </dev/null
expect "and once more the backup" "0 20000|20000" "$status $(rows)"
restore sudo -n harvest-restore stage delete-old </dev/null
expect "The old database is deleted" "0 harvest" "$status $(databases)"
expect "No dump is left on the server" "" "$(leftovers)"
expect "The private key was never there" "" \
  "$(on_server grep -rlF -D skip AGE-SECRET-KEY /etc /opt /var/backups /var/log /root /home /tmp /run/harvest* 2>/dev/null | xargs || true)"
backup stage
expect "The next backup works" "0 ok" "$status $(status_of stage)"

echo "--- From main to stage and prod, with the scripts of the workflows"
# A repository with the same branches and stand-ins for the apps.
code="$work/code"
mkdir -p "$code/apps/api" "$code/apps/web" "$code/infra/deploy" "$code/.github"
cp "$here/../deploy/compose.yml" "$code/infra/deploy/"
cp -R "$here/../../.github/scripts" "$code/.github/"
registry_port="$(docker port "$name-registry" 80/tcp | head -1 | sed 's/.*://')"
export IMAGE_BASE="localhost:$registry_port/hajisan/harvest-administration"
code_git() { GIT_CONFIG_GLOBAL=/dev/null git -C "$code" -c user.name=check -c user.email=check@example.com "$@"; }
answers='exec caddy respond --listen :8080 ok'
# release <version> <what the API does>: a new version on main
release() {
  code_git switch -q main
  echo "$1" >"$code/version.txt"
  for app in api web; do
    printf 'FROM caddy:2.11.9-alpine\nRUN apk add --no-cache curl\nENV RELEASE=%s\nCMD ["sh", "-c", "%s"]\n' \
      "$1" "$([[ $app == api ]] && echo "$2" || echo "$answers")" >"$code/apps/$app/Dockerfile"
  done
  code_git add . && code_git commit -q -m "release $1"
}
# promote <from> <to>: a pull request that is merged with a merge commit
promote() { code_git switch -q "$2" && code_git merge -q --no-ff -m "$1 to $2" "$1"; }
# script <name> [arguments]: output in $output, exit code in $status
script() {
  local file="$1"
  shift
  status=0
  output="$(cd "$code" && ".github/scripts/$file.sh" "$@" 2>&1)" || status=$?
}
server_key="$(cut -d ' ' -f 2-3 "$work/known_hosts")"
# release_to <environment> <version> [host key]: the workflows' deploy step
release_to() {
  DEPLOY_HOST=127.0.0.1 DEPLOY_PORT="$ssh_port" DEPLOY_HOST_KEY="${3:-$server_key}" DEPLOY_SSH_KEY="$(cat "$work/$1")" script deploy "$2"
}
# to_stage: everything deploy-stage.yml does after CI. Stops where the workflow stops.
to_stage() {
  promote main stage
  script version && version="$output"
  script images publish "$version"
  ((status == 0)) || failed "$version is built and pushed: $output"
  release_to stage "$version"
  ((status == 0)) || return 0
  script images mark "$version"
}
images_on_server() { on_server docker image ls --format '{{.Repository}}:{{.Tag}}' | sed -n 's/.*administration-api://p' | sort | xargs; }
sorted() { printf '%s\n' "$@" | sort | xargs; }

code_git init -q -b main
code_git commit -q --allow-empty -m "before the first deploy"
code_git branch stage && code_git branch prod

release 2.1.0 "$answers"
to_stage && first="$version"
expect "A version is built, deployed to stage and marked" "0 $first" "$status $(version_of stage)"
promote stage prod
script version
expect "prod gets the same version, though the commit is another" "$first" "$output"
script images tried "$first" && release_to prod "$first"
expect "The version that was tried in stage is deployed to prod" "0 $first" "$status $(version_of prod)"
contains "The first deploy to prod needs no backup" "$output" "Backup of prod: not needed, there is no database yet."
script images publish "$first"
contains "It is not built again" "$status $output" "0 api $first is there already"

release 2.2.0 'exit 1'
to_stage && broken_release="$version"
expect "A version that does not start fails" "1 $broken_release" "$status $(version_of stage)"
contains "and the output says what to go back to" "$output" "Version to go back to: $first."
script images tried "$broken_release"
expect "It cannot be deployed to prod" "1 ::error::api $broken_release was never deployed to stage without errors." "$status ${output##*$'\n'}"
script images exists "$first" && release_to stage "$first"
expect "stage goes back to the version before" "0 $first" "$status $(version_of stage)"
expect "and it runs" "healthy ghcr.io/hajisan/harvest-administration-api:$first" \
  "$(on_server docker inspect harvest-stage-api-1 --format '{{.State.Health.Status}} {{.Config.Image}}')"

release 2.3.0 "$answers"
to_stage && second="$version"
release_to stage "$second" "$(cut -d ' ' -f 1-2 "$work/prod.pub")"
contains "A server with another host key is refused" "$status $output" "Host key verification failed"
release_to prod "$second"
expect "The next one makes a backup of prod first" "0 $second yes" "$status $(version_of prod) $(grep -qx 'Backup of prod: done.' <<<"$output" && echo yes)"
contains "It is named after the version it was made of" "$(backups prod)" "-$first-deploy.dump.age"
if grep -qE '\.age|pg_dump|harvest_|postgres' <<<"$output"; then failed "The public output says only that it was done"; fi
passed "The public output says only that it was done"
# prod_is <what>: the same version, the same container and the same backups as in $prod_before
prod_now() { echo "$(version_of prod) $(on_server docker inspect harvest-prod-api-1 --format '{{.Id}} {{.State.StartedAt}}') $(backups prod)"; }
prod_before="$(prod_now)"
on_server mv "$public_key" "$public_key.kept"
release_to prod "$first"
contains "A backup that fails stops the deploy, also when going back" "$status $output" "FAILED: The backup of prod failed. Nothing was changed"
expect "and prod runs as before" "1 $prod_before" "$status $(prod_now)"
on_server mv "$public_key.kept" "$public_key"
release 2.4.0 "sleep 8; $answers"
to_stage && third="$version"
expect "Old images are removed, but not what stage and prod run and ran before" "$(sorted "$first" "$second" "$third")" "$(images_on_server)"
release_to prod "$first"
expect "prod goes back while stage keeps the newest version" "0 $first $third" "$status $(version_of prod) $(version_of stage)"

# The connection is lost while the API starts.
release_to stage "$first"
(cd "$code" && exec ssh "${ssh_options[@]}" -i "$work/stage" -p "$ssh_port" -T deploy@127.0.0.1 <<<"$third $checksum") >/dev/null 2>&1 & connection=$!
for _ in $(seq 40); do [[ "$(version_of stage)" == "$third" ]] && break; sleep 0.25; done
kill -9 "$connection"
wait "$connection" 2>/dev/null || true
for _ in $(seq 30); do
  last="$(on_server tail -n 1 /var/log/harvest/deploy-stage.log)"
  [[ "$last" == *"Deployed $third"* ]] && break
  sleep 1
done
contains "A deploy is finished although the connection is lost" "$last" "Deployed $third to stage. Version to go back to: $first."

docker build -q -t "$IMAGE_BASE-web:$third" "$code/apps/api" >/dev/null
docker push -q "$IMAGE_BASE-web:$third" >/dev/null
script images tried "$third"
expect "An image that was replaced after stage is refused" "1 ::error::web $third is not the image that was tried in stage." "$status ${output##*$'\n'}"

echo "--- SSH settings that would lock everyone out"
for mistake in "s/AllowUsers ops deploy/AllowUsers deploy/" "s/^PermitRootLogin/NoSuchSetting/"; do
  rm -rf "$work/broken" && mkdir "$work/broken" && cp -R "$here/site.yml" "$here/roles" "$work/broken/"
  sed "$mistake" "$here/roles/server/files/sshd.conf" >"$work/broken/roles/server/files/sshd.conf"
  if (cd "$here" && uv run --quiet ansible-playbook -i "$work/inventory.yml" "$work/broken/site.yml" --tags server) >"$work/broken.log" 2>&1; then
    failed "'$mistake' stops the playbook"
  fi
  contains "'$mistake' is undone" "$(cat "$work/broken.log")" "did not work and were removed"
  expect "and ops can still log in" root "$(login ops ops sudo -n whoami)"
done

echo "--- The SSH settings on a server that does not have them"
# As when they change on the real server: over SSH as ops, with another connection open.
login ops ops 'sleep 25; echo still open' >"$work/open" 2>&1 & open_connection=$!
sleep 1
playbook --tags server >"$work/ssh.log" 2>&1 || failed "The settings are put in place"
passed "The settings are put in place"
wait "$open_connection" || true
expect "The connection that was open is still open" "still open" "$(cat "$work/open")"
expect "ops can log in, and is root with sudo" root "$(login ops ops sudo -n whoami)"
for environment in stage prod; do
  deploy "$environment" nonsense
  expect "The deploy key of $environment can log in" "1 FAILED: Expected one line" "$status ${output:0:25}"
done
contains "The Mac's key can fetch" "$(as_mac <<<"ls -1 stage")" ".dump.age"
refused "root cannot log in" login ops root true

echo "All checks passed."
