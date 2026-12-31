// League MVP and the All-Fantasy team, recounted from the simulated league's original scores.
import assert from 'node:assert/strict';
import { worldDb } from './baseline.mjs';
globalThis.innerWidth = 1280; globalThis.location = { hash: '#/', origin: 'x', pathname: '/' };
const { build } = await import('../site/js/engine.js'), { extend } = await import('../site/js/careers.js'), { addLineups } = await import('../site/js/lineups.js'), V = await import('../site/js/views.js'), C = await import('../site/js/views-careers.js'), PC = await import('../site/js/views-player-careers.js'), H = await import('../site/js/historian.js'), { hooks } = await import('../site/js/ui.js');
const { careerBook } = await import('../site/js/player-careers.js');
let n = 0; const test = async (name, f) => { await f(); n++; console.log('  ✓ ' + name); }, make = (db) => addLineups(extend(build(db))), draw = (f, ...a) => { hooks.length = 0; const h = f(...a); hooks.length = 0; assert.ok(!/undefined|NaN|\[object/.test(h.replace(/<[^>]+>/g, ' '))); return h; };
const db = worldDb({}), L = make(structuredClone({ ...db, world: null })), POS = ['QB', 'RB', 'WR', 'TE', 'K'], near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} ${b}`);
console.log('Season honors');

await test('MVP and every All-Fantasy pick match a separate count of weekly points', () => {
  let picks = 0;
  for (const s of L.seasons.filter((x) => x.complete)) {
    const raw = db.world.leagues[`70000${s.season}`], sc = raw.league.scoring_settings, tot = new Map(), seen = new Set();
    for (const w of s.weeks) { const wk = new Map(); for (const [pid, st] of Object.entries(db.world.stats[s.season]?.[w] ?? {})) { let v = 0; for (const k of Object.keys(sc)) v += (st[k] ?? 0) * sc[k]; wk.set(pid, Math.round(v * 100) / 100); } for (const m of raw.matchups[w]) for (const [pid, v] of Object.entries(m.players_points)) { wk.set(pid, v); seen.add(pid); } for (const [pid, v] of wk) tot.set(pid, (tot.get(pid) ?? 0) + v); }
    const rank = (ok) => [...tot].filter(([pid]) => seen.has(pid) && ok(db.world.players[pid].position)).sort((a, b) => b[1] - a[1])[0];
    const mvp = rank((p) => p !== 'DEF'); assert.equal(s.mvp.pid, mvp[0]); near(s.mvp.p, mvp[1]); assert.deepEqual(s.allFantasy.map((t) => t.pos), POS);
    for (const t of s.allFantasy) { const x = rank((p) => p === t.pos); assert.equal(t.list[0].pid, x[0]); near(t.list[0].p, x[1]); picks++; }
    assert.ok(s.allFantasy.some((t) => t.list[0].pid === s.mvp.pid), 'the MVP is always on the team');
  }
  assert.ok(picks >= 20);
});
await test('nothing is named before a season ends', () => { const s = L.seasons.at(-1); assert.equal(s.complete, false); assert.deepEqual([s.mvps, s.allFantasy, s.mvp], [[], [], null]); assert.ok(!L.awards(s.season).some((a) => a.key === 'mvp')); assert.ok(!/All-Fantasy team/.test(draw(V.season, L, s.season, undefined, () => {}))); });
await test('a defense never wins, and an exact tie is shared', () => {
  const d = structuredClone({ ...db, world: null }), s = d.seasons[0], M = L.seasons[0], def = Object.keys(s.playerTotals).find((p) => d.players[p]?.p === 'DEF' && Object.values(s.lineups[1]).some((l) => p in l.x)), qb = M.allFantasy[0].list[0], rb = M.allFantasy[1].list[0];
  s.playerTotals[def] = 9999; s.playerTotals[qb.pid] = s.playerTotals[rb.pid] = 900; const T = make(d), t = T.seasons[0]; assert.deepEqual(t.mvps.map((x) => x.pid).sort(), [qb.pid, rb.pid].sort()); assert.equal(T.awards(t.season).filter((a) => a.key === 'mvp').length, 2); assert.ok(T.honorsOf(qb.pid).some((h) => h.key === 'mvp' && h.tied));
});
await test('a player nobody rostered can’t win, and points on the bench count', () => {
  const d = structuredClone({ ...db, world: null }), s = d.seasons[0]; d.players.zz = { n: 'Not Here', p: 'QB', t: '' }; s.playerTotals.zz = 9999; const pid = Object.keys(s.lineups[1][1].x).find((p) => !s.lineups[1][1].s.includes(p) && d.players[p].p === 'RB'); s.playerTotals[pid] = 5000; const t = make(d).seasons[0]; assert.equal(t.mvp.pid, pid);
});
await test('honors show on the seasons list, season page, both player pages and Ask, and agree', () => {
  const list = draw(V.seasons, L); assert.match(list, />MVP</);
  const S = { problem: '', get: () => B }; const B = careerBook(L, null, { from: 2022 });
  for (const s of L.seasons.filter((x) => x.complete)) {
    const page = draw(V.season, L, s.season, undefined, () => {}); assert.match(page, /<h2>All-Fantasy team<\/h2>/); assert.ok(list.includes(`#/player/${s.mvp.pid}`));
    for (const t of s.allFantasy) for (const x of t.list) { assert.ok(page.includes(`#/player/${x.pid}`)); for (const h of [draw(C.playerView, L, x.pid, S), draw(PC.careerView, L, S, x.pid, () => {})]) { assert.match(h, /<h2>Accomplishments<\/h2>/); assert.ok(h.includes(`All-Fantasy ${t.pos}`)); assert.equal(h.includes('League MVP<'), L.honorsOf(x.pid).some((q) => q.key === 'mvp')); } }
    assert.ok(H.ask(L, `Who was the MVP in ${s.season}?`).text.includes(L.player(s.mvp.pid).n)); assert.ok(H.ask(L, `Who made the all-fantasy team in ${s.season}?`).text.includes(L.player(s.allFantasy[4].list[0].pid).n));
  }
  const none = L.ids && Object.keys(db.players).find((p) => !L.honorsOf(p).length && L.playerGames(p).length); assert.match(draw(C.playerView, L, none, S), /None yet\. League MVP/);
});
console.log(`\n${n} season honors tests passed.`);
