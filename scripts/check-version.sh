#!/usr/bin/env bash
# Checks that every place holding Nomad Navigator's version number agrees.
# Usage: bash scripts/check-version.sh            (just compare them)
#        bash scripts/check-version.sh 1.1.1      (also require this version, e.g. before tagging v1.1.1)
set -u
cd "$(dirname "$0")/.."
fail=0
server=$(sed -n 's/^APP_VERSION = "\([0-9.]*\)".*/\1/p' server/app.py | head -1)
page=$(sed -n "s/^const PAGE_VERSION = '\([0-9.]*\)'.*/\1/p" public/js/core.js | head -1)
html_versions=$(grep -o '?v=[0-9.]*' public/index.html | sort -u | sed 's/?v=//')
log=$(sed -n 's/^## \([0-9][0-9.]*\) .*/\1/p' CHANGELOG.md | head -1)
docs=$(sed -n 's/^# Nomad Navigator \([0-9.]*\):.*/\1/p' nomad-navigator-build-steps.md | head -1)
echo "server/app.py APP_VERSION      : ${server:-missing}"
echo "public/js/core.js PAGE_VERSION : ${page:-missing}"
echo "public/index.html ?v=          : $(echo $html_versions)"
echo "CHANGELOG.md newest entry      : ${log:-missing}"
echo "build-steps.md title           : ${docs:-missing}"
want=${1:-$server}
for v in "$server" "$page" "$log" "$docs"; do
  [ "$v" = "$want" ] || fail=1
done
[ "$html_versions" = "$want" ] || fail=1
echo "$want" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "Not a version like 1.2.3: $want"; fail=1; }
if [ $fail -ne 0 ]; then
  echo "❌ The version numbers don't all say $want."
  exit 1
fi
echo "✅ All say $want."
