// The mock draft engine. It knows nothing about any league, site or ranking service.
// It takes plain lists and returns plain lists, so any league can use it:
//   picks      [{ no, round, owner }]            in draft order, numbered from 1
//   teams      [{ id, need: { QB: 0..1, ... } }] how badly each team wants a position
//   prospects  [{ id, pos, value, spread? }]     value 0 to 100. spread: how unsure it is
//   settings   { need, scarcity, random }        percentages, see LIMITS
//
// Score = value + need bonus + scarcity bonus. Both bonuses have a ceiling, so need can
// swap players of similar value but can never lift one past a clearly better player.
// The same mock number, lists and settings always give the same mock.
export const LIMITS = { need: [0, 50], scarcity: [0, 30], random: [0, 100] };
export const DEFAULTS = { need: 15, scarcity: 10, random: 50 };
export const MODEL = { points: 0.4, tier: 12, filled: 0.5, spread: 4, tight: 3, loose: 8, count: 10000 };
const stop = (ok, why) => { if (!ok) throw new Error(`Mock draft: ${why}`); };
export const bonusCaps = (s) => ({ need: s.need * MODEL.points, scarcity: s.scarcity * MODEL.points });
export const cleanSettings = (s = {}) => Object.fromEntries(Object.entries(LIMITS).map(([k, [lo, hi]]) => [k, Number.isFinite(+s[k]) && s[k] !== '' && s[k] != null ? Math.round(Math.max(lo, Math.min(hi, +s[k]))) : DEFAULTS[k]]));

// Pick list for any league. slots: teams in first-round order. owner(round, slot team) -> who picks.
export function pickList({ slots, rounds, type = 'linear', owner = (_r, t) => t }) {
  stop(['linear', 'snake'].includes(type), 'draft type must be linear or snake'); stop(Number.isInteger(rounds) && rounds > 0 && slots.length > 0, 'needs teams and rounds');
  const out = []; for (let round = 1; round <= rounds; round++) { const row = type === 'snake' && round % 2 === 0 ? [...slots].reverse() : slots; row.forEach((orig, i) => out.push({ no: out.length + 1, round, slot: i + 1, orig, owner: owner(round, orig) })); }
  return out;
}

export function prepare({ picks, teams, prospects, settings }) {
  stop(picks?.length > 0, 'there are no picks'); stop(picks.every((p, i) => p.no === i + 1), 'picks must be numbered in order'); stop(prospects?.length >= picks.length, 'there are fewer players than picks');
  const T = new Map(teams.map((t, i) => [t.id, i])); stop(T.size === teams.length, 'a team is listed twice'); stop(picks.every((p) => T.has(p.owner)), 'a pick belongs to an unknown team');
  stop(new Set(prospects.map((p) => p.id)).size === prospects.length, 'a player is listed twice'); stop(prospects.every((p) => p.pos && Number.isFinite(p.value) && p.value >= 0 && p.value <= 100), 'every player needs a position and a value from 0 to 100');
  const list = [...prospects].sort((a, b) => b.value - a.value || (String(a.id) < String(b.id) ? -1 : 1)), pos = [...new Set(list.map((p) => p.pos))], S = cleanSettings(settings);
  const need = teams.map((t) => pos.map((p) => Math.max(0, Math.min(1, Number(t.need?.[p]) || 0))));
  return { picks, teams, list, pos, S, caps: bonusCaps(S), at: picks.map((p) => T.get(p.owner)), posOf: list.map((p) => pos.indexOf(p.pos)), value: list.map((p) => p.value), spread: list.map((p) => (Number.isFinite(p.spread) ? p.spread : MODEL.spread)), need, index: new Map(list.map((p, i) => [p.id, i])) };
}

