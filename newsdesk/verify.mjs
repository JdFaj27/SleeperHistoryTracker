// Independent archive checker. Written separately from archive.mjs on purpose: it shares
// only the decryption code, so a mistake in the writer is not repeated here.
//   LEAGUE_PASSCODE=... node newsdesk/verify.mjs [repository folder] [backup folder]
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decryptJson } from '../site/js/crypto.js';

const digest = (x) => createHash('sha256').update(x).digest('hex');
function stable(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) { let s = ''; for (const x of v) s += (s ? ',' : '') + stable(x); return `[${s}]`; }
  const parts = []; for (const k of Object.keys(v).sort()) if (v[k] !== undefined) parts.push(JSON.stringify(k) + ':' + stable(v[k])); return `{${parts.join(',')}}`;
}
const fp = (v) => digest(stable(v));
async function walk(dir, base = '') { let l; try { l = await readdir(join(dir, base)); } catch { return []; } const out = []; for (const n of l) { const p = base ? `${base}/${n}` : n, s = await lstat(join(dir, p)); if (s.isDirectory()) out.push(...await walk(dir, p)); else out.push(s.isFile() ? p : `${p} (not a plain file)`); } return out; }
const plainOpen = async (text, pass) => decryptJson(JSON.parse(text), pass);
async function each(list, f) { let i = 0; await Promise.all([1, 2, 3, 4].map(async () => { while (i < list.length) await f(list[i], i++); })); }

// Checks one copy of the archive. Messages contain no names, dates, IDs or text.
export async function verifyCopy(dir, pass, { open = plainOpen, ledgerFile = 'ledger.enc.json', where = 'The archive' } = {}) {
  const problems = [], bad = (m) => { if (!problems.includes(`${where}: ${m}`)) problems.push(`${where}: ${m}`); }, items = new Map(), files = await walk(dir);
  const content = files.filter((f) => f.startsWith('originals/') || f.startsWith('notices/'));
  let ledger = { entries: [] };
  if (files.includes(ledgerFile)) { try { ledger = await open(await readFile(join(dir, ledgerFile), 'utf8'), pass); } catch { bad('the ledger is damaged or uses another passcode.'); return { problems, ledger: null, items, count: 0 }; } }
  else if (content.length) { bad('the ledger is missing.'); return { problems, ledger: null, items, count: 0 }; }
  let prev = '0'.repeat(64), lastEdition = ''; const ids = new Set(), listed = new Set(), notices = [];
  ledger.entries.forEach((e, i) => {
    if (e.n !== i + 1) bad('the ledger numbering is broken.');
    if (e.prev !== prev) bad('the ledger chain is broken.'); prev = fp(e);
    if (listed.has(e.file)) bad('two entries point to one file.'); listed.add(e.file);
    for (const id of [e.id, ...(e.articles ?? []).map((a) => a.id)]) { if (!id || ids.has(id)) bad('an ID is missing or used twice.'); ids.add(id); }
    if (e.kind === 'edition') { if (e.date <= lastEdition) bad('edition dates are out of order.'); lastEdition = e.date; }
  });
  for (const f of content) if (!listed.has(f)) bad('a file is not listed in the ledger.');
  await each(ledger.entries, async (e) => {
    let v; try { v = await open(await readFile(join(dir, e.file), 'utf8'), pass); } catch (x) { bad(x?.code === 'ENOENT' ? 'a published item is missing.' : 'a published item is damaged.'); return; }
    items.set(e.n, v);
    if (fp(v) !== e.print) bad('a published item was changed.');
    if (v.id !== e.id || v.date !== e.date) bad('an ID or date does not match the ledger.');
    if (e.kind === 'edition') { if (e.file !== `originals/${v.season}/${v.date}.enc.json`) bad('a file name does not match its contents.'); if (v.articles.length !== e.articles.length || v.articles.some((a, k) => a.id !== e.articles[k].id || fp(a) !== e.articles[k].print)) bad('an article was changed.'); }
    else notices.push(v);
  });
  return { problems, ledger, items, count: ledger.entries.length };
}

// The marker beside the archive must match the ledger's first entry.
export async function verifyMarker(dir, ledger) {
  let t; try { t = await readFile(join(dir, 'started.json'), 'utf8'); } catch { return ['The archive’s permanent marker is missing.']; }
  try { const m = JSON.parse(t); if (/^[0-9a-f]{32}$/.test(m.salt) && m.first === digest(`${m.salt}:${fp(ledger.entries[0])}`)) return []; } catch { /* reported below */ }
  return ['The archive’s permanent marker was altered.'];
}

// The backup must hold the same items, in the same order, as the start of the main copy.
export function compare(main, backup) {
  const out = [], a = main.ledger?.entries, b = backup.ledger?.entries; if (!a || !b) return out;
  if (b.length > a.length) out.push('The archive has fewer items than its backup. Something was removed.');
  const n = Math.min(a.length, b.length); let ledger = false, text = false;
  for (let i = 0; i < n; i++) { if (stable(a[i]) !== stable(b[i])) ledger = true; const x = main.items.get(i + 1), y = backup.items.get(i + 1); if (x && y && fp(x) !== fp(y)) text = true; }
  if (ledger) out.push('The archive and its backup disagree about something already published.');
  if (text && !ledger) out.push('An item’s contents differ between the archive and its backup.');
  return out;
}

