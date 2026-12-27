// A second opinion on the numbers. This recounts every team's results from the stored games and weekly
// scores with its own simple sums, then compares them with what the pages show. It never uses engine.js.
import { LEAGUE } from './draft-rules.js';
const near = (a, b, d = 0.011) => Math.abs(a - b) <= d;
export function checkup(L) {
  const out = [], add = (season, ok, check, detail) => out.push({ season, ok, check, detail }), c = L.corrections, fixed = c.scores.length + c.ownership.length + Object.keys(c.merge).length + c.finishes.length;
  const pairs = new Map(), key = (a, b) => [a, b].sort().join('|');
  for (const s of L.db.seasons) {
    if (!s.games.length) continue; const teams = s.teams.map((t) => t.roster), owners = s.teams.map((t) => t.manager), view = L.seasons.find((x) => x.season === s.season);
    add(s.season, teams.length === LEAGUE.teams && new Set(teams).size === LEAGUE.teams, 'Eight teams', `${teams.length} teams, each listed once.`);
    add(s.season, new Set(owners).size === owners.length && owners.every(Boolean), 'One manager for each team', `${new Set(owners).size} different managers for ${teams.length} teams.`);
    const reg = s.games.filter((g) => g.type === 'regular'), byWeek = new Map(); for (const g of reg) { const w = g.wk[0]; byWeek.set(w, [...(byWeek.get(w) ?? []), g.a.r, g.b.r]); }
    const wrong = [...byWeek].filter(([, r]) => r.length !== teams.length || new Set(r).size !== r.length).map(([w]) => w); add(s.season, !wrong.length, 'Every team plays once a week', wrong.length ? `Look at week ${wrong.join(', ')}.` : `${byWeek.size} regular-season weeks, ${reg.length} games, none missing or counted twice.`);
    const T = new Map(teams.map((r) => [r, { w: 0, l: 0, t: 0, f: 0, a: 0 }])), who = (r) => s.teams.find((t) => t.roster === r)?.manager;
    for (const g of s.games) { const x = g.a.pts.reduce((p, q) => p + q, 0), y = g.b.pts.reduce((p, q) => p + q, 0), d = Math.round((x - y) * 100);
      if (g.type === 'regular') { const A = T.get(g.a.r), B = T.get(g.b.r); A.f += x; A.a += y; B.f += y; B.a += x; if (d > 0) { A.w++; B.l++; } else if (d < 0) { B.w++; A.l++; } else { A.t++; B.t++; } }
      if (g.type !== 'consolation') { const winner = g.win ?? (d > 0 ? g.a.r : d < 0 ? g.b.r : null), k = key(who(g.a.r), who(g.b.r)), P = pairs.get(k) ?? {}; if (winner) P[who(winner)] = (P[who(winner)] ?? 0) + 1; P.n = (P.n ?? 0) + 1; pairs.set(k, P); } }
    if (!fixed) {
      const rows = view.rows, med = s.settings.median, bad = (f) => rows.filter((r) => !f(r, T.get(r.roster))).length, say = (n, what) => (n ? `${n} team${n > 1 ? 's' : ''} differ.` : `All ${rows.length} teams match a separate count${what}.`);
      if (!med) { const n = bad((r, t) => r.w === t.w && r.l === t.l && r.t === t.t); add(s.season, !n, 'Records shown', say(n, ' of the games')); const p = bad((r, t) => near(r.pct, (t.w + t.t / 2) / Math.max(1, t.w + t.l + t.t), 1e-9)); add(s.season, !p, 'Win percentages', say(p, '')); }
      const q = bad((r, t) => near(r.pf, t.f, 0.05)), a = bad((r, t) => near(r.pa, t.a, 0.05)); add(s.season, !q, 'Points for', say(q, ' of the scores')); add(s.season, !a, 'Points against', say(a, ' of the scores'));
      const order = [...rows].sort((x, y) => T.get(y.roster).w + T.get(y.roster).t / 2 - T.get(x.roster).w - T.get(x.roster).t / 2 || T.get(y.roster).f - T.get(x.roster).f); if (!med) { const o = order.filter((r, i) => r.rank !== i + 1).length; add(s.season, !o, 'Regular-season order', o ? `${o} teams are in a different place.` : 'Wins first, then points for: every place matches.'); }
    }
    const f = s.games.find((g) => g.label === 'Championship'); if (s.complete && f) { const x = f.a.pts.reduce((p, q) => p + q, 0), y = f.b.pts.reduce((p, q) => p + q, 0), top = x > y ? f.a.r : f.b.r; add(s.season, x === y || view.champ?.roster === top || !!c.finishes.length, 'Champion', 'The champion had the higher score in the championship game.'); }
  }
  if (!fixed) { const off = [...pairs].filter(([k, P]) => { const [a, b] = k.split('|'), r = L.rivalry(a, b); return r.n !== P.n || (P[a] ?? 0) !== (r.a === a ? r.all.a : r.all.b) || (P[b] ?? 0) !== (r.a === a ? r.all.b : r.all.a); }).length; add('All', !off, 'Head-to-head records', off ? `${off} pairs differ.` : `All ${pairs.size} pairs match a separate count of every meeting.`); }
  else out.push({ season: 'All', ok: null, check: 'Recount', detail: 'Commissioner corrections are in use, so records, points and head-to-head are not compared with Sleeper’s uncorrected games.' });
  return out;
}
