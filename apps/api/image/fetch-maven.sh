#!/usr/bin/env bash
# Fetches Maven and the libraries for the API's image. Runs inside the image build (see the Dockerfile).
#
#   fetch-maven.sh <cached> <target>
#
# Both folders hold maven.zip and repository/ and nothing else. What is in <cached> is used first, so
# Maven Central is only asked for what is missing. An empty <cached> means that everything is fetched.
set -euo pipefail

cached="$1"
target="$2"
properties=.mvn/wrapper/maven-wrapper.properties
attempts=3

stop() {
  echo "$*" >&2
  exit 1
}
property() { sed -n "s/^$1=//p" "$properties" | tr -d '[:space:]'; }

# A whole ~/.m2 may have a settings.xml with passwords, so it is refused.
unexpected="$(
  find "$cached" -mindepth 1 -maxdepth 1 ! -name maven.zip ! -name repository -printf '%P '
  find "$cached" -mindepth 2 -name 'settings*.xml' -printf '%P '
)"
[[ -z "$unexpected" ]] || stop "The folder with downloads may only hold maven.zip and repository/. It also has: $unexpected"

url="$(property distributionUrl)"
checksum="$(property distributionSha256Sum)"
[[ "$url" == https://*.zip && "$checksum" =~ ^[0-9a-f]{64}$ ]] || stop "No address or checksum for Maven in $properties"
is_the_right_maven() { [[ -f "$1" ]] && sha256sum --status -c - <<<"$checksum  $1"; }

# Shows what the server answers: the status code tells a refusal from a network that is down (000).
download_maven() {
  local attempt status
  for ((attempt = 1; attempt <= attempts; attempt++)); do
    status="$(curl -sSL --connect-timeout 10 --max-time 120 -D /tmp/headers -o "$target/maven.zip" -w '%{http_code}' "$url")" || true
    echo "Maven, attempt $attempt: $url answered $status"
    [[ "$status" != 200 ]] || return 0
    grep -iE '^(server|retry-after|cf-ray|cf-mitigated):' /tmp/headers || true
    ((attempt == attempts)) || sleep 10
  done
  stop "Maven could not be fetched. 429 and 403 mean that Maven Central refuses this address."
}

mkdir -p "$target/repository"
[[ ! -d "$cached/repository" ]] || cp -R "$cached/repository/." "$target/repository/"

# The checksum is checked every time, also for the copy from the cache.
if is_the_right_maven "$cached/maven.zip"; then
  echo "Maven: from the cache"
  cp "$cached/maven.zip" "$target/maven.zip"
else
  [[ ! -f "$cached/maven.zip" ]] || echo "Maven: the one in the cache has another checksum and is not used"
  download_maven
  is_the_right_maven "$target/maven.zip" || stop "Maven does not have the checksum in $properties"
fi
unzip -q "$target/maven.zip" -d /tmp/maven
mv /tmp/maven/* /opt/maven

# Maven otherwise waits as long as a refusal asks for (Retry-After), which can be longer than the job may run.
go_offline() {
  /opt/maven/bin/mvn -B -q -Dmaven.repo.local="$target/repository" \
    -Daether.transport.http.retryHandler.count=1 -Daether.transport.http.retryHandler.intervalMax=5000 "$@" dependency:go-offline
}
if go_offline -o >/dev/null 2>&1; then
  echo "Libraries: all from the cache"
  exit
fi
# -U also asks again for what an earlier attempt did not find.
for ((attempt = 1; attempt <= attempts; attempt++)); do
  if go_offline -U; then
    echo "Libraries: what was missing is fetched from Maven Central"
    exit
  fi
  echo "Libraries, attempt $attempt failed"
  ((attempt == attempts)) || sleep 10
done
stop "The libraries could not be fetched. The status code is in the messages above."
