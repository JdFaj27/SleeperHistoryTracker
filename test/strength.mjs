// Consolation and third-place games must never touch player strength, the same rule as Player
// Careers. Each check imports a simulated season twice, identical except for those games' scores.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.DATA_DIR = await mkdtemp(join(tmpdir(), 'strength-'));
const { makeDraftWorld, startDraftMock } = await import('./mock-draft.mjs'), { runImport } = await import('../importer/import.mjs'), { decryptJson } = await import('../site/js/crypto.js'), { build } = await import('../site/js/engine.js'), { extend } = await import('../site/js/careers.js'), { addLineups } = await import('../site/js/lineups.js');
const P = await import('../site/js/power.js'), ST = await import('../site/js/strength.js'), DR = await import('../site/js/draft-rules.js'), E = await import('../site/js/mock-engine.js');
globalThis.innerWidth = 1280; globalThis.location = { hash: '#/power', origin: 'x', pathname: '/' }; const PV = await import('../site/js/views-power.js'), DV = await import('../site/js/views-draft.js');
let n = 0; const test = async (name, f) => { try { await f(); n++; console.log('  ok   ' + name); } catch (e) { console.log('  FAIL ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 6).join('\n       ')); process.exitCode = 1; } };
const PASS = 'demo league passcode', POS = ['QB', 'RB', 'WR', 'TE'], r2 = (v) => Math.round(v * 100) / 100, near = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) <= t, `${a} vs ${b}`);

// Which team-weeks are consolation or third place, read from the raw brackets by separate code.
function outside(l) { const out = []; for (const g of l.losers) for (const r of [g.t1, g.t2]) out.push([14 + g.r, r]); for (const g of l.winners) if (g.p === 3) for (const r of [g.t1, g.t2]) out.push([14 + g.r, r]); return out; }
const third = (l) => l.winners.filter((g) => g.p === 3).flatMap((g) => [g.t1, g.t2].map((r) => [14 + g.r, r]));
function rescore(l, where, f) { for (const [w, r] of where) { const x = l.matchups[w]?.find((y) => y.roster_id === r); if (!x) continue; for (const p of Object.keys(x.players_points)) x.players_points[p] = r2(f(x.players_points[p], p)); x.starters_points = x.starters.map((p) => x.players_points[p] ?? 0); x.points = r2(x.starters_points.reduce((a, b) => a + b, 0)); } }
async function load(stage, seed, { where, f, feed = false } = {}) {
  const W = makeDraftWorld({ stage, seed }), l = W.leagues['700002026']; if (where) rescore(l, where(l), f);
  if (feed) { W.noStats = false; W.stats[2026] = {}; for (const w of Object.keys(l.matchups)) { const all = {}; Object.keys(W.players).forEach((p, i) => { all[p] = { rec: ((i * 7 + w * 13) % 90) / 10 }; }); for (const m of l.matchups[w]) for (const [p, v] of Object.entries(m.players_points)) all[p] = { rec: v }; W.stats[2026][w] = all; } }
  for (const x of ['league', 'archive']) await rm(join(process.env.DATA_DIR, `${x}.enc.json`), { force: true }); const m = await startDraftMock(W); try { await runImport({ leagueId: '700002026', passcode: PASS, base: m.base, gapMs: 0, full: true, log: () => {} }); } finally { m.close(); }
  const rd = async (x) => decryptJson(JSON.parse(await readFile(join(process.env.DATA_DIR, `${x}.enc.json`), 'utf8')), PASS), db = await rd('league'), archive = await rd('archive'), L = addLineups(extend(build(db))), s = DV.draftStore({ L, archive: async () => archive }, null); s.get(() => {}); await new Promise((r) => setTimeout(r, 20)); const D = s.get(() => {}), I = PV.powerInput(L, D);
  return { l, L, D, I, R: P.rate(I), season: L.seasons.at(-1), needs: DR.teamNeeds(L, archive.seasons['2026'], POS), board: E.boardPrint(s.input()) };
}
const pick = (R, f) => R.teams.map((t) => [t.id, f(t)]), CHANGES = { 'huge scores': (v) => v * 9 + 60, 'all zeros': () => 0, 'scores shuffled between players': (v, p) => (Number.parseInt(p, 36) * 37) % 45 };
const PAIRS = []; for (const [stage, seed] of [['done', 11], ['done', 4], ['semis', 11], ['semis', 23]]) for (const feed of [false, true]) { const a = await load(stage, seed, { feed }); for (const [name, f] of Object.entries(CHANGES)) PAIRS.push({ name: `${stage} ${seed} ${feed ? 'with' : 'without'} NFL feed, ${name}`, a, b: await load(stage, seed, { where: outside, f, feed }) }); }
const same = (f) => { for (const { name, a, b } of PAIRS) assert.deepEqual(f(b), f(a), name); };

console.log('Consolation and third-place scores change nothing');
await test('the check is real: those scores did change the saved league, and the importer’s own baseline', () => { let moved = 0; for (const { a, b, name } of PAIRS) { assert.notDeepEqual(b.season.lineups, a.season.lineups, name); if (JSON.stringify(b.season.replacement) !== JSON.stringify(a.season.replacement)) moved++; } assert.ok(moved > 0); });
await test('current player strength', () => { same((x) => x.R.teams.map((t) => t.players.map((p) => [p.id, p.ppg, p.above, p.games]))); same((x) => pick(x.R, (t) => [t.score.now, t.rank.now, t.range.now, t.kind, t.sure])); });
await test('the free-pickup baseline', () => { same((x) => ST.countedStrength(x.L, x.season).baseline); });
await test('best lineups', () => { same((x) => pick(x.R, (t) => [t.lineup, t.holes, t.players.filter((p) => p.starts).map((p) => p.id)])); });
await test('position rankings', () => { same((x) => pick(x.R, (t) => t.positions)); });
await test('long-term value and overall dynasty rankings, with their ranges', () => { same((x) => pick(x.R, (t) => [t.value, t.picks, t.score, t.rank, t.range])); });
await test('Draft Center team needs, and the mocks built on them', () => { same((x) => x.needs.teams.map((t) => [t.r, t.need, t.power, t.depth])); same((x) => x.board); });
await test('third-place games alone change nothing either', async () => { const a = PAIRS.find((p) => p.name.startsWith('done 11 without')).a, b = await load('done', 11, { where: third, f: CHANGES['huge scores'] }); assert.ok(third(b.l).length === 2); assert.notDeepEqual(b.season.lineups, a.season.lineups); assert.deepEqual(b.R, a.R); assert.deepEqual(b.needs, a.needs); });

console.log('Games that should count still do');
await test('changing a regular-season or championship-bracket game does change strength', async () => { const a = PAIRS[0].a; for (const where of [() => [[5, 1]], (l) => l.winners.filter((g) => g.p !== 3).slice(0, 1).map((g) => [15, g.t1])]) { const b = await load('done', 11, { where, f: (v) => v + 40 }); assert.notDeepEqual(b.R.teams.map((t) => t.lineup), a.R.teams.map((t) => t.lineup)); } });
await test('the games counted are exactly the ones Player Careers counts', () => { for (const { a } of PAIRS) { const out = new Set(outside(a.l).map(([w, r]) => `${w}|${r}`)), want = new Map(); for (const [w, l] of Object.entries(a.season.lineups)) for (const [r, t] of Object.entries(l)) if (!out.has(`${w}|${r}`)) for (const [p, v] of Object.entries(t.x)) if (v !== 0) want.set(`${p}|${w}`, v); const got = new Map([...ST.countedStrength(a.L, a.season).games].flatMap(([p, g]) => Object.entries(g).map(([w, v]) => [`${p}|${w}`, v]))); assert.deepEqual([...got].sort(), [...want].sort()); } assert.deepEqual(['regular', 'playoff', 'consolation', 'bye', undefined].map(ST.countsForStrength), [true, true, false, false, false]); });
await test('the baseline matches a hand calculation on a tiny league', () => { const L = { scores: [{ season: '2026', wk: 1, r: 1, type: 'regular' }, { season: '2026', wk: 1, r: 2, type: 'regular' }, { season: '2026', wk: 2, r: 1, type: 'playoff' }, { season: '2026', wk: 2, r: 2, type: 'consolation' }], player: (id) => ({ p: id[0] === 'q' ? 'QB' : 'K' }) }, s = { season: '2026', weeks: [1, 2], teams: [{}, {}], settings: { positions: ['QB', 'K', 'BN'] }, lineups: { 1: { 1: { x: { q1: 30, k1: 9 } }, 2: { x: { q2: 20, q3: 12, k2: 7 } } }, 2: { 1: { x: { q1: 26, k1: 5 } }, 2: { x: { q2: 1, q3: 90, k2: 60 } } } }, playerTotals: { q1: 56, q2: 21, q3: 102, q4: 10, k1: 14, k2: 67 } }, c = ST.countedStrength(L, s); near(c.baseline.QB, 12); near(c.baseline.K, 7); assert.deepEqual(c.games.get('q3'), { 1: 12 }); });
await test('every starting position has a baseline above zero, even with no spare players', () => { for (const { a } of PAIRS) { const b = ST.countedStrength(a.L, a.season).baseline; for (const p of ['QB', 'RB', 'WR', 'TE', 'K', 'DEF']) assert.ok(b[p] > 0, p); } });
console.log(process.exitCode ? 'Some strength tests failed.' : `${n} strength tests passed.`);
