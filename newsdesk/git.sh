#!/usr/bin/env bash
# Moves the Newsroom's encrypted files in and out of GitHub. Used by the workflow and by
# the tests, so what is tested is what runs. It refuses any change that would edit or
# remove something already published.
set -euo pipefail
BRANCH=newsroom-archive
TAG=refs/tags/newsroom-started
: "${BACKUP_DIR:?}"
# Exit code 2 from ls-remote means "no such thing". Any other failure stops the job.
has() { local c=0; git ls-remote --exit-code origin "$1" >/dev/null || c=$?; case $c in 0) return 0;; 2) return 1;; *) echo "GitHub could not be asked. Nothing was changed."; exit 1;; esac; }
who() { git config user.name "league-bot"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"; }

case "$1" in
evidence)
  # Collects every sign that an archive existed before, from places that are stored apart.
  : "${EVIDENCE_DIR:?}"; mkdir -p "$EVIDENCE_DIR"
  if [ "$(git rev-parse --is-shallow-repository)" = true ]; then git fetch -q --unshallow origin; fi
  if has "$TAG"; then git fetch -q --no-tags origin "+$TAG:refs/newsroom/started"; git show refs/newsroom/started:started.json > "$EVIDENCE_DIR/tag" 2>/dev/null || echo unreadable > "$EVIDENCE_DIR/tag"; fi
  if has "refs/heads/$BRANCH"; then echo yes > "$EVIDENCE_DIR/branch"; fi
  if [ -n "$(git log -1 --format=%H -- newsroom/ledger.enc.json newsroom/started.json newsroom/originals)" ]; then echo yes > "$EVIDENCE_DIR/ledger-history"; fi
  last=$(git log -1 --format=%H --diff-filter=AM -- newsroom/status.enc.json); if [ -n "$last" ]; then git show "$last:newsroom/status.enc.json" > "$EVIDENCE_DIR/notes"; fi
  echo yes > "$EVIDENCE_DIR/complete" ;;
save-marker)
  # Once only, and never replaced. Runs after the first item and its backup are both safe.
  [ -e newsroom/started.json ] || { echo "The archive has not been started yet, so there is no marker to save."; exit 0; }
  if has "$TAG"; then git fetch -q --no-tags origin "+$TAG:refs/newsroom/started"; git show refs/newsroom/started:started.json | cmp -s - newsroom/started.json || { echo "Refused: the permanent marker does not match the archive."; exit 1; }; echo "Permanent marker verified."; exit 0; fi
  if [ "${GITHUB_EVENT_NAME:-}" = schedule ]; then echo "Refused: a scheduled run may only save a draft."; exit 1; fi
  who; blob=$(git hash-object -w newsroom/started.json); tree=$(printf '100644 blob %s\tstarted.json\n' "$blob" | git mktree); c=$(git commit-tree "$tree" -m "Newsroom archive started"); git push -q origin "$c:$TAG"
  git fetch -q --no-tags origin "+$TAG:refs/newsroom/started"; git show refs/newsroom/started:started.json | cmp -s - newsroom/started.json || { echo "The permanent marker could not be confirmed."; exit 1; }; echo "Permanent marker saved and verified." ;;
fetch-backup)
  if has "refs/heads/$BRANCH"; then git fetch -q --depth 1 origin "$BRANCH"; git worktree add -q --detach "$BACKUP_DIR" FETCH_HEAD
  else git worktree add -q --orphan -b "$BRANCH" "$BACKUP_DIR"; fi ;;
save-main)
  if [ ! -d newsroom ]; then
    [ -z "$(git ls-files newsroom)" ] || { echo "Refused: the Newsroom folder would be removed."; exit 1; }
    echo "There are no Newsroom files to save yet."; exit 0
  fi
  who; git add -A newsroom site/data/news 2>/dev/null || git add -A newsroom
  if [ "${MODE:-}" != relock ] && git diff --cached --name-status --no-renames -- newsroom/originals newsroom/notices | grep -qv '^A'; then echo "Refused: a published item would be changed or removed."; exit 1; fi
  if git diff --cached --name-status --no-renames -- newsroom/started.json | grep -qv '^A'; then echo "Refused: the permanent marker never changes."; exit 1; fi
  if git diff --cached --name-status --no-renames -- newsroom/ledger.enc.json newsroom/status.enc.json | grep -q '^D'; then echo "Refused: the ledger or notes would be removed."; exit 1; fi
  # A scheduled run may only save the draft and the job's own notes.
  if [ "${GITHUB_EVENT_NAME:-}" = schedule ] && git diff --cached --name-only | grep -qvE '^newsroom/(draft\.enc\.json|status\.enc\.json|sums\.json)$'; then echo "Refused: a scheduled run may only save a draft."; exit 1; fi
  if git diff --cached --name-only | grep -qvE '^(newsroom|site/data/news)/' || [ -n "$(git status --porcelain -- site/data/league.enc.json site/data/archive.enc.json site/data/corrections.enc.json)" ]; then echo "Refused: a file outside the Newsroom would change."; exit 1; fi
  git diff --cached --quiet && exit 0
  git commit -q -m "Update encrypted newsroom"; git pull -q --rebase; git push -q ;;
save-backup)
  who; main=$PWD; cd "$BACKUP_DIR"; git add -A; git diff --cached --quiet && exit 0
  if git diff --cached --name-status --no-renames | grep -qv '^A'; then echo "Refused: the backup only ever gains files."; exit 1; fi
  if git diff --cached --name-only | grep -qvE '^set-[0-9]{3}/'; then echo "Refused: an unexpected file is in the backup."; exit 1; fi
  git commit -q -m "Back up encrypted newsroom"; new=$(git rev-parse HEAD); cd "$main"; git push -q origin "$new:refs/heads/$BRANCH" ;;
check-backup)
  # Reads the backup again from GitHub and proves it matches the main copy.
  if [ ! -e newsroom/ledger.enc.json ]; then echo "The archive has not been started yet. There is no backup to verify."; exit 0; fi
  has "refs/heads/$BRANCH" || { echo "The backup is missing."; exit 1; }
  fresh=$(mktemp -d); git fetch -q --depth 1 origin "$BRANCH"; git archive FETCH_HEAD | tar -x -C "$fresh"; node newsdesk/verify.mjs . "$fresh" ;;
*) echo "Unknown step."; exit 1 ;;
esac
