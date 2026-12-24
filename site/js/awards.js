// One shape for every individual player award, now and later. Championship rings are the
// first award stored this way. A new award adds a definition and records. It needs no new
// kind of record and no change to the ones already stored.
//
// Record: { id, key, name, category, type, assigned, season, week, slot, game, state, method,
//           tiebreak, tied, winners: [{pid, m, r, role, stats}], evidence, note }
//   pid      Sleeper's permanent player ID, never a name
//   week     null for season awards          slot  null, or a position such as QB
//   game     null, 'regular' or 'playoff'    m, r  the manager and team he earned it with
//   stats    supporting numbers. An unknown number is null, never 0
export const AWARD = { categories: ['team', 'season', 'finals', 'weekly', 'rookie', 'position', 'comeback'], types: ['official', 'statistical'], assigned: ['automatic', 'manual'], states: ['provisional', 'confirmed', 'held'], games: [null, 'regular', 'playoff'] };
export const awardId = ({ key, season, week = null, slot = null }) => [key, season, ...(week != null ? [`w${week}`] : []), ...(slot != null ? [slot] : [])].join(':');

const text = (v) => typeof v === 'string' && v.trim().length > 0, stop = (ok, what) => { if (!ok) throw new Error(`Award record: ${what}`); };
// Builds a record and refuses one that is incomplete, so nothing half-described is stored.
// shared: everyone listed earns it (a roster). Otherwise two or more winners are a tie.
export function awardRecord(a) {
  const { key, name, category, type, assigned, season, week = null, slot = null, game = null, state, method, tiebreak, shared = false, winners = [], evidence = [], note = '' } = a;
  stop(/^[a-z][a-z-]*$/.test(key ?? ''), 'key'); stop(text(name), 'name'); stop(AWARD.categories.includes(category), 'category'); stop(AWARD.types.includes(type), 'type'); stop(AWARD.assigned.includes(assigned), 'assigned'); stop(AWARD.states.includes(state), 'state'); stop(AWARD.games.includes(game), 'game');
  stop(typeof season === 'string' && /^\d{4}$/.test(season), 'season'); stop(week === null || (Number.isInteger(week) && week > 0), 'week'); stop(slot === null || text(slot), 'slot'); stop(text(method), 'method'); stop(text(tiebreak), 'tiebreak rule');
  stop(state === 'held' ? !winners.length : winners.length > 0, 'winners'); stop(winners.every((w) => text(w.pid) && w.stats && typeof w.stats === 'object' && Object.values(w.stats).every((v) => v !== undefined && !Number.isNaN(v))), 'winner details'); stop(new Set(winners.map((w) => w.pid)).size === winners.length, 'a player listed twice');
  stop(state !== 'confirmed' || (evidence.length > 0 && evidence.every((e) => e.ok)), 'confirmed without evidence');
  return { id: awardId({ key, season, week, slot }), key, name, category, type, assigned, season, week, slot, game, state, method, tiebreak, tied: !shared && winners.length > 1, winners: winners.map((w) => ({ m: null, r: null, role: null, ...w })), evidence, note };
}
// The same award, season, week and slot can exist only once.
export function awardBook(records) {
  const all = new Map(), of = new Map(); for (const r of records) { stop(!all.has(r.id), `${r.id} exists twice`); all.set(r.id, r); for (const w of r.winners) of.set(w.pid, [...(of.get(w.pid) ?? []), { ...r, winner: w }]); }
  return { all: [...all.values()], get: (id) => all.get(id) ?? null, of: (pid) => of.get(String(pid)) ?? [] };
}
