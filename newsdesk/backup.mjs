// Copies new items into the backup folder (a checkout of the newsroom-archive branch).
// It first proves that both copies are intact and agree. If not, it copies nothing.
import { cp, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SafeError } from '../importer/safe-error.mjs';
import { exists, list, openArchive, put, realCodec, sha, writeReading, writeSums } from './archive.mjs';
import { latestSet, verifyAll, verifyBackup } from './verify.mjs';

export async function backUp(root, backup, pass, { codec = realCodec, newSet = false } = {}) {
  const src = join(root, 'newsroom'), text = await exists(join(src, 'ledger.enc.json')); if (!text) return { added: 0, count: 0 };
  // After a passcode change the previous set cannot be opened, so it is recorded byte for byte instead.
  const before = await verifyAll(root, newSet ? null : backup, pass, { open: codec.open, reading: false });
  if (before.problems.length) throw new SafeError(`Backup stopped, nothing was copied. ${before.problems[0]}`);
  const n = before.main.count, last = await latestSet(backup); let set = last?.set ?? 'set-001';
  if (last && newSet) { set = `set-${String(Number(last.set.slice(4)) + 1).padStart(3, '0')}`; const rec = {}; for (const s of last.sets) { rec[s] = {}; for (const f of await list(join(backup, s))) rec[s][f] = sha(await readFile(join(backup, s, f))); } await put(join(backup, set, 'earlier.enc.json'), await codec.lock(rec, pass)); }
  let added = 0; for (const e of before.main.ledger.entries) { const to = join(backup, set, e.file); if (await exists(to)) continue; await mkdir(dirname(to), { recursive: true }); await cp(join(src, e.file), to, { errorOnExist: true, force: false }); added++; }
  const led = join(backup, set, `ledger/${String(n).padStart(6, '0')}.enc.json`); if (n && !await exists(led)) await put(led, text);
  // The marker, and the job's notes as they stood when the archive reached this length.
  for (const [from, to] of [['started.json', 'started.json'], ['status.enc.json', `notes/${String(n).padStart(6, '0')}.enc.json`]]) { const t = await exists(join(src, from)), f = join(backup, set, to); if (n && t && !await exists(f)) await put(f, t); }
  const after = await verifyAll(root, backup, pass, { open: codec.open, reading: false });
  if (after.problems.length || after.back.count !== n) throw new SafeError('The backup failed its check after copying. Do not save it.');
  return { added, count: n, set };
}

// Rebuilds a missing newsroom folder from a backup copy. It refuses to touch an existing
// archive, checks the backup first and the result afterwards.
export async function restoreFromBackup(backup, root, pass, { codec = realCodec } = {}) {
  const dir = join(root, 'newsroom'), have = await list(dir); if (have.some((f) => /^(originals|notices|ledger|started)/.test(f))) throw new SafeError('An archive is already here. Nothing was changed.');
  const b = await verifyBackup(backup, pass, { open: codec.open }); if (b.problems.length || !b.count) throw new SafeError(`The backup cannot be used. Nothing was changed. ${b.problems[0] ?? 'It holds no items.'}`);
  const s = await latestSet(backup), all = await list(s.dir), notes = all.filter((f) => f.startsWith('notes/')).at(-1);
  for (const f of all.filter((x) => /^(originals|notices)\//.test(x) || x === 'started.json')) await put(join(dir, f), await readFile(join(s.dir, f)));
  await put(join(dir, 'ledger.enc.json'), await readFile(join(s.dir, s.ledgerFile))); if (notes && !have.includes('status.enc.json')) await put(join(dir, 'status.enc.json'), await readFile(join(s.dir, notes)));
  const A = await openArchive(root, pass, codec); await writeReading(A, pass, codec); await writeSums(root);
  const r = await verifyAll(root, backup, pass, { open: codec.open }); if (r.problems.length) throw new SafeError(`The restored archive failed its check. ${r.problems[0]}`); return { count: b.count };
}
