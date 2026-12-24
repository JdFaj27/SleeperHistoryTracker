// Builds a preview copy of the site with made-up demo data: node test/demo.mjs <folder> [first season]
// The real data folder is never copied.
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { relative, sep } from 'node:path';
const out = process.argv[2], site = fileURLToPath(new URL('../site', import.meta.url));
await cp(site, out, { recursive: true, filter: (f) => relative(site, f).split(sep)[0] !== 'data' });
await mkdir(`${out}/data`, { recursive: true }); await writeFile(`${out}/data/corrections.enc.json`, '{"empty":true}');
process.env.DATA_DIR = `${out}/data`;
const { makeWorld, startMock } = await import('./mock-sleeper.mjs'), { runImport } = await import('../importer/import.mjs');
const w = await startMock(makeWorld({ trades: true, ...(process.argv[3] ? { from: +process.argv[3] } : {}) })); await runImport({ leagueId: '700002026', passcode: 'demo league passcode', base: w.base, gapMs: 0 }); w.close();
