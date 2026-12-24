// Independent audit. Recomputes from the untouched Sleeper responses, without using
// the transform or the website's statistics code, then compares three ways:
//   Sleeper's official standings  <->  raw weekly scores  <->  the stored database
import { finishedWeeks, lastFantasyWeek } from './sleeper.mjs';
const close = (a, b, tol = 0.06) => Math.abs(a - b) <= tol;
const r2 = (n) => Math.round(n * 100) / 100;

export function auditSeason(raw, season, state) {
  const out = [], add = (level, check, detail) => out.push({ season: season.season, level, check, detail });
  const lg = raw.league, st = lg.settings ?? {}, start = st.playoff_week_start || 99, due = finishedWeeks(lg, state);
  const nameOf = (r) => season.teams.find((t) => t.roster === r)?.name ?? `roster ${r}`;

  if (!due) { add('info', 'Season not started', 'No finished weeks yet.'); return out; }

  // 1. Weekly coverage
  const missing = []; let playerWeeks = 0;
  for (let w = 1; w <= due; w++) {
    const ms = raw.matchups[w] ?? [];
    if (!ms.some((m) => (m.custom_points ?? m.points) > 0)) missing.push(w);
    if (ms.some((m) => m.players_points && Object.keys(m.players_points).length)) playerWeeks++;
    if (ms.length && ms.length !== raw.rosters.length) add('warn', 'Teams missing from a week', `Week ${w} has ${ms.length} of ${raw.rosters.length} teams.`);
  }
  add(missing.length ? 'missing' : 'ok', 'Weekly scores', missing.length ? `Sleeper has no scores for week ${missing.join(', ')}.` : `All ${due} finished weeks have scores.`);
  add(playerWeeks < due - missing.length ? 'missing' : 'ok', 'Player points', `Per-player points exist for ${playerWeeks} of ${due} weeks.`);

  // 2. Regular season recomputed from raw scores vs Sleeper's official standings
  const calc = Object.fromEntries(raw.rosters.map((r) => [r.roster_id, { w: 0, l: 0, t: 0, pf: 0, pa: 0 }]));
  let rawGames = 0;
  for (let w = 1; w <= Math.min(due, start - 1); w++) {
    const ms = raw.matchups[w] ?? [], sc = ms.map((m) => [m.roster_id, m.custom_points ?? m.points ?? 0, m.matchup_id]);
    if (!sc.some((x) => x[1] > 0)) continue;
    for (const [r, p, id] of sc) {
      const c = calc[r]; if (!c) continue;
      c.pf += p;
      const o = id == null ? null : sc.find((x) => x[2] === id && x[0] !== r);
      if (o) { rawGames++; c.pa += o[1]; if (p > o[1]) c.w++; else if (p < o[1]) c.l++; else c.t++; }
      if (st.league_average_match) { const v = sc.map((x) => x[1]).sort((a, b) => a - b), n = v.length, med = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; if (p > med) c.w++; else if (p < med) c.l++; else c.t++; }
    }
  }
  let badRec = 0, badPf = 0, badPa = 0;
  for (const r of raw.rosters) {
    const c = calc[r.roster_id], o = r.settings ?? {}, pf = (o.fpts ?? 0) + (o.fpts_decimal ?? 0) / 100, pa = (o.fpts_against ?? 0) + (o.fpts_against_decimal ?? 0) / 100;
    if (c.w !== (o.wins ?? 0) || c.l !== (o.losses ?? 0) || c.t !== (o.ties ?? 0)) { badRec++; add('fail', 'Record mismatch', `${nameOf(r.roster_id)}: weekly scores give ${c.w}-${c.l}-${c.t}, Sleeper's standings say ${o.wins ?? 0}-${o.losses ?? 0}-${o.ties ?? 0}.`); }
    if (!close(c.pf, pf)) { badPf++; add('warn', 'Points-for mismatch', `${nameOf(r.roster_id)}: weekly scores total ${r2(c.pf)}, Sleeper's standings say ${r2(pf)}.`); }
    if (!close(c.pa, pa)) { badPa++; add('warn', 'Points-against mismatch', `${nameOf(r.roster_id)}: weekly scores total ${r2(c.pa)}, Sleeper's standings say ${r2(pa)}.`); }
  }
  const n = raw.rosters.length;
  if (!badRec) add('ok', 'Win-loss records', `All ${n} teams match Sleeper's official standings.`);
  if (!badPf) add('ok', 'Points for', `All ${n} teams match Sleeper's official totals.`);
  if (!badPa) add('ok', 'Points against', `All ${n} teams match Sleeper's official totals.`);

  // 3. Stored database vs raw
  const stored = season.games.filter((g) => g.type === 'regular').length * 2;
  add(stored === rawGames ? 'ok' : 'fail', 'Regular-season games stored', `${stored / 2} stored, ${rawGames / 2} in Sleeper.`);
  let wrong = 0, count = 0;
  for (const g of season.games) for (const sd of [g.a, g.b]) g.wk.forEach((w, i) => { count++; const m = raw.matchups[w].find((x) => x.roster_id === sd.r); if (!m || !close(m.custom_points ?? m.points, sd.pts[i], 0.006)) wrong++; });
  add(wrong ? 'fail' : 'ok', 'Stored scores', wrong ? `${wrong} of ${count} stored scores differ from Sleeper.` : `All ${count} stored team scores equal Sleeper's.`);

  // 4. Lineups add up
  let sums = 0, off = 0;
  for (let w = 1; w <= due; w++) for (const m of raw.matchups[w] ?? []) if (m.starters_points?.length && m.custom_points == null && m.points > 0) { sums++; if (!close(m.starters_points.reduce((a, b) => a + (b || 0), 0), m.points, 0.1)) off++; }
  if (sums) add(off ? 'warn' : 'ok', 'Starter points add up', off ? `${off} of ${sums} team-weeks do not equal the sum of their starters.` : `All ${sums} team-weeks equal the sum of their starters.`);

  // 5. Playoffs
  if (due >= start) {
    if (!raw.winners.length) add('missing', 'Playoff bracket', 'Sleeper returned no bracket. The champion can be set in Commissioner tools.');
    const decided = raw.winners.filter((g) => g.w && g.l); let clash = 0;
    for (const g of decided) {
      const sg = season.games.find((x) => x.label !== 'Consolation' && x.wk[0] >= start && x.win === g.w && [x.a.r, x.b.r].includes(g.l) && x.type !== 'regular');
      if (!sg) { add('missing', 'Playoff game without scores', `Round ${g.r}: ${nameOf(g.w)} beat ${nameOf(g.l)}, but no score was found.`); continue; }
      const tot = (sd) => sd.pts.reduce((a, b) => a + b, 0), win = sg.a.r === g.w ? sg.a : sg.b, lose = win === sg.a ? sg.b : sg.a;
      if (tot(win) < tot(lose)) { clash++; add('warn', 'Bracket and score disagree', `Round ${g.r}: Sleeper advanced ${nameOf(g.w)} (${r2(tot(win))}) over ${nameOf(g.l)} (${r2(tot(lose))}).`); }
    }
    if (decided.length && !clash) add('ok', 'Playoff results', `All ${decided.length} decided bracket games agree with the scores.`);
    const champ = raw.winners.find((g) => g.p === 1)?.w, meta = lg.metadata?.latest_league_winner_roster_id;
    if (season.complete) {
      if (!champ) add('missing', 'Champion', 'Sleeper does not name a champion for this season.');
      else if (meta && Number(meta) !== champ) add('fail', 'Champion', `The bracket says ${nameOf(champ)}, league settings say ${nameOf(Number(meta))}.`);
      else add('ok', 'Champion', `${nameOf(champ)}${meta ? ', confirmed by two Sleeper sources.' : ', from the bracket.'}`);
    }
  }

  // 6. People, drafts, moves
  const un = season.teams.filter((t) => t.manager.startsWith('unowned:'));
  if (un.length) add('missing', 'Team without a manager', `${un.map((t) => t.name).join(', ')}. Assign a manager in Commissioner tools.`);
  const ids = new Set(season.teams.map((t) => t.manager)); if (ids.size !== season.teams.length) add('warn', 'One manager on two teams', 'Check ownership for this season.');
  if (!season.drafts.length) add('missing', 'Draft', 'Sleeper has no draft picks for this season (offline or manual draft).');
  else for (const d of season.drafts) { const exp = (d.rounds ?? 0) * d.teams; add(exp && d.picks.length !== exp ? 'warn' : 'ok', 'Draft picks', `${d.picks.length}${exp ? ` of ${exp}` : ''} picks.`); }
  const weeks = Object.values(raw.transactions).filter((x) => x.length).length;
  add(weeks ? 'ok' : 'missing', 'Transactions', weeks ? `${season.tx.length} completed moves across ${weeks} weeks.` : 'Sleeper returned no transactions.');
  const pd = season.playerData;
  if (pd.source === 'league-only') add('missing', 'NFL-wide player stats', 'Unavailable. Draft analysis uses only weeks a player was on a league roster.');
  else if (pd.compared) { const pct = (100 * pd.agreed) / pd.compared; add(pct >= 97 ? 'ok' : 'warn', 'Player scoring cross-check', `${pct.toFixed(1)}% of ${pd.compared} player-weeks match between Sleeper's NFL stats and your league's points.`); }
  if (raw.brokenLink) add('missing', 'Earlier season unreachable', 'Sleeper links to an older league that it no longer returns.');
  return out;
}

