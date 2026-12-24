// A simulated Sleeper server with made-up people and scores, shaped like the real API.
// Includes awkward cases on purpose: renames, a replaced manager, a tie, commissioner
// score overrides, a two-week final, a renewed league with a new ID, a live season.
import http from 'node:http';
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r2 = (n) => Math.round(n * 100) / 100;
export function makeWorld({ from = 2022, to = 2026, liveWeek = 16, seed = 7, trades = false } = {}) {
  const T = rng(seed + 991); // separate random stream, used only for simulated trades
  const R = rng(seed), pick = (a) => a[Math.floor(R() * a.length)], norm = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(6.283 * R());
  const people = ['Marcus', 'Devin', 'Tyler', 'Priya', 'Sam', 'Owen', 'Luis', 'Kat', 'Jonah'].map((n, i) => ({ user_id: String(9000001 + i), display_name: n + 'FF', username: n.toLowerCase() + 'ff', avatar: null }));
  const teamNames = ['Gridiron Gang', 'Bench Warmers', 'Hail Marys', 'Two Point Perversion', 'Red Zone Rats', 'Fourth & Long', 'Sunday Scaries', 'The Audibles', 'Victory Formation', '<b>Bobby</b> "Tables" & Co'];
  const F = ['Ace', 'Beau', 'Cole', 'Dez', 'Eli', 'Finn', 'Gage', 'Hugo', 'Ike', 'Jace', 'Knox', 'Leo'], G = ['Adler', 'Brock', 'Crane', 'Dunn', 'Ellis', 'Frost', 'Grant', 'Holt', 'Ivers', 'Judge', 'Kerr', 'Lang', 'Moss', 'North'];
  const players = {}; let pid = 100; const cnt = { QB: 34, RB: 70, WR: 90, TE: 34, K: 32 };
  for (const [p, n] of Object.entries(cnt)) for (let i = 0; i < n; i++) { const id = String(pid++); const f = pick(F), l = pick(G); players[id] = { player_id: id, first_name: f, last_name: l, full_name: `${f} ${l}`, position: p, fantasy_positions: [p], team: 'FA' }; }
  'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LV LAC LAR MIA MIN NE NO NYG NYJ PHI PIT SF SEA TB TEN WAS'.split(' ').forEach((t) => { players[t] = { player_id: t, first_name: t, last_name: 'D/ST', position: 'DEF', fantasy_positions: ['DEF'], team: t }; });
  const base = { QB: 20, RB: 15, WR: 15, TE: 11, K: 9, DEF: 8 }, scoring = { rec: 1, rec_yd: 0.1, rush_yd: 0.1, pass_yd: 0.04, pass_td: 4, rush_td: 6, rec_td: 6, fgm: 3, sack: 1 };
  const W = { users: people, players, leagues: {}, stats: {}, state: { season: String(to), league_season: String(to), week: liveWeek, season_type: 'regular' } };
  const pos = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'K', 'DEF', 'BN', 'BN', 'BN', 'BN', 'BN', 'BN']; let prev = null;
  for (let y = from; y <= to; y++) {
    const id = String(700000000 + y), n = 8, live = y === to, start = 15, twoWeek = y === from + 1, last = twoWeek ? 17 : 16, lastPlayed = live ? liveWeek - 1 : last;
    const crew = people.slice(0, 8); if (y >= from + 2) crew[7] = people[8]; // Kat leaves, Jonah joins
    const order = crew.map((c) => c).sort(() => R() - 0.5);               // roster ids change every year
    const users = order.map((u, i) => ({ ...u, metadata: i === 5 ? {} : { team_name: u.user_id === '9000001' && y === to ? teamNames[9] : teamNames[(+u.user_id + (y > from + 1 ? 3 : 0)) % 9] } }));
    // draft
    const skill = {}; for (const p of Object.values(players)) skill[p.player_id] = base[p.position] * Math.exp(-Math.pow(R(), 1) * (['K', 'DEF'].includes(p.position) ? 0.4 : 2.2));
    const val = (p) => skill[p] * (0.75 + R() * 0.5) - { QB: 13, RB: 5, WR: 6, TE: 6, K: 7.5, DEF: 7 }[players[p].position];
    const board = Object.keys(players).sort((a, b) => val(b) - val(a)), rost = Object.fromEntries(order.map((_, i) => [i + 1, []])), picks = []; const need = { QB: 2, RB: 5, WR: 5, TE: 1, K: 1, DEF: 1 };
    for (let rd = 1; rd <= 15; rd++) for (let k = 0; k < n; k++) {
      const slot = rd % 2 ? k + 1 : n - k, r = slot, i = board.findIndex((p) => rost[r].filter((q) => players[q].position === players[p].position).length < need[players[p].position]), p = board.splice(i, 1)[0];
      rost[r].push(p); picks.push({ pick_no: picks.length + 1, round: rd, draft_slot: slot, roster_id: r, picked_by: order[r - 1].user_id, player_id: p, is_keeper: null, metadata: { first_name: players[p].first_name, last_name: players[p].last_name, position: players[p].position } });
    }
    const rosters = order.map((u, i) => ({ roster_id: i + 1, owner_id: u.user_id, co_owners: i === 2 && y === to ? [people[7].user_id] : null, league_id: id, settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0, fpts_against: 0, fpts_against_decimal: 0, total_moves: 0 } }));
    const matchups = {}, transactions = {}, tot = Object.fromEntries(rosters.map((r) => [r.roster_id, { w: 0, l: 0, t: 0, f: 0, a: 0 }])), stats = {};
    const winners = [], losers = []; const free = board;
    const sched = (w) => { const a = [1, ...Array.from({ length: 7 }, (_, i) => 2 + ((i + w) % 7))]; return [0, 1, 2, 3].map((i) => [a[i], a[7 - i]]); };
    const weekScore = (w, pairs) => {
      // a waiver move before the week
      transactions[w] = [];
      if (w > 1 && R() < 0.8) { const r = 1 + Math.floor(R() * 8), cand = ['RB', 'WR'], out = rost[r].filter((p) => cand.includes(players[p].position)).sort((a, b) => skill[a] - skill[b])[0], inn = free.filter((p) => players[p].position === players[out].position).sort((a, b) => skill[b] - skill[a])[0];
        rost[r] = rost[r].filter((p) => p !== out).concat(inn); free.splice(free.indexOf(inn), 1); free.push(out);
        transactions[w].push({ transaction_id: `${y}${w}1`, type: 'waiver', status: 'complete', leg: w, created: Date.UTC(y, 8, 7 * w), status_updated: Date.UTC(y, 8, 7 * w), roster_ids: [r], adds: { [inn]: r }, drops: { [out]: r }, settings: { waiver_bid: Math.floor(R() * 30) } });
        transactions[w].push({ transaction_id: `${y}${w}2`, type: 'waiver', status: 'failed', leg: w, created: 1, roster_ids: [r], adds: { x: r }, drops: null }); }
      if (trades && w > 1 && w < 12 && w % 2 === 0) {
        const top = (r, p) => rost[r].filter((q) => players[q].position === p).sort((a, b) => skill[b] - skill[a]), a = 1 + Math.floor(T() * 8), b = 1 + ((a + Math.floor(T() * 7)) % 8), at = Date.UTC(y, 8, 7 * w) + 5e6, id = `${y}${w}7`;
        const go = (moves, extra = {}, status = 'complete') => { const adds = {}, drops = {}; for (const [p, from, to] of moves) { adds[p] = to; drops[p] = from; if (status === 'complete') { rost[from] = rost[from].filter((q) => q !== p); rost[to] = rost[to].concat(p); } } transactions[w].push({ transaction_id: id + status, type: 'trade', status, leg: w, created: at, status_updated: at, roster_ids: [...new Set(moves.flatMap((m) => [m[1], m[2]]))], adds, drops, settings: null, draft_picks: [], waiver_budget: [], ...extra }); };
        if (w === 6) { const c = [1, 2, 3, 4, 5, 6, 7, 8].find((r) => r !== a && r !== b); go([[top(a, 'RB')[2], a, b], [top(b, 'WR')[2], b, c], [top(c, 'RB')[2], c, a]]); }
        else if (w === 8) go([[top(a, 'WR')[1], a, b], [top(b, 'RB')[1], b, a]], { draft_picks: [{ season: String(y + 1), round: 2, roster_id: a, previous_owner_id: a, owner_id: b }], waiver_budget: [{ sender: b, receiver: a, amount: 12 }] });
        else if (w === 10) go([[top(a, 'WR')[0], a, b], [top(b, 'WR')[4], b, a]], {}, 'failed');
        else go([[top(a, 'RB')[0], a, b], [top(b, 'WR')[0], b, a], ...(w === 4 ? [[top(a, 'WR')[3], a, b], [top(b, 'RB')[3], b, a]] : [])]);
      }
      const st = {}, pp = {};
      for (const p of Object.keys(players)) { const pts = Math.max(0, skill[p] * (1 + 0.45 * norm())); const P = players[p].position; const s = P === 'QB' ? { pass_yd: Math.round(pts * 25) } : P === 'K' ? { fgm: Math.round(pts / 3) } : P === 'DEF' ? { sack: Math.round(pts) } : { rec: Math.round(pts / 4), rec_yd: Math.round((pts - Math.round(pts / 4)) * 10) }; let v = 0; for (const k in s) v += s[k] * scoring[k]; pp[p] = r2(v); st[p] = s; }
      stats[w] = st;
      matchups[w] = rosters.map(({ roster_id: r }) => {
        const mine = [...rost[r]].sort((a, b) => skill[b] - skill[a]), starters = [], take = (ok) => { const p = mine.find((q) => !starters.includes(q) && ok.includes(players[q].position)); starters.push(p ?? '0'); };
        for (const s of pos) if (s === 'FLEX') take(['RB', 'WR', 'TE']); else if (s !== 'BN') take([s]);
        const sp = starters.map((p) => pp[p] ?? 0), mi = pairs.findIndex((x) => x.includes(r));
        return { roster_id: r, matchup_id: mi < 0 ? null : mi + 1, starters, players: rost[r].slice(), starters_points: sp, players_points: Object.fromEntries(rost[r].map((p) => [p, pp[p]])), points: r2(sp.reduce((a, b) => a + b, 0)), custom_points: null };
      });
    };
    const P = (w, r) => { const m = matchups[w].find((x) => x.roster_id === r); return m.custom_points ?? m.points; };
    for (let w = 1; w < start && w <= lastPlayed; w++) {
      const pairs = sched(w); weekScore(w, pairs);
      if (y === from && w === 3) { const [a, b] = pairs[0]; const t = P(w, a); const m = matchups[w].find((x) => x.roster_id === b); m.custom_points = t; }       // a tie, via commissioner override
      for (const [a, b] of pairs) { const x = P(w, a), z = P(w, b); tot[a].f += x; tot[a].a += z; tot[b].f += z; tot[b].a += x; if (x > z) { tot[a].w++; tot[b].l++; } else if (z > x) { tot[b].w++; tot[a].l++; } else { tot[a].t++; tot[b].t++; } }
    }
    const seed = Object.keys(tot).map(Number).sort((a, b) => tot[b].w + tot[b].t / 2 - tot[a].w - tot[a].t / 2 || tot[b].f - tot[a].f);
    if (lastPlayed >= start) {
      const s = [[seed[0], seed[3]], [seed[1], seed[2]]], l = [[seed[4], seed[7]], [seed[5], seed[6]]];
      weekScore(15, [...s, ...l]); const W1 = (g) => (P(15, g[0]) >= P(15, g[1]) ? g : [g[1], g[0]]), [a, b, c, d] = [...s, ...l].map(W1);
      winners.push({ r: 1, m: 1, t1: s[0][0], t2: s[0][1], w: a[0], l: a[1] }, { r: 1, m: 2, t1: s[1][0], t2: s[1][1], w: b[0], l: b[1] });
      losers.push({ r: 1, m: 1, t1: l[0][0], t2: l[0][1], w: c[1], l: c[0] }, { r: 1, m: 2, t1: l[1][0], t2: l[1][1], w: d[1], l: d[0] });
      const fin = [[a[0], b[0]], [a[1], b[1]], [c[1], d[1]], [c[0], d[0]]], wk = twoWeek ? [16, 17] : [16];
      const played = wk.every((w) => w <= lastPlayed);
      if (played) for (const w of wk) weekScore(w, fin);
      const res = (g) => { if (!played) return [null, null]; const x = wk.reduce((q, w) => q + P(w, g[0]), 0), z = wk.reduce((q, w) => q + P(w, g[1]), 0); return x >= z ? g : [g[1], g[0]]; };
      const add = (arr, i, g, p) => { const [w, l2] = res(g); arr.push({ r: 2, m: 3 + i, t1: g[0], t2: g[1], t1_from: { w: 1 }, t2_from: { w: 2 }, w, l: l2, p }); };
      add(winners, 0, fin[0], 1); add(winners, 1, fin[1], 3); add(losers, 0, fin[2], 1); add(losers, 1, fin[3], 3);
    }
    for (const r of rosters) { const t = tot[r.roster_id], o = r.settings; o.wins = t.w; o.losses = t.l; o.ties = t.t; const f = Math.round(t.f * 100), a = Math.round(t.a * 100); o.fpts = Math.floor(f / 100); o.fpts_decimal = f % 100; o.fpts_against = Math.floor(a / 100); o.fpts_against_decimal = a % 100; }
    const champ = winners.find((g) => g.p === 1)?.w;
    W.leagues[id] = { league: { league_id: id, name: 'Demo League', season: String(y), sport: 'nfl', status: live ? 'in_season' : 'complete', total_rosters: 8, previous_league_id: prev, draft_id: `d${y}`, roster_positions: pos, scoring_settings: scoring,
      settings: { playoff_week_start: start, playoff_teams: 4, playoff_round_type: twoWeek ? 1 : 0, league_average_match: 0, type: 0 }, metadata: !live && champ ? { latest_league_winner_roster_id: String(champ) } : {} },
      users, rosters, winners, losers, matchups, transactions, drafts: [{ draft_id: `d${y}`, type: 'snake', status: 'complete', settings: { rounds: 15, teams: 8 } }], picks };
    W.stats[y] = stats; prev = id;
  }
  return W;
}
export function handler(W) {
  return (path) => {
    let m; const L = (id) => W.leagues[id];
    if (path === '/state/nfl') return W.state; if (path === '/players/nfl') return W.players;
    if ((m = path.match(/^\/user\/(\d+)\/leagues\/nfl\/(\d+)$/))) return Object.values(W.leagues).filter((l) => l.league.season === m[2] && l.rosters.some((r) => r.owner_id === m[1])).map((l) => l.league);
    if ((m = path.match(/^\/user\/(\d+)$/))) return W.users.find((u) => u.user_id === m[1]);
    if ((m = path.match(/^\/stats\/nfl\/regular\/(\d+)\/(\d+)$/))) return W.noStats ? undefined : W.stats[m[1]]?.[m[2]] ?? {};
    if ((m = path.match(/^\/draft\/d(\d+)(\/picks)?$/))) { const l = L(String(700000000 + +m[1])); return m[2] ? l.picks : l.drafts[0]; }
    if ((m = path.match(/^\/league\/(\d+)(?:\/(\w+)(?:\/(\d+))?)?$/))) { const l = L(m[1]); if (!l) return undefined; const k = m[2]; if (!k) return l.league; if (k === 'winners_bracket') return l.winners; if (k === 'losers_bracket') return l.losers; if (k === 'traded_picks') return []; if (k === 'matchups' || k === 'transactions') return l[k][m[3]] ?? []; return l[k]; }
    return undefined;
  };
}
export async function startMock(W) {
  const h = handler(W); let hits = 0;
  const srv = http.createServer((q, s) => { hits++; if (W.failAfter != null && hits > W.failAfter) { s.writeHead(404); return s.end('null'); } const v = h(q.url.split('?')[0]); s.writeHead(v === undefined ? 404 : 200, { 'content-type': 'application/json' }); s.end(JSON.stringify(v ?? null)); });
  await new Promise((r) => srv.listen(0, r)); return { base: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close(), hits: () => hits };
}
