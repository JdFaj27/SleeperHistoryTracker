#!/usr/bin/env node
// Usage: LEAGUE_ID=... LEAGUE_PASSCODE=... node importer/import.mjs [--full]
// Safe to run any number of times: seasons are keyed by year and replaced, never appended.
// This program prints counts only. Names, IDs and scores never go to the log.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Sleeper } from './sleeper.mjs';
import { transformSeason, managersFrom, SCHEMA } from './transform.mjs';
import { auditSeason, auditHistory } from './audit.mjs';
import { SafeError, guardProcess } from './safe-error.mjs';
import { encryptJson, decryptJson, MIN_PASSCODE } from '../site/js/crypto.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), full = args.includes('--full') || process.env.FULL_REFRESH === 'true';
const dataDir = resolve(process.env.DATA_DIR ?? `${here}/../site/data`);
const files = { db: `${dataDir}/league.enc.json`, raw: `${dataDir}/archive.enc.json`, fix: `${dataDir}/corrections.enc.json` };

export async function runImport({ leagueId, passcode, oldPasscode, base, full = false, log = console.log, gapMs }) {
  if (!/^\d{6,25}$/.test(leagueId ?? '')) throw new SafeError('LEAGUE_ID is missing or is not a Sleeper league number.');
  if ((passcode ?? '').trim().length < MIN_PASSCODE) throw new SafeError(`LEAGUE_PASSCODE is missing or shorter than ${MIN_PASSCODE} characters.`);
  let relock = false; // true when files must be re-saved under a new passcode
  const load = async (f) => {
    let text; try { text = await readFile(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    let j; try { j = JSON.parse(text); } catch { throw new SafeError('A saved league file is damaged. Nothing was changed. Restore it from the repository history.'); }
    if (j.empty) return null;
    try { return await decryptJson(j, passcode); }
    catch (e) {
      if (e.code === 'BAD_PASSCODE' && oldPasscode) { try { const v = await decryptJson(j, oldPasscode); relock = true; return v; } catch { /* neither passcode fits */ } }
      if (e.code === 'BAD_PASSCODE') throw new SafeError('The saved league file was locked with a different passcode. Nothing was changed. See "Changing the passcode" in the README.'); throw e; }
  };
  const old = await load(files.db), oldRaw = await load(files.raw), fixes = await load(files.fix);
  const api = new Sleeper(base, gapMs), state = await api.state();
  const back = await api.chainBack(leagueId), chain = [...back, ...(await api.chainForward(back.at(-1).league, state))];
  log(`Found ${chain.length} linked season(s).`);

  const players = await api.players();
  const seasons = new Map((old?.seasons ?? []).map((s) => [s.season, s])), archive = { ...(oldRaw?.seasons ?? {}) }, fresh = [];
  const names = { ...(old?.players ?? {}) }; let kept = 0, refused = 0;
  for (const { league, brokenLink } of chain) {
    const prev = seasons.get(String(league.season));
    if (!full && prev?.complete && prev.schema === SCHEMA && prev.leagueId === league.league_id) { kept++; continue; }
    const raw = await api.season(league, state); raw.brokenLink = brokenLink;
    const stats = {}; for (const w of Object.keys(raw.matchups)) stats[w] = await api.weekStats(league.season, w);
    const s = transformSeason(raw, { state, players, stats });
    if (prev && s.games.length < prev.games.length) { refused++; log('Sleeper returned less data than is already saved for one season. The saved version was kept.'); continue; }
    s.audit = auditSeason(raw, s, state);
    for (const pid of s._keep) { const p = players[pid]; if (p) names[pid] = { n: p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || pid, p: p.fantasy_positions?.[0] ?? p.position ?? '', t: p.team ?? '' }; }
    for (const d of s.drafts) for (const p of d.picks) names[p.pid] ??= { n: p.nm || p.pid, p: p.pos ?? '', t: '' };
    delete s._keep; seasons.set(s.season, s); archive[s.season] = raw; fresh.push(raw);
  }
  const list = [...seasons.values()].sort((a, b) => a.season - b.season);
  const body = { schema: SCHEMA, sport: 'nfl', name: list.at(-1)?.name ?? 'League', seasons: list, managers: managersFrom(fresh, old?.managers), players: names, audit: auditHistory(list) };
  const same = old && !relock && JSON.stringify({ ...old, updatedAt: 0 }) === JSON.stringify({ ...body, updatedAt: 0 });
  const audits = list.flatMap((s) => s.audit), count = (l) => audits.filter((a) => a.level === l).length;
  if (!same) {
    await mkdir(dataDir, { recursive: true });
    // Each file is unlocked again and compared before it replaces the old one.
    const save = async (f, v) => {
      const locked = JSON.stringify(await encryptJson(v, passcode));
      if (JSON.stringify(await decryptJson(JSON.parse(locked), passcode)) !== JSON.stringify(v)) throw new SafeError('An encrypted file failed its own check. Nothing was changed.');
      await writeFile(f + '.tmp', locked); await rename(f + '.tmp', f);
    };
    if (relock && fixes) await save(files.fix, fixes);
    await save(files.raw, { note: 'Untouched Sleeper API responses', seasons: archive });
    await save(files.db, { ...body, updatedAt: new Date().toISOString() });
  }
  log(`Seasons saved: ${list.length} (${kept} finished season(s) reused). API calls: ${api.calls}.`);
  log(`Audit: ${count('ok')} passed, ${count('warn')} warnings, ${count('fail')} failed, ${count('missing')} missing items. Details are on the site's Data page.`);
  log(same ? 'Nothing new since the last import.' : 'Encrypted files updated.');
  return { changed: !same, body, refused };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stop = guardProcess('Import stopped: ');
  runImport({ leagueId: process.env.LEAGUE_ID?.trim(), passcode: process.env.LEAGUE_PASSCODE, oldPasscode: process.env.LEAGUE_PASSCODE_OLD || undefined, base: process.env.SLEEPER_BASE, full, gapMs: process.env.SLEEPER_BASE ? 0 : undefined })
    .catch(stop);
}
