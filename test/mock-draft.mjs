// A made-up first dynasty season at a chosen point, with traded rookie picks.
// stage: 'week10', 'semis' (final still to play), 'done'. Nothing here is from a real league.
import http from 'node:http';
import { makeDynasty } from './mock-careers.mjs';
import { handler } from './mock-sleeper.mjs';
export const DEALS = [ // [week, season, round, original team, from, to]
  [3, '2027', 1, 2, 2, 5], [5, '2027', 2, 7, 7, 1], [6, '2028', 1, 4, 4, 8], [8, '2027', 1, 2, 5, 3], [9, '2029', 3, 6, 6, 2]];
export function makeDraftWorld({ stage = 'semis', seed = 11, to = 2026, deals = DEALS, trades = deals } = {}) {
  const live = to > 2026 ? 6 : { week10: 11, semis: 16, done: 17 }[stage];
  const W = makeDynasty({ seed, to, liveWeek: live, script: (a, y, w, ph) => { if (y === 2026 && ph === 'before') for (const [wk, season, round, roster_id, previous_owner_id, owner_id] of trades) if (wk === w) a.trade([], { roster_ids: [previous_owner_id, owner_id], draft_picks: [{ season, round, roster_id, previous_owner_id, owner_id }] }); } });
  const played = to > 2026 ? 99 : live - 1, own = new Map(); for (const [wk, season, round, roster_id, previous_owner_id, owner_id] of deals) if (wk <= played) own.set(`${season}-${round}-${roster_id}`, { season, round, roster_id, previous_owner_id, owner_id });
  for (const l of Object.values(W.leagues)) l.tradedPicks = [...own.values()]; if (stage === 'done' && to === 2026) W.leagues['700002026'].league.status = 'complete'; return W;
}
const serve = (W) => { const h = handler(W); return (p) => { const m = p.match(/^\/league\/(\d+)\/traded_picks$/); return m ? W.leagues[m[1]]?.tradedPicks : h(p); }; };
export async function startDraftMock(W) {
  const get = serve(W), srv = http.createServer((q, s) => { const v = get(q.url.split('?')[0]); s.writeHead(v === undefined ? 404 : 200, { 'content-type': 'application/json' }); s.end(JSON.stringify(v ?? null)); });
  await new Promise((r) => srv.listen(0, r)); return { base: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() };
}

// The same league just after Sleeper renews it for 2027: same teams, new league, no games.
// [season, round, original team, from, to], made in the offseason. drafted: the 2027 draft is over.
export const OFFSEASON = [['2027', 1, 4, 4, 6], ['2028', 1, 4, 8, 7], ['2027', 3, 5, 5, 1], ['2027', 3, 5, 1, 2]];
export function makeRenewedWorld({ offseason = OFFSEASON, drafted = false, change = () => {} } = {}) {
  const W = makeDraftWorld({ stage: 'done' }), old = W.leagues['700002026'], own = new Map(old.tradedPicks.map((p) => [`${p.season}-${p.round}-${p.roster_id}`, p])), copy = (v) => structuredClone(v);
  const tx = offseason.map(([season, round, roster_id, previous_owner_id, owner_id], i) => { own.set(`${season}-${round}-${roster_id}`, { season, round, roster_id, previous_owner_id, owner_id }); return { transaction_id: `r${i}`, type: 'trade', status: 'complete', created: Date.UTC(2027, 2, 1 + i), status_updated: Date.UTC(2027, 2, 1 + i), leg: 1, roster_ids: [previous_owner_id, owner_id], adds: null, drops: null, waiver_budget: [], draft_picks: [{ season, round, roster_id, previous_owner_id, owner_id }] }; });
  const N = { ...copy(old), league: { ...copy(old.league), league_id: '700002027', season: '2027', status: drafted ? 'in_season' : 'pre_draft', previous_league_id: '700002026', draft_id: 'd2027', metadata: {} }, winners: [], losers: [], matchups: {}, transactions: { 1: tx }, tradedPicks: copy([...own.values()]) };
  for (const r of N.rosters) r.settings = { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0, fpts_against: 0, fpts_against_decimal: 0, total_moves: 0 };
  const spare = Object.keys(W.players).filter((p) => !N.rosters.some((r) => r.players.includes(p)));
  N.picks = drafted ? Array.from({ length: 24 }, (_, i) => ({ round: Math.floor(i / 8) + 1, pick_no: i + 1, draft_slot: (i % 8) + 1, roster_id: (i % 8) + 1, picked_by: N.rosters[i % 8].owner_id, player_id: spare[i], metadata: {} })) : [];
  N.drafts = [{ draft_id: 'd2027', type: 'linear', status: drafted ? 'complete' : 'pre_draft', start_time: Date.UTC(2027, 7, 24), last_picked: drafted ? Date.UTC(2027, 7, 24, 3) : null, settings: { rounds: 3, teams: 8 } }];
  W.leagues['700002027'] = N; W.state = { season: '2027', league_season: '2027', week: 0, season_type: 'off' }; change(N, W); return W;
}
