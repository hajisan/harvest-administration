#!/usr/bin/env bash
# The images of one version in the registry.
#
#   images.sh publish <version>   build and push the images that are not there yet
#   images.sh mark <version>      mark them as tried in stage
#   images.sh exists <version>    fail if one of them is missing
#   images.sh tried <version>     fail if one of them is missing or was not tried in stage
#
# A version is never overwritten: running a deploy again uses the images from the first time. The mark
# is an extra name for the same image, so `tried` also fails if the version was replaced afterwards.
# MAVEN_DOWNLOADS=<folder> gives the build Maven and the libraries (infra/README.md). It is not needed.
# Needs Docker with buildx, logged in to the registry. IMAGE_BASE is only set by infra/ansible/check.sh.
set -euo pipefail

base="${IMAGE_BASE:-ghcr.io/hajisan/harvest-administration}"
action="${1:-}"
version="${2:-}"
[[ "$version" =~ ^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}-[0-9a-f]{12}$ ]] || { echo "Expected a version like 1.2.3-0123456789ab" >&2; exit 2; }

digest() { docker buildx imagetools inspect "$1" --format '{{.Manifest.Digest}}'; }
stop() {
  echo "::error::$*"
  exit 1
}

publish() {
  local app="$1" image="$base-$1:$version" answer
  if answer="$(digest "$image" 2>&1)"; then
    echo "$app $version is there already: $answer"
    return
  fi
  # GitHub answers 403 for a package that does not exist yet. Any other error may hide an image that
  # is there, so it stops here instead of overwriting it.
  grep -qiE 'not found|manifest unknown|name unknown|denied|403 forbidden' <<<"$answer" ||
    stop "The registry could not say whether $app $version is there: $answer"
  docker build --progress=plain -t "$image" \
    ${MAVEN_DOWNLOADS:+--build-context "downloads=$MAVEN_DOWNLOADS"} \
    --label org.opencontainers.image.source=https://github.com/hajisan/harvest-administration \
    --label "org.opencontainers.image.version=$version" "$(git rev-parse --show-toplevel)/apps/$app"
  docker push -q "$image"
}

for app in api web; do
  image="$base-$app:$version"
  case "$action" in
    publish) publish "$app" ;;
    mark)
      digest "$image" >/dev/null || stop "$app $version is not in the registry."
      docker buildx imagetools create --prefer-index=false -t "$image-tried-in-stage" "$image"
      ;;
    exists) digest "$image" >/dev/null || stop "$app $version is not in the registry." ;;
    tried)
      built="$(digest "$image")" || stop "$app $version is not in the registry. Deploy it to stage first."
      tried="$(digest "$image-tried-in-stage")" || stop "$app $version was never deployed to stage without errors."
      [[ "$built" == "$tried" ]] || stop "$app $version is not the image that was tried in stage."
      echo "$app $version was tried in stage: $built"
      ;;
    *) echo "Usage: images.sh publish|mark|exists|tried <version>" >&2; exit 2 ;;
  esac
done
