// Every name and number in a story is a "fact": an address saying where it comes from,
// plus the words shown. Before publishing, each address is looked up again here, straight
// from Sleeper's reply or the imported database, by code the story writer never uses.
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const pts = (n) => r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const one = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const words = (n) => WORDS[n] ?? String(n);
export const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
export const record = (w, l, t) => `${w}-${l}${t ? `-${t}` : ''}`;
export const phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989422804 * Math.exp((-z * z) / 2), p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; };
// Projection model. Each team's average is pulled toward the league average by four weeks,
// then two normal curves with the league's usual spread are compared.
export const MODEL = { pull: 4 };

// db: the decrypted league file. live: readSleeper's result. L: the site's own statistics,
// used only for figures the site itself defines. order/picks: the shared draft calculation.
export function truth({ db, live, L, order, picks }) {
  const S = (y) => db.seasons.find((s) => s.season === y), fix = L.corrections, real = (id) => { let k = 0; while (fix.merge[id] && k++ < 20) id = fix.merge[id]; return id; };
  const boss = (y, r, wk = 99) => { const o = fix.ownership.find((x) => String(x.season) === y && x.roster === r && wk >= (x.from ?? 1) && wk <= (x.to ?? 99)); return real(o ? o.manager : S(y)?.teams.find((t) => t.roster === r)?.manager ?? live?.leagues.find((l) => l.league.season === y)?.rosters.find((x) => x.roster_id === r)?.owner_id); };
  const person = (id) => fix.names[id] || db.managers.find((m) => m.id === id)?.name || live?.current.users.find((u) => u.user_id === id)?.display_name;
  const score = (y, w, r) => fix.scores.find((x) => String(x.season) === y && x.week === w && x.roster === r)?.points ?? S(y)?.lineups[w]?.[r]?.p;
  const regular = (y) => S(y).games.filter((g) => g.type === 'regular');
  const res = (y, g) => { const a = g.wk.reduce((z, w) => z + score(y, w, g.a.r), 0), b = g.wk.reduce((z, w) => z + score(y, w, g.b.r), 0); return g.win === g.a.r ? 1 : g.win === g.b.r ? -1 : Math.sign(r2(a) - r2(b)); };
  const tally = (y, r, upTo = 99) => { let w = 0, l = 0, t = 0; for (const g of regular(y)) { if (g.wk[0] > upTo || ![g.a.r, g.b.r].includes(r)) continue; const x = res(y, g) * (g.a.r === r ? 1 : -1); if (x > 0) w++; else if (x < 0) l++; else t++; }
    if (S(y).settings.median) for (const wk of S(y).weeks.filter((k) => k < S(y).settings.playoffStart && k <= upTo)) { const v = Object.keys(S(y).lineups[wk]).map((q) => score(y, wk, +q)).sort((a, b) => a - b), n = v.length, m = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, me = score(y, wk, r); if (me > m) w++; else if (me < m) l++; else t++; } return [w, l, t]; };
  const weeksOf = (y, r) => S(y).weeks.filter((w) => w < S(y).settings.playoffStart && S(y).lineups[w][r]).map((w) => score(y, w, r)), avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const total = (y, r, upTo = 99) => S(y).weeks.filter((w) => w < S(y).settings.playoffStart && w <= upTo).reduce((a, w) => a + (score(y, w, r) ?? 0), 0);
  const known = (y, w) => S(y).weeks.includes(+w);
  const T = (id) => { for (const l of live?.leagues ?? []) { const t = l.tx.find((x) => x.transaction_id === id); if (t) return { t, y: l.league.season }; } return {}; };
  const curY = live?.current.league.season, h2h = (a, b) => { let x = 0, y = 0, t = 0; for (const s of db.seasons) for (const g of s.games) { if (g.type === 'consolation') continue; const p = boss(s.season, g.a.r, g.wk[0]), q = boss(s.season, g.b.r, g.wk[0]); if (!((p === a && q === b) || (p === b && q === a))) continue; const k = res(s.season, g) * (p === a ? 1 : -1); if (k > 0) x++; else if (k < 0) y++; else t++; } return [x, y, t]; };
  const model = (y, r) => { const all = S(y).teams.map((t) => t.roster), league = avg(all.flatMap((q) => weeksOf(y, q))), mine = weeksOf(y, r); return (mine.reduce((a, b) => a + b, 0) + MODEL.pull * league) / (mine.length + MODEL.pull); };
  const spread = (y) => { const d = S(y).teams.flatMap((t) => { const w = weeksOf(y, t.roster), m = avg(w); return w.map((v) => (v - m) ** 2); }); return Math.sqrt(d.reduce((a, b) => a + b, 0) / (d.length - S(y).teams.length)); };
  const listOf = (y) => S(y).weeks.flatMap((w) => Object.entries(S(y).lineups[w]).map(([r]) => ({ w, r: +r, p: score(y, w, +r) })));
  const R = {
    year: (y) => (db.seasons.some((s) => Math.abs(+s.season - +y) <= 4) ? y : undefined), week: (y, w) => (S(y)?.weeks.includes(+w) || (live?.matchups.length && live.current.league.season === y && Number(live.state.week) === +w) ? w : undefined),
    m: (id) => person(id), who: (y, r, w) => person(boss(y, +r, w ? +w : 99)), team: (y, r) => S(y)?.teams.find((t) => t.roster === +r)?.name,
    player: (p) => { const x = live?.players[p]; return x ? (x.position === 'DEF' ? `${x.first_name} ${x.last_name}` : x.full_name || `${x.first_name} ${x.last_name}`) : db.players[p]?.n; }, pos: (p) => live?.players[p]?.position ?? db.players[p]?.p,
    status: (p) => live?.players[p]?.injury_status ?? 'Active',
    got: (id, p) => { const { t, y } = T(id); return t?.status === 'complete' ? person(boss(y, t.adds?.[p])) : undefined; }, lost: (id, p) => { const { t, y } = T(id); return t?.status === 'complete' ? person(boss(y, t.drops?.[p])) : undefined; },
    kind: (id) => ({ waiver: 'Waiver claim', free_agent: 'Free agent', commissioner: 'Commissioner move', trade: 'Trade' })[T(id).t?.type], bid: (id) => { const b = T(id).t?.settings?.waiver_bid; return b == null ? undefined : `$${b}`; },
    faab: (id, a, b) => { const x = (T(id).t?.waiver_budget ?? []).find((q) => q.sender === +a && q.receiver === +b); return x ? `$${x.amount}` : undefined; },
    pick: (id, y, rd, o) => { const x = (T(id).t?.draft_picks ?? []).find((q) => String(q.season) === y && q.round === +rd && q.roster_id === +o); return x ? `${y} ${['', 'first', 'second', 'third'][x.round]}-round pick` : undefined; },
    pickto: (id, y, rd, o) => { const { t, y: s } = T(id), x = (t?.draft_picks ?? []).find((q) => String(q.season) === y && q.round === +rd && q.roster_id === +o); return x ? person(boss(s, x.owner_id)) : undefined; },
    ppts: (y, p) => { const v = S(y)?.playerTotals[p]; return v == null ? undefined : pts(v); },
    rec: (y, r, w) => (known(y, w) ? record(...tally(y, +r, +w)) : undefined), pf: (y, r, w) => (known(y, w) ? pts(total(y, +r, +w)) : undefined), avg: (y, r) => one(avg(weeksOf(y, +r))),
    pts: (y, w, r) => pts(score(y, +w, +r)), side: (y, w, r) => { const g = S(y).games.find((q) => q.wk[0] === +w && [q.a.r, q.b.r].includes(+r)); return pts(g.wk.reduce((z, k) => z + score(y, k, +r), 0)); },
    margin: (y, w, a) => { const g = S(y).games.find((q) => q.wk[0] === +w && [q.a.r, q.b.r].includes(+a)), f = (r) => g.wk.reduce((z, k) => z + score(y, k, r), 0); return pts(Math.abs(f(g.a.r) - f(g.b.r))); },
    result: (y, w, r) => { const g = S(y).games.find((q) => q.wk[0] === +w && [q.a.r, q.b.r].includes(+r)), k = res(y, g) * (g.a.r === +r ? 1 : -1); return k > 0 ? 'beat' : k < 0 ? 'lost to' : 'tied'; },
    high: (y) => pts(Math.max(...listOf(y).map((x) => x.p))), low: (y) => pts(Math.min(...listOf(y).map((x) => x.p))),
    mbest: (y, r) => pts(Math.max(...weeksOf(y, +r))), mworst: (y, r) => pts(Math.min(...weeksOf(y, +r))), bestwk: (y, r) => String(S(y).weeks.filter((w) => w < S(y).settings.playoffStart).sort((a, b) => score(y, b, +r) - score(y, a, +r) || a - b)[0]), worstwk: (y, r) => String(S(y).weeks.filter((w) => w < S(y).settings.playoffStart).sort((a, b) => score(y, a, +r) - score(y, b, +r) || a - b)[0]),
    h2h: (a, b) => record(...h2h(a, b)), games: (a, b) => words(h2h(a, b).reduce((x, y) => x + y, 0)),
    place: (y, r, w) => { if (!known(y, w)) return undefined; const t = S(y).teams.map((q) => { const [a, b, d] = tally(y, q.roster, +w); return { r: q.roster, s: (a + d / 2) / (a + b + d), p: r2(total(y, q.roster, +w)) }; }).sort((a, b) => b.s - a.s || b.p - a.p); return nth(1 + t.findIndex((x) => x.r === +r)); },
    champ: (y) => { const g = S(y).brackets.winners.find((x) => x.p === 1); return person(boss(y, g?.w)); }, second: (y) => { const g = S(y).brackets.winners.find((x) => x.p === 1); return person(boss(y, g?.l)); },
    mvp: (y, k) => { const g = S(y).games.find((x) => x.label === 'Championship'), t = {}; for (const w of g.wk) for (const r of [g.a.r, g.b.r]) for (const p of S(y).lineups[w][r].s) t[p] = (t[p] ?? 0) + (S(y).lineups[w][r].x[p] ?? 0); const [p, v] = Object.entries(t).sort((a, b) => b[1] - a[1])[0]; return k === 'pts' ? pts(v) : R.player(p); },
    exp: (y, r) => String(Math.round(model(y, +r))), win: (y, a, b) => `${Math.round(100 * phi((model(y, +a) - model(y, +b)) / (spread(y) * Math.SQRT2)))}%`,
    slot: (rd, sl) => { const x = order?.slots[+sl - 1]; if (!x || x.r == null) return undefined; return person(boss(order.season, picks.get(`${order.for}-${rd}-${x.r}`)?.owner ?? x.r)); }, orig: (sl) => person(boss(order.season, order?.slots[+sl - 1]?.r)), no: (rd, sl) => String((+rd - 1) * 8 + +sl),
    npicks: (r, y) => words([...picks.values()].filter((p) => p.owner === +r && (!y || p.season === y)).length), nround: (r, rd) => words([...picks.values()].filter((p) => p.owner === +r && p.round === +rd).length), extra: (r) => words([...picks.values()].filter((p) => p.owner === +r && p.orig !== +r).length),
    legacy: (m) => String(Math.round(L.legacyScores.find((x) => x.m === m)?.score)), eff: (y, r) => { const q = L.rows.find((x) => x.season === y && x.roster === +r); return q?.eff == null ? undefined : `${one(100 * q.eff)}%`; }, luck: (y, m) => { const q = L.luck({ season: y }).find((x) => x.m === m); return `${one(Math.abs(q.extra))}`; },
  };
  return (path) => { const [k, ...a] = path.split('/'); try { const v = R[k]?.(...a.map(decodeURIComponent)); return v == null || v === '' ? undefined : String(v); } catch { return undefined; } };
}
