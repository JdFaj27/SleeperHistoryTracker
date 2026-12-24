// Power rankings. Three separate questions, never mixed into one claim:
//   now      how strong is the best lineup this roster can start today?
//   later    how much lasting value does the team hold, in players and in draft picks?
//   overall  half of each.
// Everything comes from saved scores, rosters, lineup rules and pick owners. Player ages,
// NFL contracts and future performance aren't saved, so nothing here predicts them.
import { bestLineup } from './lineups.js';

// The choices behind the model, in one place. They are judgments, not measurements, which is
// why every rank also comes with a range that shows how much it depends on them.
export const MODEL = { nowShare: 0.5, playerShare: 0.5, pickFade: 0.9, yearFade: 0.85, prior: 3, minWeeks: 4, half: 0.5, draws: 300, vary: { nowShare: [0.35, 0.65], playerShare: [0.35, 0.65], pickFade: [0.86, 0.94], yearFade: [0.75, 0.95] } };
export const CORE = ['QB', 'RB', 'WR', 'TE'];
const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], WRRB_WRT: ['RB', 'WR'], IDP_FLEX: ['DL', 'LB', 'DB'] };
// A repeatable stream of random numbers, so everyone sees the same ranges.
const uniform = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => (a.length ? sum(a) / a.length : 0);
// How far each value is from the league average, in typical gaps. All equal gives all zero.
// floor: the smallest gap worth calling typical, so near-equal teams aren't pushed apart.
export function spread(l, floor = 0) { const m = mean(l), sd = Math.max(floor, Math.sqrt(mean(l.map((v) => (v - m) ** 2)))); return l.map((v) => (sd > 1e-9 ? (v - m) / sd : 0)); }
const score = (z) => Math.max(0, Math.min(100, 50 + 15 * z)), places = (l) => l.map((v) => 1 + l.filter((x) => x > v + 1e-9).length);

// What a pick is worth beside the first pick of this year's draft, which is 1.
// chances: [{ slot, p }] when the slot is known or projected, otherwise every slot equally.
export function pickValue({ round, ahead, chances }, size, M) {
  const c = chances?.length ? chances : Array.from({ length: size }, (_, i) => ({ slot: i + 1, p: 1 / size }));
  return M.yearFade ** ahead * sum(c.map((x) => x.p * M.pickFade ** ((round - 1) * size + x.slot - 1)));
}

// input: { weeks: [1, 2, …], slots: ['QB', 'RB', …], replacement: { QB: points a week, … },
//   teams: [{ id, players: [{ id, pos, out, games: { week: points } }], picks: [{ round, ahead, chances }] }] }
// out: true for a player who can't be started now (injured list or taxi squad).
function measure(I, M, weeks) {
  const rep = (p) => I.replacement[p] ?? 0, core = CORE.filter((p) => I.slots.some((s) => (FLEX[s] ?? [s]).includes(p)));
  // A few games say little, so everyone starts from three games at replacement level.
  const rate = (p) => { let t = 0, n = 0; for (const w of weeks) if (p.games[w] != null) { t += p.games[w]; n++; } return (t + M.prior * rep(p.pos)) / (n + M.prior); };
  return I.teams.map((t) => {
    const l = t.players.map((p) => ({ ...p, ppg: rate(p) })), pos = new Map(l.map((p) => [p.id, p.pos]));
    // Anyone could add a free agent, so an empty spot counts as a replacement player, not zero.
    const free = I.slots.flatMap((s, i) => { const o = FLEX[s] ?? [s], best = o.reduce((a, b) => (rep(b) > rep(a) ? b : a)); pos.set(`free:${i}`, best); return [[`free:${i}`, rep(best)]]; });
    const B = bestLineup([...l.filter((p) => !p.out).map((p) => [p.id, p.ppg]), ...free], I.slots, (id, i) => (FLEX[I.slots[i]] ?? [I.slots[i]]).includes(pos.get(id)));
    const above = (p) => (core.includes(p.pos) ? Math.max(0, p.ppg - rep(p.pos)) : 0);
    return { id: t.id, players: l.map((p) => ({ ...p, starts: B.chosen.has(p.id), above: above(p) })), lineup: B.total, holes: [...B.chosen].filter((x) => String(x).startsWith('free:')).length, value: sum(l.map(above)), picks: sum(t.picks.map((p) => pickValue(p, I.teams.length, M))) };
  });
}
function combine(T, M) {
  const of = (k, share) => { const l = T.map((t) => t[k]); return spread(l, share * mean(l)); }, now = of('lineup', 0.02), pl = of('value', 0.05), pk = of('picks', 0.05), later = spread(T.map((_, i) => M.playerShare * pl[i] + (1 - M.playerShare) * pk[i]), 0.35), overall = spread(T.map((_, i) => M.nowShare * now[i] + (1 - M.nowShare) * later[i]), 0.35);
  return { now, players: pl, picks: pk, later, overall };
}
export const kindOf = (z, half = MODEL.half) => (z >= half ? 'contender' : z <= -half ? 'rebuilding' : 'middle');

