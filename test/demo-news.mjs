// Builds a preview copy of the site with a made-up dynasty league and a Newsroom that has
// really been run day by day: node test/demo-news.mjs <folder> [last day]
// Passcode: demo league passcode. The real data folder is never copied.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { realCodec, writeReading, openArchive } from '../newsdesk/archive.mjs';
import { approvalCode, runNewsroom } from '../newsdesk/run.mjs';
import { build } from '../site/js/engine.js'; import { extend } from '../site/js/careers.js'; import { addLineups } from '../site/js/lineups.js'; import { draftOrder } from '../site/js/draft-order.js';
import { LEAGUE, dbOn, startWorld, worldOn } from './mock-dynasty.mjs';
const out = process.argv[2], end = process.argv[3] ?? '2027-02-12', PASS = 'demo league passcode', site = fileURLToPath(new URL('../site', import.meta.url));
const plain = { lock: async (v) => JSON.stringify(v), open: async (t) => JSON.parse(t) }; // fast while running days; everything is locked at the end
await cp(site, join(out, 'site'), { recursive: true, filter: (f) => relative(site, f).split(sep)[0] !== 'data' }); await mkdir(join(out, 'site/data'), { recursive: true });
const P = worldOn('2026-12-09').leagues[LEAGUE].rosters, has = (r, k) => P.find((x) => x.roster_id === r).players[k], own = new Set(P.flatMap((r) => r.players)), spare = Object.keys(worldOn('2026-12-09').players).filter((p) => !own.has(p)), hurt = worldOn('2026-12-16').leagues[LEAGUE].matchups[14].find((m) => m.roster_id === worldOn('2026-12-17').leagues[LEAGUE].winners[0].t1).starters[1];
const events = [{ on: '2026-12-11', trade: { players: [[has(1, 3), 1, 2], [has(2, 4), 2, 1]] } }, { on: '2026-12-13', move: { r: 4, add: spare[3], drop: has(4, 9), bid: 14 } }, { on: '2026-12-13', move: { r: 6, add: spare[8], drop: has(6, 9), type: 'free_agent' } }, { on: '2026-12-15', injury: [hurt, 'Questionable'] }, { on: '2026-12-19', injury: [hurt, 'Out'] }, { on: '2027-01-14', trade: { players: [[has(3, 0), 3, 5]], picks: [['2027', 1, 5, 5, 3], ['2028', 2, 5, 5, 3]] } }, { on: '2027-02-02', trade: { picks: [['2029', 3, 2, 2, 8], ['2027', 1, 5, 3, 8]] } }];
let W; const srv = await startWorld(() => W), root = out, go = async (d, mode) => runNewsroom({ root, leagueId: LEAGUE, passcode: PASS, base: srv.base, gapMs: 0, between: 0, codec: plain, now: new Date(`${d}T16:15:00Z`), mode, approval: mode === 'approve' ? approvalCode(JSON.parse(await readFile(join(root, 'newsroom/draft.enc.json'), 'utf8'))) : '' }), ask = async (q) => { await mkdir(join(root, 'newsroom/inbox'), { recursive: true }); await writeFile(join(root, `newsroom/inbox/r-${q.request}.enc.json`), JSON.stringify(q)); };
let db, first = true; for (let t = Date.parse('2026-10-29T12:00:00Z'); t <= Date.parse(`${end}T12:00:00Z`); t += 864e5) { const d = new Date(t).toISOString().slice(0, 10); W = worldOn(d, { events }); if (new Date(t).getUTCDay() === 3 && d < '2027-02-01' || first) { db = dbOn(d, { events }); await writeFile(join(root, 'site/data/league.enc.json'), JSON.stringify(db)); }
  if (d === '2027-01-08') await ask({ kind: 'decision', season: '2026', slots: draftOrder(addLineups(extend(build(db))), '2026').slots.map((s) => s.r), note: 'Checked against Sleeper.', request: 'a1' });
  if (d === '2027-01-20') { await ask({ kind: 'correction', article: '2026-12-30-1', category: 'Data was later corrected', note: 'Example: Sleeper later changed one player’s score by a tenth of a point. The result did not change.', request: 'a2' }); await ask({ kind: 'withdrawal', article: '2026-12-13-1', category: 'Other', note: 'Example of a withdrawn article, shown so you can see how it looks.', request: 'a3' }); }
  first = false; if ((await go(d, 'draft')).drafted) await go(d, 'approve'); }
srv.close(); const A = await openArchive(root, PASS, plain); await writeReading(A, PASS, realCodec); for (const f of ['league']) await writeFile(join(root, `site/data/${f}.enc.json`), await realCodec.lock(db, PASS)); await writeFile(join(root, 'site/data/corrections.enc.json'), '{"empty":true}'); await writeFile(join(root, 'site/data/archive.enc.json'), await realCodec.lock({ note: 'made up' }, PASS));
console.log(`${A.editions().length} editions, ${A.editions().flatMap((e) => e.articles).length} articles.`);
