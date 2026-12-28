#!/bin/bash
# Fetches the encrypted backups from the server to this Mac, and shows a notification when the newest one
# of an environment is too old. Started by launchd: see "Fetch the backups to your Mac" in
# infra/README.md. Works with the bash and the tools that come with macOS.
#
#   fetch-backups.sh                       fetch what is new, and check
#   fetch-backups.sh --test-notification   show a notification and do nothing else
#
# Everything is in the script's own folder:
#   server        the server's address, and a port if it is not 22
#   known_hosts   its host key, under the name "harvest". Another key is refused, never learned.
#   stage/ prod/  the backups
#   fetch.log     what happened
set -uo pipefail
umask 077

folder="$(cd "$(dirname "$0")" && pwd)"
cd "$folder" || exit 1
key="${HARVEST_BACKUP_KEY:-$HOME/.ssh/harvest-backup}"
keep_days=30
warn_after_days=2
time_format=%Y%m%dT%H%M%SZ

note() { echo "$(date '+%F %T') $*" >>fetch.log; }
# ago <days>: the time in the same form as in the names. First as macOS wants it, then as Linux does.
ago() { date -u -v-"$1"d "+$time_format" 2>/dev/null || date -u -d "$1 days ago" "+$time_format"; }

notify() {
  note "NOTIFICATION: $1"
  # The text is an argument and never a part of the program.
  osascript - "$1" >/dev/null 2>>fetch.log <<'APPLESCRIPT' || note "The notification could not be shown."
on run argv
  display notification (item 1 of argv) with title "Backup af Harvest" sound name "Basso"
end run
APPLESCRIPT
}
if [[ "${1:-}" == --test-notification ]]; then
  notify "Prøve: sådan ser en advarsel ud."
  exit
fi

# warn <environment> <problem> <text>: the same problem at most once a day
warn() {
  local seen=".warned-$1" today
  today="$(date +%F) $2"
  problems=$((problems + 1))
  [[ "$(cat "$seen" 2>/dev/null)" != "$today" ]] || return 0
  notify "$3"
  echo "$today" >"$seen"
}

address='' port=''
[[ ! -f server ]] || read -r address port <server
if [[ -z "$address" || ! -s known_hosts ]]; then
  echo "The files server and known_hosts must be in $folder. See infra/README.md." >&2
  exit 2
fi
# The commands come on standard input. An error in one stops the rest, except after a "-".
from_server() {
  sftp -b - -F /dev/null -o LogLevel=ERROR -i "$key" -P "${port:-22}" \
    -o "UserKnownHostsFile=\"$folder/known_hosts\"" -o GlobalKnownHostsFile=/dev/null -o HostKeyAlias=harvest \
    -o StrictHostKeyChecking=yes -o UpdateHostKeys=no -o HostKeyAlgorithms=ssh-ed25519 \
    -o IdentitiesOnly=yes -o IdentityAgent=none -o ConnectTimeout=20 \
    -o ServerAliveInterval=15 -o ServerAliveCountMax=4 "harvest-backup@$address" 2>>fetch.log
}

# Only names the server's script can make. Everything else there is ignored.
is_backup() { [[ "$2" =~ ^$1-[0-9]{8}T[0-9]{6}Z-([0-9]+\.[0-9]+\.[0-9]+-[0-9a-f]{12}|unknown)-(nightly|deploy)\.dump\.age$ ]]; }
time_of() { local rest="${1#*-}"; echo "${rest%%-*}"; }
# names <environment>: the backups that are here, the oldest first
names() {
  local file
  for file in "$1"/*.dump.age; do
    file="${file##*/}"
    if is_backup "$1" "$file"; then echo "$file"; fi
  done | LC_ALL=C sort
}

# fetch <environment>
fetch() {
  local environment="$1" listing name part newest=''
  # A file first gets its name when it is whole.
  rm -f "${environment:?}"/.*.partial
  listing="$(from_server <<<"ls -1 $environment")" || return 1
  listing="$(while read -r name; do
    name="${name##*/}"
    if is_backup "$environment" "$name"; then echo "$name"; fi
  done <<<"$listing" | LC_ALL=C sort)"
  newest="$(tail -n 1 <<<"$listing")"
  for name in $listing; do
    [[ ! -e "$environment/$name" ]] || continue
    # What would be removed again right away. The newest is always kept.
    [[ "$name" == "$newest" || ! "$(time_of "$name")" < "$oldest" ]] || continue
    part="$environment/.$name.partial"
    from_server >/dev/null <<<"get -p $environment/$name $part" || return 1
    [[ "$(head -n 1 "$part" 2>/dev/null | LC_ALL=C tr -d '\000')" == age-encryption.org/v1 ]] ||
      { note "$name is not an encrypted backup and was not kept."; return 1; }
    mv "$part" "$environment/$name" || return 1
    note "Fetched $name"
  done
  # Not there before the server has tried for the first time.
  from_server >/dev/null <<<"-get $environment/status $environment/.status" || return 1
}

oldest="$(ago "$keep_days")"
too_old="$(ago "$warn_after_days")"
problems=0
for environment in stage prod; do
  mkdir -p "$environment"
  fetched=yes
  fetch "$environment" || { fetched=no; note "The backups of $environment could not be fetched."; }

  newest="$(names "$environment" | tail -n 1)"
  for name in $(names "$environment"); do
    if [[ "$name" != "$newest" && "$(time_of "$name")" < "$oldest" ]]; then
      rm "${environment:?}/${name:?}" && note "Removed $name"
    fi
  done

  status="$(head -c 100 "$environment/.status" 2>/dev/null)"
  # Checked also when nothing could be fetched. A failed fetch is no problem in itself: the Mac may just
  # be offline.
  because=''
  [[ $fetched == yes ]] || because=' Serveren kunne ikke nås ved sidste forsøg.'
  if [[ -z "$newest" ]]; then
    if [[ ! "$status" =~ ^[0-9TZ]+\ not-deployed\ *$ ]]; then
      warn "$environment" none "Der er ingen backup af $environment på denne Mac.$because"
      continue
    fi
  elif [[ "$(time_of "$newest")" < "$too_old" ]]; then
    warn "$environment" old "Den nyeste backup af $environment er mere end $warn_after_days døgn gammel.$because"
    continue
  elif [[ "$status" =~ ^[0-9TZ]+\ failed\ *$ ]]; then
    warn "$environment" failed "Den seneste backup af $environment fejlede på serveren."
    continue
  fi
  rm -f ".warned-$environment"
done

tail -n 1000 fetch.log >.fetch.log.new 2>/dev/null && mv .fetch.log.new fetch.log
exit "$((problems > 0))"
