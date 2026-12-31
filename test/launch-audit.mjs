// Locks in the December 2026 launch audit. Simulated leagues only.
import assert from 'node:assert/strict'; import { createHash } from 'node:crypto'; import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
process.env.DATA_DIR = await mkdtemp(join(tmpdir(), 'audit-')); globalThis.innerWidth = 1280;
const PASS = 'demo league passcode', S = '../site/js/', { makeDraftWorld, startDraftMock } = await import('./mock-draft.mjs'), { runImport } = await import('../importer/import.mjs'), { decryptJson } = await import(S + 'crypto.js'), { build } = await import(S + 'engine.js'), { extend } = await import(S + 'careers.js'), { addLineups } = await import(S + 'lineups.js');
const H = await import(S + 'historian.js'), X = await import(S + 'explain.js'), V = await import(S + 'views.js'), C = await import(S + 'views-careers.js'), { checkup } = await import(S + 'checkup.js'), { traits } = await import(S + 'cards.js'), { isRookieDraft } = await import(S + 'draft-rules.js'), { hooks } = await import(S + 'ui.js');
let n = 0; const test = async (name, f) => { await f(); n++; console.log('  ✓ ' + name); }, text = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
async function open(o) { for (const f of ['league', 'archive']) await rm(join(process.env.DATA_DIR, `${f}.enc.json`), { force: true }); const W = makeDraftWorld(o), m = await startDraftMock(W); try { await runImport({ leagueId: Object.keys(W.leagues).sort().at(-1), passcode: PASS, base: m.base, gapMs: 0, full: true, log: () => {} }); } finally { m.close(); } const db = await decryptJson(JSON.parse(await readFile(join(process.env.DATA_DIR, 'league.enc.json'))), PASS); return { db, L: make(db) }; }
const make = (db, c) => addLineups(extend(build(db, c))), W = { week10: await open({ stage: 'week10' }), semis: await open({ stage: 'semis' }), done: await open({ stage: 'done' }), years: await open({ to: 2029 }) }, all = Object.values(W);
const draw = (f, ...a) => { hooks.length = 0; const h = f(...a); hooks.length = 0; assert.ok(!/undefined|NaN|Infinity|\[object/.test(text(h)), text(h).slice(0, 200)); return h; };
console.log('Launch audit');

await test('dominance: a 2-0 series is never passed over for a 2-1 one', () => {
  const { L } = W.semis; assert.ok(L.pairs.some((p) => p.n === 3) && L.pairs.some((p) => p.n === 2 && p.all.a !== p.all.b));
  for (const q of ['Which manager has dominated another manager?', 'Which manager dominated another manager?']) { const a = H.ask(L, q); assert.match(a.text, / 2-0, winning 100\.0% of 2 games/); assert.match(a.text, /only 2 games/); const o = a.rows.map((r) => r[2]); assert.ok(o.lastIndexOf('2-0') < o.indexOf('2-1')); }
});
await test('dominance: lists every qualifying series, and matches a separate count from the raw games', () => {
  for (const { L, db } of all) { const w = new Map(); for (const s of db.seasons) for (const g of s.games) if (g.type !== 'consolation') { const own = (r) => s.teams.find((t) => t.roster === r).manager, sum = (x) => x.pts.reduce((p, q) => p + q, 0), win = g.win ?? (sum(g.a) > sum(g.b) ? g.a.r : g.b.r), lose = win === g.a.r ? g.b.r : g.a.r, k = `${own(win)}>${own(lose)}`; w.set(k, (w.get(k) ?? 0) + 1); }
    const want = [...w].filter(([k, v]) => { const [a, b] = k.split('>'); return v - (w.get(`${b}>${a}`) ?? 0) >= 1 && v + (w.get(`${b}>${a}`) ?? 0) >= 2; }).map(([k, v]) => { const [a, b] = k.split('>'); return `${a}>${b} ${v}-${w.get(`${b}>${a}`) ?? 0}`; }).sort();
    assert.deepEqual(H.dominance(L).map((x) => `${x.m}>${x.over} ${x.w}-${x.l}`).sort(), want); }
});
await test('dominance: order is win rate, then games, then margin, and names decide the direction', () => {
  const pair = (a, b, x, y, m = 10) => ({ a, b, n: x + y, all: { a: x, b: y, t: 0 }, ptsA: m * (x + y), ptsB: 0 }), L = { pairs: [pair('a', 'b', 2, 1), pair('c', 'd', 2, 0), pair('e', 'f', 9, 7), pair('g', 'h', 8, 1), pair('i', 'j', 0, 3, -10), pair('k', 'l', 1, 0), pair('m', 'n', 2, 0, 30)] };
  assert.deepEqual(H.dominance(L).map((x) => `${x.m}${x.over} ${x.w}-${x.l}`), ['ji 3-0', 'mn 2-0', 'cd 2-0', 'gh 8-1', 'ab 2-1', 'ef 9-7']);
  const Y = W.years.L, m = Y.ids[0], N = Y.manager(m).name; assert.ok(H.ask(Y, `Who has dominated ${N}?`).rows.every((r) => r[1].m === m)); assert.ok(H.ask(Y, `Who has ${N} dominated?`).rows?.every((r) => r[0].m === m) ?? true);
});
await test('Ask: ties name everyone, nobody “leads” with zero, and a named season is respected', () => {
  assert.match(H.ask(W.week10.L, 'Which manager has the most playoff appearances?').text, /nobody has reached/); assert.match(H.ask(W.semis.L, 'Which manager has the most playoff appearances?').text, /^\w+, \w+, \w+ and \w+ have the most .* 1 each/);
  const L = W.years.L, y = '2027', best = L.ids.map((m) => L.career(m, { season: y })).sort((a, b) => b.w - a.w)[0]; assert.match(H.ask(L, 'most wins in 2027').text, new RegExp(`${L.manager(best.m).name}.* ${best.w} wins`));
  for (const { L: Q } of all) { const low = [...Q.careers].sort((a, b) => a.luck - b.luck)[0]; assert.ok(H.ask(Q, 'Who is the unluckiest manager?').text.startsWith(Q.manager(low.m).name)); }
});
await test('points allowed is not a record anywhere, and Ask does not treat it as one', async () => {
  for (const { L } of all) { for (const o of [{}, { type: 'regular' }, { season: '2026' }]) assert.ok(![...L.records(o).team, ...L.records(o).manager].some((r) => /allowed/i.test(r.title))); assert.ok(!/points allowed/i.test(text(draw(V.records, L)))); assert.match(H.ask(L, 'Who allowed the fewest points in a season?').text, /isn’t treated as an achievement/); }
  for (const f of await readdir(new URL(S, import.meta.url))) assert.ok(!/fewest points allowed/i.test(await readFile(new URL(S + f, import.meta.url), 'utf8')), f);
});
await test('removing that record changed no other statistic', async () => {
  const { LEAGUES, sections } = await import('./baseline.mjs'), old = JSON.parse(await readFile(new URL('./baseline-before-audit.json', import.meta.url), 'utf8')), plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(10)) : x instanceof Map || x instanceof Set ? [...x] : x));
  for (const [name, f] of Object.entries(LEAGUES)) { const L = build(f()), s = sections(L); s.records.forEach((r, i) => { if (i === 2) return; const list = L.done.filter((q) => i < 3 || q.season === L.seasons[i - 3].season).sort((a, b) => a.pa - b.pa).map((q) => ({ m: q.m, season: q.season, v: q.pa, score: `${q.w}-${q.l}${q.t ? `-${q.t}` : ''}` })); if (list.length) r.team.splice(r.team.findIndex((q) => q.id === 'dominant'), 0, { id: 'seasonpa', title: 'Fewest points allowed in a regular season', unit: 'pts', note: undefined, rows: list.slice(0, 10) }); });
    // League MVP changed on purpose after the audit (most points, test/honors.mjs), so the two sections holding it are left to baseline.json.
    for (const [k, v] of Object.entries(s)) if (!['awards', 'finalsMvps'].includes(k)) assert.equal(createHash('sha256').update(plain(v)).digest('hex').slice(0, 24), old[name][k], `${name}: ${k}`); }
});
await test('the startup draft never describes a manager: no tendencies, drafter ranking, profile history or card', () => {
  for (const k of ['week10', 'semis', 'done']) { const { L } = W[k]; assert.ok(!L.drafts.some(isRookieDraft)); const d = text(draw(V.drafts, L)); assert.ok(!/drafters|What each manager takes/.test(d)); assert.match(d, /2026 startup draft/); assert.ok(!/draft history/i.test(text(draw(V.manager, L, L.ids[0])))); assert.ok([...traits(L).values()].every((t) => t.title !== 'The Drafter')); assert.ok(!H.examples(L).some((q) => /draft/.test(q)));
    for (const q of ['Who has the best draft history?', 'What are the draft tendencies?', 'Who is the worst drafter?']) { const a = H.ask(L, q); assert.match(a.text, /startup draft doesn’t count/); assert.ok(!a.rows); } }
});
await test('rookie drafts bring the feature back, counting rookie picks only', () => {
  const { L } = W.years, rookie = L.drafts.filter(isRookieDraft); assert.equal(rookie.length, 3); const h = draw(V.drafts, L); assert.match(text(h), /What each manager takes .*Rookie drafts only/); const m = L.ids[0], mine = rookie.flatMap((d) => d.picks).filter((p) => p.m === m), row = h.split('What each manager takes')[1].split('<tr>').find((r) => r.includes(`/${m}"`)); assert.deepEqual([...row.matchAll(/<span>(\d+)%<\/span>/g)].map((x) => +x[1]), ['QB', 'RB', 'WR', 'TE'].map((p) => Math.round((100 * mine.filter((q) => q.pos === p).length) / mine.length))); assert.ok(H.examples(L).some((q) => /rookie draft/.test(q)));
});
await test('worked examples land on the number shown, for every manager and season', () => {
  for (const { L } of all) { for (const season of [null, ...L.seasons.map((s) => s.season)]) for (const q of L.luck({ season })) { const x = X.luckSteps(L, q.m, season); assert.ok(Math.abs(x.index - q.index) < 1e-6 && Math.abs(x.extra - q.extra) < 1e-9); }
    for (const q of L.legacyScores) { const x = X.legacySteps(L, q.m); assert.ok(Math.abs(x.score - q.score) < 1e-6); if (q.score < 100) assert.ok(Math.abs(Object.values(x.from).reduce((a, b) => a + b) - q.score) < 1e-6); }
    const dom = L.records().team.find((r) => r.id === 'dominant'); assert.deepEqual(X.dominantRows(L).slice(0, 10).map((r) => r.idx), dom?.rows.map((r) => r.v) ?? []); }
});
await test('each explanation shows its formula, terms, example and limits', () => {
  for (const { L } of [W.semis, W.done, W.years]) for (const [f, words] of [[C.luckView, ['Luck Index = 100 ×', 'Worked example', 'Lucky, or actually good', 'not better', 'Comparing seasons']], [C.legacyView, ['Legacy Score = (regular-season rating + playoff rating) ÷ 2', 'Worked example', 'Where each score comes from', 'Ties']], [X.dominantView, ['Dominance = the average', 'Worked example', 'What counts and what doesn’t', 'Greatest championship season', 'Most impressive non-champion']]]) { const t = text(draw(f, L, undefined, undefined, () => {})); for (const w of words) assert.ok(t.includes(w), w); }
  assert.match(text(draw(X.dominantView, W.week10.L, undefined, undefined, () => {})), /when its regular season is over/);
});
await test('the recount on the Data page agrees for good data and catches tampering and a wrong team count', () => {
  for (const { L } of all) assert.deepEqual(checkup(L).filter((x) => !x.ok), []); const bad = (f) => { const db = structuredClone(W.done.db); f(db.seasons[0]); return checkup(make(db)).filter((x) => x.ok === false).map((x) => x.check); };
  assert.ok(bad((s) => { s.teams.push({ ...s.teams[0], roster: 9 }); }).includes('Eight teams')); assert.ok(bad((s) => { s.teams[1].manager = s.teams[0].manager; }).includes('One manager for each team')); assert.ok(bad((s) => { s.games.push(structuredClone(s.games[0])); }).includes('Every team plays once a week'));
  const L = make(W.done.db); L.seasons[0].rows[0].w += 1; assert.ok(checkup(L).some((x) => x.check === 'Records shown' && !x.ok)); const c = make(W.done.db, { scores: [{ season: '2026', roster: 1, week: 1, points: 200 }] }); assert.ok(checkup(c).every((x) => x.ok !== false));
});
await test('consolation games highlight the higher score, and tied records say so', () => {
  const { L } = W.semis, h = draw(V.season, L, '2026', null, () => {}).split('Weekly results')[1]; for (const g of L.games.filter((q) => q.type === 'consolation' && q.wks.includes(15))) { const hi = Math.max(g.a.p, g.b.p).toFixed(2); assert.ok(h.includes(`<div class="w"><span>${L.manager((g.a.p > g.b.p ? g.a : g.b).m).name}</span><span>${hi}</span></div>`)); }
  assert.match(text(draw(V.records, L)), /Most playoff appearances \w+ tied with \w+, \w+ and \w+/);
});
console.log(`\n${n} launch-audit tests passed.`);
