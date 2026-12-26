#!/usr/bin/env bash
# Prints the version of the commit that is checked out: the release and the content, e.g.
# 0.5.0-0123456789ab.
#
# The second part is git's hash of all the files (the tree), not of the commit. A merge commit from
# stage to prod is a new commit with the same files, so prod finds the images stage has tried.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
version="$(<"$root/version.txt")-$(git rev-parse 'HEAD^{tree}' | cut -c 1-12)"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-[0-9a-f]{12}$ ]] || { echo "version.txt does not hold a version like 1.2.3" >&2; exit 1; }
echo "$version"
