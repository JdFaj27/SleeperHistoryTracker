// Facts about real players, by NFL Draft class. No opinions here: rankings, draft
// ranges and notes live in boards.js. Kept by hand. Nothing on the site looks anything up.
//
// id       ours, permanent, never reused. links holds other services' IDs once they exist.
// year     class in the 2026 season, or null when it wasn't confirmed.
// status   dated history, newest last, never edited: declared, undecided or returning.
//          "undecided" means no decision was found on that date.
// stats    2026 season, only where a source we may use was found. null means not confirmed.
// src      keys of SOURCES below.
export const SOURCES = {
  wiki: { name: 'Wikipedia', note: 'Facts from Wikipedia articles, available under CC BY-SA 4.0.', href: 'https://en.wikipedia.org/wiki/2027_NFL_Draft' },
  nfl: { name: 'NFL.com', note: 'List of players who intend to enter the draft.', href: 'https://www.nfl.com/news/2027-nfl-draft-underclassmen-tracker-which-college-football-players-intend-to-enter' },
  news: { name: 'News reports', note: 'Single facts from public news reports.', href: null } };
const AT = '2026-12-24', D = 'declared', U = 'undecided';
const p = (id, name, pos, college, year, status, honors, stats, src) => ({ id: `cfb27-${id}`, name, pos, college, year, draft: '2027', status: [{ at: AT, is: status }], honors, stats, src, checked: AT, links: { sleeper: null } });
export const PROSPECTS = [
  p('001', 'Drew Mestemaker', 'QB', 'Oklahoma State', 'Redshirt sophomore', D, ['Big 12 Offensive Newcomer of the Year'], null, ['wiki', 'nfl', 'news']),
  p('002', 'CJ Carr', 'QB', 'Notre Dame', 'Junior', U, ['Johnny Unitas Golden Arm Award'], null, ['wiki', 'news']),
  p('003', 'Darian Mensah', 'QB', 'Miami (FL)', 'Redshirt junior', U, ['First-team All-American (AP, WCFF)', 'Heisman finalist'], null, ['wiki', 'news']),
  p('004', 'Austin Simmons', 'QB', 'Missouri', 'Redshirt junior', D, ['Third-team All-SEC'], null, ['wiki', 'nfl']),
  p('005', 'Arch Manning', 'QB', 'Texas', null, U, [], null, ['news']),
  p('006', 'Devon Dampier', 'QB', 'Utah', 'Senior', U, ['First-team All-American (AFCA, FWAA, TSN)', 'Big 12 Offensive Player of the Year', 'Heisman finalist'], '3,329 passing yards (regular season)', ['wiki', 'news']),
  p('007', 'Jadan Baugh', 'RB', 'Florida', 'Junior', U, ['First-team All-SEC'], '1,057 rushing yards', ['wiki']),
  p('008', 'Kewan Lacy', 'RB', 'Ole Miss', 'Junior', U, [], null, ['wiki', 'news']),
  p('009', 'Ahmad Hardy', 'RB', 'Missouri', 'Junior', U, [], '2 carries, 5 yards in 1 game', ['wiki']),
  p('010', 'Isaac Brown', 'RB', 'Louisville', 'Junior', U, ['Second-team All-ACC'], null, ['wiki']),
  p('011', 'Wayshawn Parker', 'RB', 'Utah', 'Junior', U, ['Third-team All-Big 12'], '802 rushing yards (regular season)', ['wiki']),
  p('012', 'Nate Frazier', 'RB', 'Georgia', 'Junior', U, ['Third-team All-SEC'], null, ['wiki']),
  p('013', 'Mark Fletcher Jr.', 'RB', 'Miami (FL)', 'Senior', U, ['Third-team All-ACC'], null, ['wiki']),
  p('014', 'LJ Martin', 'RB', 'BYU', null, U, [], null, ['wiki', 'news']),
  p('015', 'DeSean Bishop', 'RB', 'Tennessee', null, U, ['First-team All-American (On3, The Athletic)', 'Burlsworth Trophy'], '1,215 rushing yards, 13 touchdowns', ['wiki', 'news']),
  p('016', 'Aiden Flora', 'RB', 'Iowa State', 'Redshirt sophomore', U, ['Doak Walker Award', 'Paul Hornung Award', 'First-team All-American (WCFF, CBS, SI)'], null, ['wiki']),
  p('017', 'Dylan Riley', 'RB', 'Boise State', null, U, ['Second-team All-American (WCFF)'], null, ['wiki', 'news']),
  p('018', 'Hollywood Smothers', 'RB', 'Texas', null, U, [], null, ['wiki', 'news']),
  p('019', 'Cam Cook', 'RB', 'West Virginia', 'Senior', D, [], null, ['nfl', 'news']),
  p('020', 'Jeremiah Smith', 'WR', 'Ohio State', 'Junior', U, ['First-team All-American (WCFF, CBS, SI)', 'Heisman finalist'], null, ['wiki', 'news']),
  p('021', 'Charlie Becker', 'WR', 'Indiana', 'Junior', D, ['First-team All-American', 'First-team All-Big Ten'], null, ['wiki', 'nfl']),
  p('022', 'Nick Marsh', 'WR', 'Indiana', null, U, [], null, ['wiki', 'news']),
  p('023', 'Cam Coleman', 'WR', 'Texas', 'Junior', U, [], null, ['wiki']),
  p('024', 'Ryan Coleman-Williams', 'WR', 'Alabama', 'Junior', D, [], null, ['wiki', 'nfl']),
  p('025', 'Reed Harris', 'WR', 'Arizona State', null, D, [], null, ['nfl']),
  p('026', 'Jackson Harris', 'WR', 'LSU', null, U, [], null, ['wiki', 'news']),
  p('027', 'Ryan Wingo', 'WR', 'Texas', 'Junior', U, [], '67 catches, 789 yards, 5 touchdowns', ['wiki']),
  p('028', 'Amare Thomas', 'WR', 'Houston', 'Senior', U, ['Second-team All-Big 12'], null, ['wiki']),
  p('029', 'Deuce Alexander', 'WR', 'Ole Miss', null, U, [], null, ['wiki', 'news']),
  p('030', 'Wyatt Young', 'WR', 'Oklahoma State', null, U, [], null, ['wiki', 'news']),
  p('031', 'Jordan Faison', 'WR', 'Notre Dame', 'Senior', U, [], null, ['wiki']),
  p('032', 'Bryant Wesco Jr.', 'WR', 'Clemson', 'Junior', U, [], null, ['wiki']),
  p('033', 'Junior Sherrill', 'WR', 'Vanderbilt', null, D, [], null, ['nfl', 'news']),
  p('034', 'Collin Dixon', 'WR', 'Illinois', 'Senior', D, [], null, ['nfl', 'news']),
  p('035', 'Tre Richardson', 'WR', 'Louisville', 'Senior', D, ['Third-team All-ACC'], null, ['wiki', 'nfl']),
  p('036', 'Jamari Johnson', 'TE', 'Oregon', 'Redshirt junior', U, ['Big Ten Tight End of the Year', 'First-team All-Big Ten'], null, ['wiki']),
  p('037', 'Trey’Dez Green', 'TE', 'LSU', 'Junior', D, [], null, ['wiki', 'nfl']),
  p('038', 'Luke Reynolds', 'TE', 'Virginia Tech', 'Junior', U, ['First-team All-American (AP)'], null, ['wiki', 'news']),
  p('039', 'Andrew Rappleyea', 'TE', 'Penn State', null, D, [], null, ['nfl']),
  p('040', 'Willie Rodriguez', 'TE', 'Kentucky', null, U, [], null, ['news']),
  p('041', 'Peter Clarke', 'TE', 'Temple', null, U, [], null, ['wiki', 'news']),
  p('042', 'Eli Finley', 'TE', 'Louisiana Tech', 'Senior', D, ['First-team All-American (WCFF)', 'Sun Belt Offensive Player of the Year'], null, ['wiki', 'nfl']),
  p('043', 'Jelani Thurman', 'TE', 'North Carolina', 'Redshirt junior', D, [], null, ['wiki', 'nfl']),
  p('044', 'Patrick Overmyer', 'TE', 'Houston', 'Redshirt junior', U, ['First-team All-American (FWAA)', 'First-team All-Big 12'], null, ['wiki']),
  p('045', 'Rocky Beers', 'TE', 'Oklahoma', 'Redshirt senior', U, ['First-team All-American (AFCA, TSN)'], null, ['wiki'])];
