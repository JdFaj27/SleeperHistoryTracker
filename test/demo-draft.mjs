// Previews the Draft Center with a made-up league: node test/demo-draft.mjs <folder> [week10|semis|done|later]
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = process.argv[2], stage = process.argv[3] ?? 'semis', site = fileURLToPath(new URL('../site', import.meta.url));
await cp(site, out, { recursive: true, filter: (f) => relative(site, f).split(sep)[0] !== 'data' }); // real data is never copied
await mkdir(`${out}/data`, { recursive: true }); await writeFile(`${out}/data/corrections.enc.json`, '{"empty":true}'); process.env.DATA_DIR = `${out}/data`;
const { makeDraftWorld, startDraftMock } = await import('./mock-draft.mjs'), { runImport } = await import('../importer/import.mjs');
const m = await startDraftMock(makeDraftWorld(stage === 'later' ? { to: 2029 } : { stage })); await runImport({ leagueId: '700002026', passcode: 'demo league passcode', base: m.base, gapMs: 0 }); m.close();
