// Fingerprints of every Phase 2 number, taken from the released code (backup-v3) before
// Phase 3 began. node test/baseline-phase2.mjs [folder holding the code to fingerprint]
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { LEAGUES, worldDb } from './baseline.mjs';
export async function phase2(root) {
  const at = (f) => import(pathToFileURL(resolve(root, f)).href), [{ build }, { extend }, { addLineups }, C] = await Promise.all([at('site/js/engine.js'), at('site/js/careers.js'), at('site/js/lineups.js'), at('site/js/cards.js')]), out = {};
  const plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(10)) : x instanceof Map || x instanceof Set ? [...x] : x)), h = (v) => createHash('sha256').update(plain(v)).digest('hex').slice(0, 24);
  for (const [k, f] of [...Object.entries(LEAGUES), ['with trades', () => worldDb({ trades: true })]]) { const L = addLineups(extend(build(f()))); out[k] = { bench: h(L.bench()), benchWeeks: h(L.benchWeeks()), trades: h(L.trades()), traders: h(L.traders()), cards: h(L.ids.map((m) => { const d = C.cardData(L, m); return [d, C.cardFront(d), C.cardBack(d), C.cardFront(d, true), C.cardBack(d, true)]; })) }; }
  return out;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await phase2(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))), null, 1));
