// Builds a preview of the site with a made-up dynasty league: node test/demo-careers.mjs <folder> [gap|early]
// gap: one missing and one incomplete week. early: a first season still in progress.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = process.argv[2], kind = process.argv[3], site = fileURLToPath(new URL('../site', import.meta.url));
await cp(site, out, { recursive: true, filter: (f) => relative(site, f).split(sep)[0] !== 'data' }); // real data is never copied
await mkdir(`${out}/data`, { recursive: true }); await writeFile(`${out}/data/corrections.enc.json`, '{"empty":true}'); process.env.DATA_DIR = `${out}/data`;
const { makeDynasty } = await import('./mock-careers.mjs'), { startMock } = await import('./mock-sleeper.mjs'), { runImport } = await import('../importer/import.mjs');
const W = makeDynasty(kind === 'early' ? { to: 2026, liveWeek: 16 } : { feed: kind !== 'gap' }); if (kind === 'gap') { const l = W.leagues['700002026']; l.matchups[5] = []; l.matchups[9] = l.matchups[9].slice(0, 7); }
const m = await startMock(W); await runImport({ leagueId: '700002026', passcode: 'demo league passcode', base: m.base, gapMs: 0 }); m.close();
