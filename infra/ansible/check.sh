#!/usr/bin/env bash
# Runs the playbook against a throwaway Ubuntu container with systemd and its own Docker, and checks
# what it promises: a second run changes nothing, nobody is locked out, and the deploy keys can deploy
# their own environment and nothing else. Then it takes a version from main to stage and prod and back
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
  ((status == 0)) || tail -n 60 "$work"/*.log 2>/dev/null || true
  if $keep; then
    echo "Still running: docker exec -it $name bash. Keys and logs: $work"
    return
  fi
  docker rm -fv "$name" "$name-registry" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker image rm "$name" >/dev/null 2>&1 || true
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
for key in ops stage prod; do ssh-keygen -q -t ed25519 -N '' -C "$key" -f "$work/$key"; done
docker network create "$name" >/dev/null
docker run -d --name "$name-registry" --network "$name" --network-alias ghcr.io -p 127.0.0.1::80 \
  -e REGISTRY_HTTP_ADDR=:80 registry:3 >/dev/null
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
expect "ops and deploy have fixed ids that no container uses" "2000 2001" "$(on_server id -u ops) $(on_server id -u deploy)"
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

echo "All checks passed."
