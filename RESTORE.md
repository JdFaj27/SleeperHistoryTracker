# Recovering the Newsroom or the whole site

## If the Newsroom says RECOVERY REQUIRED

Nothing was changed by the run that said it. Don't make a new draft. Find out what happened first, for example by looking at recent commits.

| Message says | What to do |
|---|---|
| The notes file is missing | Run the Newsroom workflow with **restore-notes** |
| The backup is missing | Run it with **rebuild-backup**. Every original is checked first |
| The marker is missing | Run it with **rebuild-backup** |
| The marker was altered | Stop. Compare the archive with an offline copy using the reader. If the tag is wrong but the archive is right, delete the `newsroom-started` tag and run **rebuild-backup** |
| An archive existed here before, but it is missing now | Put the `newsroom` and `site/data/news` folders back, by one of the routes below |

**Route 1, from history (best):** on a computer with Git, find the last good commit with `git log -- newsroom/ledger.enc.json`, then run `git checkout <commit>~1 -- newsroom site/data/news` for the commit just before the deletion. Commit and push.

**Route 2, from the backup branch:** download the `newsroom-archive` branch and the `main` branch, then in the main folder run `LEAGUE_PASSCODE="..." node newsdesk/run.mjs from-backup <backup folder>`. It checks the backup, rebuilds the folder and refuses to touch an archive that is already there. Upload the two folders. This returns published articles exactly, and the notes as they stood at the last edition.

**Route 3, from an offline copy:** copy both folders from the ZIP.

Then run **rebuild-backup**, followed by **draft**.

# Rebuilding the whole site from an offline copy

Use this if the repository or the GitHub account is lost. You need three things: a ZIP of the repository, the passcode that was in use when it was saved, and your Sleeper league number.

**The passcode can't be recovered.** Keep current and past passcodes in a password manager. Each ZIP opens only with the passcode from its own time.

## 1. Check the copy first

Unzip it. Open `newsdesk/reader.html` in Chrome or Edge, choose the `newsroom` folder and enter the passcode. It checks every article against the ledger and lets you read them all.

With Node installed, `LEAGUE_PASSCODE="..." node newsdesk/verify.mjs` does the same check.

## 2. Rebuild

| Item | What to do |
|---|---|
| Repository | Create a **public** repository whose main branch is `main`. Upload everything, including the hidden `.github` folder. GitHub's website limits how many files go in one upload, so GitHub Desktop is easier for a large archive |
| `LEAGUE_ID` | Settings > Secrets and variables > Actions. Your Sleeper league number |
| `LEAGUE_PASSCODE` | Same page. The passcode the ZIP was saved with |
| Website | Settings > Pages > Source: **GitHub Actions** |
| Workflows | On the Actions tab, enable workflows and confirm that **Update league** and **Newsroom** are listed |
| Backup branch and marker | Actions > Newsroom > Run workflow > **rebuild-backup**. It rechecks every original before copying |
| Branch protection | Settings > Rules > Rulesets. Add a rule for `main` and `newsroom-archive` that restricts deletions and blocks force pushes, and a tag rule for `newsroom-started` that restricts deletions and updates |
| Schedule | Leave the Newsroom schedule off until everything above works. If you turn it on, make that edit yourself, so GitHub sends failure emails to you |
| Account | Turn on two-factor sign-in |

`LEAGUE_PASSCODE_OLD` is needed only while changing the passcode.

## 3. Confirm

Run **Newsroom** with **check**, then run **Update league**. Open the site and browse the Newsroom archive.

## What a ZIP doesn't hold

- The repository's change history and the older backup branches
- Anything published after it was saved
- Secrets and settings, listed above

The web address changes if the username or repository name does.
