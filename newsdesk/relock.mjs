// Changes the passcode on the whole Newsroom archive without changing a word of it.
// All or nothing: every file is opened with the old passcode, checked against the ledger,
// locked with the new one in a separate folder, reopened and checked against the SAME
// ledger. Only then do the new files take the old ones' place.
import { cp, mkdtemp, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { SafeError } from '../importer/safe-error.mjs';
import { canonical, exists, list, openArchive, pool, put, realCodec, writeReading, writeSums } from './archive.mjs';
import { verifyAll, verifyCopy } from './verify.mjs';

export async function relock(root, oldPass, newPass, { codec = realCodec, step = async () => {} } = {}) {
  if (!oldPass || !newPass || oldPass === newPass) throw new SafeError('Re-locking needs both the old and the new passcode.');
  const dir = join(root, 'newsroom'); if (!await exists(join(dir, 'ledger.enc.json'))) return { count: 0 };
  if ((await list(join(dir, 'inbox'))).length) throw new SafeError('Re-locking stopped: a commissioner request is still waiting. Run the Newsroom check first.');
  const now = await verifyCopy(dir, oldPass, { open: codec.open }); if (now.problems.length) throw new SafeError(`Re-locking stopped, nothing was changed. ${now.problems[0]}`);
  const temp = await mkdtemp(join(root, '.relock-')), next = join(temp, 'newsroom');
  try {
    const files = ['ledger.enc.json', 'status.enc.json', 'draft.enc.json', ...now.ledger.entries.map((e) => e.file)];
    await pool(files, async (f) => { const t = await exists(join(dir, f)); if (!t) return; await put(join(next, f), await codec.lock(await codec.open(t.toString('utf8'), oldPass), newPass)); await step(f); });
    const mark = await exists(join(dir, 'started.json')); if (mark) await put(join(next, 'started.json'), mark); // not locked, and never changes
    const re = await verifyCopy(next, newPass, { open: codec.open });
    if (re.problems.length || canonical(re.ledger) !== canonical(now.ledger)) throw new SafeError('Re-locking failed its check. Nothing was changed.');
    await step('swap');
    await rename(dir, join(temp, 'old')); try { await rename(next, dir); } catch (e) { await rename(join(temp, 'old'), dir); throw e; }
    const A = await openArchive(root, newPass, codec); await writeReading(A, newPass, codec); await writeSums(root);
    const end = await verifyAll(root, null, newPass, { open: codec.open }); if (end.problems.length) { await rm(dir, { recursive: true }); await cp(join(temp, 'old'), dir, { recursive: true }); throw new SafeError('Re-locking failed its final check. The archive was put back.'); }
    return { count: now.count };
  } finally { await rm(temp, { recursive: true, force: true }); }
}
