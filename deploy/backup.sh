#!/usr/bin/env bash
# Brings a copy of all towns, the daily player numbers and the votes to this computer: backup.sh <private folder> <how to reach the server>...
# For example: backup.sh ~/towns ssh me@server
# The copies hold the names of hunters and which village voted for what. Never put them in a repository, a log or a workflow.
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

# The numbers and the votes come after the towns, and each on its own, so that whatever is wrong
# with one never costs the copy of another. A server that does not keep them yet has no such file.
files="$("$@" docker exec goliath-falls-town ls /data)"
has() { grep -qx "$1" <<<"$files"; }

# Each copy holds every finished day.
numbers() {
  "$@" docker exec goliath-falls-town bun town.js totals >"$work/numbers"
  lines="$(jq -n 'reduce (inputs | select(.day and .totals)) as $line (0; . + 1)' "$work/numbers")"
  [[ "$lines" == "$(wc -l <"$work/numbers" | tr -d ' ')" ]]
  gzip "$work/numbers"
  mv "$work/numbers.gz" "$folder/numbers-$(date +%F).jsonl.gz"
  keep14 'numbers-????-??-??.jsonl.gz'
  echo "$(date '+%F %T') $lines lines of player numbers are safe"
}

votes() {
  "$@" docker exec -e TOWN_DATA=/data/votes.sqlite goliath-falls-town bun town.js copy >"$work/votes.gz"
  gunzip -c "$work/votes.gz" >"$work/votes"
  [[ "$(sqlite3 "$work/votes" 'PRAGMA integrity_check')" == ok ]]
  # A round without votes is fine, a file without these tables is not.
  rounds="$(sqlite3 "$work/votes" 'SELECT COUNT(*) FROM rounds')"
  votes="$(sqlite3 "$work/votes" 'SELECT COUNT(*) FROM votes')"
  mv "$work/votes.gz" "$folder/votes-$(date +%F).sqlite.gz"
  keep14 'votes-????-??-??.sqlite.gz'
  echo "$(date '+%F %T') $votes votes in $rounds rounds are safe"
}

failed=0
for part in numbers votes; do
  if ! has "$part.sqlite"; then continue; fi
  # Not `if (...)` or `(...) ||`: inside those, bash would carry on after a failed line.
  set +e
  (set -e; "$part" "$@")
  result=$?
  set -e
  if ((result)); then
    echo "$(date '+%F %T') FAILED: no copy of the $part" >&2
    failed=1
  fi
done
exit "$failed"
