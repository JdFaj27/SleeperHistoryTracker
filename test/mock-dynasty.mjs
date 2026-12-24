// A made-up dynasty league that changes day by day, built on the simulated league.
// Nothing here comes from a real league. Adds future-pick trades, a commissioner edit,
// injuries, a renewed league and a rookie draft.
import http from 'node:http';
import { auditSeason } from '../importer/audit.mjs';
import { managersFrom, transformSeason } from '../importer/transform.mjs';
import { handler, makeWorld } from './mock-sleeper.mjs';

export const LEAGUE = '700002026', NEXT = '700002027';
const DAY = 864e5, W1 = Date.UTC(2026, 8, 9); // Wednesday, September 9, 2026
export const weekOn = (d) => Math.floor((Date.parse(`${d}T12:00:00Z`) - W1) / (7 * DAY)) + 1;
const cache = new Map(), copy = (v) => structuredClone(v);
function base(live, seed) { const k = `${live}:${seed}`; if (!cache.has(k)) cache.set(k, makeWorld({ from: 2026, to: 2026, liveWeek: live, seed, trades: true })); return copy(cache.get(k)); }

// events: [{on, trade|move|edit|injury|renew|draft}] applied when their day has come.
export function worldOn(date, { events = [], seed = 7 } = {}) {
  if (date >= '2027-09-08') return secondSeason(date, { events, seed });
  const wk = Math.max(1, weekOn(date)), W = base(Math.min(17, wk), seed), L = W.leagues[LEAGUE], over = wk >= 17, months = date >= '2027-01-06';
  L.league.settings.type = 2; L.league.total_rosters = 8; W.players = copy(W.players);
  W.state = { season: '2026', league_season: '2026', week: Math.min(18, wk), season_type: months ? 'off' : 'regular' };
  const last = Math.max(0, ...Object.keys(L.matchups).map(Number)); for (const r of L.rosters) r.players = last ? L.matchups[last].find((m) => m.roster_id === r.roster_id).players.slice() : L.picks.filter((p) => p.roster_id === r.roster_id).map((p) => p.player_id);
  if (over) L.league.status = 'complete';
  else if (wk > last) { // the coming week's pairings, with no scores yet
    const a = [1, ...Array.from({ length: 7 }, (_, i) => 2 + ((i + wk) % 7))], seeds = [...L.rosters].sort((x, y) => y.settings.wins + y.settings.ties / 2 - x.settings.wins - x.settings.ties / 2 || y.settings.fpts + y.settings.fpts_decimal / 100 - x.settings.fpts - x.settings.fpts_decimal / 100).map((r) => r.roster_id);
    let pairs = [0, 1, 2, 3].map((i) => [a[i], a[7 - i]]);
    if (wk === 15) { pairs = [[seeds[0], seeds[3]], [seeds[1], seeds[2]], [seeds[4], seeds[7]], [seeds[5], seeds[6]]]; L.winners = [{ r: 1, m: 1, t1: seeds[0], t2: seeds[3], w: null, l: null }, { r: 1, m: 2, t1: seeds[1], t2: seeds[2], w: null, l: null }, { r: 2, m: 3, t1: null, t2: null, w: null, l: null, p: 1 }, { r: 2, m: 4, t1: null, t2: null, w: null, l: null, p: 3 }]; }
    if (wk === 16) pairs = [...L.winners.filter((g) => g.r === 2), ...L.losers.filter((g) => g.r === 2)].map((g) => [g.t1, g.t2]);
    L.matchups[wk] = pairs.flatMap((p, i) => p.map((r) => ({ roster_id: r, matchup_id: i + 1, starters: [], players: L.rosters.find((x) => x.roster_id === r).players, starters_points: [], players_points: {}, points: 0, custom_points: null })));
  }
  L.tradedPicks = []; const own = new Map(), move = (p) => { own.set(`${p.season}-${p.round}-${p.roster_id}`, { season: p.season, round: p.round, roster_id: p.roster_id, previous_owner_id: p.previous_owner_id, owner_id: p.owner_id }); };
  for (const l of Object.values(L.transactions)) for (const t of l) if (t.status === 'complete') (t.draft_picks ?? []).forEach(move);
  let N = null; const cur = () => N ?? L;
  events.filter((e) => e.on <= date).forEach((e, i) => {
    const at = Date.parse(`${e.on}T09:00:00Z`), C = cur(), R = (r) => C.rosters.find((x) => x.roster_id === r), wkKey = N ? 1 : Math.min(18, Math.max(1, weekOn(e.on))), push = (t) => { (C.transactions[wkKey] ??= []).push({ transaction_id: e.id ?? `88${String(i).padStart(4, '0')}`, status: 'complete', leg: wkKey, created: at, status_updated: at, adds: null, drops: null, draft_picks: [], waiver_budget: [], settings: null, ...t }); };
    if (e.move) { const { r, add, drop, bid, type = 'waiver' } = e.move; if (drop) R(r).players = R(r).players.filter((p) => p !== drop); if (add) R(r).players.push(add); push({ type, roster_ids: [r], adds: add ? { [add]: r } : null, drops: drop ? { [drop]: r } : null, settings: bid != null ? { waiver_bid: bid } : null }); }
    if (e.trade) { const adds = {}, drops = {}, set = new Set(); for (const [p, a, b] of e.trade.players ?? []) { adds[p] = b; drops[p] = a; set.add(a).add(b); R(a).players = R(a).players.filter((q) => q !== p); R(b).players.push(p); } const picks = (e.trade.picks ?? []).map(([season, round, roster_id, a, b]) => { set.add(a).add(b); return { season, round, roster_id, previous_owner_id: a, owner_id: b }; }); picks.forEach(move); push({ type: 'trade', roster_ids: [...set], adds, drops, draft_picks: picks, status: e.trade.status ?? 'complete', ...(e.trade.break ?? {}) }); }
    if (e.edit) move({ ...e.edit }); // a commissioner moves a pick with no transaction
    if (e.injury) W.players[e.injury[0]].injury_status = e.injury[1];
    if (e.renew) { N = { league: { ...copy(L.league), league_id: NEXT, season: '2027', status: 'pre_draft', previous_league_id: LEAGUE }, users: copy(L.users), rosters: copy(L.rosters), winners: [], losers: [], matchups: {}, transactions: {}, picks: [], drafts: [{ draft_id: 'd2027', season: '2027', type: 'linear', status: 'pre_draft', settings: { rounds: 3, teams: 8, reversal_round: 0 }, slot_to_roster_id: null, ...(e.renew.draft ?? {}) }] }; W.leagues[NEXT] = N; W.state.league_season = '2027'; }
    if (e.rookies) { N.drafts[0].status = 'complete'; N.league.status = 'in_season'; }
  });
  L.tradedPicks = [...own.values()]; if (N) N.tradedPicks = L.tradedPicks; if (L.drafts[0]) L.drafts[0].season = '2026';
  return W;
}
// The next season in the renewed league: same managers, a finished rookie draft, new games.
const W2 = Date.UTC(2027, 8, 8);
function secondSeason(date, { events, seed }) {
  const old = worldOn('2027-09-07', { events, seed }), wk = Math.floor((Date.parse(`${date}T12:00:00Z`) - W2) / (7 * DAY)) + 1, B = makeWorld({ from: 2027, to: 2027, liveWeek: Math.min(16, wk), seed, trades: true }), N = B.leagues[NEXT], was = old.leagues[NEXT], last = Math.max(0, ...Object.keys(N.matchups).map(Number));
  N.league = { ...N.league, status: 'in_season', previous_league_id: LEAGUE, total_rosters: 8, settings: { ...N.league.settings, type: 2 } }; N.users = was.users; N.rosters.forEach((r, i) => { r.owner_id = was.rosters[i].owner_id; r.players = last ? N.matchups[last].find((m) => m.roster_id === r.roster_id).players.slice() : N.picks.filter((p) => p.roster_id === r.roster_id).map((p) => p.player_id); });
  N.drafts = [{ ...was.drafts[0], status: 'complete' }]; if (wk > last) { const a = [1, ...Array.from({ length: 7 }, (_, i) => 2 + ((i + wk) % 7))]; N.matchups[wk] = [0, 1, 2, 3].flatMap((i) => [a[i], a[7 - i]].map((r) => ({ roster_id: r, matchup_id: i + 1, starters: [], players: N.rosters[r - 1].players, starters_points: [], players_points: {}, points: 0, custom_points: null }))); }
  const own = new Map(was.tradedPicks.map((p) => [`${p.season}-${p.round}-${p.roster_id}`, p])); for (const l of Object.values(N.transactions)) for (const t of l) if (t.status === 'complete') for (const p of t.draft_picks ?? []) own.set(`${p.season}-${p.round}-${p.roster_id}`, p); N.tradedPicks = [...own.values()];
  return { ...B, leagues: { [LEAGUE]: old.leagues[LEAGUE], [NEXT]: N }, stats: { ...old.stats, ...B.stats }, state: { season: '2027', league_season: '2027', week: wk, season_type: 'regular' } };
}
export function serveWorld(W) { const h = handler(W); return (p) => { const m = p.match(/^\/league\/(\d+)\/traded_picks$/); if (m) return W.leagues[m[1]]?.tradedPicks; if (p === '/draft/d2027') return W.leagues[NEXT]?.drafts[0]; return h(p); }; }
export async function startWorld(get) { // get() returns the world, so the day can move on while the server runs
  const S = { hits: 0, tweak: null, calls: [] }, srv = http.createServer((q, s) => { S.hits++; const p = q.url.split('?')[0]; S.calls.push(`${q.method} ${p}`); let v = serveWorld(get())(p); if (S.tweak) v = S.tweak(p, v, S.hits); if (v === undefined) { s.writeHead(404); return s.end('null'); } s.writeHead(200, { 'content-type': 'application/json' }); s.end(typeof v === 'string' && v.startsWith('RAW') ? v.slice(3) : JSON.stringify(v)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); return Object.assign(S, { base: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() });
}
// What the weekly import would have saved on that day.
// The import keeps a finished season exactly as it first saved it. renewed: true is an
// import run by hand after the league was renewed but before its season began.
export function dbOn(date, o = {}) {
  if (date > '2027-01-06') { const first = dbOn('2027-01-06', o), W = worldOn(date, o), N = W.leagues[NEXT]; if (!N || (!o.renewed && date < '2027-09-08')) return first; const s = transformSeason({ ...N, extraUsers: [], drafts: [{ draft: N.drafts[0], picks: N.picks }] }, { state: W.state, players: W.players, stats: W.stats['2027'] ?? {} }); s.audit = auditSeason({ ...N, tradedPicks: N.tradedPicks, extraUsers: [], drafts: [] }, s, W.state); for (const p of s._keep) if (W.players[p]) first.players[p] ??= { n: W.players[p].position === 'DEF' ? `${W.players[p].first_name} ${W.players[p].last_name}` : W.players[p].full_name, p: W.players[p].position, t: '' }; delete s._keep; return { ...first, seasons: [...first.seasons, s], updatedAt: `${date}T14:00:00Z` }; }
  const W = worldOn(date, o), rows = Object.values(W.leagues).filter((l) => l.league.status !== 'pre_draft').map((l) => ({ ...l, extraUsers: [], drafts: [{ draft: l.drafts[0], picks: l.picks }] })), seasons = rows.map((r) => { const s = transformSeason(r, { state: W.state, players: W.players, stats: W.stats[r.league.season] ?? {} }); s.audit = auditSeason(r, s, W.state); return s; }), players = {};
  for (const s of seasons) { for (const p of s._keep) if (W.players[p]) players[p] = { n: W.players[p].position === 'DEF' ? `${W.players[p].first_name} ${W.players[p].last_name}` : W.players[p].full_name, p: W.players[p].position, t: '' }; delete s._keep; }
  return { schema: 1, name: 'Demo League', seasons, managers: managersFrom(rows), players, audit: [], updatedAt: `${date}T14:00:00Z` };
}