// Position strength: what a team's lineup-worthy players at a position give, by lineup demand.
function positions(I, T) {
  const demand = {}; for (const s of I.slots) { const o = FLEX[s] ?? [s]; for (const p of o) demand[p] = (demand[p] ?? 0) + 1 / o.length; }
  const core = CORE.filter((p) => demand[p] > 0), out = T.map(() => ({}));
  for (const p of core) {
    const give = T.map((t) => { const l = t.players.filter((x) => x.pos === p).map((x) => x.ppg).sort((a, b) => b - a); let left = demand[p], v = 0; for (let i = 0; left > 1e-9; i++) { const k = Math.min(1, left); v += k * Math.max(l[i] ?? 0, I.replacement[p] ?? 0); left -= k; } return v; }), z = spread(give, 0.02 * mean(give)), at = places(give), m = mean(give);
    T.forEach((_, i) => { out[i][p] = { points: give[i], gap: give[i] - m, z: z[i], rank: at[i], word: z[i] >= 0.5 ? 'Strong' : z[i] <= -0.5 ? 'Weak' : 'Average' }; });
  }
  return { core, out };
}

export function rate(I, { model = MODEL, seed = 'power' } = {}) {
  const T = measure(I, model, I.weeks), C = combine(T, model), P = positions(I, T), n = T.length, order = { now: places(C.now), later: places(C.later), overall: places(C.overall), lineup: places(T.map((t) => t.lineup)), players: places(T.map((t) => t.value)), picks: places(T.map((t) => t.picks)) };
  // How steady is each rank? Redo everything with the weeks drawn again at random and the
  // model's own choices moved around. The range holds the middle 80% of the results.
  const seen = T.map(() => ({ now: [], later: [], overall: [] })), kinds = T.map(() => ({})), rnd = uniform(`${seed}|${I.weeks.join()}`);
  for (let k = 0; k < model.draws; k++) {
    const M = { ...model }; for (const [key, [lo, hi]] of Object.entries(model.vary)) M[key] = lo + (hi - lo) * rnd();
    const w = I.weeks.map(() => I.weeks[Math.floor(rnd() * I.weeks.length)]), t = measure(I, M, w), c = combine(t, M);
    for (const q of ['now', 'later', 'overall']) places(c[q]).forEach((r, i) => seen[i][q].push(r)); c.now.forEach((z, i) => { const x = kindOf(z, model.half); kinds[i][x] = (kinds[i][x] ?? 0) + 1; });
  }
  const range = (l, own) => { const s = l.length ? [...l].sort((a, b) => a - b) : [own]; return [Math.min(own, s[Math.floor(0.1 * (s.length - 1))]), Math.max(own, s[Math.ceil(0.9 * (s.length - 1))])]; };
  const teams = T.map((t, i) => { const kind = kindOf(C.now[i], model.half); return { ...t, score: { now: score(C.now[i]), later: score(C.later[i]), overall: score(C.overall[i]), players: score(C.players[i]), picks: score(C.picks[i]) }, z: { now: C.now[i], later: C.later[i], players: C.players[i], picks: C.picks[i] }, rank: Object.fromEntries(Object.entries(order).map(([k, l]) => [k, l[i]])), range: Object.fromEntries(['now', 'later', 'overall'].map((q) => [q, range(seen[i][q], order[q][i])])), kind, sure: model.draws ? (kinds[i][kind] ?? 0) / model.draws : 1, positions: P.out[i] }; });
  return { teams, n, core: P.core, early: I.weeks.length < model.minWeeks, weeks: I.weeks.length, mean: { lineup: mean(T.map((t) => t.lineup)), value: mean(T.map((t) => t.value)), picks: mean(T.map((t) => t.picks)) } };
}
