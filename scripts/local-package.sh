#!/usr/bin/env bash
set -euo pipefail
version=$(node -p "require('./package.json').version")
# Only qualification may package a candidate. The publication workflow
# calls this script without arguments and still requires a stable version.
if [[ ${1:-} == --qualification ]]; then
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$ ]]
else
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
fi
node scripts/package.js
test -f public/index.html
test -f public/ATTRIBUTIONS.md
test -z "$(find public ! -type d ! -type f -print -quit)"
mkdir release
file="colony-$version-local.tar.gz"
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u+rwX,go+rX,go-w' -C public -cf - . | gzip -n > "release/$file"
(cd release && sha256sum "$file" > SHA256SUMS && sha256sum -c SHA256SUMS)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
tar -xzf "release/$file" -C "$tmp"
for notice in LICENSE LICENSE-ASSETS.md ATTRIBUTIONS.md; do
  test -s "$notice"
  cmp "$notice" "$tmp/$notice"
done
diff -qr public "$tmp"