// Repeatable random numbers.
const hash = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
function stream(seed) { let h = seed | 0; return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// One draft in progress. number null: the most likely mock, with no chance involved.
// k: which mock of a simulation run this is. Mock 0 is the one shown on its own.
export function draft(P, number = null, k = 0) {
  const N = P.list.length, gone = new Uint8Array(N), need = P.need.map((r) => r.slice()), chance = number != null && P.S.random > 0, value = P.value.slice(), taken = [], w = new Float64Array(N), sc = new Float64Array(N);
  const next = chance ? stream(hash(`mock ${number} ${k}`)) : null, heat = P.S.random / 50;
  // Every mock has its own mood: some players are liked a little more, some a little less.
  // Rounding keeps the last digits of different browsers from changing a mock.
  if (chance) for (let i = 0; i < N; i++) { const z = Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(6.283185307 * next()); value[i] = Math.round((value[i] + z * P.spread[i] * heat) * 1000) / 1000; }
  const draws = chance ? P.picks.map(() => next()) : null; // one per pick, so your own choice never shifts later ones
  const best = new Float64Array(P.pos.length), second = new Float64Array(P.pos.length);
  function score(team, val = value) {
    best.fill(-1e9); second.fill(-1e9);
    for (let i = 0; i < N; i++) if (!gone[i]) { const p = P.posOf[i], v = val[i]; if (v > best[p]) { second[p] = best[p]; best[p] = v; } else if (v > second[p]) second[p] = v; }
    for (let i = 0; i < N; i++) if (!gone[i]) { const p = P.posOf[i]; sc[i] = val[i] + P.caps.need * need[team][p] + (val[i] === best[p] ? P.caps.scarcity * Math.min(1, (best[p] - Math.max(0, second[p])) / MODEL.tier) : 0); }
  }
  const top = () => { let b = -1; for (let i = 0; i < N; i++) if (!gone[i] && (b < 0 || sc[i] > sc[b])) b = i; return b; };
  function choose(j) {
    score(P.at[j]); const b = top(); if (!chance) return b;
    const heatAt = (MODEL.tight + (MODEL.loose - MODEL.tight) * (P.picks.length < 2 ? 0 : j / (P.picks.length - 1))) * heat; let total = 0;
    for (let i = 0; i < N; i++) { w[i] = gone[i] ? 0 : Math.round(1e6 * Math.exp((sc[i] - sc[b]) / heatAt)); total += w[i]; }
    let r = Math.floor(draws[j] * total); for (let i = 0; i < N; i++) if (w[i]) { if (r < w[i]) return i; r -= w[i]; } return b;
  }
  function take(i) { const j = taken.length; gone[i] = 1; need[P.at[j]][P.posOf[i]] *= MODEL.filled; taken.push(i); return i; }
  return { get done() { return taken.length === P.picks.length; }, get at() { return P.picks[taken.length] ?? null; }, taken, step: () => take(choose(taken.length)),
    pick(id) { const i = P.index.get(id); stop(i != null && !gone[i], 'that player is not available'); stop(taken.length < P.picks.length, 'the draft is over'); return take(i); },
    // What the team on the clock would weigh, best first, with the parts of each score. This
    // always uses the real values, never one mock's mood, so advice and reasons stay honest.
    options() {
      if (taken.length === P.picks.length) return []; const t = P.at[taken.length], v = P.value; score(t, v); const left = P.list.map((p, i) => i).filter((i) => !gone[i]), byValue = [...left].sort((a, b) => v[b] - v[a] || a - b), ranked = new Map(byValue.map((i, n) => [i, n + 1]));
      return left.sort((a, b) => sc[b] - sc[a] || a - b).map((i) => { const n = need[t][P.posOf[i]]; return { id: P.list[i].id, score: sc[i], value: v[i], needPts: P.caps.need * n, need: n, scarcePts: Math.max(0, sc[i] - v[i] - P.caps.need * n), valueRank: ranked.get(i) }; });
    } };
}

// A finished mock with the reason for every pick.
export function mock(P, number = null, k = 0) {
  const d = draft(P, number, k), out = [];
  while (!d.done) { const at = d.at, opts = d.options(), i = d.step(), id = P.list[i].id; out.push({ ...at, id, why: opts.find((o) => o.id === id), rank: 1 + opts.findIndex((o) => o.id === id) }); }
  return out;
}

// Many mocks, a batch at a time, so a page can stay responsive.
export function simulation(P, number, count) {
  stop(Number.isInteger(count) && count > 0 && count <= MODEL.count, `the number of mocks must be 1 to ${MODEL.count}`);
  const N = P.list.length, M = P.picks.length, at = new Uint32Array(M * N), team = new Uint32Array(P.teams.length * N); let done = 0;
  const run = (n) => { for (const end = Math.min(count, done + n); done < end; done++) { const d = draft(P, number, done); for (let j = 0; j < M; j++) { const i = d.step(); at[j * N + i]++; team[P.at[j] * N + i]++; } } return done; };
  function result() {
    const C = done || 1, before = new Float64Array(N), players = P.list.map((p, i) => { let hit = 0, sumAt = 0; const cum = []; for (let j = 0; j < M; j++) { cum.push(1 - hit / C); hit += at[j * N + i]; sumAt += (j + 1) * at[j * N + i]; }
      const quant = (q) => { let c = 0; for (let j = 0; j < M; j++) { c += at[j * N + i]; if (c >= q * C) return j + 1; } return null; };
      // Someone left undrafted counts as one pick after the last, so late players aren't flattered.
      const avg = (sumAt + (C - hit) * (M + 1)) / C, rank = i + 1; return { id: p.id, rank, drafted: hit / C, average: avg, averageWhenDrafted: hit ? sumAt / hit : null, early: quant(0.1), late: quant(0.9), move: Math.min(rank, M + 1) - avg, available: cum }; });
    const order = (row, off) => P.list.map((p, i) => ({ id: p.id, p: row[off + i] / C })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p);
    return { count: done, number, picks: P.picks.map((p, j) => ({ ...p, players: order(at, j * N) })), teams: P.teams.map((t, j) => ({ id: t.id, players: order(team, j * N) })), players };
  }
  return { run, result, get done() { return done; }, count };
}
// 95% margin of error for a share seen in n mocks (Wilson), as a share.
export function margin(p, n) { const z = 1.96, d = 1 + (z * z) / n; return (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d; }

// A mock code holds everything needed to rebuild a mock: its number, the settings, and a
// short check on the players, teams and picks it was made from.
export const boardPrint = (P) => hash(JSON.stringify([P.list.map((p, i) => [p.id, p.pos, p.value, P.spread[i]]), P.teams.map((t, i) => [t.id, P.need[i].map((x) => Math.round(x * 1e6))]), P.picks.map((p) => p.owner), MODEL])).toString(16).padStart(8, '0').slice(0, 5).toUpperCase();
export const mockCode = (P, number) => `${number}-${P.S.need}.${P.S.scarcity}.${P.S.random}-${boardPrint(P)}`;
export function readCode(text) {
  const m = /^\s*(\d{1,9})(?:-(\d{1,2})\.(\d{1,2})\.(\d{1,3})-([0-9A-F]{5}))?\s*$/i.exec(text ?? ''); if (!m) return null;
  const out = { number: +m[1], settings: null, print: null }; if (m[5]) { const s = { need: +m[2], scarcity: +m[3], random: +m[4] }; if (Object.entries(LIMITS).some(([k, [lo, hi]]) => s[k] < lo || s[k] > hi)) return null; out.settings = s; out.print = m[5].toUpperCase(); } return out;
}
