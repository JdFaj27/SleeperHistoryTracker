// All league statistics. Pure functions: database + corrections in, numbers out.
// Runs unchanged in the browser and in the Node test suite.
const sum = (a) => a.reduce((x, y) => x + y, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : 0);
const sd = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1)); };
export const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const by = (f, dir = -1) => (a, b) => { const x = f(a), y = f(b); return x === y ? 0 : x < y ? -dir : dir; };
const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const median = (v) => { const s = [...v].sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// The league's first draft filled whole rosters. Later drafts are rookies only, so the two are never compared.
export const STARTUP_DRAFT = 2026;
export const MIN_GAMES = 10;
export const HONOR_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K'];
export const EMPTY_CORRECTIONS = { names: {}, merge: {}, ownership: [], scores: [], finishes: [], awards: [] };
export const DEFAULT_WEIGHTS = { titles: 30, win: 20, allPlay: 20, playoffs: 15, scoring: 15 };
export const WEIGHT_LABELS = { titles: 'Championships', win: 'Win percentage', allPlay: 'All-play percentage', playoffs: 'Playoff rate', scoring: 'Scoring' };

export function build(db, corrections = {}) {
  const c = { ...EMPTY_CORRECTIONS, ...corrections };
  const real = (id) => { const seen = new Set(); while (c.merge[id] && !seen.has(id)) { seen.add(id); id = c.merge[id]; } return id; };
  const player = (pid) => db.players[pid] ?? { n: pid, p: '', t: '' };
  const L = { name: db.name, updatedAt: db.updatedAt, db, corrections: c, player };

  // ---- Seasons, teams and managers -------------------------------------------------
  const seasons = db.seasons.filter((s) => s.games.length || s.drafts.length).map((s) => ({ ...s, y: s.season }));
  const owner = (s, roster, wk) => {
    const o = c.ownership.find((x) => String(x.season) === s.season && x.roster === roster && wk >= (x.from ?? 1) && wk <= (x.to ?? 99));
    return real(o ? o.manager : s.teams.find((t) => t.roster === roster)?.manager);
  };
  const info = new Map(db.managers.map((m) => [m.id, m])), managers = new Map();
  const touch = (id, s, teamName, co) => {
    if (!managers.has(id)) managers.set(id, { id, name: c.names[id] || info.get(id)?.name || (id.startsWith('unowned') ? `Unowned (${id.split(':')[1]})` : id),
      avatar: info.get(id)?.avatar ?? null, slot: managers.size, teams: [], co: new Set() });
    const m = managers.get(id);
    if (teamName && !m.teams.some((t) => t.season === s.season && t.name === teamName)) m.teams.push({ season: s.season, name: teamName });
    for (const x of co ?? []) m.co.add(c.names[x] || info.get(x)?.name || x);
  };
  // Current managers are registered first so they get the eight distinct chart colors.
  for (const s of [...seasons].reverse()) for (const t of [...s.teams].sort((a, b) => a.roster - b.roster)) touch(owner(s, t.roster, 99), s, t.name, t.co);
  for (const s of seasons) for (const o of c.ownership) if (String(o.season) === s.season && !managers.has(real(o.manager))) touch(real(o.manager), s, null);

  for (const m of managers.values()) m.teams.sort((a, b) => a.season - b.season);

  // ---- Weekly scores ---------------------------------------------------------------
  const games = [], scores = [], fix = (s, wk, r) => c.scores.find((x) => String(x.season) === s.season && x.week === wk && x.roster === r)?.points;
  for (const s of seasons) {
    const start = s.settings.playoffStart; s.weekAvg = {};
    const kind = {}; for (const g of s.games) for (const w of g.wk) for (const x of [g.a, g.b]) kind[`${w}:${x.r}`] = g.type;
    for (const w of s.weeks) {
      const rows = Object.entries(s.lineups[w]).map(([r, l]) => ({ season: s.season, wk: w, r: +r, m: owner(s, +r, w), p: fix(s, w, +r) ?? l.p, opt: l.opt ?? null,
        type: w < start ? 'regular' : kind[`${w}:${r}`] ?? 'bye' }));
      const avg = mean(rows.map((x) => x.p)); s.weekAvg[w] = avg;
      const med = median(rows.map((x) => x.p));
      for (const x of rows) {
        x.idx = avg ? (100 * x.p) / avg : 100;
        const others = rows.filter((o) => o !== x);
        x.beat = others.filter((o) => o.p < x.p).length + others.filter((o) => o.p === x.p).length / 2; x.of = others.length;
        x.med = s.settings.median && w < start ? Math.sign(x.p - med) : null;
        scores.push(x);
      }
    }
    for (const g of s.games) {
      const side = (x) => { const wkp = x.pts.map((p, i) => fix(s, g.wk[i], x.r) ?? p); return { r: x.r, m: owner(s, x.r, g.wk[0]), wkp, p: r2(sum(wkp)), team: s.teams.find((t) => t.roster === x.r)?.name }; };
      const a = side(g.a), b = side(g.b);
      const win = g.win === a.r ? a : g.win === b.r ? b : a.p > b.p ? a : b.p > a.p ? b : null;
      games.push({ season: s.season, wk: g.wk[0], wks: g.wk, type: g.type, label: g.label, a, b, w: win?.m ?? null, l: win ? (win === a ? b.m : a.m) : null, tie: !win,
        margin: r2(Math.abs(a.p - b.p)), total: r2(a.p + b.p) });
    }
  }
  games.sort((x, y) => x.season - y.season || x.wk - y.wk);
  games.forEach((g, i) => { g.id = i; });
  const counted = games.filter((g) => g.type !== 'consolation');
  const sideOf = (g, m) => (g.a.m === m ? g.a : g.b), oppOf = (g, m) => (g.a.m === m ? g.b : g.a), has = (g, m) => g.a.m === m || g.b.m === m;
  const inType = (g, type) => (type === 'regular' ? g.type === 'regular' : type === 'playoff' ? g.type === 'playoff' : g.type !== 'consolation');

  // ---- Elo -------------------------------------------------------------------------
  const elo = new Map(), eloHistory = new Map(); let eloSeason = null;
  for (const g of counted) {
    if (eloSeason !== g.season) { for (const [k, v] of elo) elo.set(k, 1500 + (v - 1500) * 0.67); eloSeason = g.season; }
    const ea = elo.get(g.a.m) ?? 1500, eb = elo.get(g.b.m) ?? 1500, prob = 1 / (1 + 10 ** ((eb - ea) / 400));
    g.prob = { [g.a.m]: prob, [g.b.m]: 1 - prob };
    const res = g.tie ? 0.5 : g.w === g.a.m ? 1 : 0, lead = g.tie ? 0 : (g.w === g.a.m ? ea - eb : eb - ea);
    const mov = g.tie ? 1 : Math.log(g.margin + 1) * (2.2 / (lead * 0.001 + 2.2)) / 2.4;
    const d = (g.type === 'playoff' ? 36 : 28) * mov * (res - prob);
    elo.set(g.a.m, ea + d); elo.set(g.b.m, eb - d);
    for (const m of [g.a.m, g.b.m]) { if (!eloHistory.has(m)) eloHistory.set(m, []); eloHistory.get(m).push({ season: g.season, wk: g.wk, v: elo.get(m) }); }
  }

  // ---- Season rows -----------------------------------------------------------------
  const rows = [];
  for (const s of seasons) {
    const list = s.teams.map((t) => {
      const m = owner(s, t.roster, 99), mine = games.filter((g) => g.season === s.season && (g.a.r === t.roster || g.b.r === t.roster));
      const reg = mine.filter((g) => g.type === 'regular'), sc = scores.filter((x) => x.season === s.season && x.r === t.roster && x.type === 'regular');
      const me = (g) => (g.a.r === t.roster ? g.a : g.b), op = (g) => (g.a.r === t.roster ? g.b : g.a), won = (g) => !g.tie && me(g).p >= 0 && g.w === me(g).m;
      let w = reg.filter(won).length, l = reg.filter((g) => !g.tie && !won(g)).length, ties = reg.filter((g) => g.tie).length;
      w += sc.filter((x) => x.med === 1).length; l += sc.filter((x) => x.med === -1).length; ties += sc.filter((x) => x.med === 0).length;
      const po = mine.filter((g) => g.type === 'playoff'), opt = sc.every((x) => x.opt != null) && sc.length ? sum(sc.map((x) => x.opt)) : null, pf = sum(sc.map((x) => x.p));
      const h2hW = reg.filter(won).length + reg.filter((g) => g.tie).length / 2, xw = sum(sc.map((x) => (x.of ? x.beat / x.of : 0)));
      return { season: s.season, roster: t.roster, m, team: t.name, w, l, t: ties, pct: w + l + ties ? (w + ties / 2) / (w + l + ties) : 0, pf: r2(pf), pa: r2(sum(reg.map((g) => op(g).p))), g: sc.length,
        avg: mean(sc.map((x) => x.p)), sd: sd(sc.map((x) => x.p)), cv: sd(sc.map((x) => x.idx)), idx: mean(sc.map((x) => x.idx)), xw, h2hW, luck: h2hW - xw, allPlay: sc.length ? xw / sc.length : 0,
        opt: opt && r2(opt), eff: opt ? pf / opt : null, pw: po.filter(won).length, pl: po.filter((g) => !won(g) && !g.tie).length,
        dom: mean(scores.filter((x) => x.season === s.season && x.r === t.roster && (x.type === 'regular' || x.type === 'playoff')).map((x) => x.idx)),
        opps: reg.map((g) => op(g).r), complete: s.complete, regularComplete: s.regularComplete, official: t.official };
    });
    for (const x of list) { const o = x.opps.map((r) => list.find((y) => y.roster === r)?.allPlay ?? 0.5); x.sos = mean(o); }
    [...list].sort((a, b) => b.pct - a.pct || b.pf - a.pf).forEach((x, i) => { x.rank = i + 1; });
    [...list].sort((a, b) => b.pf - a.pf).forEach((x, i) => { x.pfRank = i + 1; });
    for (const x of list) x.playoffs = s.regularComplete && s.playoffTeams.includes(x.roster);
    const manual = Object.fromEntries(c.finishes.filter((f) => String(f.season) === s.season).map((f) => [f.roster, f.place]));
    if (s.complete || Object.keys(manual).length) {
      const placed = { ...s.placed }; for (const [r, p] of Object.entries(manual)) { for (const k of Object.keys(placed)) if (placed[k] === p) delete placed[k]; placed[r] = p; }
      const taken = new Set(Object.values(placed)); let next = 1;
      const rest = list.filter((x) => !placed[x.roster]).sort((a, b) => (b.playoffs - a.playoffs) || ((s.eliminated[b.roster] ?? 0) - (s.eliminated[a.roster] ?? 0)) || a.rank - b.rank);
      for (const x of list) x.finish = placed[x.roster] ?? null;
      if (taken.has(1)) for (const x of rest) { while (taken.has(next)) next++; x.finish = next; taken.add(next); }
    }
    for (const x of list) { x.champ = x.finish === 1; x.runnerUp = x.finish === 2; }
    s.rows = [...list].sort((a, b) => (a.finish ?? a.rank) - (b.finish ?? b.rank)); rows.push(...list);
    s.champ = list.find((x) => x.champ) ?? null; s.runnerUp = list.find((x) => x.runnerUp) ?? null; s.third = list.find((x) => x.finish === 3 && s.placed[x.roster] === 3) ?? null;
    s.final = games.find((g) => g.season === s.season && g.label === 'Championship') ?? null;
  }
  const done = rows.filter((r) => r.regularComplete);

  // ---- Players: finals MVP, league MVP, pickups --------------------------------------
  const repWeek = (s, pid) => (s.replacement[player(pid).p] ?? 0) / Math.max(1, s.weeks.length);
  for (const s of seasons) {
    if (s.final && s.complete) {
      const cand = [];
      for (const x of [s.final.a, s.final.b]) { const t = {}; for (const w of s.final.wks) { const l = s.lineups[w]?.[x.r]; for (const pid of l?.s ?? []) if (l.x[pid] != null) t[pid] = (t[pid] ?? 0) + l.x[pid]; } for (const [pid, p] of Object.entries(t)) cand.push({ pid, p: r2(p), m: x.m, won: s.final.w === x.m }); }
      cand.sort(by((x) => x.p)); s.finalsMvp = cand[0] ?? null; s.finalsTop = cand.slice(0, 5);
    }
    const use = {};
    for (const w of s.weeks) for (const [r, l] of Object.entries(s.lineups[w])) for (const pid of l.s) if (l.x[pid] != null) { const k = `${r}:${pid}`; (use[k] ??= { pid, r: +r, p: 0, n: 0, wk: {} }); use[k].p += l.x[pid]; use[k].n++; use[k].wk[w] = l.x[pid]; }
    s.usage = Object.values(use).map((u) => ({ ...u, p: r2(u.p), m: owner(s, u.r, 99), above: r2(u.p - u.n * repWeek(s, u.pid)) }));
    // Season honors: total fantasy points over the whole season, started or not, for anyone who was on a
    // roster. Team defenses are left out. An exact tie is shared. Nothing is named until the season ends.
    s.mvps = []; s.allFantasy = [];
    if (s.complete && s.playerData.source !== 'none') {
      const on = new Map();
      for (const w of s.weeks) for (const [r, l] of Object.entries(s.lineups[w])) for (const [pid, p] of Object.entries(l.x)) { const m = owner(s, +r, w), h = on.get(pid) ?? on.set(pid, new Map()).get(pid), o = h.get(m) ?? h.set(m, { m, p: 0, n: 0 }).get(m); o.p += p; o.n++; }
      const all = [...on].map(([pid, h]) => ({ pid, pos: player(pid).p, p: s.playerTotals[pid] ?? 0, ms: [...h.values()].sort((a, b) => b.p - a.p || b.n - a.n).map((o) => o.m) })).filter((x) => x.p > 0 && x.pos !== 'DEF').map((x) => ({ ...x, m: x.ms[0] })).sort((a, b) => b.p - a.p || a.pid.localeCompare(b.pid));
      const best = (l) => l.filter((x) => x.p === l[0].p);
      s.mvps = best(all); s.allFantasy = HONOR_POSITIONS.map((pos) => ({ pos, list: best(all.filter((x) => x.pos === pos)) })).filter((x) => x.list.length);
    }
    s.mvp = s.mvps[0] ?? null;
    s.pickups = [];
    for (const t of s.tx) if (t.type === 'waiver' || t.type === 'free_agent') for (const [pid, r] of Object.entries(t.add)) {
      const out = s.tx.find((o) => o.at > t.at && o.drop[pid] === r), end = out ? out.wk : 99, u = use[`${r}:${pid}`]; if (!u) continue;
      const w = Object.entries(u.wk).filter(([k]) => +k >= t.wk && +k < Math.max(end, t.wk + 1));
      if (w.length) s.pickups.push({ season: s.season, pid, r, m: owner(s, r, t.wk), wk: t.wk, n: w.length, p: r2(sum(w.map((z) => z[1]))), bid: t.bid ?? null, above: r2(sum(w.map((z) => z[1])) - w.length * repWeek(s, pid)) });
    }
    s.pickups.sort(by((x) => x.above));
  }

  // ---- Drafts ------------------------------------------------------------------------
  const drafts = [];
  for (const s of seasons) {
    const d = [...s.drafts].sort((a, b) => b.picks.length - a.picks.length)[0]; if (!d) continue;
    const ownerOf = (p) => (p.r != null ? owner(s, p.r, 1) : p.by ? real(p.by) : null);
    const graded = s.complete && s.playerData.source !== 'none';
    const picks = d.picks.map((p) => { const pos = player(p.pid).p || p.pos, pts = s.playerTotals[p.pid] ?? 0; return { ...p, season: s.season, m: ownerOf(p), pos, pts, vor: Math.max(0, pts - (s.replacement[pos] ?? 0)), name: player(p.pid).n || p.nm }; });
    if (d.type === 'auction') [...picks].sort((a, b) => (b.amt ?? 0) - (a.amt ?? 0)).forEach((p, i) => { p.order = i + 1; }); else picks.forEach((p) => { p.order = p.no; });
    drafts.push({ season: s.season, type: d.type, teams: d.teams, rounds: d.rounds, picks, graded, source: s.playerData.source });
  }
  const pool = drafts.filter((d) => d.graded).flatMap((d) => d.picks.filter((p) => !p.keep).map((p) => ({ o: p.order, v: p.vor })));
  const curve = (o) => { let span = 4, near; do { near = pool.filter((x) => Math.abs(x.o - o) <= span); span += 2; } while (near.length < 8 && span < 60); return mean(near.map((x) => x.v)); };
  const memo = {}; const expected = (o) => (memo[o] ??= curve(o));
  const letter = (z) => (z >= 1.25 ? 'A+' : z >= 0.75 ? 'A' : z >= 0.35 ? 'B+' : z >= 0 ? 'B' : z >= -0.35 ? 'C+' : z >= -0.75 ? 'C' : z >= -1.25 ? 'D' : 'F');
  for (const d of drafts) {
    for (const p of d.picks) { p.exp = d.graded ? r2(expected(p.order)) : null; p.val = d.graded && !p.keep ? r2(p.vor - p.exp) : null; }
    const ms = [...new Set(d.picks.map((p) => p.m).filter(Boolean))];
    d.managers = ms.map((m) => { const mine = d.picks.filter((p) => p.m === m), live = mine.filter((p) => p.val != null);
      return { season: d.season, m, n: mine.length, slot: d.type === 'auction' ? null : mine[0]?.slot, capital: r2(sum(mine.map((p) => p.exp ?? 0))), vor: r2(sum(live.map((p) => p.vor))), val: r2(sum(live.map((p) => p.val))), hits: live.length ? live.filter((p) => p.val > 0).length / live.length : 0,
        best: [...live].sort(by((p) => p.val))[0], worst: [...live].sort(by((p) => p.val, 1))[0] }; });
    if (d.graded) { const v = d.managers.map((x) => x.val), mu = mean(v), dev = sd(v) || 1; for (const x of d.managers) { x.z = (x.val - mu) / dev; x.grade = letter(x.z); } d.managers.sort(by((x) => x.z)); }
  }
  const allDrafts = drafts.filter((d) => d.graded).flatMap((d) => d.managers);

  // ---- Careers -------------------------------------------------------------------------
  function career(id, { season = null, type = 'all' } = {}) {
    const ok = (g) => has(g, id) && inType(g, type) && (!season || g.season === season), gs = games.filter(ok);
    const sc = scores.filter((x) => x.m === id && (type === 'all' ? x.type === 'regular' || x.type === 'playoff' : x.type === type) && (!season || x.season === season));
    const meds = sc.filter((x) => x.med != null);
    const w = gs.filter((g) => g.w === id).length + meds.filter((x) => x.med > 0).length, l = gs.filter((g) => g.l === id).length + meds.filter((x) => x.med < 0).length, t = gs.filter((g) => g.tie).length + meds.filter((x) => x.med === 0).length;
    const rs = rows.filter((r) => r.m === id && (!season || r.season === season)), rd = rs.filter((r) => r.regularComplete), rc = rs.filter((r) => r.complete || r.finish);
    const reg = scores.filter((x) => x.m === id && x.type === 'regular' && (!season || x.season === season)), po = scores.filter((x) => x.m === id && x.type === 'playoff' && (!season || x.season === season));
    const rg = games.filter((g) => g.type === 'regular' && has(g, id) && (!season || g.season === season)), xw = sum(reg.map((x) => (x.of ? x.beat / x.of : 0))), aw = rg.filter((g) => g.w === id).length + rg.filter((g) => g.tie).length / 2;
    const optd = reg.filter((x) => x.opt != null);
    let run = 0, best = 0; const years = seasons.filter((s) => s.regularComplete).map((s) => s.season);
    for (const y of years) { const r = rd.find((x) => x.season === y); if (r?.playoffs) { run++; best = Math.max(best, run); } else run = 0; }
    return { m: id, games: gs.length, w, l, t, pct: w + l + t ? (w + t / 2) / (w + l + t) : 0, pf: r2(sum(sc.map((x) => x.p))), pa: r2(sum(gs.map((g) => oppOf(g, id).p))), n: sc.length, avg: mean(sc.map((x) => x.p)),
      seasons: rs.length, doneSeasons: rd.length, titles: rs.filter((r) => r.champ).length, runnerUps: rs.filter((r) => r.runnerUp).length, finals: rs.filter((r) => r.champ || r.runnerUp).length, thirds: rs.filter((r) => r.finish === 3).length,
      playoffs: rd.filter((r) => r.playoffs).length, playoffRun: best, regTitles: rd.filter((r) => r.rank === 1).length, avgFinish: rc.length ? mean(rc.map((r) => r.finish ?? r.rank)) : null,
      idx: mean(reg.map((x) => x.idx)), poIdx: po.length ? mean(po.map((x) => x.idx)) : null, cv: sd(reg.map((x) => x.idx)), xw, luck: aw - xw, allPlay: reg.length ? xw / reg.length : 0, regW: aw, regN: reg.length,
      eff: optd.length ? sum(optd.map((x) => x.p)) / sum(optd.map((x) => x.opt)) : null, elo: elo.get(id) ?? 1500, sos: mean(rs.filter((r) => r.g).map((r) => r.sos)) };
  }
  const careers = [...managers.keys()].map((id) => career(id)).filter((x) => x.seasons || x.games), careerOf = (id) => careers.find((x) => x.m === id);

  function streaks(id, { season = null, type = 'all' } = {}) {
    const out = []; let cur = null;
    for (const g of games) { if (!has(g, id) || !inType(g, type) || (season && g.season !== season)) continue; const k = g.tie ? 'T' : g.w === id ? 'W' : 'L'; if (cur?.k === k) { cur.n++; cur.end = g; } else { cur = { m: id, k, n: 1, start: g, end: g }; out.push(cur); } }
    return out;
  }

  // ---- Power score (greatest-of-all-time) -------------------------------------------------
  function power(weights = DEFAULT_WEIGHTS) {
    const maxT = Math.max(1, ...careers.map((x) => x.titles)), tot = sum(Object.values(weights)) || 1;
    return careers.filter((x) => x.games).map((x) => {
      const part = { titles: (100 * x.titles) / maxT, win: clamp((x.pct - 0.25) * 200), allPlay: clamp((x.allPlay - 0.25) * 200), playoffs: x.doneSeasons ? (100 * x.playoffs) / x.doneSeasons : 0, scoring: clamp(((x.idx - 85) / 30) * 100) };
      return { m: x.m, part, score: sum(Object.keys(weights).map((k) => part[k] * weights[k])) / tot };
    }).sort(by((x) => x.score));
  }

  // ---- Head to head --------------------------------------------------------------------------
  function rivalry(a, b) {
    const gs = games.filter((g) => has(g, a) && has(g, b)), main = gs.filter((g) => g.type !== 'consolation');
    const rec = (list) => ({ a: list.filter((g) => g.w === a).length, b: list.filter((g) => g.w === b).length, t: list.filter((g) => g.tie).length });
    const top = (id) => main.filter((g) => g.w === id).sort(by((g) => g.margin))[0] ?? null;
    let best = { [a]: 0, [b]: 0 }, cur = { m: null, n: 0 };
    for (const g of main) { if (g.tie) cur = { m: null, n: 0 }; else { cur = cur.m === g.w ? { m: g.w, n: cur.n + 1 } : { m: g.w, n: 1 }; best[g.w] = Math.max(best[g.w], cur.n); } }
    const po = main.filter((g) => g.type === 'playoff'), all = rec(main), n = main.length, avgMargin = mean(main.map((g) => g.margin));
    const balance = all.a + all.b ? 1 - Math.abs(all.a - all.b) / (all.a + all.b) : 0;
    return { a, b, games: main, extra: gs.filter((g) => g.type === 'consolation'), n, all, regular: rec(main.filter((g) => g.type === 'regular')), playoff: rec(po), finals: main.filter((g) => g.label === 'Championship'),
      ptsA: r2(sum(main.map((g) => sideOf(g, a).p))), ptsB: r2(sum(main.map((g) => sideOf(g, b).p))), biggestA: top(a), biggestB: top(b), closest: [...main].sort(by((g) => g.margin, 1))[0] ?? null, avgMargin, current: cur, best, balance,
      heat: n >= 2 ? 100 * (0.4 * balance + 0.3 * (1 - Math.min(avgMargin / 40, 1)) + 0.3 * Math.min(po.length / 3, 1)) : null };
  }
  const ids = careers.map((x) => x.m), pairs = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const r = rivalry(ids[i], ids[j]); if (r.n) pairs.push(r); }
  pairs.sort(by((x) => x.heat ?? -1));

  // ---- Record book ------------------------------------------------------------------------------
  function records({ season = null, manager = null, type = 'all' } = {}) {
    const okM = (m) => !manager || m === manager, gs = games.filter((g) => inType(g, type) && (!season || g.season === season));
    const team = [], one = (g, m) => ({ m, opp: oppOf(g, m).m, season: g.season, wk: g.wk, label: g.label, score: `${sideOf(g, m).p.toFixed(2)} to ${oppOf(g, m).p.toFixed(2)}` });
    const week = gs.flatMap((g) => [g.a, g.b].flatMap((x) => x.wkp.map((p, i) => ({ m: x.m, opp: oppOf(g, x.m).m, season: g.season, wk: g.wks[i], label: g.label, v: p, score: `${p.toFixed(2)} to ${oppOf(g, x.m).wkp[i].toFixed(2)}` })))).filter((x) => okM(x.m));
    // Two-week playoff games are left out of single-game records: 14 days of scoring is not comparable.
    const one1 = gs.filter((g) => g.wks.length === 1), wins = one1.filter((g) => !g.tie && okM(g.w)), losses = one1.filter((g) => !g.tie && okM(g.l));
    const put = (arr, id, title, unit, list, note) => { if (list.length) arr.push({ id, title, unit, note, rows: list.slice(0, 10) }); };
    put(team, 'high', 'Highest single-week score', 'pts', [...week].sort(by((x) => x.v)));
    put(team, 'low', 'Lowest single-week score', 'pts', [...week].sort(by((x) => x.v, 1)));
    put(team, 'blowout', 'Largest margin of victory', 'pts', wins.map((g) => ({ ...one(g, g.w), v: g.margin })).sort(by((x) => x.v)));
    put(team, 'close', 'Closest win', 'pts', wins.map((g) => ({ ...one(g, g.w), v: g.margin })).sort(by((x) => x.v, 1)));
    put(team, 'losing', 'Most points in a loss', 'pts', losses.map((g) => ({ ...one(g, g.l), v: sideOf(g, g.l).p })).sort(by((x) => x.v)));
    put(team, 'shootout', 'Most combined points in a matchup', 'pts', one1.filter((g) => okM(g.a.m) || okM(g.b.m)).map((g) => { const m = manager ?? g.w ?? g.a.m; return { ...one(g, m), v: g.total }; }).sort(by((x) => x.v)));
    const st = ids.filter(okM).flatMap((m) => streaks(m, { season, type })), stRow = (x) => ({ m: x.m, v: x.n, season: x.start.season, wk: x.start.wk, span: x.start === x.end ? '' : `to week ${x.end.wk}, ${x.end.season}` });
    put(team, 'wstreak', 'Longest winning streak', 'games', st.filter((x) => x.k === 'W').sort(by((x) => x.n)).map(stRow));
    put(team, 'lstreak', 'Longest losing streak', 'games', st.filter((x) => x.k === 'L').sort(by((x) => x.n)).map(stRow));
    if (type !== 'playoff') {
      const sr = done.filter((r) => okM(r.m) && (!season || r.season === season)), row = (r, v, extra) => ({ m: r.m, season: r.season, v, score: extra ?? `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}` });
      put(team, 'bestrec', 'Best regular-season record', 'pct', [...sr].sort((a, b) => b.pct - a.pct || b.pf - a.pf).map((r) => row(r, r.pct)));
      put(team, 'worstrec', 'Worst regular-season record', 'pct', [...sr].sort((a, b) => a.pct - b.pct || a.pf - b.pf).map((r) => row(r, r.pct)));
      put(team, 'seasonpf', 'Most points in a regular season', 'pts', [...sr].sort(by((r) => r.pf)).map((r) => row(r, r.pf)));
      put(team, 'seasonavg', 'Highest-scoring season per game', 'pts', [...sr].sort(by((r) => r.avg)).map((r) => row(r, r.avg)), 'Per game, so seasons of different length compare fairly.');
      put(team, 'dominant', 'Most dominant season', 'idx', [...sr].sort(by((r) => r.idx)).map((r) => row(r, r.idx)), 'Scoring index: 100 is the league average each week.');
    }
    if (type !== 'regular') {
      const runs = rows.filter((r) => r.pw + r.pl > 0 && okM(r.m) && (!season || r.season === season)).map((r) => { const x = scores.filter((q) => q.season === r.season && q.r === r.roster && q.type === 'playoff'); return { m: r.m, season: r.season, v: mean(x.map((q) => q.p)), score: `${r.pw}-${r.pl}${r.champ ? ', champion' : ''}` }; });
      put(team, 'prun', 'Best playoff run by average score', 'pts', runs.sort(by((x) => x.v)), 'Championship-bracket games only.');
    }
    const cs = ids.filter(okM).map((m) => career(m, { season, type })).filter((x) => x.games), mgr = [], car = (id, title, unit, f, { dir = -1, ok = () => true, note } = {}) => put(mgr, id, title, unit, cs.filter(ok).sort(by(f, dir)).map((x) => ({ m: x.m, v: f(x), score: unit === 'pct' ? `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}` : undefined })), note);
    car('cw', 'Most wins', 'wins', (x) => x.w); car('cl', 'Most losses', 'losses', (x) => x.l);
    car('cp', 'Best winning percentage', 'pct', (x) => x.pct, { ok: (x) => x.games >= (season || type === 'playoff' ? 1 : MIN_GAMES), note: season || type === 'playoff' ? undefined : `At least ${MIN_GAMES} games.` });
    car('cpf', 'Most points scored', 'pts', (x) => x.pf); car('cavg', 'Highest average weekly score', 'pts', (x) => x.avg);
    if (type !== 'regular') { car('ct', 'Most championships', 'titles', (x) => x.titles, { ok: (x) => x.titles }); car('cf', 'Most championship game appearances', 'finals', (x) => x.finals, { ok: (x) => x.finals }); }
    car('cpo', 'Most playoff appearances', 'trips', (x) => x.playoffs, { ok: (x) => x.playoffs });
    if (!season) car('cpr', 'Most consecutive playoff appearances', 'in a row', (x) => x.playoffRun, { ok: (x) => x.playoffRun });
    return { team, manager: mgr };
  }

  // ---- Awards --------------------------------------------------------------------------------------
  const prevRow = (r) => rows.find((x) => x.m === r.m && +x.season === +r.season - 1 && x.regularComplete);
  function awards(season) {
    const s = seasons.find((x) => x.season === season), out = []; if (!s) return out;
    const add = (key, title, o) => o && out.push({ season, key, title, ...o });
    const rs = s.rows, gs = counted.filter((g) => g.season === season && !g.tie), d = drafts.find((x) => x.season === season), top = (f, dir = -1) => [...rs].sort(by(f, dir))[0], vs = (g, w, l) => `${sideOf(g, w).p.toFixed(2)} to ${sideOf(g, l).p.toFixed(2)}`;
    if (s.finalsMvp) add('finals', 'Finals MVP', { pid: s.finalsMvp.pid, m: s.finalsMvp.m, why: `${s.finalsMvp.p.toFixed(2)} points in the championship game${s.finalsMvp.won ? '' : ', in a losing effort'}` });
    for (const x of s.mvps) add('mvp', 'League MVP', { pid: x.pid, m: x.m, why: `${x.p.toFixed(2)} points, the most of any player this season${s.mvps.length > 1 ? ' (tied)' : ''}` });
    if (s.regularComplete) {
      const b = rs.find((r) => r.rank === 1); add('regular', 'Best regular season', { m: b.m, why: `${b.w}-${b.l}${b.t ? `-${b.t}` : ''} with ${b.pf.toFixed(2)} points` });
      const con = top((r) => r.cv, 1); add('steady', 'Most consistent', { m: con.m, why: `Weekly score varied by only ${con.cv.toFixed(1)}% of the league average` });
      const un = top((r) => r.luck, 1); if (un.luck < 0) add('unlucky', 'Most unlucky', { m: un.m, why: `Won ${fmtHalf(un.h2hW)} games but earned ${un.xw.toFixed(1)} on scoring` });
      const lu = top((r) => r.luck); if (lu.luck > 0) add('lucky', 'Luckiest', { m: lu.m, why: `Won ${fmtHalf(lu.h2hW)} games but earned ${lu.xw.toFixed(1)} on scoring` });
      const cb = rs.map((r) => ({ r, p: prevRow(r) })).filter((x) => x.p).map((x) => ({ ...x, d: x.r.allPlay - x.p.allPlay })).sort(by((x) => x.d))[0];
      if (cb && cb.d > 0) add('comeback', 'Comeback manager', { m: cb.r.m, why: `All-play percentage rose from ${pct(cb.p.allPlay)} to ${pct(cb.r.allPlay)}` });
      const pk = s.pickups[0]; if (pk && pk.above > 0) add('pickup', 'Best waiver pickup', { pid: pk.pid, m: pk.m, why: `Added in week ${pk.wk}${pk.bid ? ` for $${pk.bid}` : ''}, then ${pk.p.toFixed(1)} points in ${pk.n} starts` });
      const up = gs.sort(by((g) => g.prob[g.w], 1))[0]; if (up && up.prob[up.w] < 0.5) add('upset', 'Biggest upset', { m: up.w, m2: up.l, wk: up.wk, why: `Won ${vs(up, up.w, up.l)} with a ${pct(up.prob[up.w])} chance` });
      const rv = pairs.map((p) => ({ p, g: p.games.filter((g) => g.season === season) })).filter((x) => x.g.length >= 2).map((x) => ({ ...x, a: mean(x.g.map((g) => g.margin)) })).sort(by((x) => x.a, 1))[0];
      if (rv) add('rivalry', 'Rivalry of the year', { m: rv.p.a, m2: rv.p.b, why: `${rv.g.length} meetings decided by an average of ${rv.a.toFixed(2)} points` });
    }
    if (s.complete) {
      const ch = gs.filter((g) => g.type === 'playoff' && g.prob[g.l] > 0.5).sort(by((g) => g.prob[g.l]))[0]; if (ch) add('choke', 'Biggest choke', { m: ch.l, m2: ch.w, wk: ch.wk, why: `Lost the ${ch.label.toLowerCase()} as a ${pct(ch.prob[ch.l])} favorite` });
      if (d?.graded) { const a = d.managers[0], z = d.managers.at(-1); const first = +d.season === STARTUP_DRAFT, of = first ? ' startup draft' : ' draft', only = first ? '. Judges the startup draft only' : ''; add('draft', `Best${of}`, { m: a.m, why: `Grade ${a.grade}, ${signed(a.val)} points of value${only}` }); add('baddraft', `Worst${of}`, { m: z.m, why: `Grade ${z.grade}, ${signed(z.val)} points of value${only}` }); }
    }
    for (const a of c.awards.filter((x) => String(x.season) === season)) { const same = (t) => t.toLowerCase().replace('startup draft', 'draft'), i = out.findIndex((x) => same(x.title) === same(a.title)); const row = { season, key: 'manual', title: a.title, m: real(a.manager), why: a.note || 'Awarded by the commissioner', manual: true }; if (i >= 0) out[i] = row; else out.push(row); }
    return out;
  }

  // ---- Legacy points ----------------------------------------------------------------------------------
  const LEGACY = { champion: 10, runnerUp: 5, third: 2, regular: 3, playoffs: 1 };
  const legacy = careers.map((x) => ({ m: x.m, pts: x.titles * LEGACY.champion + x.runnerUps * LEGACY.runnerUp + x.thirds * LEGACY.third + x.regTitles * LEGACY.regular + x.playoffs * LEGACY.playoffs, c: x })).sort((a, b) => b.pts - a.pts || b.c.pct - a.c.pct);
  const champions = seasons.filter((s) => s.champ).map((s) => ({ s, row: s.champ, path: games.filter((g) => g.season === s.season && g.type === 'playoff' && has(g, s.champ.m)) }));
  const legends = [...rows.filter((r) => r.complete)].sort(by((r) => r.dom)).slice(0, 10);

  Object.assign(L, { seasons, managers, games, counted, scores, rows, done, careers, career, careerOf, streaks, elo, eloHistory, power, rivalry, pairs, records, awards, drafts, allDrafts, expected, legacy, LEGACY, champions, legends, sideOf, oppOf, has, ids,
    name: db.name, manager: (id) => managers.get(id) ?? { id, name: 'Unknown', slot: 99, teams: [], co: new Set() } });
  return L;
}

export const pct = (x) => `${(100 * x).toFixed(1)}%`;
export const signed = (x, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(d)}`;
export const fmtHalf = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
