// This league's side of the Draft Center: its order rules, pick owners and team needs, turned
// into the plain lists the mock engine takes. Another league would write its own version of
// this file and keep mock-engine.js as it is.
//
// The order rules themselves stay in draft-order.js, which the Newsroom also uses. This file
// only reads them. It adds a projection, always labeled provisional, for slots still open.
import { draftOrder, ownership, pickYears, replay, sameOwners, standings, ROUNDS, YEARS } from './draft-order.js';
import { pickList } from './mock-engine.js';

// firstRookieDraft: 2026 was the startup draft. Rookie drafts begin in 2027.
export const LEAGUE = { teams: 8, rounds: ROUNDS, type: 'linear', firstRookieDraft: 2027, startupDraft: 2026 };
export const STATUS = { confirmed: 'Confirmed', results: 'Set by results', projected: 'Projected', decision: 'Needs a decision' };
export const isRookieDraft = (d) => +d.season >= LEAGUE.firstRookieDraft && d.rounds === LEAGUE.rounds;
const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], WRRB_WRT: ['RB', 'WR'], IDP_FLEX: ['DL', 'LB', 'DB'] }, SKIP = new Set(['BN', 'IR', 'TAXI']);
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const isTwoQb = (positions) => (positions ?? []).filter((p) => p === 'QB' || p === 'SUPER_FLEX').length > 1;

