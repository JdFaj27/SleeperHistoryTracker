// Rookie draft order and pick ownership. One calculation, used by the Newsroom job,
// the website and (later) any mock draft, so they can never disagree.
// It only reads results. It never changes standings, games or rosters.
//
// League rules
//   Standings: 1. win-loss record  2. points for  3. head-to-head
//   Points against is never read: it can't decide a place or send one for review.
//   Slots 1-4: non-playoff teams, worst regular season first
//   Slot 5: lower-seeded semifinal loser   Slot 6: higher-seeded semifinal loser
//   Slot 7: runner-up                      Slot 8: champion
//   Linear: every round uses the same order. Consolation games never count.
export const ROUNDS = 3, YEARS = 3;
const cents = (x) => Math.round(x * 100);
const share = (t) => { const g = t.w + t.l + t.t; return g ? (2 * t.w + t.t) / (2 * g) : 0; };

// Head-to-head between two teams, regular season only: wins for each and games played.
export function headToHead(a, b, games) {
  let x = 0, y = 0, n = 0;
  for (const g of games) { if (!((g.a === a && g.b === b) || (g.a === b && g.b === a))) continue; n++; if (g.w === a) x += 2; else if (g.w === b) y += 2; else { x++; y++; } }
  return { a: x / 2, b: y / 2, n };
}

// Orders teams level on record and points, best first. A team is placed only when every
// reasonable reading of the head-to-head results gives it the same place. Everyone else
// comes back in one group that needs a commissioner decision.
export function breakTie(group, games) {
  const out = (top, mid, low, why = '') => [...top.map((r) => ({ teams: [r] })), ...(mid.length ? [{ teams: mid, ...(mid.length > 1 ? { why } : {}) }] : []), ...low.map((r) => ({ teams: [r] }))];
  if (group.length < 2) return out([], group, []);
  const H = new Map(); for (const a of group) for (const b of group) if (a !== b) H.set(`${a}:${b}`, headToHead(a, b, games));
  const beat = (a, b) => H.get(`${a}:${b}`).a > H.get(`${a}:${b}`).b;
  if (group.length === 2) { const [a, b] = group, h = H.get(`${a}:${b}`); return !h.n ? out([], group, [], 'They did not play each other.') : h.a === h.b ? out([], group, [], 'They split their games.') : out(h.a > h.b ? [a, b] : [b, a], [], []); }
  if (new Set([...H.values()].map((h) => h.n)).size > 1) return out([], group, [], 'They did not all play each other the same number of times.');
  if (!H.values().next().value.n) return out([], group, [], 'They did not play each other.');
  const wins = (r, pool) => pool.reduce((z, o) => z + (o === r ? 0 : H.get(`${r}:${o}`).a), 0);
  // Exact place by combined record against a pool, or null when tied with someone in it.
  const place = (r, pool) => { const w = wins(r, pool), o = pool.filter((x) => x !== r); return o.some((x) => wins(x, pool) === w) ? null : o.filter((x) => wins(x, pool) > w).length; };
  let left = [...group]; const top = [], low = [];
  for (let moved = true; moved && left.length > 1;) {
    moved = false;
    const first = left.find((r) => left.every((o) => o === r || beat(r, o)) && place(r, left) === 0 && place(r, group) === top.length);
    if (first != null) { top.push(first); left = left.filter((r) => r !== first); moved = true; }
    if (left.length < 2) break;
    const last = left.find((r) => left.every((o) => o === r || beat(o, r)) && place(r, left) === left.length - 1 && place(r, group) === group.length - 1 - low.length);
    if (last != null) { low.unshift(last); left = left.filter((r) => r !== last); moved = true; }
  }
  return out(top, left, low, 'Their head-to-head results do not give one clear order.');
}

// teams: [{r, w, l, t, pf}], games: regular-season [{a, b, w}] by roster. Best first.
export function standings(teams, games) {
  const cmp = (x, y) => share(y) - share(x) || cents(y.pf) - cents(x.pf), sorted = [...teams].sort(cmp), out = [];
  for (let i = 0; i < sorted.length;) { let j = i; while (j < sorted.length && cmp(sorted[i], sorted[j]) === 0) j++; out.push(...breakTie(sorted.slice(i, j).map((t) => t.r), games)); i = j; }
  let at = 1; for (const g of out) { g.from = at; at += g.teams.length; g.to = at - 1; }
  return out;
}
const placeIn = (groups, r) => groups.find((g) => g.teams.includes(r));