export function auditHistory(seasons) {
  const out = [], add = (level, check, detail) => out.push({ season: 'All', level, check, detail });
  const ys = seasons.map((s) => +s.season).sort((a, b) => a - b);
  add('info', 'Seasons found', `${ys.length}: ${ys.join(', ')}. ${ys.length === 1 ? 'Sleeper shows no earlier linked season.' : ''}`);
  for (let y = ys[0]; y < ys.at(-1); y++) if (!ys.includes(y)) add('missing', 'Gap in history', `No ${y} season.`);
  if (new Set(ys).size !== ys.length) add('fail', 'Duplicate season', 'The same year is stored twice.');
  for (let i = 1; i < seasons.length; i++) {
    const a = new Set(seasons[i - 1].teams.map((t) => t.manager)), b = new Set(seasons[i].teams.map((t) => t.manager));
    const joined = [...b].filter((x) => !a.has(x)).length, left = [...a].filter((x) => !b.has(x)).length;
    if (joined || left) add('info', 'Manager changes', `Before ${seasons[i].season}: ${joined} joined, ${left} left. If someone just switched Sleeper accounts, merge them in Commissioner tools.`);
  }
  add('info', 'Known Sleeper limit', 'Sleeper only reports who owns a team at the end of a season. Mid-season handovers must be entered by hand.');
  return out;
}
export { lastFantasyWeek };
