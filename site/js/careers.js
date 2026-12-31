// Phase 1 statistics: Legacy Score, Luck Index, Finals MVP leaderboard and the player
// database. Everything here only READS the results of engine.js, so it cannot change
// any existing number.
import { mean } from './engine.js';
const sum = (a) => a.reduce((x, y) => x + y, 0);
const clamp = (x) => Math.max(0, Math.min(100, x));
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1)); };

// ---- How much history stands behind a number ------------------------------------------
export const LEVELS = [
  { min: 5, label: 'Established', note: 'Five or more finished seasons.' },
  { min: 3, label: 'Developing', note: 'Three or four finished seasons. Direction is meaningful, exact order is not.' },
  { min: 1, label: 'Early', note: 'One or two finished seasons. One good or bad year still decides most of it.' },
  { min: 0, label: 'Provisional', note: 'No finished season yet.' }];
export const evidence = (finished) => LEVELS.find((l) => finished >= l.min);

export const LEGACY_RULES = { priorGames: 14, priorSeasons: 1, titles: 1, bestRecord: 1.5, scoringTitle: 1.5, runnerUp: 0.5, bonusCap: 10, stage: { missed: 0, playoffs: 35, final: 65, title: 100 },
  weights: { winning: 0.4, scoring: 0.4, seasons: 0.2 } };
export const LUCK_RULES = { close: 10, unusual: 5 };
export const PLAYER_RULES = { steadyStarts: 8, burstStarts: 6 };

