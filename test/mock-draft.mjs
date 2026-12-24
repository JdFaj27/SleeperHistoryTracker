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
