// Decides, before anything else happens, whether this repository is new, in good order, or
// has lost something. "New" needs every witness to agree that nothing was ever here.
//
// Witnesses, kept in different places:
//   the archive's own files        newsroom/ on main
//   the marker file                newsroom/started.json on main
//   the marker tag                 a Git tag, outside every branch
//   Git history of main            shows the ledger or notes once existed, even if deleted
//   the backup branch              newsroom-archive
//   the job's notes                newsroom/status.enc.json records that an archive exists
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SafeError } from '../importer/safe-error.mjs';
import { exists, list, markerFits } from './archive.mjs';

export const NOT_STARTED = 'The archive has not been started yet. There is no backup to verify.';
const RECOVER = 'RECOVERY REQUIRED. Nothing was changed.';
export const GONE = `${RECOVER} A Newsroom archive existed in this repository before, but it is missing now. This is not a new installation. Do not make a draft. Restore the newsroom folder from the repository history, the newsroom-archive branch or an offline copy, as described in RESTORE.md.`;
export const NO_NOTES = `${RECOVER} The Newsroom notes file (newsroom/status.enc.json) is missing. It records when the Newsroom began and which stories are waiting. Run the Newsroom workflow with “restore-notes” to bring it back from the repository history or the backup.`;
export const NO_BACKUP = `${RECOVER} The archive exists but its backup is missing. Find out why, then run the Newsroom workflow with “rebuild-backup”.`;
export const NO_MARKER = `${RECOVER} The archive exists but its permanent marker is missing. Find out why, then run the Newsroom workflow with “rebuild-backup”, which checks every article before replacing it.`;
export const BAD_MARKER = `${RECOVER} The archive’s permanent marker was altered or belongs to a different archive. Compare the archive with an offline copy before doing anything else. See RESTORE.md.`;

// Written by "git.sh evidence". A half-finished look is never treated as "nothing found".
export async function readEvidence(dir) {
  const get = async (f) => (await exists(join(dir, f)))?.toString('utf8') ?? null;
  if (await get('complete') !== 'yes\n') throw new SafeError('The repository’s history could not be checked, so nothing was changed.');
  return { tag: await get('tag'), history: await get('ledger-history') != null, notes: await get('notes'), branch: await get('branch') != null };
}

// evidence is null only in tests of single functions, where there is no repository.
export async function startState({ dir, ledger, status, backupSet, evidence }) {
  const marker = (await exists(join(dir, 'started.json')))?.toString('utf8') ?? null, files = await list(dir), e = evidence ?? {};
  const started = !!ledger.entries.length, signs = marker != null || e.tag != null || e.history || e.branch || !!backupSet || !!status?.archive || files.some((f) => /^(originals|notices)\//.test(f));
  if (!started && signs) return { kind: 'gone', error: GONE };
  if (!started) return { kind: 'new', notesLost: !status && (e.notes != null || files.includes('draft.enc.json')) };
  const first = ledger.entries[0];
  if (marker != null && !markerFits(marker, first)) return { kind: 'started', error: BAD_MARKER };
  if (e.tag != null && !markerFits(e.tag, first)) return { kind: 'started', error: BAD_MARKER };
  if (e.tag != null && marker != null && e.tag !== marker) return { kind: 'started', error: BAD_MARKER };
  return { kind: 'started', marker, markerLost: marker == null || (evidence != null && e.tag == null), notesLost: !status };
}
