#!/usr/bin/env bash
# Asks the server to deploy one version. The key decides which environment, and the script it starts
# is infra/ansible/roles/deploy/files/harvest-deploy.
#
#   deploy.sh <version>
#
# Environment variables, all from the GitHub environment:
#   DEPLOY_HOST      the server's IP address
#   DEPLOY_HOST_KEY  its public host key, "ssh-ed25519 AAAA...". Any other server is refused.
#   DEPLOY_SSH_KEY   the environment's private key
# DEPLOY_PORT is only set by infra/ansible/check.sh.
set -euo pipefail
umask 077

version="${1:?Which version?}"
: "${DEPLOY_HOST:?is not set in this GitHub environment}"
: "${DEPLOY_HOST_KEY:?is not set in this GitHub environment}"
: "${DEPLOY_SSH_KEY:?is not set in this GitHub environment}"
[[ "$DEPLOY_HOST_KEY" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]] || { echo "::error::DEPLOY_HOST_KEY must be 'ssh-ed25519 AAAA...' and nothing else"; exit 1; }

root="$(git rev-parse --show-toplevel)"
checksum="$(openssl dgst -sha256 -r "$root/infra/deploy/compose.yml" | cut -d ' ' -f 1)"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" >"$work/key"
# Under a fixed name instead of the address, so the key is found whatever the port is.
echo "harvest $DEPLOY_HOST_KEY" >"$work/known_hosts"

status=0
ssh -T -F /dev/null -i "$work/key" -p "${DEPLOY_PORT:-22}" \
  -o "UserKnownHostsFile=$work/known_hosts" -o GlobalKnownHostsFile=/dev/null -o HostKeyAlias=harvest \
  -o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 -o IdentitiesOnly=yes -o IdentityAgent=none \
  -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 \
  "deploy@$DEPLOY_HOST" <<<"$version $checksum" 2>&1 | tee "$work/output" || status=$?

# SSH's own errors. The server's script never ends with 255.
if ((status == 255)); then
  echo "SSH failed. If the server had begun, it carries on: see the log on the server." | tee -a "$work/output"
fi
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    if ((status == 0)); then echo "### Deployed $version"; else echo "### $version was not deployed"; fi
    printf '\n<pre>\n%s\n</pre>\n\n' "$(cat "$work/output")"
    echo 'Something wrong? See "Go back to an earlier version" in infra/README.md.'
  } >>"$GITHUB_STEP_SUMMARY"
fi
exit "$status"
