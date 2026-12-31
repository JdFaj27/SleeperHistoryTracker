# League Hall of Fame

A private history and analytics site for one Sleeper league. It costs nothing to run and uses no outside code packages.

## Set it up (about 10 minutes, once)

1. On GitHub, create a new **public** repository with no README. Free GitHub accounts can only publish sites from public repositories. "How your league stays private" below explains why this is safe.
2. Upload everything in this folder, including the hidden `.github` folder, to the `main` branch.
3. Open **Settings > Secrets and variables > Actions** and add two repository secrets:
   - `LEAGUE_ID`: your Sleeper league number
   - `LEAGUE_PASSCODE`: the passcode members will type. Use at least four random words that aren't an inside joke.
4. Open **Settings > Pages** and set Source to **GitHub Actions**.
5. Open **Actions > Update league > Run workflow**.

When the run turns green, your address is `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`. Send members the address and the passcode **in separate messages**.

## Keep it updated

- **During the season:** it updates itself every Wednesday from September to January.
- **Any time:** Actions > Update league > Run workflow.
- **New season:** renew the league in Sleeper as usual. The importer finds the new league by itself, so `LEAGUE_ID` never needs changing.
- **Each September:** GitHub switches off schedules in public repositories after 60 days without activity. If the Actions page says the schedule is disabled, press Enable.
- **After late stat corrections:** run the workflow with "Re-download every season" ticked.

Seasons are stored by year and replaced, never added twice. Finished seasons are kept as they are. If Sleeper ever returns less than is already saved, the saved version stays. Every earlier version also remains in the repository's history.

## Try a branch with your real league before merging

Every branch carries the same locked league files as the live site, so you can open one on your own computer. Nothing is published, and nothing is downloaded from Sleeper.

1. On GitHub, switch to the branch, then choose **Code > Download ZIP** and unzip it.
2. Open a terminal in that folder and run `node test/serve.mjs`. It needs Node 20 or later.
3. Open `http://127.0.0.1:8080` and enter the league passcode. The league is unlocked only in your browser.
4. Press Ctrl+C in the terminal when you're done, and delete the folder.

Known improvements waiting for approval are in [FOLLOW-UPS.md](FOLLOW-UPS.md).

## The Newsroom

A private league newspaper. By default it runs only when someone presses **Actions > Newsroom > Run workflow**. A daily check is prepared but switched off.

| Choice | What it does |
|---|---|
| `check` | Proves the archive is intact and handles commissioner requests |
| `draft` | Writes an encrypted draft that isn't on the site, or skips the day |
| `approve` | Publishes that exact draft. Needs its approval code |
| `relock` | Moves the archive to a new passcode |
| `rebuild-backup` | Recreates a missing backup or permanent marker, after checking every original |
| `restore-notes` | Brings back a missing notes file from the repository history or the backup |

**Every edition needs approval.** No choice publishes on its own.

1. Run `draft`.
2. On GitHub, open `newsroom/draft.enc.json` and choose **Download raw file**. Open your saved copy of `newsdesk/reader.html` in Chrome or Edge and choose that file.
3. Read the whole draft and copy its approval code.
4. Run `approve` and paste the code.

The code is a fingerprint of the entire draft. If anything in the draft changes, or a new draft replaces it, the old code stops working. Running `draft` again keeps the same draft and code only when the news and every fact are the same. A draft lasts three days. The code can't tell who pressed the button, so keep write access to the repository limited.

**Sources.** Sleeper, read twice per run with read-only requests, and the league database this site already holds. No AI, outside news, projections service or paid service is used. Sentences are fixed templates in `newsdesk/stories.mjs`.

**Before a story runs,** every name and number in it is looked up again by separate code (`newsdesk/facts.mjs`). A story is held if anything can't be confirmed, if the two sides of a trade don't match, if rosters disagree, if a pick's ownership can't be explained, or if the scores failed the import's own checks. Stories held for a week are listed on the Newsroom desk page.

**Weeks are always stated.** Standings, records and season statistics say which week they run through. If a finished week hasn't been imported, they are left out. A trade still runs without them, and previews wait.

**When there is a draft.** News on any day. Recaps appear once a week's scores are saved, including weeks whose import was late, each with the standings as they stood that week. Previews appear from Thursday. Quiet offseason days may get an outlook: at most two in seven days, never on consecutive days, and never the same one twice. Otherwise the day is skipped and no file changes.

