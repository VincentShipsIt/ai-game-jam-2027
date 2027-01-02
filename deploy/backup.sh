#!/usr/bin/env bash
# Brings a copy of all towns and the daily player numbers to this computer: backup.sh <private folder> <how to reach the server>...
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
keep14() {
  for old in $(cd "$folder" && ls $1 | sort -r | tail -n +15); do rm "$folder/$old"; done
}
keep14 'towns-????-??-??.sqlite.gz'
echo "$(date '+%F %T') $towns towns are safe"

# The numbers come last, so that whatever is wrong with them never costs the copy of the towns.
# Each copy holds every finished day. A server from before the numbers has no file with them.
if [[ "$("$@" docker exec goliath-falls-town ls /data)" != *numbers.sqlite* ]]; then exit 0; fi
"$@" docker exec goliath-falls-town bun town.js totals >"$work/numbers"
lines="$(jq -n 'reduce (inputs | select(.day and .totals)) as $line (0; . + 1)' "$work/numbers")"
[[ "$lines" == "$(wc -l <"$work/numbers" | tr -d ' ')" ]]
gzip "$work/numbers"
mv "$work/numbers.gz" "$folder/numbers-$(date +%F).jsonl.gz"
keep14 'numbers-????-??-??.jsonl.gz'
echo "$(date '+%F %T') $lines lines of player numbers are safe"
