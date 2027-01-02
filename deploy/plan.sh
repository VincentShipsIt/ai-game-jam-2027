#!/usr/bin/env bash
# The first step of a release: refuses what cannot work and pins one commit.
# Reads WHAT (release or go back), VERSION, WANTED (a commit or nothing) and IS_OPEN.
set -euo pipefail
stop() { echo "::error::$1" >&2; exit 1; }

[[ "${GITHUB_REF:-}" == refs/heads/main ]] || stop "Start it on main"
[[ "${IS_OPEN:-}" == yes ]] || stop "Releases are paused: the variable TOWN_ONLINE is not yes"
[[ "$VERSION" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || stop "Name the version like v0.1.0, not $VERSION"
tag="$(git rev-parse -q --verify "refs/tags/$VERSION^{commit}" || true)"

if [[ "$WHAT" == "go back" ]]; then
  [[ "$tag" ]] || stop "$VERSION was never released"
  [[ ! "$WANTED" ]] || stop "Going back takes the commit of $VERSION. Leave the commit empty"
  commit="$tag"
else
  [[ ! "$tag" ]] || stop "$VERSION was released before. Take the next number, or go back to it"
  newest="$(git tag --list 'v*' | sort -V | tail -n 1)"
  [[ ! "$newest" || "$(printf '%s\n%s\n' "$newest" "$VERSION" | sort -V | tail -n 1)" == "$VERSION" ]] ||
    stop "$VERSION is older than $newest"
  commit="${WANTED:-$GITHUB_SHA}"
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || stop "Give the full commit, 40 characters"
  git merge-base --is-ancestor "$commit" refs/remotes/origin/main 2>/dev/null || stop "$commit is not on main"
  git cat-file -e "$commit:deploy/pack.sh" 2>/dev/null || stop "$commit is from before releases had versions"
  # GitHub refuses the tag of a commit whose workflows are not those of main.
  git diff --quiet "$commit" refs/remotes/origin/main -- .github/workflows ||
    stop "The workflows changed after $commit. Release the newest commit"
fi
echo "commit=$commit" >>"${GITHUB_OUTPUT:-/dev/stdout}"
echo "$WHAT $VERSION: $commit"
