// Player careers and championship rings. It only READS the league file, the saved Sleeper
// originals and the results of engine.js, so it cannot change any existing number.
//
// Rules this file keeps:
// - A player is his Sleeper ID. Names are only labels.
// - Nothing missing becomes a zero. An unknown value is null and is counted as unknown.
// - Coverage is worked out first, and every total says whether it is complete.
// - Only regular-season and championship-bracket weeks count. Consolation weeks, including
//   the third-place game, add nothing to any total.
// - One row per player per week, one ring per player per season, one event per transaction.
import { awardBook, awardRecord } from './awards.js';
import { r2 } from './engine.js';

export const FIRST_SEASON = 2026;
export const CAREER_RULES = { minStarts: 8, secondLookDays: 6 };
const sum = (a) => a.reduce((x, y) => x + y, 0), uniq = (a) => [...new Set(a)], num = (v) => typeof v === 'number' && Number.isFinite(v);
const list = (v) => (Array.isArray(v) ? v.filter((p) => p && p !== '0').map(String) : []);
const same = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

export function lastWeekOf(set) {
  if (!set.playoffStart || !set.playoffTeams) return null;
  const rounds = Math.max(1, Math.ceil(Math.log2(set.playoffTeams))), extra = set.roundType === 2 ? rounds : set.roundType === 1 ? 1 : 0;
  return Math.min(18, set.playoffStart + rounds + extra - 1);
}

// Text that changes if anything a ring depends on changes. Stage 3 would save it twice.
export const ringPrint = (r) => JSON.stringify([r.season, r.champ, r.scores, [...r.members.map((x) => x.pid)].sort()]);

