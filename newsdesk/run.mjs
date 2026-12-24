#!/usr/bin/env node
// The Newsroom job. MODE is one of:
//   check           prove the archive is intact, handle commissioner requests, publish nothing new
//   draft           write an encrypted draft that is not on the site, or skip the day
//   approve         publish that exact draft. Needs the code shown when the draft is read
//   relock          move the archive to a new passcode
//   rebuild-backup  recreate a missing backup or marker from the verified originals
//   restore-notes   bring back a missing notes file from the repository history or backup
// A scheduled run can only make a draft. It writes the draft and status files and nothing
// else: no edition, no notice, no change to the website's files.
// There is no mode that publishes without an approval code. Every edition needs one.
// It never writes the league, archive or corrections files, and stops if they change.
// Logs are public, so it prints fixed sentences only.
import { readFile, readdir, rm } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SafeError, guardProcess } from '../importer/safe-error.mjs';
import { EMPTY_CORRECTIONS, build } from '../site/js/engine.js';
import { extend } from '../site/js/careers.js';
import { addLineups } from '../site/js/lineups.js';
import { draftOrder, draftProblems } from '../site/js/draft-order.js';
import { append, canonical, exists, headOf, list, makeMarker, openArchive, print, put, realCodec, saveStatus, sha, writeReading, writeSums } from './archive.mjs';
import { backUp, restoreFromBackup } from './backup.mjs';
import { truth } from './facts.mjs';
import { readSleeper } from './read.mjs';
import { relock } from './relock.mjs';
import { GONE, NOT_STARTED, NO_BACKUP, NO_MARKER, NO_NOTES, readEvidence, startState } from './state.mjs';
import { LIMITS, checkPicks, choose, holdReason, validate } from './rules.mjs';
import { coverage, finish, writer } from './stories.mjs';
import { latestSet, verifyAll } from './verify.mjs';

export const MODES = ['check', 'draft', 'approve', 'relock', 'rebuild-backup', 'restore-notes'];
const LEAGUE = ['league', 'archive', 'corrections'], daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const eastern = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
const weekday = (now) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(now);
const leaguePrint = async (root) => { const out = []; for (const f of LEAGUE) out.push(sha(await exists(join(root, `site/data/${f}.enc.json`)) ?? '')); return out.join(); };

// The approval code is a fingerprint of the whole draft, including a random value made for
// it. Any change to the draft, or a new draft with the same words, gives a different code.
// The random value also means the code tells an outsider nothing about the text.
export const approvalCode = (draft) => print(draft).slice(0, 16).toUpperCase().match(/.{4}/g).join('-');
const tidy = (c) => String(c ?? '').toUpperCase().replace(/[^0-9A-F]/g, '');
const covers = (arts) => canonical(arts.flatMap((a) => a.covers).sort());

// Requests made on the Newsroom desk page and uploaded by the repository's owner.
export const CATEGORIES = ['Factual error', 'Data was later corrected', 'Inappropriate content', 'Other'];
function requestProblem(q, A, L) {
  if (!q || typeof q !== 'object' || !['correction', 'withdrawal', 'reinstatement', 'decision'].includes(q.kind)) return 'The request was not understood.';
  if (typeof q.note !== 'string' || q.note.trim().length < 5 || q.note.length > 2000) return 'The request needs an explanation of 5 to 2,000 characters.';
  const N = A.notices(), ids = new Set(A.editions().flatMap((e) => e.articles.map((a) => a.id)));
  if (typeof q.request !== 'string' || !q.request || N.some((n) => n.request === q.request)) return 'The request was already handled.';
  if (q.kind === 'decision') { const o = draftOrder(L, q.season, { slots: q.slots }); return o?.confirmed ? (N.some((n) => n.kind === 'decision' && n.season === q.season && canonical(n.slots) === canonical(q.slots)) ? 'That draft order is already confirmed.' : '') : 'The draft order does not fit the season’s results.'; }
  if (!ids.has(q.article)) return 'The request names an article that does not exist.';
  if (!CATEGORIES.includes(q.category)) return 'The request has no valid category.';
  if (q.replacement && !ids.has(q.replacement)) return 'The replacement article does not exist.';
  const last = N.filter((n) => n.article === q.article && ['withdrawal', 'reinstatement'].includes(n.kind)).at(-1)?.kind;
  if (q.kind === 'withdrawal' && last === 'withdrawal') return 'That article is already withdrawn.'; if (q.kind === 'reinstatement' && last !== 'withdrawal') return 'That article is not withdrawn.';
  return '';
}