// Reading copies must show every original word for word, except withdrawn articles.
export async function verifyReading(root, main, pass, { open = plainOpen } = {}) {
  const dir = join(root, 'site/data/news'), out = [], files = await walk(dir), eds = [], notes = [];
  main.ledger.entries.forEach((e) => (e.kind === 'edition' ? eds : notes).push(main.items.get(e.n)));
  if (!main.ledger.entries.length && !files.length) return out;
  const gone = new Set(); for (const n of notes) { if (n.kind === 'withdrawal') gone.add(n.article); if (n.kind === 'reinstatement') gone.delete(n.article); }
  const want = new Map(); for (const e of eds) want.set(e.season, [...(want.get(e.season) ?? []), e]);
  const names = new Set(['index.enc.json', ...[...want.keys()].map((y) => `${y}.enc.json`)]); if (files.length !== names.size || files.some((f) => !names.has(f))) out.push('The reading copies are incomplete or include an unexpected file.');
  for (const [y, list] of want) {
    let v; try { v = await open(await readFile(join(dir, `${y}.enc.json`), 'utf8'), pass); } catch { out.push('A reading copy is missing or damaged.'); continue; }
    if (v.editions.length !== list.length) { out.push('A reading copy is missing an edition.'); continue; }
    list.forEach((e, i) => e.articles.forEach((a, k) => { const c = v.editions[i].articles[k]; if (gone.has(a.id)) { if (!c?.withdrawn || c.headline || c.body || c.facts) out.push('A withdrawn article is still readable on the site.'); } else if (!c || fp(c) !== fp(a)) out.push('A reading copy differs from its original.'); }));
  }
  return [...new Set(out)];
}

// Backup layout: set-001/ holds originals, notices and one ledger file per length. A new
// set starts when the passcode changes. Files are only ever added.
export async function latestSet(backup) {
  const sets = [...new Set((await walk(backup)).map((f) => f.split('/')[0]).filter((d) => /^set-\d{3}$/.test(d)))].sort(); if (!sets.length) return null;
  const set = sets.at(-1), led = (await walk(join(backup, set))).filter((f) => /^ledger\/\d{6}\.enc\.json$/.test(f)).sort(); return { set, sets, dir: join(backup, set), ledgerFile: led.at(-1) ?? 'ledger/none' };
}
export async function verifyBackup(backup, pass, { open = plainOpen } = {}) {
  const s = await latestSet(backup); if (!s) return { problems: [], ledger: { entries: [] }, items: new Map(), count: 0, set: null };
  const r = await verifyCopy(s.dir, pass, { open, ledgerFile: s.ledgerFile, where: 'The backup' });
  if (r.ledger && Number(s.ledgerFile.slice(7, 13)) !== r.count) r.problems.push('The backup: the newest ledger has the wrong length.');
  for (const f of (await walk(s.dir)).filter((x) => x.startsWith('notes/'))) { try { await open(await readFile(join(s.dir, f), 'utf8'), pass); } catch { r.problems.push('The backup: a saved copy of the notes is damaged.'); } }
  // Earlier sets use old passcodes, so their locked bytes are compared instead.
  if (s.sets.length > 1) { let rec; try { rec = await open(await readFile(join(s.dir, 'earlier.enc.json'), 'utf8'), pass); } catch { r.problems.push('The backup: the record of earlier sets is missing.'); }
    if (rec) for (const d of s.sets.slice(0, -1)) { const files = (await walk(join(backup, d))).sort(), was = rec[d] ?? {}; if (files.length !== Object.keys(was).length) r.problems.push('The backup: an earlier set gained or lost a file.'); for (const f of files) if (digest(await readFile(join(backup, d, f))) !== was[f]) r.problems.push('The backup: an earlier set was changed.'); } }
  return { ...r, problems: [...new Set(r.problems)], set: s.set };
}

export async function verifyAll(root, backup, pass, { open = plainOpen, reading = true, marker = true } = {}) {
  const main = await verifyCopy(join(root, 'newsroom'), pass, { open }), problems = [...main.problems]; let back = null;
  if (marker && main.ledger?.entries.length) problems.push(...await verifyMarker(join(root, 'newsroom'), main.ledger));
  if (main.ledger && !main.problems.length && reading) problems.push(...await verifyReading(root, main, pass, { open }));
  if (backup) { back = await verifyBackup(backup, pass, { open }); problems.push(...back.problems, ...compare(main, back)); }
  return { problems, main, back };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url))), backup = process.argv[3] ? resolve(process.argv[3]) : null, pass = process.env.LEAGUE_PASSCODE;
  if (!pass) { console.error('Set LEAGUE_PASSCODE first.'); process.exit(1); }
  let r; try { r = await verifyAll(root, backup, pass); } catch { console.error('The check could not finish.'); process.exit(1); }
  if (r.problems.length) { console.error(`Archive problem found:\n${r.problems.map((p) => `- ${p}`).join('\n')}`); process.exit(1); }
  if (!r.main.count) { console.log('No published articles were found here, so no archive or backup was verified.'); process.exit(0); }
  if (!r.back) console.log('No backup folder was given, so the backup was not checked.');
  console.log(`Archive intact: ${r.main.count} item(s) checked${r.back ? `, ${r.back.count} in the backup` : ''}.`);
}