// archive: the saved Sleeper originals ({seasons: {2026: ...}}), or null when they can't be opened.
// looks: [{season, print, at}], repeat checks of a finished final. Nothing in this version
// records them, so without them a ring always stays provisional.
export function careerBook(L, archive = null, { from = FIRST_SEASON, looks = [] } = {}) {
  const C = L.corrections, real = (id) => { const seen = new Set(); while (C.merge[id] && !seen.has(id)) { seen.add(id); id = C.merge[id]; } return id; };
  const counts = (q) => q.type === 'regular' || q.type === 'playoff';
  const at = new Map(L.scores.map((x) => [`${x.season}|${x.wk}|${x.r}`, x]));
  const owner = (s, r, wk) => { const o = C.ownership.find((x) => String(x.season) === s.season && x.roster === r && wk >= (x.from ?? 1) && wk <= (x.to ?? 99)), id = o?.manager ?? s.teams.find((t) => t.roster === r)?.manager; return id == null ? null : real(id); };
  const teamName = (s, r) => s.teams.find((t) => t.roster === r)?.name ?? null;
  const seasons = L.seasons.filter((s) => +s.season >= from), rows = [], events = [], coverage = [], titles = [];

  // ---- 1. What is on record, before anything is added up ---------------------------------
  const feedOf = (raw, wk) => { // Do Sleeper's weekly rosters include injured-reserve and taxi players?
    if (!raw || !wk) return 'untested'; let yes = 0, no = 0;
    const moved = new Set(Object.values(raw.transactions ?? {}).flat().filter((t) => t?.status === 'complete' && (t.leg ?? 0) >= wk).flatMap((t) => [...Object.keys(t.adds ?? {}), ...Object.keys(t.drops ?? {})]));
    for (const r of raw.rosters ?? []) { const m = (raw.matchups?.[wk] ?? []).find((x) => x.roster_id === r.roster_id); if (!Array.isArray(m?.players)) continue; for (const p of uniq([...list(r.reserve), ...list(r.taxi)])) if (!moved.has(p)) { if (m.players.includes(p)) yes++; else no++; } }
    return !yes && !no ? 'untested' : !no ? 'yes' : !yes ? 'no' : 'mixed';
  };
  for (const s of seasons) {
    const raw = archive?.seasons?.[s.season] ?? null, end = lastWeekOf(s.settings), done = s.status === 'complete' || s.complete;
    const saved = raw ? Object.keys(raw.matchups ?? {}).map(Number) : [], due = Math.max(0, done && end ? end : 0, ...saved, ...s.weeks), weeks = [], teams = s.teams.length, fin = s.games.find((x) => x.label === 'Championship');
    for (let wk = 1; wk <= Math.max(due, end ?? 0); wk++) {
      const notes = []; let status = 'complete', here = [];
      if (wk > due) { weeks.push({ wk, status: 'upcoming', notes, unknown: 0 }); continue; }
      const ms = raw ? raw.matchups?.[wk] ?? [] : null, scored = ms ? ms.some((m) => (m.custom_points ?? m.points) > 0) : s.weeks.includes(wk);
      if (!scored) { weeks.push({ wk, status: 'missing', notes: ['No scores on record.'], unknown: 0 }); continue; }
      const from1 = ms ?? Object.entries(s.lineups[wk] ?? {}).map(([r, l]) => ({ roster_id: +r, players: Object.keys(l.x), starters: l.s, players_points: l.x, points: l.p, light: true }));
      if (from1.length < teams) { status = 'partial'; notes.push(`${teams - from1.length} of ${teams} teams missing.`); }
      let lost = 0, noList = 0, off = 0, unknown = 0;
      for (const m of from1) {
        const st = list(m.starters), sp = m.starters_points, x = at.get(`${s.season}|${wk}|${m.roster_id}`), has = Array.isArray(m.players); if (!has) noList++;
        const pts = (p) => { const v = m.players_points?.[p]; if (num(v)) return r2(v); const i = (m.starters ?? []).indexOf(p); return i >= 0 && num(sp?.[i]) ? r2(sp[i]) : null; };
        const mine = uniq([...list(m.players), ...st]).map((pid) => ({ pid, season: s.season, wk, r: m.roster_id, m: x?.m ?? owner(s, m.roster_id, wk), p: pts(pid), start: st.includes(pid), type: x?.type ?? null, final: !!fin && fin.wk.includes(wk) && [fin.a.r, fin.b.r].includes(m.roster_id), also: [] }));
        const gone = mine.filter((q) => q.start && q.p == null).length; lost += gone; unknown += mine.filter((q) => !q.start && q.p == null).length;
        if (!gone && m.custom_points == null && st.length && num(m.points) && Math.abs(sum(mine.filter((q) => q.start).map((q) => q.p)) - m.points) > 0.1) off++;
        here.push(...mine);
      }
      if (noList) { status = 'partial'; notes.push(`${noList} team${noList > 1 ? 's have' : ' has'} no player list.`); }
      if (lost) { status = 'partial'; notes.push(`${lost} starter${lost > 1 ? 's have' : ' has'} no points on record.`); }
      if (off) { status = 'partial'; notes.push(`${off} lineup${off > 1 ? 's don’t' : ' doesn’t'} add up to the team score.`); }
      if (unknown) notes.push(`${unknown} non-starter${unknown > 1 ? 's have' : ' has'} no points on record.`);
      if (!ms) notes.push('Only players with points are listed. The saved originals were not available.');
      // One row per player per week. The team that started him keeps the week.
      const by = new Map(); for (const q of here) by.set(q.pid, [...(by.get(q.pid) ?? []), q]);
      for (const l of by.values()) {
        const started = l.filter((q) => q.start), keep = started.find(counts) ?? l.find(counts) ?? started[0] ?? l[0]; keep.also = l.filter((q) => q !== keep).map((q) => ({ r: q.r, m: q.m, type: q.type }));
        if (started.length > 1) { keep.disputed = true; keep.start = false; keep.p = null; status = 'partial'; notes.push('Two teams list the same starter. That start is not counted.'); }
        rows.push(keep);
      }
      weeks.push({ wk, status, notes: uniq(notes), unknown });
    }
    const lastSeen = weeks.filter((w) => ['complete', 'partial'].includes(w.status)).at(-1)?.wk ?? null, pick = (st) => weeks.filter((w) => w.status === st).map((w) => w.wk);
    const feed = feedOf(raw, lastSeen), gaps = [];
    if (pick('missing').length) gaps.push(`No scores for week ${pick('missing').join(', ')}.`); if (pick('partial').length) gaps.push(`Incomplete records for week ${pick('partial').join(', ')}.`);
    if (!raw) gaps.push('The saved Sleeper originals could not be used, so players without points are missing.');
    if (feed === 'no') gaps.push('Sleeper’s weekly rosters leave out injured-reserve and taxi players, so weeks rostered are minimums.'); if (feed === 'mixed') gaps.push('Sleeper’s weekly rosters include some injured-reserve and taxi players but not others, so weeks rostered are minimums.');
    if (!s.drafts.length) gaps.push('No draft on record.');
    coverage.push({ season: s.season, live: !done, weeks, due, complete: pick('complete'), partial: pick('partial'), missing: pick('missing'), feed, originals: !!raw, moves: s.tx.length, drafts: s.drafts.length, gaps, whole: !pick('missing').length && !pick('partial').length && !!raw, rosterWhole: !['no', 'mixed'].includes(feed) });
  }
  const cov = new Map(coverage.map((c) => [c.season, c]));

  // ---- 2. Events: draft, moves, and changes nobody recorded --------------------------------
  const seenTx = new Set(), hold = new Map(); let prior = null; // hold: player -> {m, r, season} as replayed
  const snap = new Map(); for (const q of rows) { const k = `${q.season}|${q.wk}`; if (!snap.has(k)) snap.set(k, new Map()); snap.get(k).set(q.pid, q); }
  const add = (e) => events.push(e); // already in time order: season, draft, then week by week
  for (const s of seasons) {
    const raw = archive?.seasons?.[s.season], c = cov.get(s.season), dynasty = s.settings.type === 2, isSame = (h, q) => !!h && (h.season === q.season ? h.r === q.r : h.m === q.m || h.r === q.r);
    if (!dynasty) hold.clear();
    const T = (r, wk) => (r == null ? null : { r, m: owner(s, r, wk), team: teamName(s, r) });
    for (const d of s.drafts) {
      const rd = raw?.drafts?.find((x) => x.draft?.draft_id === d.id)?.draft, when = rd?.last_picked ?? rd?.start_time ?? null;
      for (const p of d.picks) { if (!p.pid) continue; const pid = String(p.pid), r = p.r, to = r != null ? T(r, 1) : p.by ? { r: null, m: real(p.by), team: null } : null; add({ pid, kind: p.keep ? 'keeper' : 'draft', season: s.season, wk: 0, at: when, to, no: p.no, rd: p.rd }); if (to) hold.set(pid, { m: to.m, r, season: s.season }); }
    }
    const tx = s.tx.filter((t) => !seenTx.has(t.id) && seenTx.add(t.id)), byWk = new Map(); for (const t of tx) byWk.set(t.wk, [...(byWk.get(t.wk) ?? []), t]);
    const first = c.weeks.find((w) => ['complete', 'partial'].includes(w.status))?.wk ?? null, top = Math.max(c.due, 18, ...byWk.keys());
    for (let wk = 0; wk <= top; wk++) {
      const reach = new Map(), note = (pid) => { if (!reach.has(pid)) reach.set(pid, [hold.get(pid) ?? null]); };
      for (const t of byWk.get(wk) ?? []) for (const pid of uniq([...Object.keys(t.add), ...Object.keys(t.drop)])) {
        note(pid); const to = t.add[pid] ?? null, fromR = t.drop[pid] ?? null;
        const kind = t.type === 'trade' ? 'trade' : t.type === 'commissioner' ? 'commissioner' : to != null ? 'add' : 'drop';
        add({ pid, kind, how: t.type, season: s.season, wk, at: t.at ?? null, from: T(fromR, wk), to: T(to, wk), bid: to != null && t.bid != null ? t.bid : null, id: t.id });
        if (to != null) hold.set(pid, { m: owner(s, to, wk), r: to, season: s.season }); else hold.delete(pid); reach.get(pid).push(hold.get(pid) ?? null);
      }
      // Compare with that week's roster. A move can land before or after the week is locked,
      // so any point of the week that fits is accepted.
      const w = c.weeks.find((x) => x.wk === wk), now = snap.get(`${s.season}|${wk}`); if (!now || !w) continue;
      for (const [pid, q] of now) {
        const can = reach.get(pid) ?? [hold.get(pid) ?? null], places = [q, ...q.also]; if (can.some((h) => places.some((z) => isSame(h, { ...z, season: s.season })))) { const h = hold.get(pid); if (h && h.season !== s.season) hold.set(pid, { m: q.m, r: q.r, season: s.season }); continue; }
        const was = hold.get(pid) ?? null, old = was && was.season !== s.season;
        add({ pid, kind: 'unrecorded', season: s.season, wk, at: null, from: was ? { r: was.r, m: was.m, team: null } : null, to: T(q.r, wk), opening: !was && wk === first, offseason: !!old || (wk === first && prior != null) });
        if (!reach.has(pid)) hold.set(pid, { m: q.m, r: q.r, season: s.season });
      }
      // Only a complete week can show that someone has left.
      if (w.status === 'complete' && c.feed === 'yes') for (const [pid, h] of [...hold]) if (!now.has(pid) && !(reach.get(pid) ?? []).some((x) => x === null)) { add({ pid, kind: 'unrecorded', season: s.season, wk, at: null, from: { r: h.r, m: h.m, team: h.season === s.season ? teamName(s, h.r) : null }, to: null, offseason: h.season !== s.season }); hold.delete(pid); }
    }
    prior = s;
  }

  // ---- 3. Championships and rings ------------------------------------------------------------
  // The roster at the end of the final's last week. The later saved roster must lead back to it
  // by undoing the moves made since, otherwise the difference is shown and not awarded.
  const finalRoster = (s, r, wks) => {
    const raw = archive?.seasons?.[s.season], c = cov.get(s.season), wk = wks.at(-1), m = raw?.matchups?.[wk]?.find((x) => x.roster_id === r), l = s.lineups[wk]?.[r];
    const starters = new Set(wks.flatMap((w) => list(raw?.matchups?.[w]?.find((x) => x.roster_id === r)?.starters ?? s.lineups[w]?.[r]?.s)));
    const A = new Set(m && Array.isArray(m.players) ? [...list(m.players), ...list(m.starters)] : l ? [...Object.keys(l.x), ...l.s] : []), now = raw?.rosters?.find((x) => x.roster_id === r);
    const out = { A, starters, verified: false, disputed: [], why: '' }, ir = new Set(list(now?.reserve)), taxi = new Set(list(now?.taxi)), taxiKnown = (raw?.rosters ?? []).some((x) => Array.isArray(x.taxi)), B = new Set([...list(now?.players), ...ir, ...taxi]), savedNow = new Set(B);
    out.role = (p) => (starters.has(p) ? 'Starter' : ir.has(p) ? 'Injured reserve' : taxi.has(p) ? 'Taxi squad' : savedNow.has(p) ? (taxiKnown ? 'Bench' : 'Bench or taxi squad') : 'Not starting');
    if (!A.size) { out.why = 'No roster is on record for the final’s last week.'; return out; }
    if (!Array.isArray(m?.players)) { out.why = 'The full roster list for that week is not available.'; return out; }
    if (!savedNow.size) { out.why = 'No later saved roster to compare with.'; return out; }
    const later = s.tx.filter((t) => t.wk >= wk && [...Object.values(t.add), ...Object.values(t.drop)].includes(r)).sort((a, b) => b.at - a.at);
    const undo = (t) => { for (const [p, x] of Object.entries(t.add)) if (x === r) B.delete(p); for (const [p, x] of Object.entries(t.drop)) if (x === r) B.add(p); };
    if (c.feed === 'no') { // weekly rosters leave these players out, so they come from the saved roster
      const touched = new Set(later.flatMap((t) => [...Object.keys(t.add), ...Object.keys(t.drop)])), extra = [...ir, ...taxi].filter((p) => !A.has(p)), sure = extra.filter((p) => !touched.has(p));
      const ok = () => same(new Set([...B].filter((p) => !extra.includes(p))), A); let fit = ok(); for (const t of later) { if (fit) break; undo(t); fit = ok(); }
      sure.forEach((p) => A.add(p)); out.disputed = extra.filter((p) => touched.has(p)); out.verified = fit && !out.disputed.length; out.why = out.verified ? 'Matches the saved roster, which also names the injured-reserve and taxi players.' : 'The saved roster does not lead back to the final’s roster.'; return out;
    }
    if (c.feed === 'mixed') { out.why = 'It is not clear whether the weekly roster includes every injured-reserve and taxi player.'; out.disputed = [...ir, ...taxi].filter((p) => !A.has(p)); return out; }
    let fit = same(A, B), n = 0; for (const t of later) { if (fit) break; undo(t); n++; fit = same(A, B); }
    out.verified = fit; out.why = fit ? (n ? `Matches the saved roster after undoing ${n} later move${n > 1 ? 's' : ''}.` : 'Matches the saved roster.') : 'The saved roster does not lead back to the final’s roster.';
    if (!fit) { const base = new Set(B); out.disputed = [...A].filter((p) => !base.has(p)).concat([...base].filter((p) => !A.has(p))); }
    return out;
  };
  for (const s of seasons) {
    const raw = archive?.seasons?.[s.season], g = (raw?.winners ?? s.brackets?.winners ?? []).find((x) => x.p === 1), set = s.settings, fixed = C.finishes.find((f) => String(f.season) === s.season && f.place === 1)?.roster ?? null;
    const game = s.games.find((x) => x.label === 'Championship'), wks = game?.wk ?? null, champR = fixed ?? (g?.w || null);
    if (!champR) { titles.push({ season: s.season, state: 'open', members: [], disputed: [], runnersUp: [], checks: [], note: s.complete ? 'Sleeper does not name a champion for this season.' : 'The championship has not been decided.' }); continue; }
    const meta = raw?.league?.metadata?.latest_league_winner_roster_id, W = finalRosterSafe(s, champR, wks), otherR = [game?.a.r, game?.b.r].find((r) => r != null && r !== champR) ?? null, O = otherR != null && wks ? finalRoster(s, otherR, wks) : null;
    const tot = (r) => { const sd = [game?.a, game?.b].find((x) => x?.r === r); return sd ? r2(sum(sd.pts)) : null; }, ws = tot(champR), ls = otherR == null ? null : tot(otherR), inFinal = !!game && [game.a.r, game.b.r].includes(champR), c = cov.get(s.season);
    const wkOk = !!wks && wks.every((w) => c.complete.includes(w)), clash = fixed != null && g?.w && fixed !== g.w;
    const checks = [
      { key: 'season', name: 'Sleeper marks the season finished', ok: s.status === 'complete', bad: false, detail: s.status === 'complete' ? 'Finished.' : 'Not marked finished yet.' },
      { key: 'champion', name: 'The champion is named and nothing contradicts it', ok: !!g?.w && !clash && (!meta || Number(meta) === g.w), bad: clash || !!(meta && g?.w && Number(meta) !== g.w), detail: clash ? 'A commissioner correction names a different champion from Sleeper’s bracket.' : !g?.w ? 'The champion comes from a commissioner correction, not from Sleeper’s bracket.' : meta ? (Number(meta) === g.w ? 'The bracket and the league settings agree.' : 'The bracket and the league settings name different teams.') : 'Named by the bracket. Sleeper’s league settings don’t name a winner to compare.' },
      { key: 'scores', name: 'The final’s scores agree', ok: inFinal && wkOk && ws != null && ls != null && ws >= ls, bad: inFinal && ws != null && ls != null && ws < ls, detail: !game ? 'No scores for the final.' : !inFinal ? 'The named champion did not play in the final on record.' : ws < ls ? 'The named champion scored fewer points.' : !wkOk ? 'Records for the final are incomplete.' : ws === ls ? 'The scores are level, so the bracket decides.' : `${ws.toFixed(2)} to ${ls.toFixed(2)}.` },
      { key: 'roster', name: 'The championship roster is verified', ok: W.verified, bad: false, detail: W.why }];
    const members = [...W.A].filter((p) => !W.disputed.includes(p)).map((pid) => ({ pid, role: W.role(pid) })), t = { season: s.season, champ: champR, m: owner(s, champR, wks?.at(-1) ?? 99), team: teamName(s, champR), weeks: wks, scores: [ws, ls], members, disputed: W.disputed.map((pid) => ({ pid })), other: otherR == null ? null : { r: otherR, m: owner(s, otherR, wks.at(-1)), team: teamName(s, otherR) }, runnersUp: O ? [...O.A].filter((p) => !O.disputed.includes(p)).map((pid) => ({ pid, role: O.role(pid) })) : [] };
    const print = ringPrint(t), mine = looks.filter((x) => String(x.season) === s.season).sort((a, b) => a.at - b.at), fit = mine.filter((x) => x.print === print), changed = mine.length > 0 && mine.at(-1).print !== print, apart = fit.length > 1 && fit.at(-1).at - fit[0].at >= CAREER_RULES.secondLookDays * 864e5 && mine.slice(mine.indexOf(fit[0])).every((x) => x.print === print);
    checks.push({ key: 'second', name: 'A second check about a week later finds no change', ok: apart, bad: changed, detail: apart ? 'Checked twice with the same result.' : changed ? 'Something changed since the last check.' : 'Not recorded. Repeat checks need the permanent snapshots planned for a later stage.' });
    const bad = checks.filter((x) => x.bad); t.checks = checks; t.state = bad.length || !W.A.size ? 'held' : checks.every((x) => x.ok) ? 'confirmed' : 'provisional'; t.note = t.state === 'held' ? (bad[0]?.detail ?? W.why) : ''; titles.push(t);
  }
  function finalRosterSafe(s, r, wks) { return wks ? finalRoster(s, r, wks) : { A: new Set(), disputed: [], verified: false, why: 'No scores for the final, so its roster is not known.', role: () => '' }; }

  // ---- 4. Careers -----------------------------------------------------------------------------
  const group = (l, k) => { const m = new Map(); for (const x of l) { const z = k(x); if (!m.has(z)) m.set(z, []); m.get(z).push(x); } return m; };
  const byPid = group(rows, (q) => q.pid), evPid = group(events, (e) => e.pid), ringsOf = new Map(), appsOf = new Map(), push = (m, k, v) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const t of titles) if (t.state === 'provisional' || t.state === 'confirmed') {
    for (const x of t.members) { push(ringsOf, x.pid, { season: t.season, m: t.m, team: t.team, r: t.champ, role: x.role, state: t.state }); push(appsOf, x.pid, { season: t.season, m: t.m, team: t.team, won: true, role: x.role, state: t.state }); }
    for (const x of t.runnersUp) if (!t.members.some((y) => y.pid === x.pid)) push(appsOf, x.pid, { season: t.season, m: t.other.m, team: t.other.team, won: false, role: x.role, state: t.state });
  }
  const tally = (every) => { // every: all his weeks. Only l, the weeks that count, is added up.
    const l = every.filter(counts), out = every.filter((q) => !counts(q)), st = l.filter((q) => q.start && counts(q)), known = st.filter((q) => q.p != null), be = l.filter((q) => !q.start && counts(q) && !q.disputed), bk = be.filter((q) => q.p != null), co = out.filter((q) => q.start);
    return { rostered: l.length, starts: st.length, pts: known.length || !st.length ? r2(sum(known.map((q) => q.p))) : null, unknown: st.length - known.length, avg: known.length ? sum(known.map((q) => q.p)) / known.length : null, bench: be.length, benchPts: bk.length || !be.length ? r2(sum(bk.map((q) => q.p))) : null, benchUnknown: be.length - bk.length,
      other: { weeks: out.length, starts: co.length, pts: r2(sum(co.map((q) => q.p ?? 0))), unknown: co.filter((q) => q.p == null).length }, disputed: l.filter((q) => q.disputed).length,
      played: { sure: l.filter((q) => q.p != null && q.p !== 0).length, unknown: l.filter((q) => q.p == null || q.p === 0).length } };
  };
  const names = new Map(); const pids = uniq([...byPid.keys(), ...evPid.keys(), ...ringsOf.keys(), ...appsOf.keys()]); for (const p of pids) { const n = L.player(p).n; names.set(n, (names.get(n) ?? 0) + 1); }
  const whole = coverage.every((c) => c.whole), rosterWhole = whole && coverage.every((c) => c.rosterWhole);
  const careers = new Map(pids.map((pid) => {
    const l = (byPid.get(pid) ?? []).sort((a, b) => a.season - b.season || a.wk - b.wk), ev = evPid.get(pid) ?? [], p = L.player(pid);
    const on = l.flatMap((q) => [q, ...q.also].filter(counts).map((z) => ({ season: q.season, m: z.m }))).filter((x) => x.m != null), drafted = ev.find((e) => e.kind === 'draft') ?? null;
    const lines = [...group(l.filter((q) => [q, ...q.also].some(counts)), (q) => q.season)].map(([season, z]) => ({ season, ...tally(z), teams: uniq(on.filter((x) => x.season === season).map((x) => x.m)).map((m) => ({ m, name: teamName(seasons.find((s) => s.season === season), (z.find((q) => q.m === m) ?? {}).r ?? z.flatMap((q) => q.also).find((q) => q.m === m)?.r), ...tally(z.filter((q) => q.m === m)) })), whole: cov.get(season).whole }));
    const rings = ringsOf.get(pid) ?? [];
    return [pid, { pid, name: p.n, pos: p.p, def: p.p === 'DEF', twin: names.get(p.n) > 1, ...tally(l), seasons: uniq(on.map((x) => x.season)), teams: uniq(on.map((x) => x.m)), rings, confirmed: rings.filter((x) => x.state === 'confirmed').length, provisional: rings.filter((x) => x.state === 'provisional').length, finals: appsOf.get(pid) ?? [], drafted, firstTeam: drafted?.to ?? ev.find((e) => e.to)?.to ?? null, events: ev, lines, rows: l, whole, rosterWhole }];
  }));

  // ---- 5. Awards ------------------------------------------------------------------------------
  // Championship rings, stored in the shape every later award will use (see awards.js).
  const awards = awardBook(titles.filter((t) => t.state !== 'open').map((t) => awardRecord({ key: 'ring', name: 'Championship ring', category: 'team', type: 'official', assigned: 'automatic', season: t.season, game: 'playoff', state: t.state, shared: true, method: 'On the champion’s roster at the end of the final’s last week.', tiebreak: 'None needed. Everyone on the roster earns one.', evidence: t.checks, note: t.note,
    winners: t.state === 'held' ? [] : t.members.map((x) => { const l = (byPid.get(x.pid) ?? []).filter((q) => q.season === t.season && q.final && q.r === t.champ && q.start); return { pid: x.pid, m: t.m, r: t.champ, role: x.role, stats: { finalStarts: l.length, finalPoints: l.some((q) => q.p == null) ? null : r2(sum(l.map((q) => q.p))) } }; }) })));
  // The totals later awards need: points while starting, for any season, set of weeks, game type
  // or position, with a plain statement of whether every record behind them is there.
  // Known gaps for later awards: a player's position in past seasons and his NFL rookie season
  // are not saved yet, so both are given as unknown here and never guessed.
  function starterTotals({ season, weeks = null, game = 'all', position = null }) {
    const c = cov.get(String(season)), want = (wk) => !weeks || weeks.includes(wk), final = titles.find((t) => t.season === String(season))?.weeks ?? null, first = seasons.find((s) => s.season === String(season))?.settings.playoffStart ?? 99;
    const span = (c?.weeks ?? []).filter((w) => want(w.wk) && (game === 'regular' ? w.wk < first : game === 'playoff' ? w.wk >= first : game === 'final' ? !!final?.includes(w.wk) : true));
    const list = rows.filter((q) => q.season === String(season) && want(q.wk) && q.start && (game === 'all' ? counts(q) : game === 'final' ? q.final : q.type === game) && (!position || L.player(q.pid).p === position));
    const lines = [...group(list, (q) => q.pid)].map(([pid, l]) => ({ pid, m: uniq(l.map((q) => q.m)), starts: l.length, unknown: l.filter((q) => q.p == null).length, pts: l.some((q) => q.p != null) ? r2(sum(l.map((q) => q.p ?? 0))) : null, position: L.player(pid).p, positionFrom: 'current listing', nflRookie: null })).sort((a, b) => (b.pts ?? -Infinity) - (a.pts ?? -Infinity) || a.pid.localeCompare(b.pid));
    const over = span.length > 0 && span.every((w) => w.status !== 'upcoming'), whole = over && span.every((w) => w.status === 'complete');
    return { season: String(season), lines, leaders: lines.filter((x) => x.pts != null && x.pts === lines[0].pts), over, whole, gaps: span.filter((w) => ['missing', 'partial'].includes(w.status)).map((w) => w.wk) };
  }

  const BOARDS = {
    rings: { title: 'Championship rings', short: 'Rings', v: (c) => c.rings.length, tie: (c) => c.confirmed * 1e4 + c.starts }, finals: { title: 'Championship appearances', short: 'Finals', v: (c) => c.finals.length, tie: (c) => c.rings.length * 1e4 + c.starts },
    starts: { title: 'Fantasy starts', short: 'Starts', v: (c) => c.starts, tie: (c) => c.pts ?? 0 }, points: { title: 'Fantasy points', short: 'Points', v: (c) => c.pts ?? 0, tie: (c) => c.avg ?? 0 }, average: { title: 'Points per start', short: 'Average', v: (c) => c.avg, tie: (c) => c.starts, ok: (c) => c.starts - c.unknown >= CAREER_RULES.minStarts },
    seasons: { title: 'Fantasy seasons', short: 'Seasons', v: (c) => c.seasons.length, tie: (c) => c.rostered }, teams: { title: 'Fantasy teams', short: 'Teams', v: (c) => c.teams.length, tie: (c) => c.rostered } };
  // Rings and finals are counted here and nowhere else, so every page shows the same number.
  // For those two, season and manager narrow the honors themselves: the rings won that season,
  // or won with that manager. hits are the honors behind the number.
  function board(key, { position = null, manager = null, season = null, name = '', defenses = true } = {}) {
    const B = BOARDS[key], honor = key === 'rings' || key === 'finals', q = name.toLowerCase().trim(), hits = (c) => (honor ? c[key].filter((x) => (!season || x.season === String(season)) && (!manager || x.m === manager)) : null);
    const all = [...careers.values()].filter((c) => (defenses || !c.def) && (!position || c.pos === position)).map((c) => ({ c, hits: hits(c) })).filter(({ c, hits: h }) => (honor ? h.length > 0 : (B.ok ? B.ok(c) : B.v(c) > 0) && (!manager || c.teams.includes(manager))));
    const s = all.map((x) => ({ ...x, v: honor ? x.hits.length : B.v(x.c) })).sort((a, b) => b.v - a.v || B.tie(b.c) - B.tie(a.c) || a.c.name.localeCompare(b.c.name) || a.c.pid.localeCompare(b.c.pid)); let r = 0; s.forEach((x, i) => { if (!i || x.v !== s[i - 1].v) r = i + 1; x.rank = r; });
    return q ? s.filter((x) => x.c.name.toLowerCase().includes(q)) : s;
  }
  return { coverage, rows, events, titles, careers, awards, starterTotals, board, BOARDS, whole, rosterWhole, from, career: (pid) => careers.get(String(pid)) ?? null };
}
