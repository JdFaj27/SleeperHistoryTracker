// Protects existing statistics. test/baseline.json holds fingerprints of every number the
// first released version produced for three simulated leagues. A change to any of them
// fails the tests. Only regenerate it when a change is intended:
//   node test/baseline.mjs --write
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { makeWorld } from './mock-sleeper.mjs';
import { transformSeason, managersFrom } from '../importer/transform.mjs';
import { build } from '../site/js/engine.js';
import { extend } from '../site/js/careers.js';

export function worldDb(options, only) {
  const w = makeWorld(options), raws = Object.values(w.leagues).filter((l) => !only || only.includes(l.league.season)).map((l) => ({ ...l, tradedPicks: [], extraUsers: [], drafts: [{ draft: l.drafts[0], picks: l.picks }] }));
  const seasons = raws.map((r) => transformSeason(r, { state: w.state, players: w.players, stats: w.stats[r.league.season] })), players = {};
  for (const s of seasons) for (const p of s._keep) if (w.players[p]) players[p] = { n: w.players[p].full_name ?? `${w.players[p].first_name} ${w.players[p].last_name}`, p: w.players[p].position, t: '' };
  return { name: 'Demo League', seasons, managers: managersFrom(raws), players, audit: [], world: w };
}
export const LEAGUES = { 'five seasons': () => worldDb({}), 'one season in progress': () => worldDb({ from: 2026, to: 2026 }), 'one finished season': () => worldDb({ from: 2025, to: 2026 }, ['2025']) };

const plain = (v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(10)) : x instanceof Map ? [...x] : x instanceof Set ? [...x] : x));
export function sections(L) {
  const years = L.seasons.map((s) => s.season);
  return { careers: L.careers, careersByType: L.ids.flatMap((m) => ['regular', 'playoff'].map((type) => L.career(m, { type }))), seasonRows: L.rows, games: L.games, weeklyScores: L.scores, elo: L.eloHistory, power: L.power(), rivalries: L.pairs,
    records: [L.records(), L.records({ type: 'regular' }), L.records({ type: 'playoff' }), ...years.map((season) => L.records({ season }))], awards: years.map((y) => L.awards(y)), drafts: L.drafts, legacyPoints: L.legacy, legends: L.legends,
    champions: L.champions.map((c) => [c.s.season, c.row.m]), finalsMvps: L.seasons.map((s) => [s.finalsMvp, s.finalsTop, s.mvp]), pickups: L.seasons.map((s) => s.pickups), managers: [...L.managers.values()] };
}
// Phase 1 numbers, locked when Phase 2 began.
export function phase1(L) {
  return { legacyScores: L.legacyScores, legacyCompare: L.legacyCompare, luck: [L.luck(), L.luckSeasons, L.luckGames()], finals: [L.finalsBoard.list.map((f) => [f.season, f.mvp, f.share, f.lead]), L.finalsBoard.players, L.finalsBoard.managers, L.finalsBoard.performances()],
    players: Object.keys(L.BOARDS).map((board) => L.players({ board })) };
}
export const phase1Fingerprints = (L) => Object.fromEntries(Object.entries(phase1(L)).map(([k, v]) => [k, createHash('sha256').update(plain(v)).digest('hex').slice(0, 24)]));
export const fingerprints = (L) => Object.fromEntries(Object.entries(sections(L)).map(([k, v]) => [k, createHash('sha256').update(plain(v)).digest('hex').slice(0, 24)]));
export const current = () => Object.fromEntries(Object.entries(LEAGUES).map(([k, f]) => [k, { ...fingerprints(build(f())), ...Object.fromEntries(Object.entries(phase1Fingerprints(extend(build(f())))).map(([a, b]) => [`phase1.${a}`, b])) }]));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = new URL('./baseline.json', import.meta.url);
  if (process.argv.includes('--write')) { await writeFile(file, JSON.stringify(current(), null, 1) + '\n'); console.log('Baseline written.'); }
  else { const a = JSON.parse(await readFile(file, 'utf8')), b = current(), bad = Object.keys(a).flatMap((l) => Object.keys(a[l]).filter((k) => a[l][k] !== b[l][k]).map((k) => `${l}: ${k}`)); console.log(bad.length ? `Changed: ${bad.join('; ')}` : 'All existing statistics are unchanged.'); process.exitCode = bad.length ? 1 : 0; }
}