// A small repeatable random generator: the same history always gives the same ranges.
function seeded(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h |= 0; h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Chance of winning exactly k games when each game has its own win chance (exact, not simulated).
export function winDistribution(chances) {
  let d = [1];
  for (const p of chances) { const n = new Array(d.length + 1).fill(0); d.forEach((v, k) => { n[k] += v * (1 - p); n[k + 1] += v * p; }); d = n; }
  return d;
}
// Share of random schedules that give fewer wins, counting half of those that tie. 50 is neutral.
export function luckPercentile(chances, wins) {
  if (!chances.length) return null;
  const d = winDistribution(chances); let below = 0;
  d.forEach((v, k) => { if (k < wins) below += v; else if (k === wins) below += v / 2; });
  return clamp(100 * below);
}

export function extend(L) {
  const seasonOf = new Map(L.seasons.map((s) => [s.season, s])), finished = L.seasons.filter((s) => s.complete).length;
  const regular = L.games.filter((g) => g.type === 'regular'), key = (s, w, m) => `${s}|${w}|${m}`;
  const scoreAt = new Map(L.scores.map((x) => [key(x.season, x.wk, x.m), x]));
  const record = { seasons: L.seasons.filter((s) => s.weeks.length).length, finished, level: evidence(finished), live: L.seasons.some((s) => s.weeks.length && !s.complete) };

  // One line per manager per regular-season game
  const lines = new Map(L.ids.map((m) => [m, []]));
  for (const g of regular) for (const [me, op] of [[g.a, g.b], [g.b, g.a]]) {
    const x = scoreAt.get(key(g.season, g.wk, me.m)); if (!x || !lines.has(me.m)) continue;
    lines.get(me.m).push({ g, season: g.season, wk: g.wk, m: me.m, opp: op.m, p: me.p, op: op.p, idx: x.idx, chance: x.of ? x.beat / x.of : 0.5, beat: x.beat, of: x.of, res: g.tie ? 0.5 : g.w === me.m ? 1 : 0, close: g.margin <= LUCK_RULES.close });
  }

  // ---- Legacy Score ------------------------------------------------------------------------
  const R = LEGACY_RULES, winScale = (p) => clamp((p - 0.25) * 200), idxScale = (i) => clamp(((i - 85) / 30) * 100);
  const regRating = (ls, share) => {
    const n = ls.length, win = (sum(ls.map((l) => l.res)) + R.priorGames / 2) / (n + R.priorGames), idx = (sum(ls.map((l) => l.idx)) + 100 * R.priorGames) / (n + R.priorGames);
    const parts = { winning: winScale(win), scoring: idxScale(idx), seasons: share }, use = Object.keys(R.weights).filter((k) => parts[k] != null);
    return { parts, value: sum(use.map((k) => parts[k] * R.weights[k])) / sum(use.map((k) => R.weights[k])) };
  };
  const stageOf = (r) => (r.champ ? 'title' : r.runnerUp ? 'final' : r.playoffs ? 'playoffs' : 'missed');
  const stageMean = (s) => mean(s.rows.map((r) => R.stage[stageOf(r)]));
  const legacyScores = L.careers.filter((c) => lines.get(c.m)?.length).map((c) => {
    const ls = lines.get(c.m), rows = L.rows.filter((r) => r.m === c.m), reg = rows.filter((r) => r.regularComplete), done = rows.filter((r) => r.finish != null && seasonOf.get(r.season).champ);
    const top = reg.filter((r) => r.rank <= seasonOf.get(r.season).teams.length / 2).length, share = reg.length >= 2 ? (100 * (top + 1)) / (reg.length + 2) : null;
    const rr = regRating(ls, share), rnd = seeded(c.m), draws = [];
    for (let i = 0; i < 400; i++) draws.push(regRating(Array.from(ls, () => ls[Math.floor(rnd() * ls.length)]), share).value);
    draws.sort((a, b) => a - b);
    let playoff = null, stages = [];
    if (done.length) {
      const base = mean(done.map((r) => stageMean(seasonOf.get(r.season)))); stages = done.map((r) => ({ season: r.season, stage: stageOf(r) }));
      const v = (sum(stages.map((x) => R.stage[x.stage])) + base * R.priorSeasons) / (done.length + R.priorSeasons);
      playoff = v <= base ? (50 * v) / base : 50 + (50 * (v - base)) / (100 - base);
    }
    const honors = [['Championship', c.titles, R.titles], ['Runner-up', c.runnerUps, R.runnerUp], ['Best regular-season record', reg.filter((r) => r.rank === 1).length, R.bestRecord], ['Most points in a season', reg.filter((r) => r.pfRank === 1).length, R.scoringTitle]].filter((h) => h[1]).map(([name, n, each]) => ({ name, n, pts: n * each }));
    const bonus = Math.min(R.bonusCap, sum(honors.map((h) => h.pts)));
    const base = playoff == null ? rr.value : (rr.value + playoff) / 2;
    return { m: c.m, regular: rr.value, parts: rr.parts, range: [draws[39], draws[359]], playoff, stages, honors, bonus, score: Math.min(100, base + bonus), games: ls.length, finished: done.length, level: evidence(done.length) };
  }).sort((a, b) => b.score - a.score);
  legacyScores.forEach((x, i) => { x.rank = i + 1; });
  // The three ratings side by side. Equal values share a rank.
  const rankIn = (list, f) => new Map(list.map((x) => [x.m, 1 + list.filter((y) => f(y) > f(x) + 1e-9).length]));
  const rScore = rankIn(legacyScores, (x) => x.score), rPts = rankIn(L.legacy, (x) => x.pts), power = L.power(), rPow = rankIn(power, (x) => x.score);
  const compare = legacyScores.map((x) => ({ m: x.m, score: x.score, scoreRank: rScore.get(x.m), pts: L.legacy.find((y) => y.m === x.m)?.pts ?? 0, ptsRank: rPts.get(x.m), power: power.find((y) => y.m === x.m)?.score ?? 0, powerRank: rPow.get(x.m) }));

  // ---- Luck Index ------------------------------------------------------------------------------
  function luck({ season = null } = {}) {
    return [...lines].map(([m, all]) => {
      const ls = all.filter((l) => !season || l.season === season); if (!ls.length) return null;
      const wins = sum(ls.map((l) => l.res)), expected = sum(ls.map((l) => l.chance)), close = ls.filter((l) => l.close);
      const oppAvg = (l) => { const o = lines.get(l.opp).filter((q) => q.season === l.season && q.wk !== l.wk); return o.length ? mean(o.map((q) => q.p)) : l.op; };
      const index = luckPercentile(ls.map((l) => l.chance), wins);
      return { m, games: ls.length, wins, expected, extra: wins - expected, index, verdict: index <= LUCK_RULES.unusual ? 'Unusually unlucky' : index >= 100 - LUCK_RULES.unusual ? 'Unusually lucky' : 'Normal range',
        allPlay: { w: sum(ls.map((l) => l.beat)), l: sum(ls.map((l) => l.of - l.beat)), pct: mean(ls.map((l) => l.chance)) }, close: { w: close.filter((l) => l.res === 1).length, l: close.filter((l) => l.res === 0).length, t: close.filter((l) => l.res === 0.5).length },
        against: mean(ls.map((l) => l.op)), hot: mean(ls.map((l) => l.op - oppAvg(l))), sos: mean(ls.map((l) => { const o = lines.get(l.opp).filter((q) => q.season === l.season); return mean(o.map((q) => q.chance)); })) };
    }).filter(Boolean).sort((a, b) => b.index - a.index || b.extra - a.extra);
  }
  const luckGames = ({ season = null } = {}) => {
    const all = [...lines.values()].flat().filter((l) => !season || l.season === season), row = (l) => ({ m: l.m, opp: l.opp, season: l.season, wk: l.wk, p: l.p, op: l.op, beat: l.beat, of: l.of });
    return { robbed: all.filter((l) => l.res === 0 && l.chance > 0.5).sort((a, b) => b.chance - a.chance || b.p - a.p).map(row), escaped: all.filter((l) => l.res === 1 && l.chance < 0.5).sort((a, b) => a.chance - b.chance || a.p - b.p).map(row) };
  };
  const luckSeasons = L.seasons.filter((s) => s.weeks.length).flatMap((s) => luck({ season: s.season }).map((x) => ({ ...x, season: s.season, partial: !s.regularComplete }))).sort((a, b) => b.index - a.index);

  // ---- Player games --------------------------------------------------------------------------------
  // One row for every week a player was on a league roster, with or without starting.
  let logMemo = null;
  const log = () => (logMemo ??= L.seasons.flatMap((s) => s.weeks.flatMap((w) => L.scores.filter((x) => x.season === s.season && x.wk === w).flatMap((x) => {
    const l = s.lineups[w][x.r], st = new Set(l.s), final = s.final?.wks.includes(w) && [s.final.a.r, s.final.b.r].includes(x.r);
    return Object.entries(l.x).map(([pid, p]) => ({ pid, season: s.season, wk: w, m: x.m, r: x.r, p, start: st.has(pid), type: x.type, final: !!final, rep: (s.replacement[L.player(pid).p] ?? 0) / Math.max(1, s.weeks.length) }));
  }))));

  // ---- Finals MVP -----------------------------------------------------------------------------------
  const finals = L.seasons.filter((s) => s.final && s.complete && s.finalsMvp).map((s) => {
    const side = [s.final.a, s.final.b].find((x) => x.m === s.finalsMvp.m), next = s.finalsTop[1];
    return { season: s.season, s, final: s.final, mvp: s.finalsMvp, weeks: s.final.wks.length, share: side?.p ? s.finalsMvp.p / side.p : null, lead: next ? r2(s.finalsMvp.p - next.p) : null, tied: s.finalsTop.filter((x) => x.pid !== s.finalsMvp.pid && x.p === s.finalsMvp.p), top: s.finalsTop };
  });
  const group = (list, k) => { const m = new Map(); for (const x of list) m.set(k(x), [...(m.get(k(x)) ?? []), x]); return m; };
  const finalsBoard = {
    list: [...finals].reverse(),
    players: [...group(finals, (f) => f.mvp.pid)].map(([pid, l]) => ({ pid, n: l.length, best: Math.max(...l.map((f) => f.mvp.p / f.weeks)), seasons: l.map((f) => f.season), ms: [...new Set(l.map((f) => f.mvp.m))] })).sort((a, b) => b.n - a.n || b.best - a.best),
    managers: [...group(finals, (f) => f.mvp.m)].map(([m, l]) => ({ m, n: l.length, won: l.filter((f) => f.mvp.won).length })).sort((a, b) => b.n - a.n || b.won - a.won),
    performances: () => log().filter((x) => x.final && x.start && seasonOf.get(x.season).complete).sort((a, b) => b.p - a.p),
  };

  // ---- Greatest Players -------------------------------------------------------------------------------
  const BOARDS = {
    value: { kind: 'Cumulative', title: 'Most valuable', unit: 'above replacement', note: 'Adds up every start, so more good starts means a higher total. Points from starts, minus what a replacement-level player at the position would have scored in those starts.' },
    game: { kind: 'Peak', title: 'Best single game', unit: 'points', note: 'One week only. Starts only. Points on a bench don’t count.' },
    season: { kind: 'Cumulative', title: 'Best season', unit: 'points started', note: 'Adds up a whole season, so missed starts lower the total. Points from starts in one season, for any team in the league.' },
    steady: { kind: 'Reliability', title: 'Most consistent', unit: '% swing', note: `Weekly swing as a share of the player’s own average. Lower is steadier. Needs at least ${PLAYER_RULES.steadyStarts} starts within your filters, because a few similar scores can look steady by luck, and a total above replacement level, so steadily poor players don’t qualify.` },
    burst: { kind: 'Peak', title: 'Biggest overperformance', unit: 'above his average', note: `One start compared with the player’s average in his other starts that season. Needs at least ${PLAYER_RULES.burstStarts} starts that season within your filters, so there are five or more others to form a fair average.` },
    titles: { kind: 'Team success', title: 'Championship rosters', unit: 'titles', note: 'Titles won while on the champion’s roster in the final week, starting or not.' } };
  function players({ board = 'value', season = null, manager = null, position = null, name = '', type = 'all' } = {}) {
    const q = name.toLowerCase().trim();
    const fit = (x) => (!season || x.season === season) && (!manager || x.m === manager) && (!position || L.player(x.pid).p === position) && (!q || L.player(x.pid).n.toLowerCase().includes(q)) && (type === 'all' ? x.type === 'regular' || x.type === 'playoff' : x.type === type);
    const rows = log().filter((x) => x.start && fit(x)), team = (l) => [...new Set(l.map((x) => x.m))], tot = (l) => sum(l.map((x) => x.p));
    if (board === 'game') return rows.map((x) => ({ pid: x.pid, v: x.p, ms: [x.m], season: x.season, wk: x.wk, n: 1 })).sort((a, b) => b.v - a.v);
    if (board === 'season') return [...group(rows, (x) => `${x.pid}|${x.season}`).values()].map((l) => ({ pid: l[0].pid, v: r2(tot(l)), ms: team(l), season: l[0].season, n: l.length, avg: tot(l) / l.length })).sort((a, b) => b.v - a.v);
    if (board === 'burst') return [...group(rows, (x) => `${x.pid}|${x.season}`).values()].filter((l) => l.length >= PLAYER_RULES.burstStarts).flatMap((l) => l.map((x) => { const other = (tot(l) - x.p) / (l.length - 1); return { pid: x.pid, v: r2(x.p - other), ms: [x.m], season: x.season, wk: x.wk, n: l.length, avg: other, p: x.p }; })).sort((a, b) => b.v - a.v);
    if (board === 'titles') { const ok = L.seasons.filter((s) => s.champ && (!season || s.season === season)).flatMap((s) => { const w = s.final ? s.final.wks.at(-1) : s.weeks.at(-1); return log().filter((x) => x.season === s.season && x.wk === w && x.r === s.champ.roster && (!manager || x.m === manager) && (!position || L.player(x.pid).p === position) && (!q || L.player(x.pid).n.toLowerCase().includes(q))); });
      return [...group(ok, (x) => x.pid).values()].map((l) => ({ pid: l[0].pid, v: l.length, ms: team(l), started: l.filter((x) => x.start).length, p: r2(tot(l.filter((x) => x.start))), n: l.length })).sort((a, b) => b.v - a.v || b.started - a.started || b.p - a.p); }
    const by = [...group(rows, (x) => x.pid).values()].map((l) => ({ pid: l[0].pid, l, n: l.length, avg: tot(l) / l.length, above: tot(l) - sum(l.map((x) => x.rep)), ms: team(l) }));
    if (board === 'steady') return by.filter((x) => x.n >= PLAYER_RULES.steadyStarts && x.above > 0).map((x) => ({ pid: x.pid, v: (100 * sd(x.l.map((y) => y.p))) / x.avg, ms: x.ms, n: x.n, avg: x.avg })).sort((a, b) => a.v - b.v);
    return by.map((x) => ({ pid: x.pid, v: r2(x.above), ms: x.ms, n: x.n, avg: x.avg, total: r2(x.avg * x.n) })).sort((a, b) => b.v - a.v);
  }
  // Everything one player has won, newest season first: League MVP, All-Fantasy team, Finals MVP.
  const honorsOf = (pid) => [...L.seasons].reverse().flatMap((s) => [
    ...s.mvps.filter((x) => x.pid === pid).map((x) => ({ key: 'mvp', title: 'League MVP', season: s.season, p: x.p, ms: x.ms, tied: s.mvps.length > 1 })),
    ...s.allFantasy.flatMap((t) => t.list.filter((x) => x.pid === pid).map((x) => ({ key: 'team', title: `All-Fantasy ${t.pos}`, season: s.season, p: x.p, ms: x.ms, tied: t.list.length > 1 }))),
    ...finals.filter((f) => f.season === s.season && f.mvp.pid === pid).map((f) => ({ key: 'finals', title: 'Finals MVP', season: s.season, p: f.mvp.p, ms: [f.mvp.m], tied: f.tied.length > 0 }))]);
  const playerGames = (pid) => log().filter((x) => x.pid === pid);

  return Object.assign(L, { record, legacyScores, legacyCompare: compare, luck, luckGames, luckSeasons, finalsBoard, players, playerGames, honorsOf, BOARDS });
}
