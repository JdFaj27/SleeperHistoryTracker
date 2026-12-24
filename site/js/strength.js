// The scores behind player strength, for the power rankings and the Draft Center's team needs.
// Same rule as Player Careers: only regular-season and championship-bracket games count.
// Consolation and third-place games are left out of everything here, including the baseline.
import { bestLineup } from './lineups.js';
const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], WRRB_WRT: ['RB', 'WR'], IDP_FLEX: ['DL', 'LB', 'DB'] }, RESERVE = new Set(['BN', 'IR', 'TAXI']);
export const countsForStrength = (type) => type === 'regular' || type === 'playoff';

// games: each player's scores by week, counted weeks only. A saved zero can mean "didn't
//   play", so it is left out.
// baseline: points a week from the best player left at each position once every team's
//   starting spots are filled. The importer saves a similar number (replacement), but its
//   totals include consolation weeks. Taking each player's own consolation scores back out of
//   his saved season total removes them exactly, with no change to the import.
export function countedStrength(L, s) {
  const type = new Map(L.scores.filter((x) => x.season === s.season).map((x) => [`${x.wk}|${x.r}`, x.type])), games = new Map(), left = new Map();
  for (const w of s.weeks) for (const [r, l] of Object.entries(s.lineups[w] ?? {})) { const ok = countsForStrength(type.get(`${w}|${r}`)); for (const [p, v] of Object.entries(l.x)) {
    if (!ok) { const o = left.get(p) ?? { pts: 0, weeks: 0 }; o.pts += v; o.weeks++; left.set(p, o); } else if (v !== 0) { if (!games.has(p)) games.set(p, {}); games.get(p)[w] = v; } } }
  const slots = (s.settings.positions ?? []).filter((p) => !RESERVE.has(p)), spots = s.teams.flatMap(() => slots), pos = (id) => L.player(id).p;
  const all = Object.entries(s.playerTotals ?? {}).filter(([id]) => pos(id)).map(([id, t]) => { const o = left.get(id), n = s.weeks.length - (o?.weeks ?? 0); return [id, n > 0 ? Math.round(100 * (t - (o?.pts ?? 0))) / 100 / n : 0]; }).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const { chosen } = bestLineup(all, spots, (id, i) => (FLEX[spots[i]] ?? [spots[i]]).includes(pos(id))), baseline = {};
  for (const [id, v] of all) if (!chosen.has(id) && v > 0) baseline[pos(id)] ??= v;
  // Nobody left over at a position (often kickers and defenses): use its lowest starter.
  for (const [id, v] of [...all].reverse()) if (chosen.has(id)) baseline[pos(id)] ??= v;
  return { games, baseline };
}
