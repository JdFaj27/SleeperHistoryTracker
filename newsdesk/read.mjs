// Reads what the Newsroom needs from Sleeper, twice, and keeps it in memory only.
// It cannot save league data: it has no code that writes files, and nothing here is
// connected to the importer's run. A failed read is a failure, never "nothing happened".
//
// Daily taxi-squad, injured-list and player-status history is NOT kept. These are looked
// up for the current run and then discarded.
import { SafeError } from '../importer/safe-error.mjs';
import { Sleeper } from '../importer/sleeper.mjs';
import { canonical } from './archive.mjs';

const need = (ok) => { if (!ok) throw new SafeError('Sleeper’s reply was incomplete. Nothing was published.'); };
const isList = (v) => Array.isArray(v);

async function snapshot(api, id) {
  const league = await api.get(`/league/${id}`); need(league && league.league_id && league.season && league.status);
  const [users, rosters, traded, drafts] = [await api.get(`/league/${id}/users`), await api.get(`/league/${id}/rosters`), await api.get(`/league/${id}/traded_picks`), await api.get(`/league/${id}/drafts`)];
  need([users, rosters, traded, drafts].every(isList) && rosters.length === league.total_rosters && rosters.every((r) => Number.isInteger(r.roster_id)));
  const tx = []; for (let w = 1; w <= 18; w++) { const l = await api.get(`/league/${id}/transactions/${w}`); need(isList(l)); tx.push(...l); }
  return { league, users, rosters: rosters.map((r) => ({ roster_id: r.roster_id, owner_id: r.owner_id, players: r.players ?? [] })), traded, tx, drafts: [] , _drafts: drafts };
}

export async function readSleeper({ leagueId, base, gapMs, between = 20000, skipPlayers = false, fromSeason = null }) {
  if (!/^\d{6,25}$/.test(leagueId ?? '')) throw new SafeError('LEAGUE_ID is missing or is not a Sleeper league number.');
  const api = new Sleeper(base, gapMs), state = await api.get('/state/nfl'); need(state?.season && state.season_type);
  // Sleeper gives a renewed league a new ID each season, so follow it forward.
  // Every season since the Newsroom began is read, so a move that is still waiting for
  // approval is never lost when the league renews.
  let id = leagueId; const chain = [], years = [];
  for (let i = 0; i < 30; i++) {
    const lg = await api.get(`/league/${id}`); need(lg?.season); chain.push(id); years.push(String(lg.season)); if (+lg.season >= +(state.league_season ?? state.season)) break;
    const users = await api.get(`/league/${id}/users`); need(isList(users)); let next = null;
    for (const u of users) { const l = await api.get(`/user/${u.user_id}/leagues/nfl/${+lg.season + 1}`); need(isList(l) || l === null); next = (l ?? []).find((x) => String(x.previous_league_id) === String(id)); if (next) break; }
    if (!next) break; id = String(next.league_id);
  }
  // Sleeper asks for its full player list at most once a day. On import days the weekly
  // import has just fetched it, so names come from the league file instead.
  const ids = chain.filter((_, i) => i >= chain.length - 2 || (fromSeason && years[i] >= fromSeason)), players = skipPlayers ? {} : await api.get('/players/nfl'); need(skipPlayers || (players && Object.keys(players).length > 200));
  const once = async () => { const out = []; for (const x of ids) out.push(await snapshot(api, x)); const cur = out.at(-1).league, wk = Number(state.week); out.matchups = state.season_type === 'regular' && String(cur.season) === String(state.season) && wk >= 1 && wk <= 18 ? await api.get(`/league/${cur.league_id}/matchups/${wk}`) : []; need(isList(out.matchups)); return out; };
  const one = await once(); if (between) await new Promise((r) => setTimeout(r, between)); const two = await once();
  const strip = (s) => canonical([s.map(({ _drafts, ...x }) => [x.league.status, x.rosters, x.traded, x.tx]), s.matchups.map((m) => [m.roster_id, m.matchup_id])]);
  if (strip(one) !== strip(two)) throw new SafeError('Sleeper’s data changed between two reads. Nothing was published. The next run will try again.');
  const cur = two.at(-1); for (const d of cur._drafts) { const full = await api.get(`/draft/${d.draft_id}`); need(full?.status); cur.drafts.push(full); }
  return { state, players, leagues: two.map(({ _drafts, ...x }) => x), current: cur, matchups: two.matchups, calls: api.calls };
}
