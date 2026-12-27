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

## 6. Third and fourth place on the Season page

Two pages can name a different 3rd and 4th for the same season.

| Page | 3rd and 4th come from |
| --- | --- |
| Power rankings and Draft Center | Playoff seeds. The third-place game never counts |
| Season page, and everything built on its finish (legacy points for third place, trading cards, managers' best and worst seasons) | The third-place game's winner |

They differed in 16 of 30 simulated seasons, only ever in 3rd and 4th. The Season page also doesn't use head-to-head, so teams level on both record and points could be listed in the wrong order there. It doesn't use points against either. Changing the Season page would change numbers already on the live site, so it needs its own approval.

## 7. Championship chances

The Draft Center estimates the final from this season's scores and Elo ratings. In 300 simulated finals it did no better than a coin flip (favorites were given 55% on average and won 50%), so the season finish shows "1st or 2nd" with no percentage. Test any better method the same way before showing one.

## 8. Teams missing from a Sleeper reply

Found in the December 27, 2026 launch audit. If Sleeper answers successfully but leaves teams out, the import saves the season without them. It already refuses a reply with fewer games than are saved, but not one with fewer teams. The next good import repairs it, and the earlier files stay in the repository history.

**Proposed fix**, one line in `importer/import.mjs`: keep the saved season when `s.games.length < prev.games.length || s.teams.length < prev.teams.length`. Needs approval because it changes the importer.

## 9. Grading rookie drafts

Draft grades compare a pick with others near the same spot in every finished draft. Once a rookie draft is graded, that would mix startup picks with rookie picks: pick 1 of a startup draft is a proven star, so every rookie pick would look poor. The two need separate comparisons before the 2027 rookie draft is graded, which happens when the 2027 season ends.

## 10. Dominance, championship seasons and non-champions

Most dominant season measures scoring only. Rankings for the greatest championship season and the most impressive non-champion need formulas, and those need approval first.
