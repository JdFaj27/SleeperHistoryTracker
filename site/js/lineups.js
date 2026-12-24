// Phase 2 statistics: bench points and trades. Only READS results from engine.js and
// careers.js, so it cannot change any existing number.
const sum = (a) => a.reduce((x, y) => x + y, 0);
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const FLEX = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], REC_FLEX: ['WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], WRRB_WRT: ['RB', 'WR'], IDP_FLEX: ['DL', 'LB', 'DB'] };
const NOT_STARTING = new Set(['BN', 'IR', 'TAXI']);
export const TRADE_RULES = { edge: 1.5, minWeeks: 3 };
export const slotsOf = (s) => (s.settings.positions ?? []).filter((p) => !NOT_STARTING.has(p));

// Fits as many players as possible into lineup slots, best scorers first.
// Swapping earlier picks between slots whenever that makes room gives the true best lineup.
export function bestLineup(entries, slots, can) {
  const holder = new Array(slots.length).fill(null);
  const place = (pid, seen) => { for (let i = 0; i < slots.length; i++) { if (seen.has(i) || !can(pid, i)) continue; seen.add(i); if (holder[i] === null || place(holder[i], seen)) { holder[i] = pid; return true; } } return false; };
  let total = 0; const chosen = new Set();
  for (const [pid, pts] of [...entries].sort((a, b) => b[1] - a[1])) { if (pts <= 0 || chosen.size === slots.length) break; if (place(pid, new Set())) { chosen.add(pid); total += pts; } }
  return { total: r2(total), chosen };
}

export function addLineups(L) {
  const pos = (pid) => L.player(pid).p, seasons = new Map(L.seasons.map((s) => [s.season, s]));
  const canPlay = (slots) => (pid, i) => (FLEX[slots[i]] ?? [slots[i]]).includes(pos(pid));
  const best = (s, entries) => { const slots = slotsOf(s); return bestLineup(entries, slots, canPlay(slots)); };
  const at = new Map(L.scores.map((x) => [`${x.season}|${x.wk}|${x.r}`, x])), scoreRow = (s, w, r) => at.get(`${s.season}|${w}|${r}`);
  const gameAt = new Map(); for (const g of L.games) for (const w of g.wks) for (const x of [g.a, g.b]) gameAt.set(`${g.season}|${w}|${x.r}`, g);

  // ---- Bench points ------------------------------------------------------------------------
  // The costliest legal one-for-one change: one bench player in, one starter (or empty slot) out.
  function bestSwap(s, l) {
    const slots = slotsOf(s), full = l.s.length === slots.length, can0 = canPlay(slots), can = (pid, i) => can0(pid, i) || (full && l.s[i] === pid);
    const fits = (team) => { const holder = new Array(slots.length).fill(null), place = (pid, seen) => { for (let i = 0; i < slots.length; i++) { if (seen.has(i) || !can(pid, i)) continue; seen.add(i); if (holder[i] === null || place(holder[i], seen)) { holder[i] = pid; return true; } } return false; }; return team.every((p) => place(p, new Set())); };
    const set = new Set(l.s), bench = Object.entries(l.x).filter(([p, v]) => !set.has(p) && v > 0).sort((a, b) => b[1] - a[1]), outs = l.s.map((p) => [p, l.x[p] ?? 0]).sort((a, b) => a[1] - b[1]);
    let top = null;
    for (const [inn, v] of bench) {
      if (!full && fits([...l.s, inn]) && (!top || v > top.gain)) top = { in: inn, inPts: v, out: null, outPts: 0, gain: r2(v) };
      for (const [out, o] of outs) { if (v - o <= (top?.gain ?? 0)) break; if (fits([...l.s.filter((p) => p !== out), inn])) { top = { in: inn, inPts: v, out, outPts: o, gain: r2(v - o) }; break; } }
    }
    return top;
  }
  let benchMemo = null;
  const benchWeeks = () => (benchMemo ??= L.seasons.flatMap((s) => s.weeks.flatMap((w) => Object.entries(s.lineups[w]).flatMap(([r, l]) => {
    const x = scoreRow(s, w, +r); if (!x || !['regular', 'playoff'].includes(x.type) || l.opt == null) return [];
    const scored = r2(sum(l.s.map((p) => l.x[p] ?? 0))), left = Math.max(0, r2(l.opt - scored)), st = new Set(l.s), raw = r2(sum(Object.entries(l.x).filter(([p]) => !st.has(p)).map(([, v]) => v)));
    const g = gameAt.get(`${s.season}|${w}|${r}`), me = g && (g.a.r === +r ? g.a : g.b), op = g && (g.a.r === +r ? g.b : g.a);
    const lost = !!g && !g.tie && g.l === x.m, single = !!g && g.wks.length === 1, own = lost && single && me.p + left > op.p, swap = left > 0 ? bestSwap(s, l) : null;
    return [{ season: s.season, wk: w, r: +r, m: x.m, type: x.type, scored, best: l.opt, left, raw, perfect: left < 0.005, swap, lost, own, oneSwap: own && !!swap && me.p + swap.gain > op.p, opp: op?.m ?? null, mine: me?.p ?? null, theirs: op?.p ?? null }];
  }))));
  function bench({ season = null } = {}) {
    const all = benchWeeks().filter((x) => !season || x.season === season), by = new Map(); for (const x of all) by.set(x.m, [...(by.get(x.m) ?? []), x]);
    const rows = [...by].map(([m, l]) => ({ m, weeks: l.length, total: r2(sum(l.map((x) => x.left))), avg: sum(l.map((x) => x.left)) / l.length, raw: sum(l.map((x) => x.raw)) / l.length, eff: sum(l.map((x) => x.scored)) / sum(l.map((x) => x.best)), perfect: l.filter((x) => x.perfect).length, own: l.filter((x) => x.own).length, oneSwap: l.filter((x) => x.oneSwap).length, losses: l.filter((x) => x.lost).length, worst: [...l].sort((a, b) => b.left - a.left)[0] })).sort((a, b) => b.avg - a.avg);
    const worst = [...all].sort((a, b) => b.left - a.left), swaps = all.filter((x) => x.swap).sort((a, b) => b.swap.gain - a.swap.gain), own = all.filter((x) => x.own).sort((a, b) => a.theirs - a.mine - (b.theirs - b.mine)), top = (f, dir = -1) => [...rows].sort((a, b) => dir * (f(a) - f(b)))[0], awards = [];
    if (rows.length) {
      const a = top((x) => x.avg), b = top((x) => x.raw), c = top((x) => x.own), d = top((x) => x.eff);
      if (a.avg > 0) awards.push({ key: 'splinter', title: 'The Golden Splinter', m: a.m, why: `Left the most points on the bench: ${a.avg.toFixed(1)} a week.` });
      if (swaps[0]) awards.push({ key: 'hindsight', title: 'The Hindsight Trophy', m: swaps[0].m, x: swaps[0], why: 'One swap would have been worth more than any other in this list.' });
      if (c.own) awards.push({ key: 'own', title: 'The Own Goal', m: c.m, why: `Lost ${c.own} game${c.own > 1 ? 's' : ''} that the right lineup would have won.` });
      if (b.raw > 0) awards.push({ key: 'depth', title: 'Best Team on the Bench', m: b.m, why: `The bench alone averaged ${b.raw.toFixed(1)} points a week.` });
      awards.push({ key: 'nailed', title: 'Set It and Nailed It', m: d.m, good: true, why: `The one you want: ${(100 * d.eff).toFixed(1)}% of all possible points.` });
    }
    return { rows, worst, swaps, own, perfect: all.filter((x) => x.perfect && x.scored > 0).sort((a, b) => b.scored - a.scored), awards, weeks: all };
  }
  // Who should have started, for one team in one week.
  function benchDetail(season, wk, r) { const s = seasons.get(season), l = s.lineups[wk][r], b = best(s, Object.entries(l.x)), st = new Set(l.s), row = (p) => ({ pid: p, p: l.x[p] ?? 0 }); return { sit: l.s.filter((p) => !b.chosen.has(p)).map(row).sort((a, c) => a.p - c.p), start: [...b.chosen].filter((p) => !st.has(p)).map(row).sort((a, c) => c.p - a.p), exact: Math.abs(b.total - l.opt) < 0.011 }; }

  // ---- Trades ------------------------------------------------------------------------------------
  // Modeled Lineup Impact is an estimate: best lineup from the real roster, minus best lineup
  // from a comparison roster where the trade never happened. It is only worked out while every
  // traded player is still with the team he was traded to. After that the comparison roster can
  // no longer be rebuilt reliably, so counting stops for every side at the same week.
  const ptsAnywhere = (s, w, pid) => { for (const l of Object.values(s.lineups[w])) if (l.x[pid] !== undefined) return l.x[pid]; return null; };
  const holder = (s, w, pid) => { const r = Object.keys(s.lineups[w]).find((k) => s.lineups[w][k].x[pid] !== undefined); return r === undefined ? null : +r; };

  // The comparison roster for one team in one week. It never has more players than the real one.
  function comparisonRoster(s, t, r, w, got, gave) {
    const real = s.lineups[w][r].x, cf = Object.fromEntries(Object.entries(real).filter(([p]) => !got.includes(p)));
    for (const p of gave) if (cf[p] === undefined) cf[p] = ptsAnywhere(s, w, p) ?? 0;
    const size = Object.keys(real).length, removed = []; let extra = Object.keys(cf).length - size;
    // Sending more players than you get back opens roster spots. Pickups made afterwards that
    // filled an open spot (added with nobody dropped) go first, oldest first, then other pickups.
    const adds = s.tx.filter((o) => (o.type === 'waiver' || o.type === 'free_agent') && o.at > t.at && o.wk <= w).flatMap((o) => Object.entries(o.add).filter(([, to]) => to === r).map(([pid]) => ({ pid, swap: Object.values(o.drop).includes(r) ? 1 : 0, at: o.at }))).sort((a, b) => a.swap - b.swap || a.at - b.at);
    for (const a of adds) if (extra > 0 && cf[a.pid] !== undefined && !gave.includes(a.pid)) { delete cf[a.pid]; removed.push(a.pid); extra--; }
    // If the spot was never filled, leave out the lowest scorer the best lineup didn't need.
    while (extra > 0) { const need = best(s, Object.entries(cf)).chosen, out = Object.entries(cf).sort((a, b) => need.has(a[0]) - need.has(b[0]) || a[1] - b[1])[0][0]; delete cf[out]; extra--; }
    return { cf, size, cfSize: Object.keys(cf).length, removed };
  }

  function analyse(s, t) {
    const pids = Object.keys(t.add), known = (w) => s.weeks.includes(w), intact = (w) => pids.every((p) => s.lineups[w][t.add[p]]?.x[p] !== undefined);
    // Use the trade's own week if the rosters already show it, otherwise start the week after.
    const from = known(t.wk) && intact(t.wk) ? t.wk : t.wk + 1, after = s.weeks.filter((w) => w >= from), who = (r) => scoreRow(s, from, r)?.m ?? s.rows.find((x) => x.roster === r)?.m;
    const stopAt = after.find((w) => !intact(w)) ?? null, usable = pids.length ? after.filter((w) => stopAt == null || w < stopAt) : [];
    const stop = stopAt == null ? null : { wk: stopAt, players: pids.filter((p) => s.lineups[stopAt][t.add[p]]?.x[p] === undefined).map((pid) => { const now = holder(s, stopAt, pid); return { pid, left: who(t.add[pid]), now: now == null ? null : scoreRow(s, stopAt, now)?.m ?? null }; }) };
    const rosters = [...new Set([...t.r, ...Object.values(t.add), ...Object.values(t.drop)])];
    const player = (pid) => { const wk = s.weeks.map((w) => ({ w, p: ptsAnywhere(s, w, pid) })).filter((x) => x.p != null && x.p !== 0), b = wk.filter((x) => x.w < from), a = wk.filter((x) => x.w >= from), avg = (l) => (l.length ? sum(l.map((x) => x.p)) / l.length : null); return { pid, before: avg(b), nb: b.length, after: avg(a), na: a.length }; };
    const sides = rosters.map((r) => {
      const got = pids.filter((p) => t.add[p] === r), gave = pids.filter((p) => t.drop[p] === r), weeks = usable.filter((w) => ['regular', 'playoff'].includes(scoreRow(s, w, r)?.type));
      const byWeek = weeks.map((w) => { const c = comparisonRoster(s, t, r, w, got, gave), real = best(s, Object.entries(s.lineups[w][r].x)).total, without = best(s, Object.entries(c.cf)).total; return { w, real, without, diff: r2(real - without), size: c.size, cfSize: c.cfSize, removed: c.removed }; });
      // Facts, not estimates: what the new players did for this team over the whole season.
      const starts = got.flatMap((p) => after.filter((w) => s.lineups[w][r]?.s.includes(p)).map((w) => ({ p, w, v: s.lineups[w][r].x[p] ?? 0, type: scoreRow(s, w, r)?.type }))).filter((x) => ['regular', 'playoff'].includes(x.type)), po = starts.filter((x) => x.type === 'playoff');
      const champ = s.champ?.roster === r;
      return { r, m: who(r), got: got.map(player), gave: gave.map(player), weeks: weeks.length, byWeek, impact: r2(sum(byWeek.map((x) => x.diff))), perWeek: weeks.length ? sum(byWeek.map((x) => x.diff)) / weeks.length : 0, started: r2(sum(starts.map((x) => x.v))), starts: starts.length, title: champ && po.length ? { starts: po.length, pts: r2(sum(po.map((x) => x.v))), pids: [...new Set(po.map((x) => x.p))] } : null, removed: [...new Set(byWeek.flatMap((x) => x.removed))],
        picksIn: (t.picks ?? []).filter((p) => p.to === r), picksOut: (t.picks ?? []).filter((p) => p.from === r), faabIn: sum((t.faab ?? []).filter((f) => f.to === r).map((f) => f.amt)), faabOut: sum((t.faab ?? []).filter((f) => f.from === r).map((f) => f.amt)) };
    });
    const extras = !!(t.picks?.length || t.faab?.length), order = [...sides].sort((a, b) => b.perWeek - a.perWeek), weeks = Math.max(0, ...sides.map((x) => x.weeks)), gap = order.length > 1 ? order[0].perWeek - order[1].perWeek : 0;
    const verdict = !pids.length ? 'unmeasured' : !after.length ? (s.complete ? 'unmeasured' : 'pending') : !weeks ? 'unmeasured' : weeks < TRADE_RULES.minWeeks ? (stop || s.complete ? 'short' : 'pending') : gap >= TRADE_RULES.edge && order[0].perWeek > 0 ? 'winner' : order[0].perWeek - order.at(-1).perWeek >= TRADE_RULES.edge && order[0].perWeek <= 0 ? 'hurt' : order.every((x) => x.perWeek >= TRADE_RULES.edge) ? 'both' : 'even';
    return { id: `${s.season}-${t.id}`, season: s.season, wk: t.wk, from, at: t.at, sides, extras, verdict, players: pids.length, winner: verdict === 'winner' ? order[0].r : null, gap, weeks, last: usable.length ? usable.at(-1) : null, stop, live: !s.complete && !stop, size: sum(sides.map((x) => x.got.length)) };
  }
  let tradeMemo = null;
  const trades = () => (tradeMemo ??= L.seasons.flatMap((s) => s.tx.filter((t) => t.type === 'trade').map((t) => analyse(s, t))).sort((a, b) => b.season - a.season || b.wk - a.wk || b.at - a.at));
  function traders({ season = null } = {}) {
    const by = new Map(); for (const t of trades()) if (!season || t.season === season) for (const x of t.sides) if (x.weeks) by.set(x.m, [...(by.get(x.m) ?? []), { t, x }]);
    return [...by].map(([m, l]) => { const o = [...l].sort((a, b) => b.x.impact - a.x.impact); return { m, n: l.length, impact: r2(sum(l.map((q) => q.x.impact))), per: sum(l.map((q) => q.x.impact)) / l.length, won: l.filter((q) => q.t.winner === q.x.r).length, best: o[0], worst: o.at(-1), titles: l.filter((q) => q.x.title).length }; }).sort((a, b) => b.impact - a.impact);
  }
  return Object.assign(L, { benchWeeks, bench, benchDetail, trades, traders });
}
