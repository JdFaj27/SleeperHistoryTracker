#!/usr/bin/env bash
# Moves the Newsroom's encrypted files in and out of GitHub. Used by the workflow and by
# the tests, so what is tested is what runs. It refuses any change that would edit or
# remove something already published.
set -euo pipefail
BRANCH=newsroom-archive
: "${BACKUP_DIR:?}"
who() { git config user.name "league-bot"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"; }

case "$1" in
fetch-backup)
  # Exit code 2 means the branch does not exist. Anything else is a failure, not "no backup".
  code=0; git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null || code=$?
  if [ "$code" = 0 ]; then git fetch -q --depth 1 origin "$BRANCH"; git worktree add -q --detach "$BACKUP_DIR" FETCH_HEAD
  elif [ "$code" = 2 ]; then git worktree add -q --orphan -b "$BRANCH" "$BACKUP_DIR"
  else echo "GitHub could not be asked about the backup. Nothing was changed."; exit 1; fi ;;
save-main)
  who; git add -A newsroom site/data/news 2>/dev/null || git add -A newsroom
  if [ "${MODE:-}" != relock ] && git diff --cached --name-status --no-renames -- newsroom/originals newsroom/notices | grep -qv '^A'; then echo "Refused: a published item would be changed or removed."; exit 1; fi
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
  git ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1 || { [ ! -e newsroom/ledger.enc.json ] && exit 0; echo "The backup is missing."; exit 1; }
  fresh=$(mktemp -d); git fetch -q --depth 1 origin "$BRANCH"; git archive FETCH_HEAD | tar -x -C "$fresh"; node newsdesk/verify.mjs . "$fresh" ;;
*) echo "Unknown step."; exit 1 ;;
esac
