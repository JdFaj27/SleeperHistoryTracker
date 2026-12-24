// Rookie boards: how rankings are stored, checked, compared and handed to the mock engine.
// Knows nothing about one league, one class or one ranking service.
//
// A board version: { v: 1, board, owner, draft, asOf, kind, note, players: { id: entry } }
//   board   'league' for the shared board. A manager's own board would use its own name.
//   owner   null for the league, otherwise whose board it is.
//   kind    'starter' (made by the formula below), 'reviewed' (set by a person) or 'personal'
//   entry   { talent, oneQb, twoQb, range: [first round, last round], sure, note }
//           talent and the two fantasy ranks are separate orders, each 1 to the number of players.
// A published version is never edited. A change is a new version with a new date.
export const POSITIONS = ['QB', 'RB', 'WR', 'TE'], SURE = { high: 'High', medium: 'Medium', low: 'Low' }, KINDS = { starter: 'Starter order', reviewed: 'Reviewed', personal: 'Your own order' };
export const RANKS = ['talent', 'oneQb', 'twoQb'];
const DAY = /^\d{4}-\d{2}-\d{2}$/, clone = (x) => JSON.parse(JSON.stringify(x));

export function boardProblems(b, prospects) {
  const out = [], known = new Set(prospects.map((p) => p.id)); if (!b || typeof b !== 'object' || b.v !== 1) return ['This isn’t a rookie board file.'];
  if (typeof b.board !== 'string' || !/^[a-z0-9-]{1,40}$/.test(b.board) || !/^\d{4}$/.test(b.draft ?? '') || !DAY.test(b.asOf ?? '') || !Object.hasOwn(KINDS, b.kind) || !(b.owner === null || (typeof b.owner === 'string' && b.owner.length <= 60)) || typeof b.note !== 'string' || b.note.length > 400) out.push('The board’s name, date or draft year is missing or damaged.');
  const l = b.players && typeof b.players === 'object' && !Array.isArray(b.players) ? Object.entries(b.players) : []; if (!l.length || l.length > 500) return [...out, 'The board has no players.'];
  for (const [id, e] of l) { if (!known.has(id)) { out.push('The board lists a player who isn’t in the database.'); break; } }
  for (const [, e] of l) { const [a, z] = Array.isArray(e?.range) ? e.range : []; if (!Array.isArray(e?.range) || e.range.length !== 2 || !Number.isInteger(a) || !Number.isInteger(z) || a < 1 || z > 7 || a > z || !Object.hasOwn(SURE, e.sure ?? '') || typeof e.note !== 'string' || e.note.length > 600) { out.push('A player’s draft range, confidence or note is missing or damaged.'); break; } }
  for (const k of RANKS) if ([...l.map(([, e]) => e?.[k])].sort((x, y) => x - y).some((x, i) => x !== i + 1)) out.push('A ranking has a gap or two players in the same spot.');
  return out;
}

// Moves one player to a new spot in one order. Everyone between shifts by one.
export function moveTo(b, key, id, to) {
  const n = clone(b), l = Object.keys(n.players).sort((x, y) => n.players[x][key] - n.players[y][key]), at = l.indexOf(id); if (at < 0 || !RANKS.includes(key) || !Number.isFinite(to)) return b;
  l.splice(at, 1); l.splice(Math.max(0, Math.min(l.length, Math.round(to) - 1)), 0, id); l.forEach((x, i) => { n.players[x][key] = i + 1; }); return n;
}
export const personal = (b, asOf) => ({ ...clone(b), board: 'mine', owner: 'You', kind: 'personal', asOf, note: `Started from the ${b.board} board of ${b.asOf}.` });

// What changed from one version to the next. Positive means the player rose.
export function changes(from, to, key) {
  const m = new Map(); if (!from || !to) return m;
  for (const [id, e] of Object.entries(to.players)) m.set(id, from.players[id] ? from.players[id][key] - e[key] : null); return m;
}
export const versionsOf = (all, draft, board = 'league') => all.filter((b) => b.draft === draft && b.board === board).sort((a, b) => (a.asOf < b.asOf ? -1 : 1));
export const statusOf = (p) => p.status.at(-1).is;

// The mock engine wants a value from 0 to 100. A board holds only ranks, so each step down
// is worth a little less than the one before. Anyone returning to school is left out.
const FADE = 20; export const rankValue = (r) => Math.round(1e4 * Math.exp(-(r - 1) / FADE)) / 100;
export function boardReading(b, prospects) {
  const open = prospects.filter((p) => b.players[p.id] && statusOf(p) !== 'returning'), order = (k) => new Map([...open].sort((x, y) => b.players[x.id][k] - b.players[y.id][k]).map((p, i) => [p.id, rankValue(i + 1)])), one = order('oneQb'), two = order('twoQb');
  return { players: open.map((p) => ({ id: p.id, name: p.name, pos: p.pos, college: p.college })), reading: { source: b.kind === 'personal' ? 'mine' : b.kind === 'starter' ? 'starter' : 'commissioner', asOf: b.asOf, values: Object.fromEntries(open.map((p) => [p.id, { oneQb: one.get(p.id), twoQb: two.get(p.id) }])) } };
}

// The starter order. A plain formula, so nobody's private ranking is behind it:
//   talent  = 100, less 14 per round of the middle of the draft range, less 0, 2 or 4 for
//             high, medium or low confidence, plus up to 5 for 2026 honors
//   fantasy = talent, plus or minus a fixed amount for position in full PPR
// Equal scores: declared players first, then the order of the database.
export const FIT = { oneQb: { QB: -22, RB: 5, WR: 3, TE: -8 }, twoQb: { QB: 6, RB: 5, WR: 3, TE: -8 } };
export function honorPoints(p) { return Math.min(5, p.honors.reduce((a, h) => a + (/First-team All-American|Doak Walker|Unitas/.test(h) ? 4 : /Second-team All-American|Heisman|First-team All-|of the Year|Trophy|Award/.test(h) ? 2 : 1), 0)); }
export function starterRanks(prospects, views) {
  const talent = (p) => { const e = views[p.id]; return 100 - 14 * ((e.range[0] + e.range[1]) / 2 - 1) - { high: 0, medium: 2, low: 4 }[e.sure] + honorPoints(p); };
  const rank = (f) => new Map(prospects.map((p, i) => ({ p, i, s: f(p) })).sort((a, b) => b.s - a.s || (statusOf(b.p) === 'declared') - (statusOf(a.p) === 'declared') || a.i - b.i).map((x, i) => [x.p.id, i + 1]));
  const t = rank(talent), o = rank((p) => talent(p) + FIT.oneQb[p.pos]), w = rank((p) => talent(p) + FIT.twoQb[p.pos]);
  return Object.fromEntries(prospects.map((p) => [p.id, { talent: t.get(p.id), oneQb: o.get(p.id), twoQb: w.get(p.id), ...views[p.id] }]));
}