// Normal curve, close enough for a win chance.
const cdf = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp((-z * z) / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
// Chance that a beats b: half from this season's weekly scores, half from Elo.
export function winChance(L, s, a, b, weeks = 1) {
  const rows = L.scores.filter((x) => x.season === s.season && x.type !== 'consolation'), all = rows.map((x) => x.p), avg = mean(all), sd = Math.sqrt(mean(all.map((v) => (v - avg) ** 2))) || 1;
  const rate = (r) => { const p = rows.filter((x) => x.r === r).map((x) => x.p); return (p.reduce((x, y) => x + y, 0) + 4 * avg) / (p.length + 4); }; // pulled toward average early on
  const scores = cdf(((rate(a) - rate(b)) * Math.sqrt(weeks)) / (sd * Math.SQRT2)), m = (r) => s.rows.find((x) => x.roster === r)?.m, elo = 1 / (1 + 10 ** (((L.elo.get(m(b)) ?? 1500) - (L.elo.get(m(a)) ?? 1500)) / 400));
  return Math.max(0.02, Math.min(0.98, (scores + elo) / 2));
}

// The next draft's order: what the results have settled, plus a labeled projection for the rest.
export function projectedOrder(L, decision = null) {
  const s = [...L.seasons].reverse().find((x) => x.weeks.length); if (!s) return { ready: false, why: 'The order opens after the first finished week.' };
  const held = L.seasons.find((x) => x.season === String(+s.season + 1) && x.drafts.some((d) => d.status === 'complete')); if (held) return { ready: false, season: s.season, why: `The ${held.season} draft is over. The next order opens after the first finished week of the ${held.season} season.` };
  const real = draftOrder(L, s.season, decision); if (!real || s.rows.length !== LEAGUE.teams) return { ready: false, why: real?.notes[0] ?? 'These rules need exactly eight teams.' };
  const slots = real.slots.map((x) => ({ slot: x.slot, r: x.r, options: x.options, why: x.why, chances: x.r != null ? [{ r: x.r, p: 1 }] : [], status: x.r != null ? (real.finished ? 'confirmed' : 'results') : null })), notes = [...real.notes];
  const teams = s.rows.map((x) => ({ r: x.roster, w: x.w, l: x.l, t: x.t, pf: x.pf })), games = L.games.filter((g) => g.season === s.season && g.type === 'regular').map((g) => ({ a: g.a.r, b: g.b.r, w: g.tie ? null : g.w === g.a.m ? g.a.r : g.b.r }));
  const seeds = standings(teams, games).flatMap((g) => g.teams), W = s.brackets?.winners ?? [], semi = W.filter((g) => g.r === 1 && typeof g.t1 === 'number' && typeof g.t2 === 'number'), known = s.regularComplete && semi.length === 2;
  // Before the bracket is set: the order if the season ended today.
  const pairs = known ? semi.map((g) => ({ a: g.t1, b: g.t2, w: g.w ?? null })) : [{ a: seeds[0], b: seeds[3], w: null }, { a: seeds[1], b: seeds[2], w: null }], inPlay = pairs.flatMap((p) => [p.a, p.b]);
  if (!known) { [...seeds].reverse().filter((r) => !inPlay.includes(r)).forEach((r, i) => { if (slots[i].r == null) Object.assign(slots[i], { r, status: 'projected', chances: [], why: 'From the current standings, as if the season ended today.' }); }); notes.length = 0; }
  else for (let i = 0; i < 4; i++) if (slots[i].r == null) slots[i].status = 'decision';
  // Slots 5 to 8: every way the playoffs could still go, with its chance.
  const fw = W.find((g) => g.p === 1), finalWeeks = s.settings.roundType === 0 || s.settings.roundType == null ? 1 : 2, outs = [];
  const sides = (g, wk) => (g.w != null ? [[g.w, g.w === g.a ? g.b : g.a, 1]] : ((p) => [[g.a, g.b, p], [g.b, g.a, 1 - p]])(winChance(L, s, g.a, g.b, wk)));
  for (const [w1, l1, p1] of sides(pairs[0], s.settings.roundType === 2 ? 2 : 1)) for (const [w2, l2, p2] of sides(pairs[1], s.settings.roundType === 2 ? 2 : 1)) for (const [c, r, p3] of sides({ a: w1, b: w2, w: fw?.w != null && [w1, w2].includes(fw.w) ? fw.w : null }, finalWeeks)) { const low = seeds.indexOf(l1) > seeds.indexOf(l2) ? [l1, l2] : [l2, l1]; outs.push({ p: p1 * p2 * p3, line: [...low, r, c] }); }
  const likely = outs.reduce((a, b) => (b.p > a.p ? b : a)), semisOver = known && pairs.every((p) => p.w != null);
  for (let i = 4; i < 8; i++) if (slots[i].r == null) {
    if (i < 6 && semisOver) { slots[i].status = 'decision'; continue; }
    const by = new Map(); for (const o of outs) by.set(o.line[i - 4], (by.get(o.line[i - 4]) ?? 0) + o.p);
    Object.assign(slots[i], { r: likely.line[i - 4], status: 'projected', chances: [...by].map(([r, p]) => ({ r, p })).sort((a, b) => b.p - a.p), why: ['Lower-seeded semifinal loser.', 'Higher-seeded semifinal loser.', 'Runner-up.', 'Champion.'][i - 4] });
  }
  // An open tie still needs somebody in each slot for a mock. The possible teams are filled in
  // the order the league's own tiebreakers list them, and the slot keeps its warning.
  for (const x of slots) if (x.r == null) { const taken = new Set(slots.filter((y) => y.r != null || y.stand != null).map((y) => y.r ?? y.stand)), pool = x.options.length ? x.options : seeds; x.stand = [...pool, ...[...seeds].reverse()].find((r) => !taken.has(r)); }
  const settled = slots.every((x) => x.status === 'confirmed');
  return { ready: true, season: s.season, for: real.for, slots, notes, settled, regularDone: !!s.regularComplete, week: s.weeks.at(-1), asOf: L.updatedAt };
}

// The league as it stands now. After Sleeper renews a league, the new season has teams and
// traded picks but no games or draft yet, so the statistics leave it out. Picks must not:
// they come from the newest season in the league file.
export function currentLeague(L) {
  const all = [...L.db.seasons].filter((s) => s.teams?.length).sort((a, b) => a.season - b.season), now = all.at(-1); if (!now) return null;
  const real = (id) => { const seen = new Set(); while (L.corrections.merge[id] && !seen.has(id)) { seen.add(id); id = L.corrections.merge[id]; } return id; }, team = new Map(now.teams.map((t) => [t.roster, real(t.manager)]));
  // A manager whose team number changed would make old slots and new picks disagree.
  const old = all.at(-2), moved = !!old && now.teams.some((t) => old.teams.some((o) => real(o.manager) === real(t.manager) && o.roster !== t.roster) && !old.teams.some((o) => o.roster === t.roster && real(o.manager) === real(t.manager)));
  return { all, now, moved, who: (r) => team.get(r) };
}

// Three years of picks and who owns them now, checked against the trades on record.
export function pickOwners(L) {
  const C = currentLeague(L); if (!C) return null; const s = C.now, traded = s.tradedPicks ?? [], drafted = (s.drafts ?? []).some((d) => d.status === 'complete'), years = pickYears(s.season, drafted);
  // Three years ahead can reach one season past the next three drafts until this year's draft
  // is held. That year is added only when Sleeper lists a trade in it.
  const far = String(+s.season + YEARS); if (!years.includes(far) && traded.some((p) => String(p?.season) === far)) years.push(far);
  const rs = s.teams.map((t) => t.roster), now = ownership(rs, years, traded), problems = [...new Set(now.problems)]; if (C.moved) problems.push('Sleeper’s team numbers changed when the league renewed, so pick owners may be matched to the wrong team.');
  const trades = C.all.flatMap((x) => (x.tx ?? []).filter((t) => t.type === 'trade' && t.picks?.length).map((t) => ({ at: t.at, picks: t.picks.map((p) => ({ ...p, season: String(p.season) })) })));
  const check = replay(ownership(rs, years, []).picks, trades.map((t) => ({ ...t, picks: t.picks.filter((p) => years.includes(p.season)) })));
  if (!problems.length && (check.problems.length || !sameOwners(now.picks, check.picks))) problems.push('Sleeper’s pick owners don’t match the trades on record. A trade may have been made while the league wasn’t being imported.');
  return { season: s.season, years, rosters: rs, picks: now.picks, problems, traded: [...now.picks.values()].filter((p) => p.owner !== p.orig).length };
}

// How badly each team wants each position, 0 to 1, from the points its starters would give.
// raw: the saved Sleeper originals for the season, or null.
export function teamNeeds(L, raw, positions) {
  const s = [...L.seasons].reverse().find((x) => x.weeks.length); if (!s) return null;
  const weeks = Math.max(1, s.weeks.length), last = s.lineups[s.weeks.at(-1)] ?? {}, seen = new Map();
  for (const w of s.weeks) for (const l of Object.values(s.lineups[w] ?? {})) for (const [p, v] of Object.entries(l.x)) if (v !== 0) { if (!seen.has(p)) seen.set(p, new Map()); seen.get(p).set(w, v); }
  const demand = {}; for (const p of s.settings.positions ?? []) if (!SKIP.has(p)) { const e = FLEX[p] ?? [p]; for (const q of e) demand[q] = (demand[q] ?? 0) + 1 / e.length; }
  const rep = (p) => (s.replacement?.[p] ?? 0) / weeks, rate = (pid, p) => { const g = [...(seen.get(pid)?.values() ?? [])]; return { ppg: (g.reduce((a, b) => a + b, 0) + 3 * rep(p)) / (g.length + 3), games: g.length }; };
  const teams = s.teams.map((t) => { const saved = raw?.rosters?.find((r) => r.roster_id === t.roster)?.players, ids = Array.isArray(saved) && saved.length ? saved.map(String) : Object.keys(last[t.roster]?.x ?? {});
    const depth = Object.fromEntries(positions.map((p) => [p, ids.filter((id) => L.player(id).p === p).map((id) => ({ pid: id, ...rate(id, p) })).sort((a, b) => b.ppg - a.ppg)]));
    const power = Object.fromEntries(positions.map((p) => { let left = demand[p] ?? 0, sum = 0; for (let i = 0; left > 1e-9; i++) { const k = Math.min(1, left); sum += k * (depth[p][i]?.ppg ?? 0); left -= k; } return [p, sum]; })); return { r: t.roster, m: s.rows.find((x) => x.roster === t.roster)?.m ?? t.manager, depth, power }; });
  for (const p of positions) { const l = teams.map((t) => t.power[p]), mid = median(l), sd = Math.sqrt(mean(l.map((v) => (v - mid) ** 2))) || 1; for (const t of teams) (t.need ??= {})[p] = demand[p] ? Math.max(0, Math.min(1, 0.5 + (0.35 * (mid - t.power[p])) / sd)) : 0; }
  return { season: s.season, week: s.weeks.at(-1), demand, teams, saved: !!raw?.rosters?.length };
}
export const needWord = (n) => (n >= 0.7 ? 'High' : n >= 0.4 ? 'Medium' : n > 0 ? 'Low' : 'None');

// Everything the engine needs, in the engine's own terms.
export function engineInput(L, { order, owners, needs, prospects, settings }) {
  const own = (round, r) => owners?.picks.get(`${order.for}-${round}-${r}`)?.owner ?? r;
  return { picks: pickList({ slots: order.slots.map((x) => x.r ?? x.stand), rounds: LEAGUE.rounds, type: LEAGUE.type, owner: own }), teams: needs.teams.map((t) => ({ id: t.r, need: t.need })), prospects: prospects.map((p) => ({ id: p.id, pos: p.pos, value: p.value, ...(p.spread != null ? { spread: p.spread } : {}) })), settings };
}
