#!/usr/bin/env bash
# Which commit's gate is to be deployed, and whether it is due. Only a commit of main whose whole run of "CI and Pages" is
# green ever is: that run holds the tests of the gate and of the page that meets it. And only the newest of those, so an old
# run that is repeated puts no older gate back. One way is left: while the run of the newest commit is itself repeated it is
# not green, and if the gate gives no answer for that minute either, the green one before it is put there. The next green run
# mends it.
#
#   scripts/gate-due.sh push <commit>    its run has just ended: due when what the gate is made of changed since the
#                                        one that answers
#   scripts/gate-due.sh day              the same each day, so a deploy that was lost is made up for; on Mondays also when nothing
#                                        changed: the free tier stops what is not deployed for 30 days
#   scripts/gate-due.sh hand             the newest green one, now
#   GATE_URL     where the gate answers; read from server/remote.json
#   GATE_WAIT    seconds between two questions
#   GITHUB_OUTPUT    gets `commit=…` and, when it is due, `yes=1`; without it they are printed
set -euo pipefail
how=${1:?usage: scripts/gate-due.sh push <commit> | day | hand}
root=$(cd "$(dirname "$0")/.." && pwd)
cd "${GATE_REPOSITORY:-$root}"
is() { echo "gate-due: $1"; }

# the runs of main itself: a pull request's green run says nothing of what was merged
runs() { gh run list --workflow ci.yml --branch main --event push --status success --limit 50 --json headSha --jq '.[].headSha'; }
newest=
case "$how" in
  push)
    commit=${2:?the commit whose run has ended}
    for n in 1 2 3 4 5 6; do # a run that has just ended may not be in the list yet
      green=$(runs)
      case "$green" in *"$commit"*) break ;; esac
      [ "$n" != 6 ] || { is "$commit has no green run on main"; exit 1; }
      sleep "${GATE_WAIT:-10}"
    done ;;
  day | hand) commit=; green=$(runs) ;;
  *) is "no such way: $how"; exit 2 ;;
esac
for one in $green; do # by what contains what, not by when a run was made
  git cat-file -e "$one^{commit}" 2>/dev/null || continue
  if [ -z "$newest" ] || git merge-base --is-ancestor "$newest" "$one"; then newest=$one; fi
done
[ -n "$newest" ] || { is 'main has no green run'; exit 1; }
if [ -n "$commit" ] && [ "$commit" != "$newest" ]; then is "a newer green commit is there: $newest"; exit 0; fi
commit=$newest
same() { # <commit> <commit>: what the gate is made of is the same in both
  git diff --quiet "$1" "$2" -- native/server deploy/gate scripts/gate-deploy.sh scripts/gate-due.sh server/remote.json \
    .github/workflows/gate.yml .rust-version
}
last=$(git rev-parse HEAD) # of main: what the workflow checks out
if [ "$last" != "$newest" ] && git merge-base --is-ancestor "$newest" "$last" && ! same "$newest" "$last"; then
  is "$last changes the gate and waits: its run on main is not green"
fi

url=${GATE_URL:-$(node -p 'JSON.parse(require("fs").readFileSync("server/remote.json", "utf8")).rendezvous')}
served=
for n in 1 2 3 4 5 6 7; do # for a minute: a gate that is being replaced gives no answer
  served=$(curl -fsS -m 10 "$url/healthz" 2>/dev/null | sed -n 's/.*"revision":"\([0-9a-f]\{40\}\)".*/\1/p' || true)
  [ -z "$served" ] && [ "$n" != 7 ] || break
  sleep "${GATE_WAIT:-10}"
done
git cat-file -e "$served^{commit}" 2>/dev/null || served= # none answers, or one that nobody knows: it is replaced
if [ -n "$served" ] && [ "$served" != "$commit" ] && git merge-base --is-ancestor "$commit" "$served"; then
  is "the gate answers from $served, which is newer than $commit"; exit 0
fi
# the same one is put there again by hand and each Monday: that is what keeps it from being stopped
if [ "$how" != hand ] && { [ "$how" != day ] || [ "$(date -u +%u)" != 1 ]; } && [ -n "$served" ] && git merge-base --is-ancestor "$served" "$commit" && same "$served" "$commit"; then
  is "nothing the gate is made of changed from $served to $commit, the newest green one"; exit 0
fi
is "$commit is due"
if [ -n "${GITHUB_OUTPUT:-}" ]; then exec >> "$GITHUB_OUTPUT"; fi
printf 'commit=%s\nyes=1\n' "$commit"