**The projection** pulls each team's regular-season average toward the league average by four weeks, then compares the two using the league's usual weekly spread. It ignores injuries, byes and lineup choices. Confidence is Low below eight weeks and never above Medium.

### What is and isn't kept

Originals are written once to `newsroom/originals` and never edited. Corrections and withdrawals are separate notices. Each item is fingerprinted in an encrypted ledger that links to the item before it, and a verified copy goes to the `newsroom-archive` branch.

**This is not a complete roster history.** Daily taxi-squad moves, injured-list moves and player statuses are looked up during a run and discarded. They can't be rebuilt later. A status shown in an article is only what Sleeper listed that morning.

**Withdrawn doesn't mean secret.** A withdrawn article leaves the site, but someone with the passcode and technical skill could open the original from this public repository.

### Rookie draft order

Linear, three rounds, the same order in each. Slots 1 to 4 are the non-playoff teams, worst first, by record, then points for, then head-to-head. Slot 5 is the lower-seeded semifinal loser, 6 the higher-seeded one, 7 the runner-up and 8 the champion. Consolation and third-place games never count.

Three or more tied teams are ordered only where every reading of the head-to-head results agrees. Anything else waits for the commissioner on the Newsroom desk page, as does a record or points total that differs from Sleeper's own.

**Points against is never used.** Sleeper breaks ties with it, but it can't decide a place or trigger a review here. If Sleeper seeded two level teams differently for the playoffs, the games stand as played and head-to-head still ranks the two teams.

The desk page shows nothing about the order until the season is complete.

### The permanent marker

When the first item is published, the job writes `newsroom/started.json` and saves the same text as a Git tag named `newsroom-started`. It holds a random value and a fingerprint tied to the archive's first entry, and reveals nothing. Every run also looks at the repository's history, the backup branch and the notes. The job treats the repository as new only if **all** of them show that nothing was ever here.

After the first edition, add a ruleset (Settings > Rules > Rulesets) that blocks deleting or updating the `newsroom-started` tag, and one that blocks deleting or force-pushing `main` and `newsroom-archive`.

### If the Newsroom stops

- **Red run:** open it and read the last line. Nothing was published. Run `check` again after a few minutes.
- **"The archive has not been started yet":** normal before the first edition. Nothing is claimed about articles or backups until some exist.
- **"RECOVERY REQUIRED":** something that existed before is gone. Nothing was changed, and the message names what is missing. Don't make a draft. Follow [RESTORE.md](RESTORE.md).
- **"The archive and its backup disagree":** don't run anything else. Compare both with an offline copy.
- **Schedules switched off by GitHub:** GitHub does this in public repositories after 60 days without activity, and doesn't say what counts as activity. Don't rely on automatic commits to prevent it. Open Actions, select each workflow, choose **Enable workflow**, then **Run workflow**. This applies to **Update league** too.

### The daily check (switched off)

To turn it on, edit `.github/workflows/newsroom.yml` on GitHub and remove `# ` from the three marked lines. Make the edit yourself, because GitHub sends failure emails to whoever last changed the schedule. To turn it off, put the `# ` back.

It runs once a day at 11:15 AM Eastern all year, and can only write a draft. It never publishes, updates the website, handles desk requests or changes the archive.

- **The weekly import** runs Wednesdays at 14:23 UTC: 10:23 AM Eastern in daylight time, 9:23 AM in standard time. That leaves 52 or 112 minutes. GitHub can delay or drop either run.
- **Late or failed import:** transactions are still covered. Statistics from an incomplete week are left out, and recaps and previews wait. The reader shows a warning. Missed recaps are written after the next successful import.
- **Failed check:** nothing is saved. The next day covers the same news once.
- **Unapproved drafts:** each draft is rebuilt from everything not yet published. Trades, roster moves, weekly recaps and championship stories stay available until you approve an edition containing them, even after a new season begins, and keep their original season, week and statistics. Previews, status updates and draft-order stories drop out once they're out of date.
- **From February to August** the import doesn't run, so statistics stay as of the last one. Transactions and picks still come from Sleeper daily.

To rebuild everything from a saved ZIP, see [RESTORE.md](RESTORE.md).

## Player careers and rings

**Stats > Player careers** shows every player who has been on a roster since 2026. **Stats > Rings** shows each championship roster and the checks behind it. Both are worked out in your browser from the encrypted files the weekly import already saves. They add no new files, workflows or downloads from Sleeper.