// Reads one built season. Returns eight slots; an unsettled slot lists its possible teams.
export function draftOrder(L, season, decision = null) {
  const s = L.seasons.find((x) => x.season === String(season)); if (!s) return null;
  const teams = s.rows.map((x) => ({ r: x.roster, w: x.w, l: x.l, t: x.t, pf: x.pf, off: x.official, div: s.teams.find((t) => t.roster === x.roster)?.division ?? null }));
  const games = L.games.filter((g) => g.season === s.season && g.type === 'regular').map((g) => ({ a: g.a.r, b: g.b.r, w: g.tie ? null : g.w === g.a.m ? g.a.r : g.b.r }));
  const notes = [], slots = Array.from({ length: 8 }, (_, i) => ({ slot: i + 1, r: null, options: [], why: '' }));
  const res = { season: s.season, slots, notes, status: 'pending', for: String(+s.season + 1) };
  if (teams.length !== 8) { notes.push('These rules need exactly eight teams.'); return res; }
  if (!s.regularComplete) { notes.push('The regular season has not finished.'); return res; }
  const table = standings(teams, games); res.table = table;
  const W = s.brackets?.winners ?? [], semis = W.filter((g) => g.r === 1 && typeof g.t1 === 'number' && typeof g.t2 === 'number'), final = W.find((g) => g.p === 1);
  const inPlay = [...new Set(semis.flatMap((g) => [g.t1, g.t2]))];
  if (semis.length !== 2 || inPlay.length !== 4) { notes.push('Sleeper’s playoff bracket does not show four teams in two first-round games.'); return res; }
  const set = (i, r) => { slots[i].r = r; slots[i].options = [r]; }, open = (idx, options, why) => { for (const i of idx) { slots[i].r = null; slots[i].options = options; slots[i].why = why; } };

  // Slots 1-4. Playoff teams come from the real bracket, so a division winner or a
  // commissioner's custom seeding is respected.
  const out = standings(teams.filter((t) => !inPlay.includes(t.r)), games).reverse(); let at = 0;
  for (const g of out) { const idx = g.teams.map(() => at++); if (g.teams.length === 1) set(idx[0], g.teams[0]); else open(idx, g.teams, `Tied on record and points. ${g.why}`); }

  // Where Sleeper's own record or points would order two teams differently, the results
  // themselves are in doubt, so nothing is assumed. Level teams are left to head-to-head.
  const sleeper = (a, b) => share(b.off) - share(a.off) || cents(b.off.pf) - cents(a.off.pf), T = (r) => teams.find((t) => t.r === r);
  const clash = (a, b) => { const mine = placeIn(table, a).from - placeIn(table, b).from, theirs = sleeper(T(a), T(b)); return mine !== 0 && theirs !== 0 && Math.sign(mine) !== Math.sign(theirs); };
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 4; j++) if (slots[i].r && slots[j].r && clash(slots[i].r, slots[j].r)) { const span = slots.slice(i, j + 1).filter((x) => x.r).map((x) => x.slot - 1), who = span.map((k) => slots[k].r); open(span, who, 'Your tiebreakers and Sleeper’s standings disagree.'); }

  // Seeds, checked against the pairings that were actually played (1 v 4 and 2 v 3).
  const divs = [...new Set(teams.map((t) => t.div))].filter((d) => d != null), seeds = [];
  const order = table.flatMap((g) => g.teams), lead = divs.length > 1 ? divs.map((d) => order.find((r) => T(r).div === d)) : [];
  seeds.push(...order.filter((r) => lead.includes(r)), ...order.filter((r) => !lead.includes(r))); const top = seeds.slice(0, 4);
  const pair = (a, b) => semis.some((g) => [g.t1, g.t2].includes(a) && [g.t1, g.t2].includes(b));
  // Sleeper may have seeded teams level on record and points its own way. Pairings that fit
  // some order of the level teams are fine, and head-to-head still ranks them here.
  const cmp = (a, b) => share(T(b)) - share(T(a)) || cents(T(b).pf) - cents(T(a).pf), may = (r, seed) => seed > teams.filter((t) => cmp(t.r, r) < 0).length && seed <= teams.filter((t) => cmp(t.r, r) <= 0).length;
  const level = () => inPlay.some((a) => inPlay.some((b) => a !== b && may(a, 1) && may(b, 2) && inPlay.some((c) => ![a, b].includes(c) && may(c, 3) && inPlay.some((d) => ![a, b, c].includes(d) && may(d, 4) && pair(a, d) && pair(b, c)))));
  const seeded = (top.every((r) => inPlay.includes(r)) && pair(top[0], top[3]) && pair(top[1], top[2])) || (!lead.length && level());
  if (!seeded) notes.push('The playoff pairings do not match the standings, so the seeds need checking.');
  const done = semis.every((g) => g.w != null && g.l != null);
  if (done) {
    const lost = semis.map((g) => g.l), gA = placeIn(table, lost[0]), gB = placeIn(table, lost[1]);
    if (!seeded) open([4, 5], lost, 'The playoff seeds could not be confirmed.');
    else if (gA === gB) open([4, 5], lost, `Their seeds depend on an unsettled tie. ${gA.why}`);
    else if (!lead.length && clash(lost[0], lost[1])) open([4, 5], lost, 'Your tiebreakers and Sleeper’s standings disagree about their seeds.');
    else { const low = seeds.indexOf(lost[0]) > seeds.indexOf(lost[1]) ? 0 : 1; set(4, lost[low]); set(5, lost[1 - low]); }
    if (final?.w != null && final?.l != null) { set(6, final.l); set(7, final.w); }
  }
  res.finished = done && final?.w != null && !!s.complete;
  if (decision) {
    // A decision may only choose between the teams a slot could really belong to.
    const d = decision.slots, ok = Array.isArray(d) && d.length === 8 && new Set(d).size === 8 && d.every((r, i) => slots[i].options.includes(r)) && res.finished;
    if (ok) { d.forEach((r, i) => { slots[i].decided = slots[i].r == null; slots[i].r = r; }); res.confirmed = true; } else notes.push('A saved commissioner decision does not fit this season’s results and was not used.');
  }
  res.status = !res.finished ? 'pending' : slots.some((x) => x.r == null) ? 'review' : res.confirmed ? 'confirmed' : 'ready';
  return res;
}

