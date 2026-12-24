# Known follow-ups

Nothing here is built or approved. Each item needs its own approval, branch and review. Decided December 24, 2026: revisit after the January 7, 2027 analytics release.

## 1. Consolation games in older features

**What's wrong.** Some live features still include consolation and third-place weeks, either in the free-pickup baseline or in the games themselves. The baseline is `replacement` in the saved season, calculated in `importer/transform.mjs` from season totals covering every week.

| Feature | Where | What includes those weeks |
| --- | --- | --- |
| Most valuable players (Greatest players), and "above replacement" on player pages | `rep` in `site/js/careers.js` | The baseline only. Consolation starts are already left out |
| League MVP | `usage`, `mvp` and `repWeek` in `site/js/engine.js` | The baseline **and the consolation starts themselves** |
| Best waiver pickup, and pickup answers in Ask | `pickups` in `site/js/engine.js` | The baseline **and the consolation starts themselves** |
| Draft grades | `vor` in `site/js/engine.js` | The baseline and each drafted player's season total |

**Effect.** Mostly small shifts, but League MVP can change: leaving out consolation starts picked a different MVP in 23 of 60 simulated seasons. That is a rough guide, not a prediction for the real league. Records, standings, rings and Player Careers are not affected.

**Proposed fix.** Use `countedStrength()` in `site/js/strength.js`, which already removes those weeks for the power rankings and Draft Center. League MVP and pickups also need consolation starts filtered out of `usage`. No importer change or new import is needed.

**Before changing it**
- These numbers are already public to the league, so list every award, grade and ranking that would change and review it first.
- `test/baseline.json` and `test/baseline-phase2.json` will need an approved update, because they exist to stop existing numbers changing by accident.
- Decide whether draft grades should leave out consolation weeks, since they judge a player's season, not a team's games.
- Extend `test/strength.mjs` to cover all of them.

## 2. Player ages

Not approved yet. Save Sleeper's birth date during the import, blank when missing. First measure real coverage from Sleeper's public player list. Don't raise `SCHEMA`, or every season would be downloaded again. Show ages before letting them affect any ranking.

## 3. Comparing ranking weights

Let managers try different assumptions. `rate()` in `site/js/power.js` already accepts a different `model`, so the page needs controls, not a new model.

## 4. Rookie boards for each manager

The board format already records an owner. Saving a board for everybody needs somewhere to store it.

## 5. Offseason pick trades

No import is scheduled from February to August, so pick owners go stale until someone runs one.