- **Players are tracked by Sleeper ID**, so two players with the same name are never mixed up.
- **A fantasy season** means at least one regular-season or championship-bracket week on a roster in this league. It is not NFL experience.
- **Fantasy points** are points scored while starting. Bench points are shown separately.
- **Consolation games never count**, including the third-place game: not in starts, points, averages, weeks rostered, seasons, teams or leaderboards.
- **Rings** go to everyone on the champion's roster at the end of the final: starters, bench, injured reserve and taxi squad. Points don't matter. Every page that shows a player's rings, including Greatest players, reads the same records.

### Provisional, on hold and confirmed

| Status | Meaning |
|---|---|
| Provisional | The champion is known, but at least one check is still waiting |
| On hold | Two sources disagree about the champion or the score. No rings are given |
| Confirmed | All five checks passed, including a second look about a week later |

**Rings can't be confirmed yet.** Nothing in this version records a second look, so every ring stays provisional.

### Room for later awards

Rings are stored in a shared award format (`site/js/awards.js`) that later awards can use without changing the records: name, category, season, week, position, player ID, official or statistical, automatic or manual, method, supporting numbers, ties, tiebreak rule, status and evidence. No other player award is calculated by it yet. Rookie of the Year and past positions first need data the site doesn't save: each player's NFL rookie season and his position in each season.

### What the records can't show

- **Missing weeks:** they're labeled, and totals get a plus sign meaning "at least". They're never counted as zero.
- **Past injured-reserve and taxi weeks:** Sleeper only shows current ones. If its weekly rosters turn out to leave those players out, the page says so and marks weeks rostered as minimums.
- **NFL games played:** a score other than zero proves a player took the field. A zero stays unknown.
- **Offseason moves:** the import doesn't run from February to August, and a finished season is reused as saved. A change of team without a transaction is shown as exactly that.

## Power Rankings

