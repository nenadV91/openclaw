#!/bin/zsh
set -eu
export PATH=/opt/homebrew/bin:/usr/bin:/bin
export GH_PROMPT_DISABLED=1
repo=nenadV91/openclaw
api(){ gh api "repos/$repo/$@"; }
tip(){ gh api "repos/$1/git/ref/heads/main" --jq .object.sha; }
date -u
up=$(tip openclaw/openclaw)
base=$(tip "$repo")
if [[ $base != $up ]]; then
  # GitHub rejects a non-fast-forward; never reset a diverged main.
  api git/refs/heads/main -X PATCH -f sha="$up" -F force=false --silent
  [[ $(tip "$repo") = $up ]] || exit 1
fi
echo "main=$up"
ahead=$(api 'compare/custom...main?per_page=1' --jq .ahead_by)
if [[ "$ahead" == 0 ]]; then echo "No pending commits"; exit 0; fi
pr=$(api 'pulls?state=open&base=custom&head=nenadV91:main' --jq '.[0].number // empty')
if [[ -z "$pr" ]]; then
  pr=$(api pulls -X POST -f base=custom -f head=main -f title='chore: integrate upstream main into custom' -f body='Review upstream changes and Custom integration checks. Use a merge commit, not squash or rebase. Do not delete main.' --jq .number)
fi
echo "https://github.com/$repo/pull/$pr"
for n in 1 2 3; do
  result=$(api "pulls/$pr" --jq '.mergeable_state')
  [[ $result == unknown ]] || break
  sleep 3
done
if [[ $result == dirty ]]; then
  osascript -e 'display notification "Upstream conflict: check the main → custom pull request." with title "OpenClaw fork"'
  exit 2
fi
