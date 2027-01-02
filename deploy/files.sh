#!/usr/bin/env bash
# Puts the scripts, styles and models of a packed town where its page looks for them, and asks for
# each one like a player's browser does: files.sh <packed town>
# Files of older versions stay, so a page that is open during a release still finds its own.
set -euo pipefail
pack="$1" bucket=goliathfalls-assets cdn=https://cdn.goliathfalls.com
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -xzf "$pack" -C "$work" ./dist
if ! grep -q "$cdn/play/assets/" "$work/dist/index.html"; then
  echo "This version brings its files itself"
  exit 0
fi
cd "$work/dist"

put() {
  local type said
  case "$1" in
    *.js) type="text/javascript; charset=utf-8" ;;
    *.css) type="text/css; charset=utf-8" ;;
    *.glb) type=model/gltf-binary ;;
    *.webp) type=image/webp ;;
    *.png) type=image/png ;;
    *.jpg) type=image/jpeg ;;
    *.woff2) type=font/woff2 ;;
    *) type=application/octet-stream ;;
  esac
  # A name holds its content, so a file that is there already is never written again.
  said="$(aws s3api put-object --region us-east-1 --bucket "$bucket" --key "play/$1" --body "$1" --if-none-match '*' \
    --content-type "$type" --cache-control "public, max-age=31536000, immutable" 2>&1)" ||
    [[ "$said" == *PreconditionFailed* ]] || { echo "$1: $said" >&2; return 1; }
}
ask() {
  for _ in 1 2 3 4 5; do
    if curl -fsS --compressed -m 60 -H "origin: https://play.goliathfalls.com" -D "$work/$2.head" -o "$work/$2" "$cdn/play/$1" &&
      cmp -s "$1" "$work/$2" &&
      grep -qi '^access-control-allow-origin: https://play.goliathfalls.com' "$work/$2.head"; then return; fi
    sleep 6
  done
  echo "::error::$cdn/play/$1 is not the packed file" >&2
  return 1
}
count=0
for file in assets/*; do put "$file"; done
for file in assets/*; do
  count=$((count + 1))
  ask "$file" "$count"
done
echo "$count files are ready at $cdn/play/"
