// A made-up eight-team DYNASTY league over several seasons, in the shape of Sleeper's API.
// Rosters carry over, with injured reserve and taxi squads, rookie drafts, renewals, trades,
// waivers, commissioner moves and a two-week final. Nothing here comes from a real league.
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r2 = (n) => Math.round(n * 100) / 100, POS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', ...Array(9).fill('BN')];

// feed: do weekly rosters list injured-reserve and taxi players?  script(api, year, week, phase) runs
// at 'before' each week, at 'after' (once the final is over) and at 'offseason'.
export function makeDynasty({ from = 2026, to = 2029, liveWeek = 11, seed = 11, feed = true, script = () => {}, taxiField = true } = {}) {
  const R = rng(seed), pick = (a) => a[Math.floor(R() * a.length)], norm = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(6.283 * R());
  const people = ['Marcus', 'Devin', 'Tyler', 'Priya', 'Sam', 'Owen', 'Luis', 'Kat', 'Jonah'].map((n, i) => ({ user_id: String(9000001 + i), display_name: `${n}FF`, username: `${n.toLowerCase()}ff`, avatar: null })), teamNames = ['Gridiron Gang', 'Bench Warmers', 'Hail Marys', 'Two Point Perversion', 'Red Zone Rats', 'Fourth & Long', 'Sunday Scaries', 'The Audibles', 'Victory Formation'];
  const F = ['Ace', 'Beau', 'Cole', 'Dez', 'Eli', 'Finn', 'Gage', 'Hugo', 'Ike', 'Jace', 'Knox', 'Leo', 'Milo', 'Nash', 'Otis', 'Pax'], G = ['Adler', 'Brock', 'Crane', 'Dunn', 'Ellis', 'Frost', 'Grant', 'Holt', 'Ivers', 'Judge', 'Kerr', 'Lang', 'Moss', 'North', 'Oakes', 'Pryor', 'Quill', 'Reyes'];
  const players = {}, base = { QB: 20, RB: 15, WR: 15, TE: 11, K: 9, DEF: 8 }, skill = {}; let pid = 100;
  const make = (p, f = pick(F), l = pick(G)) => { const id = String(pid++); players[id] = { player_id: id, first_name: f, last_name: l, full_name: `${f} ${l}`, position: p, fantasy_positions: [p], team: 'FA' }; skill[id] = base[p] * Math.exp(-R() * (p === 'K' ? 0.4 : 1.8)); return id; };
  for (const [p, n] of Object.entries({ QB: 34, RB: 80, WR: 100, TE: 36, K: 32 })) for (let i = 0; i < n; i++) make(p);
  'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WAS'.split(' ').forEach((t) => { players[t] = { player_id: t, first_name: t, last_name: 'D/ST', position: 'DEF', fantasy_positions: ['DEF'], team: t }; skill[t] = 8 * Math.exp(-R() * 0.5); });
  const W = { users: people, players, leagues: {}, stats: {}, noStats: true, state: { season: String(to), league_season: String(to), week: liveWeek, season_type: 'regular' } };
  const on = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((r) => [r, { all: [], ir: [], taxi: [] }])), owners = people.slice(0, 8).map((u) => u.user_id), free = () => { const t = new Set(Object.values(on).flatMap((x) => x.all)); return Object.keys(players).filter((p) => !t.has(p)); };
  let prev = null, uid = 1, clock = 0;
  for (let y = from; y <= to; y++) {
    const id = String(700000000 + y), live = y === to, twoWeek = y === from + 1, last = twoWeek ? 17 : 16, played = live ? liveWeek - 1 : last;
    if (y === from + 2) owners[7] = people[8].user_id; // a new manager takes over the same team
    clock = Date.UTC(y, 7, 25); const transactions = {}, matchups = {}, picks = [], winners = [], losers = [], total = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((r) => [r, { w: 0, l: 0, t: 0, f: 0, a: 0 }]));
    const cut = (r, p) => { const t = on[r]; for (const k of ['all', 'ir', 'taxi']) t[k] = t[k].filter((q) => q !== p); }, put = (r, p) => on[r].all.push(p);
    let leg = 1; const log = (t) => { clock += 6e5; const x = { transaction_id: `7${String(uid++).padStart(9, '0')}`, status: 'complete', leg, created: clock, status_updated: clock, settings: null, draft_picks: [], waiver_budget: [], adds: null, drops: null, ...t }; (transactions[leg] ??= []).push(x); return x; };
    const api = { on, players, skill, make, free, picks, year: y, owners, transactions, matchups, best: (r, p, i = 0) => on[r].all.filter((q) => players[q].position === p && !on[r].ir.includes(q) && !on[r].taxi.includes(q)).sort((a, b) => skill[b] - skill[a])[i], leg: (w) => { leg = w; },
      move: (r, inn, out, type = 'waiver', bid = 7) => { if (out) cut(r, out); if (inn) put(r, inn); return log({ type, roster_ids: [r], adds: inn ? { [inn]: r } : null, drops: out ? { [out]: r } : null, settings: type === 'waiver' && inn ? { waiver_bid: bid } : null }); },
      trade: (moves, extra = {}) => { const adds = {}, drops = {}; for (const [p, a, b] of moves) { adds[p] = b; drops[p] = a; cut(a, p); put(b, p); } return log({ type: 'trade', roster_ids: [...new Set(moves.flatMap((m) => m.slice(1)))], adds, drops, ...extra }); },
      silent: (p, a, b) => { if (a) cut(a, p); if (b) put(b, p); }, ir: (r, p, yes = true) => { on[r].ir = on[r].ir.filter((q) => q !== p); if (yes) on[r].ir.push(p); }, taxi: (r, p) => { on[r].taxi.push(p); } };
    // Startup draft, then linear three-round rookie drafts
    const choose = (r, rd, slot, p) => { put(r, p); picks.push({ pick_no: picks.length + 1, round: rd, draft_slot: slot, roster_id: r, picked_by: owners[r - 1], player_id: p, is_keeper: null, metadata: { first_name: players[p].first_name, last_name: players[p].last_name, position: players[p].position } }); };
    if (y > from) script(api, y, 0, 'offseason');
    if (y === from) { const need = { QB: 3, RB: 6, WR: 7, TE: 2, K: 1, DEF: 1 }; for (let rd = 1; rd <= 20; rd++) for (let k = 0; k < 8; k++) { const r = rd % 2 ? k + 1 : 8 - k, c = free().filter((p) => on[r].all.filter((q) => players[q].position === players[p].position).length < need[players[p].position]).sort((a, b) => skill[b] - base[players[b].position] * 0.55 - skill[a] + base[players[a].position] * 0.55); choose(r, rd, k + 1, c[0]); } for (let r = 1; r <= 8; r++) on[r].taxi.push(on[r].all.at(-3)); }
    else { const rook = Array.from({ length: 24 }, (_, i) => { const q = make(['WR', 'RB', 'WR', 'QB', 'TE', 'RB'][i % 6]); return q; }).sort((a, b) => skill[b] - skill[a]); for (let rd = 1; rd <= 3; rd++) for (let r = 1; r <= 8; r++) { const p = rook.shift(); choose(r, rd, r, p); if (rd === 3) on[r].taxi.push(p); } for (let r = 1; r <= 8; r++) while (on[r].all.length > 24) { const c = on[r].all.filter((q) => ['RB', 'WR'].includes(players[q].position) && !on[r].taxi.includes(q)).sort((a, b) => skill[a] - skill[b])[0]; api.move(r, null, c, 'free_agent'); } }
    for (const k of Object.keys(skill)) skill[k] *= 0.93 + R() * 0.14;
    const week = (w, pairs) => {
      leg = w; clock = Math.max(clock, Date.UTC(y, 8, 9 + 7 * (w - 1), 8)); (transactions[w] ??= []);
      if (w > 1 && R() < 0.85) { const r = 1 + Math.floor(R() * 8), out = [...on[r].all].filter((p) => ['RB', 'WR'].includes(players[p].position) && !on[r].ir.includes(p) && !on[r].taxi.includes(p)).sort((a, b) => skill[a] - skill[b])[0], inn = free().filter((p) => players[p].position === players[out].position).sort((a, b) => skill[b] - skill[a])[0]; api.move(r, inn, out, R() < 0.6 ? 'waiver' : 'free_agent', Math.floor(R() * 30)); transactions[w].push({ transaction_id: `f${uid++}`, type: 'waiver', status: 'failed', leg: w, created: 1, roster_ids: [r], adds: { [inn]: (r % 8) + 1 }, drops: null }); }
      if (R() < 0.35) { const r = 1 + Math.floor(R() * 8), p = api.best(r, 'WR', 3); if (p && !on[r].ir.length) api.ir(r, p); } else for (let r = 1; r <= 8; r++) if (on[r].ir.length && R() < 0.15) api.ir(r, on[r].ir[0], false);
      if (w > 1 && w < 12 && w % 3 === 0) { const a = 1 + Math.floor(R() * 8), b = 1 + ((a + Math.floor(R() * 7)) % 8); api.trade([[api.best(a, 'RB', 1), a, b], [api.best(b, 'WR', 1), b, a]]); }
      script(api, y, w, 'before');
      const pp = {}; for (const p of Object.keys(players)) pp[p] = r2(Math.max(0, skill[p] * (1 + 0.45 * norm()))); for (let r = 1; r <= 8; r++) for (const p of on[r].ir) pp[p] = 0; for (const p of Object.keys(players)) if (R() < 1 / 15) pp[p] = 0; // a week off
      matchups[w] = [1, 2, 3, 4, 5, 6, 7, 8].map((r) => {
        const t = on[r], out = new Set([...t.ir, ...t.taxi]), mine = t.all.filter((p) => !out.has(p)).sort((a, b) => skill[b] - skill[a]), starters = [], take = (ok) => { const p = mine.find((q) => !starters.includes(q) && ok.includes(players[q].position)); starters.push(p ?? '0'); };
        for (const s of POS) if (s === 'FLEX') take(['RB', 'WR', 'TE']); else if (s !== 'BN') take([s]);
        const list = t.all.filter((p) => feed || !out.has(p)), sp = starters.map((p) => pp[p] ?? 0), i = pairs.findIndex((x) => x.includes(r)); return { roster_id: r, matchup_id: i < 0 ? null : i + 1, starters, players: list, starters_points: sp, players_points: Object.fromEntries(list.map((p) => [p, pp[p]])), points: r2(sp.reduce((a, b) => a + b, 0)), custom_points: null };
      });
      script(api, y, w, 'played');
    };
    const P = (w, r) => matchups[w].find((x) => x.roster_id === r).points;
    for (let w = 1; w < 15 && w <= played; w++) { const a = [1, ...Array.from({ length: 7 }, (_, i) => 2 + ((i + w) % 7))], pairs = [0, 1, 2, 3].map((i) => [a[i], a[7 - i]]); week(w, pairs); for (const [m, n] of pairs) { const x = P(w, m), z = P(w, n); total[m].f += x; total[m].a += z; total[n].f += z; total[n].a += x; if (x > z) { total[m].w++; total[n].l++; } else if (z > x) { total[n].w++; total[m].l++; } else { total[m].t++; total[n].t++; } } }
    if (played >= 15) {
      const s = Object.keys(total).map(Number).sort((a, b) => total[b].w + total[b].t / 2 - total[a].w - total[a].t / 2 || total[b].f - total[a].f), A = [[s[0], s[3]], [s[1], s[2]]], B = [[s[4], s[7]], [s[5], s[6]]]; week(15, [...A, ...B]);
      const go = (g) => (P(15, g[0]) >= P(15, g[1]) ? g : [g[1], g[0]]), [a, b, c, d] = [...A, ...B].map(go); winners.push({ r: 1, m: 1, t1: A[0][0], t2: A[0][1], w: a[0], l: a[1] }, { r: 1, m: 2, t1: A[1][0], t2: A[1][1], w: b[0], l: b[1] }); losers.push({ r: 1, m: 1, t1: B[0][0], t2: B[0][1], w: c[1], l: c[0] }, { r: 1, m: 2, t1: B[1][0], t2: B[1][1], w: d[1], l: d[0] });
      const fin = [[a[0], b[0]], [a[1], b[1]], [c[1], d[1]], [c[0], d[0]]], wk = twoWeek ? [16, 17] : [16], all = wk.every((w) => w <= played); if (all) for (const w of wk) week(w, fin);
      fin.forEach((g, i) => { const t = (r) => wk.reduce((q, w) => q + P(w, r), 0), res = !all ? [null, null] : t(g[0]) >= t(g[1]) ? g : [g[1], g[0]]; (i < 2 ? winners : losers).push({ r: 2, m: 3 + (i % 2), t1: g[0], t2: g[1], w: res[0], l: res[1], p: i % 2 ? 3 : 1 }); });
    }
    const champ = winners.find((g) => g.p === 1)?.w ?? null; api.champ = champ; api.second = winners.find((g) => g.p === 1)?.l ?? null;
    if (!live) { leg = last; clock = Math.max(clock, Date.UTC(y, 8, 9 + 7 * last - 1, 12)); script(api, y, last, 'after'); }
    const rosters = owners.map((u, i) => { const t = on[i + 1], q = total[i + 1], f = Math.round(q.f * 100), a = Math.round(q.a * 100); return { roster_id: i + 1, owner_id: u, co_owners: null, league_id: id, players: [...t.all], reserve: t.ir.length ? [...t.ir] : null, ...(taxiField ? { taxi: t.taxi.length ? [...t.taxi] : null } : {}), settings: { wins: q.w, losses: q.l, ties: q.t, fpts: Math.floor(f / 100), fpts_decimal: f % 100, fpts_against: Math.floor(a / 100), fpts_against_decimal: a % 100, total_moves: 0 } }; });
    W.leagues[id] = { league: { league_id: id, name: 'Demo Dynasty', season: String(y), sport: 'nfl', status: live ? 'in_season' : 'complete', total_rosters: 8, previous_league_id: prev, draft_id: `d${y}`, roster_positions: POS, scoring_settings: { rec: 1 }, settings: { playoff_week_start: 15, playoff_teams: 4, playoff_round_type: twoWeek ? 1 : 0, league_average_match: 0, type: 2 }, metadata: !live && champ ? { latest_league_winner_roster_id: String(champ) } : {} },
      users: owners.map((u, i) => ({ ...people.find((x) => x.user_id === u), metadata: { team_name: teamNames[i === 7 && y >= from + 2 ? 8 : i] } })), rosters, winners, losers, matchups, transactions, picks, drafts: [{ draft_id: `d${y}`, type: y === from ? 'snake' : 'linear', status: 'complete', start_time: Date.UTC(y, 7, 24), last_picked: Date.UTC(y, 7, 24, 3), settings: { rounds: y === from ? 20 : 3, teams: 8 } }] };
    prev = id;
  }
  return W;
}
