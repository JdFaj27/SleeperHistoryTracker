// Turns untouched Sleeper responses into one normalized season record.
import { finishedWeeks, lastFantasyWeek } from './sleeper.mjs';

export const SCHEMA = 1;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const ELIGIBLE = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'],
  WRRB_WRT: ['RB', 'WR'], IDP_FLEX: ['DL', 'LB', 'DB'] };
const NON_STARTING = new Set(['BN', 'IR', 'TAXI']);
export const startingSlots = (positions) => (positions ?? []).filter((p) => !NON_STARTING.has(p));

export function positionsOf(pid, players) {
  const p = players?.[pid];
  if (!p) return /^[A-Z]{2,3}$/.test(pid) ? ['DEF'] : [];
  return p.fantasy_positions?.length ? p.fantasy_positions : p.position ? [p.position] : [];
}

// Highest-scoring legal lineup. Players are taken best first and kept whenever a
// valid slot assignment still exists (augmenting paths), which is provably optimal.
export function bestLineup(entries, slots, players) {
  const holder = new Array(slots.length).fill(null);
  const ok = (pid, i) => { const allow = ELIGIBLE[slots[i]] ?? [slots[i]]; return positionsOf(pid, players).some((p) => allow.includes(p)); };
  const place = (pid, seen) => {
    for (let i = 0; i < slots.length; i++) {
      if (seen.has(i) || !ok(pid, i)) continue;
      seen.add(i);
      if (holder[i] === null || place(holder[i], seen)) { holder[i] = pid; return true; }
    }
    return false;
  };
  let total = 0; const chosen = new Set(), full = new Set();
  for (const [pid, pts] of [...entries].sort((a, b) => b[1] - a[1])) {
    if (pts <= 0 || chosen.size === slots.length) break;
    const k = positionsOf(pid, players).join(); if (full.has(k)) continue;
    if (place(pid, new Set())) { chosen.add(pid); total += pts; } else full.add(k);
  }
  return { total: r2(total), chosen };
}

export const scoreStats = (stats, scoring) => {
  let t = 0; for (const [k, v] of Object.entries(scoring ?? {})) if (stats?.[k]) t += stats[k] * v;
  return r2(t);
};

export function roundWeeks(league, round, lastRound) {
  const s = league.settings ?? {}, start = s.playoff_week_start, t = s.playoff_round_type ?? 0;
  if (t === 2) return [start + 2 * (round - 1), start + 2 * (round - 1) + 1];
  if (t === 1 && round === lastRound) return [start + round - 1, start + round];
  return [start + round - 1];
}

export const matchupPoints = (m) => r2(m.custom_points ?? m.points);

