#!/usr/bin/env bash
# Brings a copy of all towns to this computer: backup.sh <private folder> <how to reach the server>...
# For example: backup.sh ~/towns ssh me@server
# The copies hold the names of hunters. Never put them in a repository, a log or a workflow.
set -euo pipefail
umask 077
folder="$1"
shift
mkdir -p "$folder"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
"$@" docker exec goliath-falls-town bun town.js copy >"$work/towns.gz"
gunzip -c "$work/towns.gz" >"$work/towns"
# A damaged or empty copy must never push out a good one.
[[ "$(sqlite3 "$work/towns" 'PRAGMA integrity_check')" == ok ]]
towns="$(sqlite3 "$work/towns" 'SELECT COUNT(*) FROM towns')"
((towns > 0))
mv "$work/towns.gz" "$folder/towns-$(date +%F).sqlite.gz"
for old in $(cd "$folder" && ls towns-????-??-??.sqlite.gz | sort -r | tail -n +15); do
  rm "$folder/$old"
done
echo "$(date '+%F %T') $towns towns are safe"
