// Thin client for Sleeper's free, read-only, public API.
// Documented endpoints: https://docs.sleeper.com  (limit: under 1000 calls/minute)
// The weekly NFL stats endpoint is NOT documented, so it is treated as optional.
import { SafeError } from './safe-error.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class Sleeper {
  constructor(base = 'https://api.sleeper.app/v1', gapMs = 80) { this.base = base; this.gapMs = gapMs; this.calls = 0; }

  async get(path, { optional = false } = {}) {
    let last;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt) await wait(1000 * 2 ** attempt);
      await wait(this.gapMs);
      this.calls++;
      try {
        const res = await fetch(this.base + path, { signal: AbortSignal.timeout(30000) });
        if (res.status === 404) { if (optional) return null; throw new SafeError('not found (404)', { fatal: true }); }
        if (!res.ok) throw new SafeError(`status ${Number(res.status)}`);
        // A parser error can quote the reply, so it is replaced with a fixed message.
        try { return await res.json(); } catch { throw new SafeError('a reply that could not be read'); }
      } catch (e) { last = e; if (e.fatal) break; }
    }
    if (optional) return null;
    // No path and no reply text: run logs on a public repository are public.
    throw new SafeError(`A Sleeper request failed after retries: ${last instanceof SafeError ? last.message : last?.name === 'TimeoutError' ? 'no answer in time' : 'could not connect'}.`);
  }

  // Follow previous_league_id back to the first season.
  async chainBack(leagueId) {
    const out = [], seen = new Set();
    let id = String(leagueId);
    while (id && id !== '0' && id !== 'null' && !seen.has(id)) {
      seen.add(id);
      const league = await this.get(`/league/${id}`, { optional: out.length > 0 });
      if (!league) { if (out.length) out[out.length - 1].brokenLink = true; else throw new SafeError('Sleeper has no league with that ID.'); break; }
      out.push({ league });
      id = league.previous_league_id ? String(league.previous_league_id) : '';
    }
    return out.reverse();
  }

  // Sleeper gives a renewed league a new ID. Find it, so LEAGUE_ID never needs updating.
  async chainForward(latest, state) {
    const added = [];
    let cur = latest;
    const max = Number(state?.league_season ?? state?.season ?? cur.season);
    while (Number(cur.season) < max) {
      const users = (await this.get(`/league/${cur.league_id}/users`)) ?? [];
      let next = null;
      for (const u of users) {
        const leagues = (await this.get(`/user/${u.user_id}/leagues/nfl/${Number(cur.season) + 1}`, { optional: true })) ?? [];
        next = leagues.find((l) => String(l.previous_league_id) === String(cur.league_id));
        if (next) break;
      }
      if (!next) break;
      const league = await this.get(`/league/${next.league_id}`);
      added.push({ league });
      cur = league;
    }
    return added;
  }

  // Everything Sleeper holds for one season, untouched.
  async season(league, state) {
    const id = league.league_id;
    const [users, rosters, winners, losers, drafts, tradedPicks] = [
      await this.get(`/league/${id}/users`), await this.get(`/league/${id}/rosters`),
      await this.get(`/league/${id}/winners_bracket`, { optional: true }), await this.get(`/league/${id}/losers_bracket`, { optional: true }),
      await this.get(`/league/${id}/drafts`, { optional: true }), await this.get(`/league/${id}/traded_picks`, { optional: true })];
    const raw = { league, users: users ?? [], rosters: rosters ?? [], winners: winners ?? [], losers: losers ?? [], tradedPicks: tradedPicks ?? [],
      matchups: {}, transactions: {}, drafts: [], extraUsers: [] };
    // A manager who has since left the league can be missing from /users.
    const known = new Set(raw.users.map((u) => u.user_id));
    for (const r of raw.rosters) for (const uid of [r.owner_id, ...(r.co_owners ?? [])]) {
      if (uid && !known.has(uid)) { known.add(uid); const u = await this.get(`/user/${uid}`, { optional: true }); if (u) raw.extraUsers.push(u); }
    }
    const last = finishedWeeks(league, state);
    for (let w = 1; w <= last; w++) raw.matchups[w] = (await this.get(`/league/${id}/matchups/${w}`, { optional: true })) ?? [];
    const txLast = league.status === 'complete' ? 18 : Math.min(18, Math.max(1, last + 1));
    for (let w = 1; w <= txLast; w++) raw.transactions[w] = (await this.get(`/league/${id}/transactions/${w}`, { optional: true })) ?? [];
    for (const d of drafts ?? []) {
      raw.drafts.push({ draft: (await this.get(`/draft/${d.draft_id}`, { optional: true })) ?? d, picks: (await this.get(`/draft/${d.draft_id}/picks`, { optional: true })) ?? [] });
    }
    return raw;
  }

  async weekStats(season, week) { return this.get(`/stats/nfl/regular/${season}/${week}`, { optional: true }); }
  async players() { return this.get('/players/nfl'); }
  async state() { return this.get('/state/nfl'); }
}

export function lastFantasyWeek(league) {
  const s = league.settings ?? {}, teams = s.playoff_teams ?? 4, start = s.playoff_week_start || 0;
  if (!start) return league.settings?.last_scored_leg || 17;
  const rounds = Math.max(1, Math.ceil(Math.log2(teams)));
  const extra = s.playoff_round_type === 2 ? rounds : s.playoff_round_type === 1 ? 1 : 0;
  return Math.min(18, start + rounds + extra - 1);
}

// Only fully finished NFL weeks are imported, so live scores never enter the record book.
export function finishedWeeks(league, state) {
  if (['pre_draft', 'drafting'].includes(league.status)) return 0;
  const end = lastFantasyWeek(league);
  if (league.status === 'complete' || !state) return end;
  if (Number(league.season) < Number(state.season)) return end;
  if (Number(league.season) > Number(state.season)) return 0;
  if (state.season_type === 'pre') return 0;
  if (state.season_type !== 'regular') return end;
  return Math.max(0, Math.min(end, Number(state.week) - 1));
}