export function transformSeason(raw, { state, players, stats } = {}) {
  const { league } = raw, s = league.settings ?? {};
  const users = new Map([...raw.extraUsers, ...raw.users].map((u) => [u.user_id, u]));
  const weeks = finishedWeeks(league, state), lastWeek = lastFantasyWeek(league);
  const start = s.playoff_week_start || lastWeek + 1;
  const regEnd = Math.min(start - 1, lastWeek);
  const started = Object.entries(raw.matchups).filter(([w, ms]) => +w <= weeks && ms.some((m) => matchupPoints(m) > 0)).map(([w]) => +w);

  const teams = raw.rosters.map((r) => {
    const u = users.get(r.owner_id), o = r.settings ?? {};
    return { roster: r.roster_id, manager: r.owner_id ?? `unowned:${league.season}:${r.roster_id}`, co: r.co_owners ?? [],
      name: u?.metadata?.team_name || (u ? `Team ${u.display_name}` : `Unowned team ${r.roster_id}`), division: o.division ?? null,
      official: { w: o.wins ?? 0, l: o.losses ?? 0, t: o.ties ?? 0, pf: r2((o.fpts ?? 0) + (o.fpts_decimal ?? 0) / 100),
        pa: r2((o.fpts_against ?? 0) + (o.fpts_against_decimal ?? 0) / 100), max: o.ppts != null ? r2(o.ppts + (o.ppts_decimal ?? 0) / 100) : null, moves: o.total_moves ?? null } };
  });

  // Weekly scores and lineups
  const slots = startingSlots(league.roster_positions), lineups = {}, pts = {};
  for (const w of started) {
    lineups[w] = {}; pts[w] = {};
    for (const m of raw.matchups[w]) {
      const pp = m.players_points ?? null, starters = (m.starters ?? []).filter((p) => p && p !== '0');
      const map = {};
      for (const p of m.players ?? starters) { const v = pp?.[p] ?? (starters.includes(p) ? m.starters_points?.[(m.starters ?? []).indexOf(p)] : undefined); if (v != null) map[p] = r2(v); }
      pts[w][m.roster_id] = matchupPoints(m);
      const has = pp && Object.keys(pp).length > 0;
      lineups[w][m.roster_id] = { p: matchupPoints(m), s: starters, x: map, ...(has ? { opt: bestLineup(Object.entries(map), slots, players).total } : {}) };
    }
  }

  // Games
  const games = [], used = new Set();
  const side = (r, wk) => ({ r, pts: wk.map((w) => pts[w]?.[r] ?? 0) });
  const lastRound = Math.max(0, ...raw.winners.map((g) => g.r));
  const bracketGames = (rows, bracket) => {
    for (const g of rows) {
      if (typeof g.t1 !== 'number' || typeof g.t2 !== 'number') continue;
      const wk = roundWeeks(league, g.r, bracket === 'W' ? lastRound : Math.max(...rows.map((x) => x.r)));
      if (!wk.every((w) => started.includes(w))) continue;
      const main = bracket === 'W' && (g.p == null || g.p === 1);
      const label = bracket === 'L' ? 'Consolation' : g.p === 1 ? 'Championship' : g.p === 3 ? 'Third place' : g.p ? `Place ${g.p}` :
        g.r === lastRound - 1 ? 'Semifinal' : g.r === lastRound - 2 ? 'Quarterfinal' : `Round ${g.r}`;
      games.push({ wk, type: main ? 'playoff' : 'consolation', label, a: side(g.t1, wk), b: side(g.t2, wk), win: g.w ?? null });
      for (const w of wk) { used.add(`${w}:${g.t1}`); used.add(`${w}:${g.t2}`); }
    }
  };
  bracketGames(raw.winners, 'W'); bracketGames(raw.losers, 'L');
  for (const w of started) {
    const by = new Map();
    for (const m of raw.matchups[w]) if (m.matchup_id != null) by.set(m.matchup_id, [...(by.get(m.matchup_id) ?? []), m.roster_id]);
    for (const [, rs] of by) {
      if (rs.length !== 2) continue;
      if (w >= start && (used.has(`${w}:${rs[0]}`) || used.has(`${w}:${rs[1]}`))) continue;
      games.push({ wk: [w], type: w < start ? 'regular' : 'consolation', label: w < start ? '' : 'Consolation', a: side(rs[0], [w]), b: side(rs[1], [w]), win: null });
    }
  }
  games.sort((x, y) => x.wk[0] - y.wk[0]);

  // Placements that Sleeper's winners bracket actually decided
  const placed = {};
  for (const g of raw.winners) if (g.p && g.w && g.l) { placed[g.w] = g.p; placed[g.l] = g.p + 1; }
  const eliminated = {};
  for (const g of raw.winners) if (!g.p && g.l) eliminated[g.l] = g.r;
  const playoffTeams = [...new Set(raw.winners.flatMap((g) => [g.t1, g.t2]).filter((x) => typeof x === 'number'))];
  const complete = league.status === 'complete' || (Number(league.season) < Number(state?.season) && Object.values(placed).includes(1));

  // Drafts
  const drafts = raw.drafts.filter((d) => d.picks.length).map(({ draft, picks }) => ({ id: draft.draft_id, type: draft.type, status: draft.status,
    rounds: draft.settings?.rounds ?? null, teams: draft.settings?.teams ?? raw.rosters.length,
    order: draft.draft_order ?? null,
    picks: picks.map((p) => ({ no: p.pick_no, rd: p.round, slot: p.draft_slot, r: p.roster_id != null ? Number(p.roster_id) : null, by: p.picked_by || null, pid: p.player_id,
      ...(p.is_keeper ? { keep: 1 } : {}), ...(p.metadata?.amount ? { amt: Number(p.metadata.amount) } : {}),
      nm: [p.metadata?.first_name, p.metadata?.last_name].filter(Boolean).join(' '), pos: p.metadata?.position ?? null })) }));

  const tx = Object.entries(raw.transactions).flatMap(([w, list]) => list.filter((t) => t.status === 'complete').map((t) => ({ id: t.transaction_id, wk: t.leg ?? +w, type: t.type,
    at: t.status_updated ?? t.created, r: t.roster_ids ?? [], add: t.adds ?? {}, drop: t.drops ?? {},
    ...(t.draft_picks?.length ? { picks: t.draft_picks.map((p) => ({ season: p.season, rd: p.round, from: p.previous_owner_id, to: p.owner_id, orig: p.roster_id })) } : {}),
    ...(t.waiver_budget?.length ? { faab: t.waiver_budget.map((b) => ({ from: b.sender, to: b.receiver, amt: b.amount })) } : {}),
    ...(t.settings?.waiver_bid != null ? { bid: t.settings.waiver_bid } : {}) })));
  const seen = new Set(); const txUnique = tx.filter((t) => !seen.has(t.id) && seen.add(t.id)).sort((a, b) => a.at - b.at);

  // Player season totals in this league's scoring. Sleeper's own per-league player
  // points win; the undocumented NFL stats feed only fills weeks a player was not rostered.
  const totals = {}, rostered = {}; let compared = 0, agreed = 0, statWeeks = 0;
  for (const w of started) {
    const wkPts = {};
    if (stats?.[w] && Object.keys(stats[w]).length) { statWeeks++; for (const [pid, st] of Object.entries(stats[w])) { const v = scoreStats(st, league.scoring_settings); if (v) wkPts[pid] = v; } }
    for (const l of Object.values(lineups[w])) for (const [pid, v] of Object.entries(l.x)) {
      if (stats?.[w] && Object.keys(stats[w]).length) { compared++; if (Math.abs((wkPts[pid] ?? 0) - v) < 0.06) agreed++; }
      wkPts[pid] = v; rostered[pid] = 1;
    }
    for (const [pid, v] of Object.entries(wkPts)) totals[pid] = r2((totals[pid] ?? 0) + v);
  }
  const fullStats = started.length > 0 && statWeeks === started.length;
  // Replacement level: fill every starting spot in the league with the best season totals;
  // the best player left over at each position is "replacement".
  const all = Object.entries(totals).filter(([pid]) => positionsOf(pid, players).length);
  const leagueSlots = raw.rosters.flatMap(() => slots);
  const { chosen } = bestLineup(all, leagueSlots, players);
  const replacement = {};
  for (const [pid, v] of all.sort((a, b) => b[1] - a[1])) if (!chosen.has(pid)) { const p = positionsOf(pid, players)[0]; replacement[p] ??= v; }
  const keep = new Set([...Object.keys(rostered), ...drafts.flatMap((d) => d.picks.map((p) => p.pid)), ...txUnique.flatMap((t) => [...Object.keys(t.add), ...Object.keys(t.drop)])]);

  return { schema: SCHEMA, season: String(league.season), leagueId: league.league_id, name: league.name, status: league.status, complete,
    regularComplete: started.filter((w) => w < start).length >= regEnd && regEnd > 0, weeks: started, brokenLink: !!raw.brokenLink,
    settings: { teams: league.total_rosters, playoffStart: start, playoffTeams: s.playoff_teams ?? null, roundType: s.playoff_round_type ?? 0, median: !!s.league_average_match,
      positions: league.roster_positions ?? [], rec: league.scoring_settings?.rec ?? 0, scoring: league.scoring_settings ?? {}, faab: s.waiver_budget ?? null, type: s.type ?? 0 },
    teams, games, lineups, placed, eliminated, playoffTeams, brackets: { winners: raw.winners, losers: raw.losers }, drafts, tx: txUnique, tradedPicks: raw.tradedPicks,
    playerTotals: Object.fromEntries(Object.entries(totals).filter(([p]) => keep.has(p))), replacement,
    playerData: { source: fullStats ? 'league+nfl' : Object.keys(totals).length ? 'league-only' : 'none', compared, agreed }, _keep: [...keep] };
}

export function managersFrom(raws, previous = []) {
  const map = new Map(previous.map((m) => [m.id, { ...m }]));
  for (const raw of raws) for (const u of [...raw.extraUsers, ...raw.users]) // oldest season first: the newest name wins
    map.set(u.user_id, { id: u.user_id, name: u.display_name || u.username || u.user_id, avatar: u.avatar ?? map.get(u.user_id)?.avatar ?? null });
  return [...map.values()];
}
