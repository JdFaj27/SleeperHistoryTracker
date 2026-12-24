// Builds a preview copy of the site with made-up demo data: node test/demo.mjs <folder>
import { cp } from 'node:fs/promises';
const out = process.argv[2]; await cp(new URL('../site', import.meta.url), out, { recursive: true }); process.env.DATA_DIR = `${out}/data`;
const { makeWorld, startMock } = await import('./mock-sleeper.mjs'), { runImport } = await import('../importer/import.mjs');
const w = await startMock(makeWorld(process.argv[3] ? { from: +process.argv[3] } : {})); await runImport({ leagueId: '700002026', passcode: 'demo league passcode', base: w.base, gapMs: 0 }); w.close();
