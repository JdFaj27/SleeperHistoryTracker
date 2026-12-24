// Copies new items into the backup folder (a checkout of the newsroom-archive branch).
// It first proves that both copies are intact and agree. If not, it copies nothing.
import { cp, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SafeError } from '../importer/safe-error.mjs';
import { exists, list, put, realCodec, sha } from './archive.mjs';
import { latestSet, verifyAll } from './verify.mjs';

export async function backUp(root, backup, pass, { codec = realCodec, newSet = false } = {}) {
  const src = join(root, 'newsroom'), text = await exists(join(src, 'ledger.enc.json')); if (!text) return { added: 0 };
  // After a passcode change the previous set cannot be opened, so it is recorded byte for byte instead.
  const before = await verifyAll(root, newSet ? null : backup, pass, { open: codec.open, reading: false });
  if (before.problems.length) throw new SafeError(`Backup stopped, nothing was copied. ${before.problems[0]}`);
  const n = before.main.count, last = await latestSet(backup); let set = last?.set ?? 'set-001';
  if (last && newSet) { set = `set-${String(Number(last.set.slice(4)) + 1).padStart(3, '0')}`; const rec = {}; for (const s of last.sets) { rec[s] = {}; for (const f of await list(join(backup, s))) rec[s][f] = sha(await readFile(join(backup, s, f))); } await put(join(backup, set, 'earlier.enc.json'), await codec.lock(rec, pass)); }
  let added = 0; for (const e of before.main.ledger.entries) { const to = join(backup, set, e.file); if (await exists(to)) continue; await mkdir(dirname(to), { recursive: true }); await cp(join(src, e.file), to, { errorOnExist: true, force: false }); added++; }
  const led = join(backup, set, `ledger/${String(n).padStart(6, '0')}.enc.json`); if (n && !await exists(led)) await put(led, text);
  const after = await verifyAll(root, backup, pass, { open: codec.open, reading: false });
  if (after.problems.length || after.back.count !== n) throw new SafeError('The backup failed its check after copying. Do not save it.');
  return { added, count: n, set };
}
