// The permanent archive. Originals and notices are written once and never edited.
//
//   newsroom/originals/<season>/<date>.enc.json   one edition, exactly as published
//   newsroom/notices/<number>.enc.json            corrections, withdrawals, decisions
//   newsroom/ledger.enc.json                      every item in order, each fingerprinted
//   newsroom/started.json                        permanent marker: an archive was started here
//   newsroom/sums.json                            fingerprints of the locked files (public, reveals nothing)
//   site/data/news/                               reading copies, rebuilt from the originals
//
// Everything except sums.json and started.json is encrypted. Neither reveals any content. Fingerprints of the text itself stay inside
// the encrypted ledger, so nobody outside can test guesses about an article.
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SafeError } from '../importer/safe-error.mjs';
import { decryptJson, encryptJson } from '../site/js/crypto.js';

export const canonical = (v) => (Array.isArray(v) ? `[${v.map((x) => canonical(x ?? null)).join()}]` : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join()}}` : JSON.stringify(v));
export const print = (v) => createHash('sha256').update(canonical(v)).digest('hex');
export const sha = (b) => createHash('sha256').update(b).digest('hex');
export const START = '0'.repeat(64);

// Locks and unlocks values. Every locked file is reopened and compared before use.
export const realCodec = {
  lock: async (v, pass) => { const t = JSON.stringify(await encryptJson(v, pass)); if (canonical(await decryptJson(JSON.parse(t), pass)) !== canonical(v)) throw new SafeError('A locked file failed its own check. Nothing was saved.'); return t; },
  open: async (t, pass) => { let j; try { j = JSON.parse(t); } catch { throw new SafeError('An archive file is damaged. Nothing was changed.'); } try { return await decryptJson(j, pass); } catch (e) { throw new SafeError(e.code === 'BAD_PASSCODE' ? 'An archive file does not open with this passcode. Nothing was changed.' : 'An archive file is damaged. Nothing was changed.', { code: e.code }); } },
};
// Runs a few at a time. After a failure it starts nothing new and waits for the rest.
export const pool = async (items, f, n = 4) => { const out = []; let i = 0, bad = null; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length && !bad) { const k = i++; try { out[k] = await f(items[k], k); } catch (e) { bad ??= e; } } })); if (bad) throw bad; return out; };
export const exists = async (f) => { try { return await readFile(f); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
export async function list(dir, base = dir) { let names; try { names = await readdir(dir, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } const out = []; for (const d of names) { const p = join(dir, d.name); if (d.isDirectory()) out.push(...await list(p, base)); else out.push(p.slice(base.length + 1).split('\\').join('/')); } return out.sort(); }
export async function put(file, text) { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, text); await rename(`${file}.tmp`, file); }

// The marker ties this repository to one archive for good. It holds a random value and a
// fingerprint of that value with the ledger's first entry, so it can be checked against the
// archive but says nothing about it. It does not depend on the passcode. The same text is
// kept as a Git tag outside every branch (see git.sh), and Git history is a third witness.
export const MARKER_NOTE = 'An encrypted Newsroom archive was started in this repository. If it is missing, restore it. See RESTORE.md.';
export const makeMarker = (first, salt = randomBytes(16).toString('hex')) => `${JSON.stringify({ note: MARKER_NOTE, salt, first: sha(`${salt}:${print(first)}`) })}\n`;
export function markerFits(text, first) { try { const m = JSON.parse(text); return makeMarker(first, m.salt) === text && /^[0-9a-f]{32}$/.test(m.salt); } catch { return false; } }

export const editionFile = (e) => `originals/${e.season}/${e.date}.enc.json`;
export const noticeFile = (n) => `notices/${String(n).padStart(4, '0')}.enc.json`;
const SUMMED = /^(originals\/\d{4}\/\d{4}-\d{2}-\d{2}|notices\/\d{4}|ledger)\.enc\.json$/;

export async function openArchive(root, pass, codec = realCodec) {
  const dir = join(root, 'newsroom'), text = await exists(join(dir, 'ledger.enc.json'));
  const ledger = text ? await codec.open(text.toString('utf8'), pass) : { v: 1, entries: [] };
  const items = await pool(ledger.entries, async (e) => { const t = await exists(join(dir, e.file)); if (!t) throw new SafeError('A published item is missing from the archive. Nothing was changed.'); return codec.open(t.toString('utf8'), pass); });
  const st = await exists(join(dir, 'status.enc.json'));
  return { root, dir, ledger, items, status: st ? await codec.open(st.toString('utf8'), pass) : null,
    editions: () => items.filter((_, i) => ledger.entries[i].kind === 'edition'), notices: () => items.filter((_, i) => ledger.entries[i].kind === 'notice') };
}

export const headOf = (ledger) => (ledger.entries.length ? print(ledger.entries.at(-1)) : START);
function entry(ledger, item, kind) {
  const e = { n: ledger.entries.length + 1, kind, id: item.id, date: item.date, file: kind === 'edition' ? editionFile(item) : noticeFile(item.n), print: print(item), prev: headOf(ledger) };
  if (kind === 'edition') e.articles = item.articles.map((a) => ({ id: a.id, print: print(a) }));
  return e;
}

// Adds one item. The original is written first and the ledger last, so a job that stops
// halfway leaves something the checks refuse, never something half published.
export async function append(A, item, kind, pass, codec = realCodec, step = async () => {}) {
  const e = entry(A.ledger, item, kind), file = join(A.dir, e.file);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !item.id) throw new SafeError('An archive item has no valid ID or date. Nothing was saved.');
  const ids = new Set(A.ledger.entries.flatMap((x) => [x.id, ...(x.articles ?? []).map((a) => a.id)]));
  for (const id of [item.id, ...(e.articles ?? []).map((a) => a.id)]) { if (ids.has(id)) throw new SafeError('That ID has already been published. Published items are never replaced.'); ids.add(id); }
  if (kind === 'edition' && A.ledger.entries.some((x) => x.kind === 'edition' && x.date >= item.date)) throw new SafeError('An edition for that date or a later one already exists. Nothing was saved.');
  if (A.ledger.entries.some((x) => x.file === e.file) || await exists(file)) throw new SafeError('That archive file already exists. Published items are never replaced.');
  await put(file, await codec.lock(item, pass)); await step('original');
  A.ledger.entries.push(e); A.items.push(item);
  if (A.ledger.entries.length === 1) await put(join(A.dir, 'started.json'), makeMarker(e));
  await put(join(A.dir, 'ledger.enc.json'), await codec.lock(A.ledger, pass)); await step('ledger');
  return e;
}

export async function saveStatus(A, status, pass, codec = realCodec) { A.status = status; await put(join(A.dir, 'status.enc.json'), await codec.lock(status, pass)); }

export async function writeSums(root) {
  const dir = join(root, 'newsroom'), files = {}; for (const f of await list(dir)) if (SUMMED.test(f)) files[f] = sha(await readFile(join(dir, f)));
  await put(join(dir, 'sums.json'), JSON.stringify({ note: 'Fingerprints of the locked files. They reveal nothing about the contents.', files }, null, 1) + '\n');
}

// The latest notice about each article decides how it is shown.
export function noticesFor(notices) {
  const by = {}; for (const n of notices) if (n.article) (by[n.article] ??= []).push(n);
  return { by, withdrawn: (id) => { const l = (by[id] ?? []).filter((n) => n.kind === 'withdrawal' || n.kind === 'reinstatement').at(-1); return l?.kind === 'withdrawal' ? l : null; } };
}

// What members read. A withdrawn article is replaced by its notice, with no headline or text.
export function readingCopies(editions, notices, status) {
  const N = noticesFor(notices), seasons = {};
  for (const e of editions) (seasons[e.season] ??= []).push({ ...e, articles: e.articles.map((a) => { const w = N.withdrawn(a.id); return w ? { id: a.id, date: a.date, season: a.season, withdrawn: { date: w.date, category: w.category, note: w.note, replacement: w.replacement ?? null } } : a; }) });
  const out = {}; for (const [y, list] of Object.entries(seasons)) { const ids = new Set(list.flatMap((e) => e.articles.map((a) => a.id))); out[`${y}.enc.json`] = { season: y, editions: list, notices: notices.filter((n) => n.article && ids.has(n.article)) }; }
  out['index.enc.json'] = { v: 1, seasons: Object.entries(seasons).map(([season, l]) => ({ season, editions: l.length, articles: l.reduce((z, e) => z + e.articles.length, 0) })), decisions: notices.filter((n) => n.kind === 'decision'),
    status: { checkedAt: status?.checkedAt ?? null, held: status?.shownHeld ?? [], skips: (status?.skips ?? []).slice(-14) } };
  return out;
}

// Rebuilds only reading copies whose content changed, so quiet days change no files.
export async function writeReading(A, pass, codec = realCodec) {
  const dir = join(A.root, 'site/data/news'), want = readingCopies(A.editions(), A.notices(), A.status), have = await list(dir);
  for (const f of have) if (!want[f]) await rm(join(dir, f));
  for (const [f, v] of Object.entries(want)) { const t = await exists(join(dir, f)); let same = false; if (t) { try { same = canonical(await codec.open(t.toString('utf8'), pass)) === canonical(v); } catch { /* locked with an earlier passcode: rebuild it */ } } if (!same) await put(join(dir, f), await codec.lock(v, pass)); }
}