export async function runNewsroom({ root, backup = null, leagueId, passcode, oldPasscode, mode = 'check', approval = '', scheduled = false, evidence = null, base, gapMs, between, now = new Date(), codec = realCodec, step = async () => {}, log = () => {} }) {
  if (!MODES.includes(mode)) throw new SafeError('Unknown Newsroom mode.');
  if (scheduled && mode !== 'draft') throw new SafeError('A scheduled run may only make a draft. Nothing was changed.');
  if ((passcode ?? '').trim().length < 12) throw new SafeError('LEAGUE_PASSCODE is missing or shorter than 12 characters.');
  const guard = await leaguePrint(root), open = codec.open, stop = (r) => { if (r.problems.length) throw new SafeError(`Newsroom stopped, nothing was published. ${r.problems[0]}`); };
  const raw = await exists(join(root, 'newsroom/ledger.enc.json')), lastSet = backup ? await latestSet(backup) : null;
  // A vanished archive is reported before anything tries to open, rebuild or re-lock it.
  if (!raw && (await startState({ dir: join(root, 'newsroom'), ledger: { entries: [] }, status: null, backupSet: lastSet, evidence })).error) throw new SafeError(GONE);
  if (mode === 'relock') { const r = await relock(root, oldPasscode, passcode, { codec, step }); if (backup && r.count) await backUp(root, backup, passcode, { codec, newSet: true }); log(r.count ? 'The Newsroom archive now uses the new passcode. Every item was checked.' : NOT_STARTED); return { relocked: r.count }; }

  // 1. Nothing happens until the archive's state is known and both copies are proven intact.
  const A = await openArchive(root, passcode, codec), state = await startState({ dir: A.dir, ledger: A.ledger, status: A.status, backupSet: lastSet, evidence });
  if (state.error) throw new SafeError(state.error);
  const fixing = mode === 'rebuild-backup', first = await verifyAll(root, backup, passcode, { open, reading: false, marker: !fixing && !state.markerLost }); stop(first); const startHead = headOf(A.ledger), started = state.kind === 'started';
  if (mode === 'restore-notes') { if (A.status) { log('The notes file is present. Nothing needed restoring.'); return { restored: false }; } await restoreNotes(); return { restored: true }; }
  if (fixing) {
    if (!started) { log(NOT_STARTED); return { rebuilt: false }; }
    const lostBackup = backup && !first.back.set, lostFile = state.marker == null; if (!lostBackup && !state.markerLost) { log('The backup and marker already exist and are intact.'); return { rebuilt: false }; }
    // The tag keeps its original text if it survived. Otherwise the file's text is used, or a new one is made.
    if (lostFile) await put(join(A.dir, 'started.json'), evidence?.tag ?? makeMarker(A.ledger.entries[0]));
    if (backup) await backUp(root, backup, passcode, { codec }); stop(await verifyAll(root, backup, passcode, { open, reading: false }));
    log(`${[lostBackup ? 'The backup was' : '', state.markerLost ? 'The marker was' : ''].filter(Boolean).join(' rebuilt. ')} rebuilt. Every original was verified first.`); return { rebuilt: true };
  }
  if (started && backup && !first.back.set) throw new SafeError(NO_BACKUP);
  if (state.markerLost) throw new SafeError(NO_MARKER);
  if (state.notesLost) throw new SafeError(NO_NOTES);
  if (!started) log(`${NOT_STARTED} Checked so far: the website’s code, the league files’ encryption, and that no stray files are present.`);
  else log(`Archive verified: ${first.main.count} item(s), the ledger and the marker.${first.back ? ` The backup holds ${first.back.count} matching item(s).` : ''}`);

  // Notes come back from the newest copy that opens: the repository's history first, then the backup.
  async function restoreNotes() {
    const copies = [['the repository history', evidence?.notes]]; if (lastSet) for (const f of (await list(lastSet.dir)).filter((x) => x.startsWith('notes/')).reverse()) copies.push(['the backup', (await exists(join(lastSet.dir, f))).toString('utf8')]);
    for (const [where, t] of copies) { if (!t) continue; for (const p of [passcode, oldPasscode].filter(Boolean)) { let v = null; try { v = await open(t, p); } catch { continue; } if (v?.v !== 1 || !(Date.parse(v.startedAt) <= now.getTime()) || typeof v.held !== 'object') continue; await saveStatus(A, v, passcode, codec); log(`The notes file was restored from ${where}. Waiting stories will return in the next draft.`); return; } }
    throw new SafeError('RECOVERY REQUIRED. Nothing was changed. No usable copy of the notes was found in the repository history or the backup. Restore newsroom/status.enc.json from an offline copy.');
  }
  const source = (await readFile(new URL('./stories.mjs', import.meta.url), 'utf8')), date = eastern(now), status = structuredClone(A.status ?? { v: 1, startedAt: now.toISOString(), savedAt: null, checkedAt: null, held: {}, shownHeld: [], skips: [], desk: [], firstWeek: null });

  // 2. League data, opened for reading only.
  const file = async (f) => { const t = await exists(join(root, `site/data/${f}.enc.json`)); if (!t) return null; const j = t.toString('utf8'); return j.includes('"empty"') ? null : open(j, passcode); };
  const db = await file('league'); if (!db) throw new SafeError('No league data has been imported yet.');
  const fixes = { ...EMPTY_CORRECTIONS, ...(await file('corrections') ?? {}) }, L = addLineups(extend(build(db, fixes)));

  // Weeks before the Newsroom began are history, not late news.
  if (!status.firstWeek) { const l = db.seasons.at(-1); status.firstWeek = { season: l.season, week: Math.max(1, ...l.weeks) }; }

  // 3. Commissioner requests.
  const box = join(A.dir, 'inbox'); let handled = 0; const names = scheduled ? [] : (await readdir(box).catch(() => [])).sort();
  for (const n of names) {
    let q = null; try { q = await open(await readFile(join(box, n), 'utf8'), passcode); } catch { /* reported below */ }
    const why = q ? requestProblem(q, A, L) : 'The request could not be opened with this passcode.';
    if (!why) { const k = A.notices().length + 1, { kind, article, category, note, replacement, season, slots, request } = q; await append(A, { id: `notice-${k}`, n: k, date, kind, request, note: note.trim(), ...(kind === 'decision' ? { season, slots } : { article, category, ...(replacement ? { replacement } : {}) }) }, 'notice', passcode, codec, step); }
    status.desk = [...(status.desk ?? []), { date, ok: !why, why }].slice(-10); await rm(join(box, n)); handled++;
  }

  const result = { mode, published: 0, skipped: '', held: [], drafted: 0, kept: false, handled }; let heldChanged = false;
  const draftFile = join(A.dir, 'draft.enc.json');
  if (mode !== 'check') {
    // 4. Sleeper, read twice. On import days names come from the league file.
    const live = await readSleeper({ leagueId, base, gapMs, between, fromSeason: status.firstWeek.season, skipPlayers: weekday(now) === 'Wed' && [8, 9, 10, 11, 0].includes(now.getUTCMonth()) });
    const p = checkPicks({ db, live }), season = [...L.seasons].reverse().find((s) => s.regularComplete)?.season, decision = A.notices().filter((n) => n.kind === 'decision' && n.season === season).at(-1);
    let order = season ? draftOrder(L, season, decision) : null; const real = order && live.current.drafts.find((d) => String(d.season) === order.for && live.current.league.season === order.for);
    if (order && real && draftProblems(real, order).length) order = { ...order, status: 'review' };
    const lookup = truth({ db, live, L, order, picks: p.picks }), env = { lookup, source, live, db, picksOk: p.ok };
    const past = A.editions().flatMap((e) => e.articles), covered = new Set(past.flatMap((a) => a.covers)), since = Date.parse(status.startedAt) - 7 * 864e5, bad = new Map();
    const check = (a) => { const v = validate(a, env); if (!v.ok) bad.set(a.key, { topic: a.topic, why: holdReason(v.why), code: v.why }); return v.ok; };
    const make = writer({ db, live, L, order, picks: p.picks, date, weekday: weekday(now), firstWeek: status.firstWeek, since, used: past.slice(-12).map((a) => a.tpl), test: check });
    const { stories, off } = make(covered, past.filter((a) => a.topic === 'preview' && a.week && !a.tpl.startsWith('status')).at(-1)), passed = stories.filter(check);
    const held = {}; for (const [k, v] of bad) held[k] = { ...v, since: status.held[k]?.since ?? date };
    heldChanged = canonical(Object.keys(held).sort()) !== canonical(Object.keys(status.held).sort()); status.held = held; result.held = Object.values(held).map((h) => h.code); result.pickProblems = p.problems;

    const t = await exists(draftFile), saved = t ? await open(t.toString('utf8'), passcode) : null;
    // A draft is still good only while nothing was published after it and all of it holds.
    const current = (d) => d.base === headOf(A.ledger) && daysBetween(d.date, date) >= 0 && daysBetween(d.date, date) <= 3 && d.articles.every((a) => a.facts.every((x) => lookup(x.p) === x.s) && !a.covers.some((c) => covered.has(c)) && (!a.asOf || a.topic === 'recap' || ((c) => !c.behind && c.week === a.asOf.week)(coverage(db, live, a.asOf.season))));
    if (mode === 'approve') {
      if (!saved) throw new SafeError('There is no draft to approve.');
      if (tidy(approval).length !== 16) throw new SafeError('Approval needs the 16-character code shown when the draft is read. Nothing was published.');
      if (tidy(approval) !== tidy(approvalCode(saved))) throw new SafeError('That code does not match the current draft. The draft may have changed since it was read. Nothing was published.');
      if (A.editions().some((e) => e.date >= date)) throw new SafeError('An edition already ran today. Nothing was published.');
      if (!current(saved)) throw new SafeError('Something in this draft has changed since it was written, or it is more than three days old. Make and read a new draft.');
      await publish(saved.articles.map((a, i) => ({ ...a, id: `${date}-${i + 1}`, date })), approvalCode(saved)); await rm(draftFile);
    } else {
      const c = choose(passed, A.editions(), date, off), arts = c.articles.map((a, i) => finish(a, `${date}-${i + 1}`, date)); result.skipped = c.why;
      const cov = coverage(db, live, db.seasons.at(-1).season), data = { read: date, season: db.seasons.at(-1).season, week: cov.week, behind: cov.behind }, sameData = (d) => d.data?.season === data.season && d.data.week === data.week && d.data.behind === data.behind;
      // The same news with every fact still true keeps the draft, so a code already read stays good.
      if (arts.length && saved && current(saved) && sameData(saved) && covers(saved.articles) === covers(arts)) { result.kept = true; result.drafted = saved.articles.length; }
      else if (arts.length) { await put(draftFile, await codec.lock({ v: 2, nonce: [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join(''), date, base: headOf(A.ledger), data, articles: arts }, passcode)); result.drafted = arts.length; }
      else { if (saved) { await rm(draftFile); result.dropped = true; } status.skips = [...status.skips.filter((s) => s.date !== date), { date, why: c.why }].slice(-30); }
    }
    async function publish(articles, code) { const y = live.current.league.season; await append(A, { id: `edition-${date}`, n: A.editions().length + 1, date, season: y, publishedAt: now.toISOString(), approval: code, articles }, 'edition', passcode, codec, step); result.published = articles.length; }
  }

  // 5. Save. Quiet days change no files, apart from one status note a week.
  status.checkedAt = date; status.archive = A.ledger.entries.length > 0; status.shownHeld = Object.values(status.held).filter((h) => daysBetween(h.since, date) >= LIMITS.heldDays).map(({ topic, why, since }) => ({ topic, why, since }));
  const save = result.published || handled || heldChanged || (result.drafted && !result.kept) || result.dropped || !status.savedAt || daysBetween(status.savedAt, date) >= 7;
  if (save) { status.savedAt = date; await saveStatus(A, status, passcode, codec); await step('status'); if (A.ledger.entries.length && !scheduled) await writeReading(A, passcode, codec); await step('reading'); await writeSums(root); await step('sums'); }
  stop(await verifyAll(root, backup, passcode, { open }));
  if (scheduled && (headOf(A.ledger) !== startHead || result.published)) throw new SafeError('A scheduled run tried to change the archive. Do not save this run.');
  if (await leaguePrint(root) !== guard) throw new SafeError('League data changed during the Newsroom run. Do not save this run.');
  result.saved = !!save; log(result.published ? 'Checks passed. A new edition was saved.' : result.kept ? 'Checks passed. The saved draft is still current, so its code has not changed.' : result.drafted ? 'Checks passed. A draft is ready to read. It is not on the site.' : handled ? 'Checks passed. Commissioner requests were handled.' : 'Checks passed. Nothing to publish today.');
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stop = guardProcess('Newsroom stopped: '), e = process.env, root = fileURLToPath(new URL('..', import.meta.url));
  const log = (x) => { console.log(x); if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, `${x}\n\n`); };
  if (process.argv[2] === 'backup') backUp(root, resolve(e.BACKUP_DIR), e.LEAGUE_PASSCODE).then((r) => console.log(r.count ? `Backup verified: ${r.count} item(s) match the archive.` : NOT_STARTED)).catch(stop);
  // On your own computer, after a loss: node newsdesk/run.mjs from-backup <backup folder>
  else if (process.argv[2] === 'from-backup') restoreFromBackup(resolve(process.argv[3] ?? ''), root, e.LEAGUE_PASSCODE ?? '').then((r) => console.log(`Restored and verified ${r.count} item(s). Upload the newsroom and site/data/news folders, then run “rebuild-backup”.`)).catch(stop);
  else (async () => {
    if (!e.EVIDENCE_DIR) throw new SafeError('The repository’s history was not checked first. Nothing was changed.');
    await runNewsroom({ root, evidence: await readEvidence(resolve(e.EVIDENCE_DIR)), backup: e.BACKUP_DIR ? resolve(e.BACKUP_DIR) : null, leagueId: e.LEAGUE_ID?.trim(), passcode: e.LEAGUE_PASSCODE, oldPasscode: e.LEAGUE_PASSCODE_OLD || undefined, mode: e.MODE, approval: e.APPROVAL_CODE, scheduled: e.GITHUB_EVENT_NAME === 'schedule', base: e.SLEEPER_BASE, gapMs: e.SLEEPER_BASE ? 0 : undefined, between: e.SLEEPER_BASE ? 0 : undefined, log });
  })().catch(stop);
}