// The next three drafts whose picks can be traded. A season's own draft leaves the window
// once it has been held.
export const pickYears = (season, drafted) => Array.from({ length: YEARS }, (_, i) => String(+season + (drafted ? 1 : 0) + i));
const key = (p) => `${p.season}-${p.round}-${p.roster_id}`;

// traded: Sleeper's traded_picks list. Returns every pick with one owner, or the problems.
export function ownership(rosters, years, traded) {
  const picks = new Map(), problems = [], known = new Set(rosters), seen = new Set();
  for (const season of years) for (let round = 1; round <= ROUNDS; round++) for (const r of rosters) picks.set(`${season}-${round}-${r}`, { season, round, orig: r, owner: r });
  if (!Array.isArray(traded)) return { picks, problems: ['The list of traded picks is missing.'] };
  for (const p of traded) {
    if (!p || ![p.roster_id, p.owner_id].every((r) => known.has(r)) || !Number.isInteger(p.round) || !/^\d{4}$/.test(String(p.season))) { problems.push('A traded pick names an unknown team, round or season.'); continue; }
    if (+p.season < +years[0]) continue; // already used
    const k = key({ ...p, season: String(p.season) });
    if (!picks.has(k)) { problems.push('A traded pick is outside the three rounds or three years this league allows.'); continue; }
    if (seen.has(k)) { problems.push('One pick is listed with two owners.'); continue; }
    seen.add(k); picks.get(k).owner = p.owner_id;
  }
  return { picks, problems };
}

// Starts from a trusted list and applies completed trades in order. Every step must start
// from the team that really held the pick.
export function replay(start, trades) {
  const now = new Map([...start].map(([k, p]) => [k, { ...p }])), problems = [];
  for (const t of [...trades].sort((a, b) => a.at - b.at)) for (const p of t.picks ?? []) {
    const x = now.get(`${p.season}-${p.rd}-${p.orig}`);
    if (!x) { if (+p.season >= Math.min(...[...now.values()].map((v) => +v.season))) problems.push('A trade includes a pick outside the league’s rules.'); continue; }
    if (x.owner !== p.from) problems.push('A trade moves a pick from a team that did not hold it.');
    x.owner = p.to;
  }
  return { picks: now, problems };
}
export const sameOwners = (a, b) => a.size === b.size && [...a].every(([k, p]) => b.get(k)?.owner === p.owner);

// All 24 picks of the next draft. A trade changes the owner of a pick, never its slot.
export function board(order, picks, season = order.for) {
  return Array.from({ length: ROUNDS * 8 }, (_, i) => { const round = Math.floor(i / 8) + 1, s = order.slots[i % 8], own = (r) => picks?.get(`${season}-${round}-${r}`)?.owner ?? r;
    return { no: i + 1, round, slot: s.slot, orig: s.r, owner: s.r == null ? null : own(s.r), options: s.options, why: s.why }; });
}

// Compares Sleeper's own draft with the league's rules once it exists.
export function draftProblems(draft, order) {
  const out = [], s = draft?.settings ?? {};
  if (draft?.type !== 'linear') out.push('Sleeper’s draft is not set to linear.');
  if (s.reversal_round) out.push('Sleeper’s draft has a round reversal switched on.');
  if (s.rounds !== ROUNDS) out.push('Sleeper’s draft does not have three rounds.');
  const map = draft?.slot_to_roster_id;
  if (map && order.slots.every((x) => x.r != null) && order.slots.some((x) => Number(map[x.slot]) !== x.r)) out.push('Sleeper’s draft order differs from the league’s rules.');
  return out;
}