**League > Power rankings** answers three separate questions about each team. It uses the saved scores (already in your league's scoring), current rosters, lineup rules and pick owners. It needs no import change.

- **Current strength:** the best legal lineup the roster could start today, in points a week. Injured reserve and taxi players are left out.
- **Long-term value:** half player scoring above a free pickup, bench included, and half draft picks.
- **Overall dynasty:** half of each.
- **Contender, middle or rebuilding:** current strength compared with this league. It describes the roster, not the manager's plans.
- **Games counted:** regular season and championship bracket only, the same rule as Player Careers. Consolation and third-place games are left out of player scoring, the free-pickup baseline and the Draft Center's team needs. `test/strength.mjs` proves changing those scores changes nothing.
- **Power ranking range:** each rank is redone 300 times with the weeks drawn again and the model's choices changed. Wide ranges mean teams are close. It isn't a season finish.
- **Season finish:** a separate line, read from the draft order (slot 8 is the champion, slot 1 is last), so it always matches the Draft Center. Settled places are exact, and finalists show "1st or 2nd". Before the regular season and bracket are set it says "Not decided yet", because the remaining schedule isn't saved. A tie the league's rules can't settle is marked for commissioner review. It isn't an input to the rankings. The one existing link is that next year's pick values use the draft order, so the final can move the finalists' pick value slightly.
- **3rd and 4th:** the two semifinal losers in playoff seed order: record, points for, then head-to-head. The third-place game never counts.

**Limits:** player ages aren't saved, so older and younger rosters look the same. Nothing is projected. Newly drafted rookies count for nothing until they score. Pick values fall 10% per pick and 15% per year, which are judgment calls kept in `MODEL` in `site/js/power.js`.

| File | What it does |
| --- | --- |
| `site/js/power.js` | The model. Knows nothing about one league |
| `site/js/strength.js` | Which scores count, and the free-pickup baseline |
| `site/js/views-power.js` | Reads the league for the model, and explains the results |

## Draft Center

**Moves > Draft Center** runs mock drafts for the three-round rookie draft. Mocks are made in your browser, kept in memory only and never saved as league history.

**The rookies are real 2027 prospects, kept by hand.** No outside service is contacted. The made-up class is used only in tests.

### The rookie database

| File | What it holds |
| --- | --- |
| `site/js/prospects.js` | Facts: permanent ID, name, position, college, class, dated draft status, honors, sources |
| `site/js/boards.js` | Opinions: every published ranking version, oldest first |
| `site/js/rookie-board.js` | The board format, checks, comparisons and the starter formula |

- **Updating rankings:** in **Rookie rankings**, choose **Make your own order**, move players, then **Download this board**. Add the result to `boards.js` as a new version with a new date, and add its fingerprint to `test/rookie-board.mjs`. Never edit an old version: a test fails if one changes.
- **Updating a player:** add a new dated line to his `status`. Set it to `returning` and he leaves the mocks but keeps his history.
- **Three separate opinions:** talent rank, fantasy rank (one for one-quarterback leagues, one for two) and projected NFL range.
- **Other managers:** every board records whose it is, so a manager's own board uses the same format. Saving one for everybody needs somewhere to store it, which isn't built.
- **Where facts may come from:** Wikipedia (CC BY-SA 4.0, credited on the page), schools, awards and single facts from news reports. Don't copy another site's rankings, grades or tables.
- **These files are public.** Anyone who finds this repository can read them. Never put league information in them.

- **Live mock draft:** draft for one or more teams while the model picks for the rest.
- **Randomized mocks:** every mock has a code, such as `481203-15.10.50-6B4C6`. It holds the mock number, the settings and a short check on the players and order. Opening the code rebuilds the same mock.
- **Simulation results:** 10 to 10,000 mocks, with 1,000 as the default.
- **Draft pick tracker:** the next order and three years of pick owners. Each slot is marked **Confirmed**, **Set by results**, **Projected** or **Needs a decision**. When only the championship game is left, slots 7 and 8 read "Loser" and "Winner of the championship game" with no percentages. Mocks still assume the likelier winner. The Newsroom keeps its own rule and still hides an unfinished order.
- **Historical results:** rookie drafts from 2027 on. The 2026 draft was the startup draft and isn't counted.

**How the model picks:** each player has a value from 0 to 100. Team need and scarcity add a limited number of points, so need can swap similar players but can't lift one past a clearly better player.

Pick owners are only as current as the last import, and no import is scheduled from February to August. Once the league is renewed in Sleeper, pick owners, rosters and team needs come from the new season as soon as an import includes it, even before its first game. The new third year of picks appears after that year's rookie draft, or sooner if one of those picks is traded.

A live mock keeps the settings it started with. Choose **Start over** to use new ones.

| File | What it does |
|---|---|
| `site/js/mock-engine.js` | The mock engine. It knows nothing about this league |
| `site/js/draft-rules.js` | This league's order, picks and team needs, handed to the engine |
| `site/js/rookie-sources.js` | Optional ranking sources and their credit links |
| `site/js/sample-rookies.js` | The made-up class |

## Correct something

On the site, open **Data > Commissioner corrections**. You can set real names, merge two accounts, record a mid-season handover, fix a score or final place, and give awards. Then download the corrections file and upload it to `site/data`, replacing the old one. Sleeper's own data is never overwritten.

## How your league stays private

**What happens to the data.** GitHub runs the importer on its own servers. It downloads your league, compresses it, and encrypts it with AES-256-GCM before anything is saved. The key is worked out from your passcode with 600,000 rounds of PBKDF2 and a fresh random salt. Only the scrambled result is saved. When a member types the passcode, their own browser does the unlocking. The passcode is never sent anywhere and is held only in that page's memory, so it has to be typed again after a refresh.

**What a stranger can see:** the website's code, the locked files and their size, when they were updated, the number of seasons and checks shown in the run logs, your GitHub username, and the repository name. Pick a repository name that doesn't identify the league.

**What a stranger can't see without the passcode:** league name, manager names, team names, scores, trades, drafts, awards or your corrections.

**Where the secrets live.** `LEAGUE_ID` and `LEAGUE_PASSCODE` are GitHub secrets. They are not in the code and GitHub hides them in logs. The importer's log prints counts and fixed messages only. Unexpected errors are reduced to a type and a line number, so replies from Sleeper can't end up in a public log.

**The safety check.** Before anything is saved, and again before anything is published, every file in `site` is checked. Website code must match the approved fingerprints in `site-manifest.json`. The three data files must be genuinely encrypted. Any other file stops the release, whatever it is called.

**What this does not protect against:**

- *A weak passcode.* Anyone can download the locked file and guess offline for as long as they like. Random words matter.
- *A member sharing it.* Everyone uses one passcode, so you can't tell who passed it on or remove one person without changing it.
- *Sleeper itself.* Sleeper's API needs no login. Anyone who has your league ID can read the same raw data from Sleeper directly. It can also list a user's leagues from their Sleeper username, so anyone who knows or guesses a member's username can find the league ID. Encryption here can't change that. Keep the ID out of public posts, and avoid using the same username on GitHub and Sleeper.
- *Trading card images.* A saved card is an ordinary picture showing one manager's name, team and stats. It leaves out the league's name and every other manager's name.
- *Files you export.* Downloads from the Data page are not encrypted. Never upload them to the repository. The safety check stops them being published on the site, but files you upload to GitHub by hand are public as soon as they arrive.
- *A shared device.* The site never saves the passcode, but the browser may offer to. Decline on a device other people use, and close the page when you finish.
- *Your GitHub account.* Anyone who can edit the repository could change the site to capture passcodes. Turn on two-factor authentication.

Manager avatars load from Sleeper's image server, which can see a browser's address and which avatars it asked for. Nothing else is loaded from another company.

### Changing the passcode

1. Copy the current passcode into a new secret named `LEAGUE_PASSCODE_OLD`.
2. Update `LEAGUE_PASSCODE`.
3. Run **Update league** and check that the site opens.
4. If the Newsroom has published anything, run **Newsroom** with `relock`. It proves every article is unchanged before switching.
5. When both have finished, delete `LEAGUE_PASSCODE_OLD`. Keep the old passcode in a password manager, because older offline copies still need it.

Older locked versions stay in the repository's history and still open with the old passcode. If it truly leaked, make a new repository and delete the old one.

## Limits in Sleeper's data

- History goes back only as far as Sleeper's chain of renewed leagues.
- Sleeper reports each team's owner at the end of the season, not mid-season handovers.
- NFL-wide player stats come from a Sleeper feed that isn't officially documented. If it disappears, draft analysis uses only weeks a player was on a league roster, and the site says so.
- Weekly scores appear once the NFL week is over. This is not a live scoreboard.

The site's Data page lists exactly what was checked and what is missing for your league.

## For maintainers

| Folder | Purpose |
|---|---|
| `importer/sleeper.mjs` | Sleeper requests, season chain, finished-week rules |
| `importer/transform.mjs` | Sleeper responses to one season record |
| `importer/audit.mjs` | Independent check against Sleeper's official standings |
| `importer/import.mjs` | Runs an import, merges with saved history, encrypts |
| `site/js/engine.js` | Every statistic, with no display code |
| `test/honors.mjs` | Checks League MVP and the All-Fantasy team against a separate count from Sleeper’s original replies |
| `site/js/careers.js` | Legacy Score, Luck Index, Finals MVPs and player leaderboards. Only reads results from `engine.js` |
| `site/js/lineups.js` | Bench points and trade impact. Only reads earlier results |
| `site/js/cards.js` | Trading cards: the title rules and the drawing |
| `site/js/draft-order.js` | Rookie draft order, tie rules and pick ownership, shared by the Newsroom and the site |
| `site/js/views-news.js` | Newsroom pages |
| `newsdesk/` | The Newsroom job: reading, writing, validating, archiving, backing up. `verify.mjs` is a separately written checker |
| `newsroom/` | The encrypted archive. Never edit it by hand |
| `site/js/historian.js` | Question answering |
| `site/js/views.js`, `data.js`, `ui.js` | Pages and charts |
| `importer/safe-error.mjs` | Keeps private details out of public logs |
| `test/` | Simulated Sleeper league, automatic checks and the publishing safety check |

`npm test` runs the checks, including `test/careers.mjs`, `test/draft-center.mjs` and `test/newsroom.mjs`. They include `test/baseline.json`, fingerprints of every original statistic, so an accidental change to an existing number fails. After an intended change to anything in `site` other than its data files, run `npm run seal` and commit `site-manifest.json`, or publishing will stop.

GitHub Actions are pinned to exact commits and Node to an exact version. There are no other packages. To upgrade an action, replace its commit and the version beside it.

 To preview with made-up data: `node test/demo.mjs preview`, then `node test/serve.mjs preview`, passcode `demo league passcode`. `node test/demo-careers.mjs preview` does the same with a made-up dynasty league. `node test/demo-draft.mjs preview` adds traded picks for the Draft Center.

To add another platform or sport, write a new client and transform that produce the same season record. The rest of the site only reads that record.
