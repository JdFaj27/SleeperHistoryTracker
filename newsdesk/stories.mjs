// Story templates. The sentences are fixed text written here; every name and number is a
// fact with an address (see facts.mjs). No AI and no outside news is involved.
import { MODEL, nth, one, phi, pts, record, words } from './facts.mjs';
import { print } from './archive.mjs';
import { finishedWeeks } from '../importer/sleeper.mjs';

const f = (p, s) => ({ p, s: String(s) });
export const t = (str, ...v) => str.flatMap((s, i) => [...(s ? [s] : []), ...(i < v.length ? [v[i]].flat(2) : [])]);
export const textOf = (parts) => parts.map((x) => (typeof x === 'string' ? x : x.s)).join('');
const join = (l) => l.flatMap((x, i) => [...(i ? [i === l.length - 1 ? ' and ' : ', '] : []), ...[x].flat()]);
const say = (kind, x) => ({ kind, x }), sure = (x) => say('confirmed', x), guess = (x) => say('projection', x), view = (x) => say('opinion', x);
const grid = (kind, head, rows) => ({ kind, head, rows });
const OUT = new Set(['Out', 'Doubtful', 'IR', 'PUP', 'Sus', 'DNR', 'COV', 'NA']);
const topic = { trade: 'Trades', moves: 'Roster moves', preview: 'Previews', recap: 'Recaps', season: 'Season', draft: 'Draft', history: 'History' };
export const TOPICS = topic;

// The newest imported week of a season, and whether a finished week is still missing from
// the saved league data. Statistics are only used when nothing is missing.
export function coverage(db, live, y) {
  const s = db.seasons.find((q) => q.season === y), lg = live.leagues.find((l) => l.league.season === y)?.league, week = s?.weeks.length ? Math.max(...s.weeks) : 0, due = lg ? finishedWeeks(lg, live.state) : week;
  return { week, regular: s ? Math.min(week, s.settings.playoffStart - 1) : 0, behind: week < due };
}

export function writer(ctx) {
  const { db, live, L, order, picks, date, used = [] } = ctx, last = db.seasons.at(-1), cur = live.current, cy = cur.league.season, en = encodeURIComponent;
  const built = L.seasons.find((s) => s.season === last.season), rowOf = (y, r) => L.rows.find((x) => x.season === y && x.roster === r);
  const bossOf = (y, r) => rowOf(y, r)?.m ?? L.seasons.find((s) => s.season === y)?.teams.find((q) => q.roster === r)?.manager ?? live.leagues.find((l) => l.league.season === y)?.rosters.find((x) => x.roster_id === r)?.owner_id;
  const nameOf = (id) => { const m = L.manager(id); return m && m.name !== 'Unknown' ? m.name : cur.users.find((u) => u.user_id === id)?.display_name ?? ''; };
  const M = (id) => f(`m/${en(id)}`, nameOf(id)), Who = (y, r) => M(bossOf(y, r));
  const P = (pid) => { const x = live.players[pid]; return f(`player/${en(pid)}`, x ? (x.position === 'DEF' ? `${x.first_name} ${x.last_name}` : x.full_name ?? `${x.first_name} ${x.last_name}`) : L.player(pid).n); };
  const Y = (y) => f(`year/${y}`, y), WK = (y, w) => f(`week/${y}/${w}`, w), at = coverage(db, live, last.season), atIn = (y) => (y === last.season ? at : coverage(db, live, y)), old = (y) => y !== last.season, usable = (y) => y === last.season && at.week > 0 && !at.behind;
  // Regular-season table as it stood after any week, so a late recap never shows later results.
  const tableAt = (y, w) => { const s = L.seasons.find((q) => q.season === y), upTo = Math.min(w, s.settings.playoffStart - 1); return s.teams.map(({ roster: r }) => { const gs = L.games.filter((g) => g.season === y && g.type === 'regular' && g.wk <= upTo && [g.a.r, g.b.r].includes(r)), me = (g) => (g.a.r === r ? g.a.m : g.b.m), sc = L.scores.filter((q) => q.season === y && q.r === r && q.wk <= upTo && q.type === 'regular'), med = (k) => sc.filter((q) => q.med === k).length;
    const n = { r, m: bossOf(y, r), w: gs.filter((g) => !g.tie && g.w === me(g)).length + med(1), l: gs.filter((g) => !g.tie && g.w !== me(g)).length + med(-1), t: gs.filter((g) => g.tie).length + med(0), pf: Math.round(100 * sc.reduce((a, q) => a + q.p, 0)) / 100 }; n.pct = (n.w + n.t / 2) / (n.w + n.l + n.t); return n; }).sort((a, b) => b.pct - a.pct || b.pf - a.pf).map((x, i) => ({ ...x, rank: i + 1 })); };
  const Rec = (y, r, w) => { const x = tableAt(y, w).find((q) => q.r === r); return f(`rec/${y}/${r}/${w}`, record(x.w, x.l, x.t)); };
  const seasonNote = (finished) => (finished >= 3 ? '' : finished === 2 ? 'Small sample: this league has only two finished seasons.' : finished === 1 ? 'Small sample: this league has only one finished season.' : 'Small sample: this league has not finished a season yet.');
  const note = seasonNote(L.record.finished);
  // Alternates headline styles, skipping ones used recently.
  const vary = (name, list, seed) => { const start = parseInt(print([seed, date]).slice(0, 6), 16) % list.length; for (let i = 0; i < list.length; i++) { const k = (start + i) % list.length; if (!used.includes(`${name}${k}`) || i === list.length - 1) return { x: list[k], tpl: `${name}${k}` }; } };
  const asOf = (y, w) => ({ season: y, week: w });
  const article = (o) => ({ note: '', managers: [], players: [], ...o, managers: [...new Set(o.managers ?? [])].filter(Boolean).map((id) => ({ id, name: nameOf(id) })) });
  const db1 = 'League database, checked against Sleeper’s official standings at the last import', sl = FROM_SLEEPER, site = 'This site’s own statistics, explained on their pages';

  // ---- Trades -----------------------------------------------------------------------
  function trade(tx, y) {
    const id = tx.transaction_id, rs = [...new Set(tx.roster_ids)], got = (r) => Object.entries(tx.adds ?? {}).filter(([, to]) => to === r).map(([p]) => p), pk = (r) => (tx.draft_picks ?? []).filter((p) => p.owner_id === r), cash = (r) => (tx.waiver_budget ?? []).filter((b) => b.receiver === r);
    const Pick = (p) => f(`pick/${id}/${p.season}/${p.round}/${p.roster_id}`, `${p.season} ${['', 'first', 'second', 'third'][p.round]}-round pick`), Man = (r) => Who(y, r);
    const things = (r) => [...got(r).map((p) => P(p)), ...pk(r).map((p) => (p.roster_id === p.previous_owner_id ? ['a ', Pick(p)] : ['a ', Pick(p), ' that started with ', Man(p.roster_id)])), ...cash(r).map((b) => [f(`faab/${id}/${b.sender}/${b.receiver}`, `$${b.amount}`), ' in waiver budget'])];
    const live1 = built?.season === y && !built.complete, season = live1 && usable(y), star = Object.keys(tx.adds ?? {}).sort((a, b) => (last.playerTotals[b] ?? 0) - (last.playerTotals[a] ?? 0))[0], [a, b, c] = rs;
    const from = star ? tx.drops?.[star] : null, to = star ? tx.adds[star] : null;
    const h = rs.length > 2 ? vary('trade3', [t`${Man(a)}, ${Man(b)} and ${Man(c)} complete a three-way trade`, t`Three teams, one deal: ${Man(a)}, ${Man(b)} and ${Man(c)}`], id)
      : star ? vary('trade', [t`${Man(to)} trades for ${P(star)}`, t`${P(star)} is on the move to ${Man(to)}`, t`${Man(from)} and ${Man(to)} make a deal`, t`${Man(from)} deals ${P(star)} to ${Man(to)}`], id) : vary('tradep', [t`${Man(a)} and ${Man(b)} swap draft capital`, t`Picks change hands between ${Man(a)} and ${Man(b)}`], id);
    const body = rs.map((r) => sure(t`${Man(r)} receives ${things(r).length ? join(things(r)) : 'nothing in return'}.`));
    if (season) { const known = Object.keys(tx.adds ?? {}).filter((p) => last.playerTotals[p] > 0).slice(0, 4); if (known.length) body.push(sure([...known.flatMap((p, i) => [...(i ? [i === known.length - 1 ? ' and ' : ', '] : []), P(p), ' has ', f(`ppts/${y}/${en(p)}`, pts(last.playerTotals[p]))]), ' points this season in league scoring, through Week ', WK(y, at.week), '.'])); }
    if (season && rs.every((r) => rowOf(y, r)?.g)) body.push(sure(t`${join(rs.map((r) => [Man(r), ' is ', Rec(y, r, at.regular)]))} in the regular season, through Week ${WK(y, at.regular)}.`));
    if (rs.length === 2 && !at.behind && at.week) { const x = L.rivalry(bossOf(y, a), bossOf(y, b)); if (x?.n) body.push(sure(t`Head to head, ${Man(a)} is ${f(`h2h/${en(bossOf(y, a))}/${en(bossOf(y, b))}`, record(x.all.a, x.all.b, x.all.t))} against ${Man(b)}, through Week ${WK(last.season, at.week)} of ${Y(last.season)}.`)); }
    const now = rs.filter((r) => got(r).length && !pk(r).length), later = rs.filter((r) => pk(r).length && !got(r).length);
    if (rs.length === 2 && now.length === 1 && later.length === 1) body.push(view(t`Newsroom view: ${Man(now[0])} adds players who can help right away, while ${Man(later[0])} adds draft capital. Neither manager’s reasons are known.`));
    else if (rs.length === 2 && rs.every((r) => got(r).length)) { const ps = (r) => [...new Set(got(r).map((p) => live.players[p]?.position ?? L.player(p).p))].filter(Boolean); if (ps(a).length === 1 && ps(b).length === 1 && ps(a)[0] !== ps(b)[0]) body.push(view(t`Newsroom view: this swaps one position for another. ${Man(a)} adds at ${f(`pos/${en(got(a)[0])}`, ps(a)[0])}, and ${Man(b)} adds at ${f(`pos/${en(got(b)[0])}`, ps(b)[0])}. Neither manager’s reasons are known.`)); }
    return article({ key: `tx:${id}`, cls: 'news', rank: 90, season: y, topic: 'trade', label: 'Confirmed', headline: h.x, tpl: h.tpl, body, covers: [`tx:${id}`], managers: rs.map((r) => bossOf(y, r)), players: Object.keys(tx.adds ?? {}), needsPicks: !!tx.draft_picks?.length, ...(at.behind || !at.week ? {} : { asOf: asOf(last.season, at.week) }), note: live1 && at.behind ? 'Standings and season points are left out because the latest finished week has not been imported yet.' : '', sources: [sl, ...(at.behind || !at.week ? [] : [db1])] });
  }

  // ---- Pickups and drops ------------------------------------------------------------
  function moves(list) {
    const bid = (x) => x.tx.settings?.waiver_bid ?? -1, sorted = [...list].sort((a, b) => bid(b) - bid(a) || a.tx.status_updated - b.tx.status_updated);
    const lead = sorted.find((x) => Object.keys(x.tx.adds ?? {}).length) ?? sorted[0], adds = Object.keys(lead.tx.adds ?? {}), drops = Object.keys(lead.tx.drops ?? {}), r = lead.tx.adds?.[adds[0]] ?? lead.tx.drops?.[drops[0]], Man = Who(lead.y, r);
    const h = lead.tx.type === 'commissioner' ? { x: t`Commissioner move updates ${Man}’s roster`, tpl: 'movesc' } : adds.length ? vary('moves', [t`${Man} adds ${P(adds[0])}`, t`${P(adds[0])} joins ${Man}`, t`On the wire: ${Man} picks up ${P(adds[0])}`], lead.tx.transaction_id) : { x: t`${Man} drops ${P(drops[0])}`, tpl: 'movesd' };
    const KIND = { waiver: 'Waiver claim', free_agent: 'Free agent', commissioner: 'Commissioner move' }, rows = sorted.flatMap(({ tx, y }) => [...new Set([...Object.values(tx.adds ?? {}), ...Object.values(tx.drops ?? {})])].map((q) => { const A = Object.entries(tx.adds ?? {}).filter((e) => e[1] === q), D = Object.entries(tx.drops ?? {}).filter((e) => e[1] === q); return [[Who(y, q)], A.length ? join(A.map((e) => P(e[0]))) : ['None'], D.length ? join(D.map((e) => P(e[0]))) : ['None'], [f(`kind/${tx.transaction_id}`, KIND[tx.type])], tx.settings?.waiver_bid != null ? [f(`bid/${tx.transaction_id}`, `$${tx.settings.waiver_bid}`)] : ['None']]; }));
    const body = [sure(lead.tx.settings?.waiver_bid > 0 ? t`${Man} spent ${f(`bid/${lead.tx.transaction_id}`, `$${lead.tx.settings.waiver_bid}`)}${sorted.filter((x) => bid(x) > 0).length > 1 ? t` of waiver budget, the largest bid in this edition.` : t` of waiver budget on the move.`}` : t`Every roster move completed since the last edition is listed below.`), grid('confirmed', ['Manager', 'Added', 'Dropped', 'How', 'Bid'], rows)];
    return article({ key: `moves:${lead.tx.transaction_id}`, cls: 'news', rank: 50, season: lead.y, topic: 'moves', label: 'Confirmed', headline: h.x, tpl: h.tpl, body, covers: list.map((x) => `tx:${x.tx.transaction_id}`), managers: list.flatMap((x) => [...Object.values(x.tx.adds ?? {}), ...Object.values(x.tx.drops ?? {})].map((q) => bossOf(x.y, q))), players: list.flatMap((x) => [...Object.keys(x.tx.adds ?? {}), ...Object.keys(x.tx.drops ?? {})]), sources: [sl] });
  }

  // ---- Weekly recap -----------------------------------------------------------------
  const table = (y, w) => grid('confirmed', ['Place', 'Manager', 'Record', 'Points for'], tableAt(y, w).map((x) => [[f(`place/${y}/${x.r}/${w}`, nth(x.rank))], [M(x.m)], [f(`rec/${y}/${x.r}/${w}`, record(x.w, x.l, x.t))], [f(`pf/${y}/${x.r}/${w}`, pts(x.pf))]]));
  function recap(y, w) {
    const gs = L.games.filter((g) => g.season === y && g.wks.at(-1) === w && g.type !== 'consolation'); if (!gs.length) return null;
    const semi = gs.every((g) => g.label === 'Semifinal'), side = (g, x) => f(`side/${y}/${g.wk}/${x.r}`, pts(x.p)), win = (g) => (g.w === g.a.m ? g.a : g.b), lose = (g) => (g.w === g.a.m ? g.b : g.a), dec = gs.filter((g) => !g.tie);
    const best = gs.flatMap((g) => [g.a, g.b].map((x) => ({ g, x }))).sort((a, b) => b.x.p - a.x.p)[0], close = [...dec].sort((a, b) => a.margin - b.margin)[0], Mar = (g) => f(`margin/${y}/${g.wk}/${g.a.r}`, pts(g.margin));
    const h = semi && dec.length === 2 ? vary('semi', [t`${M(win(gs[0]).m)} and ${M(win(gs[1]).m)} reach the final`, t`The final is set: ${M(win(gs[0]).m)} against ${M(win(gs[1]).m)}`], y)
      : close && close.margin < 5 ? vary('close', [t`${M(win(close).m)} edges ${M(lose(close).m)} by ${Mar(close)}`, t`${M(win(close).m)} survives ${M(lose(close).m)} in Week ${WK(y, w)}`], w) : vary('recap', [t`${M(best.x.m)} leads Week ${WK(y, w)} with ${side(best.g, best.x)} points`, t`Week ${WK(y, w)} belongs to ${M(best.x.m)}`, t`${M(best.x.m)} posts the top score of Week ${WK(y, w)}`], w);
    const body = [sure(t`${M(best.x.m)} had the highest score of Week ${WK(y, w)}, with ${side(best.g, best.x)} points.`), ...(close && gs.length > 1 ? [sure(t`The closest game was decided by ${Mar(close)}: ${M(win(close).m)} over ${M(lose(close).m)}.`)] : []),
      grid('confirmed', ['Result', 'Score', 'Score', 'Margin'], gs.map((g) => { const [p, q] = g.tie ? [g.a, g.b] : [win(g), lose(g)]; return [[M(p.m), ' ', f(`result/${y}/${g.wk}/${p.r}`, g.tie ? 'tied' : 'beat'), ' ', M(q.m)], [side(g, p)], [side(g, q)], [Mar(g)]]; }))];
    if (!semi && gs[0].type === 'regular') body.push(sure(t`Regular-season standings, through Week ${WK(y, w)}:`), table(y, w));
    return article({ key: `recap:${y}:${w}`, cls: 'news', rank: (old(y) ? 46 : 80) - (atIn(y).week - w) / 10, asOf: asOf(y, w), note: old(y) ? 'This recap ran late. It describes an earlier season, with the standings as they were that week.' : w < at.week ? 'This recap ran late. It shows the standings as they were that week.' : '', season: y, topic: 'recap', label: 'Confirmed', headline: h.x, tpl: h.tpl, body, covers: [`recap:${y}:${w}`], managers: gs.flatMap((g) => [g.a.m, g.b.m]), needsDb: y, sources: [db1] });
  }

  // ---- Preview ----------------------------------------------------------------------
  function preview() {
    const y = cy, w = Number(live.state.week), s = L.seasons.find((q) => q.season === y); if (!s || !live.matchups.length || !s.weeks.length || s.weeks.includes(w)) return null;
    // Wednesday belongs to the recap. A preview also waits until last week’s scores are saved.
    if (ctx.weekday === 'Wed' || ctx.weekday === 'Tue' || !s.weeks.includes(w - 1) || !usable(y)) return null;
    const by = new Map(); for (const m of live.matchups) if (m.matchup_id != null) by.set(m.matchup_id, [...(by.get(m.matchup_id) ?? []), m.roster_id]);
    const W = s.brackets.winners, start = s.settings.playoffStart, inMain = (p) => W.find((g) => (g.p == null || g.p === 1) && [g.t1, g.t2].includes(p[0]) && [g.t1, g.t2].includes(p[1]) && g.w == null);
    let pairs = [...by.values()].filter((p) => p.length === 2); const post = w >= start, all = pairs.length; if (post) pairs = pairs.filter((p) => inMain(p)); if (!pairs.length) return null;
    const weeks = (r) => L.scores.filter((x) => x.season === y && x.r === r && x.wk < start).map((x) => x.p), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length, everyone = s.teams.map((q) => weeks(q.roster)), lg = mean(everyone.flat()), n = Math.min(...everyone.map((l) => l.length));
    const exp = (r) => { const l = weeks(r); return (l.reduce((a, b) => a + b, 0) + MODEL.pull * lg) / (l.length + MODEL.pull); }, sd = Math.sqrt(everyone.reduce((z, l) => z + l.reduce((q, v) => q + (v - mean(l)) ** 2, 0), 0) / (everyone.flat().length - everyone.length));
    const rank = (r) => rowOf(y, r).rank, games = pairs.map((p) => [...p].sort((a, b) => rank(a) - rank(b))).sort((a, b) => rank(a[0]) + rank(a[1]) - rank(b[0]) - rank(b[1])), final = post && games.some((p) => inMain(p)?.p === 1), top = games[0];
    const h = final ? vary('final', [t`Championship preview: ${Who(y, top[0])} against ${Who(y, top[1])}`, t`${Who(y, top[0])} and ${Who(y, top[1])} play for the title`], y) : post ? vary('semip', [t`Four teams left: the semifinal preview`, t`Semifinal preview: who reaches the final?`], y) : vary('prev', [t`Week ${WK(y, w)} preview: ${Who(y, top[0])} against ${Who(y, top[1])} leads the slate`, t`What to watch in Week ${WK(y, w)}`, t`${Who(y, top[0])} meets ${Who(y, top[1])} in Week ${WK(y, w)}`], w);
    const body = [sure(t`Records and averages are for the regular season, through Week ${WK(y, at.regular)}. Head-to-head records include every game that counts, through Week ${WK(y, at.week)}.`)]; for (const [a, b] of games) {
      const A = Who(y, a), B = Who(y, b), x = L.rivalry(bossOf(y, a), bossOf(y, b)), Av = (r) => f(`avg/${y}/${r}`, one(mean(weeks(r))));
      body.push(sure(t`${A} (${Rec(y, a, at.regular)}) faces ${B} (${Rec(y, b, at.regular)}). ${A} averages ${Av(a)} points a week in the regular season, and ${B} averages ${Av(b)}.${x?.n ? t` Head to head, ${A} is ${f(`h2h/${en(bossOf(y, a))}/${en(bossOf(y, b))}`, record(x.all.a, x.all.b, x.all.t))} against ${B}.` : ' This is their first meeting that counts.'}`));
      if (n >= 4) { const pr = phi((exp(a) - exp(b)) / (sd * Math.SQRT2)), fav = pr >= 0.5 ? [a, b] : [b, a], p2 = Math.max(pr, 1 - pr); body.push(guess(t`Projection: ${Who(y, fav[0])} ${f(`exp/${y}/${fav[0]}`, Math.round(exp(fav[0])))}, ${Who(y, fav[1])} ${f(`exp/${y}/${fav[1]}`, Math.round(exp(fav[1])))}. ${Who(y, fav[0])} wins ${f(`win/${y}/${fav[0]}/${fav[1]}`, `${Math.round(100 * p2)}%`)} of the time in our model.`)); }
      if (post) body.push(grid('confirmed', ['Manager', 'Regular-season place', 'Regular-season points', 'Best regular-season week', 'Last week'], [a, b].map((r) => [[Who(y, r)], [f(`place/${y}/${r}/${at.regular}`, nth(rank(r)))], [f(`pf/${y}/${r}/${at.regular}`, pts(rowOf(y, r).pf))], [f(`mbest/${y}/${r}`, pts(Math.max(...weeks(r))))], [f(`pts/${y}/${w - 1}/${r}`, pts(L.scores.find((q) => q.season === y && q.r === r && q.wk === w - 1).p))]])));
    }
    const inGames = new Set(games.flat()), lastWk = s.weeks.at(-1), hurt = [...inGames].flatMap((r) => (cur.rosters.find((q) => q.roster_id === r)?.players ?? []).filter((p) => live.players[p]?.injury_status && s.lineups[lastWk][r]?.s.includes(p)).map((p) => ({ r, p, st: live.players[p].injury_status })));
    if (hurt.length) body.push(sure(t`Recent starters Sleeper lists with an injury status this morning. This is a snapshot, and it can change before kickoff.`), grid('confirmed', ['Player', 'Manager', 'Sleeper status'], hurt.map((q) => [[P(q.p)], [Who(y, q.r)], [f(`status/${en(q.p)}`, q.st)]])));
    if (post && all > pairs.length) body.push(sure(t`Consolation games are also being played. They don’t count toward records or change the rookie draft order.`));
    return article({ key: `preview:${y}:${w}`, cls: 'news', rank: 70, season: y, topic: 'preview', label: n >= 4 ? 'Projection' : 'Confirmed', headline: h.x, tpl: h.tpl, body, covers: [`preview:${y}:${w}`], managers: games.flat().map((r) => bossOf(y, r)), players: hurt.map((q) => q.p), needsDb: y, week: w, asOf: asOf(y, at.week),
      confidence: n >= 8 ? 'Medium' : n >= 4 ? 'Low' : '', note: n >= 4 ? 'The projection uses only this season’s regular-season scores, each pulled toward the league average. It does not know about injuries, byes or lineup choices.' : note, sources: [db1, sl] });
  }
  // A starter's status got worse after the preview ran.
  function statusChange(prev) {
    const w = Number(live.state.week), y = cy; if (!prev || prev.season !== y || prev.week !== w) return null;
    const s = L.seasons.find((q) => q.season === y), lastWk = s.weeks.at(-1), was = new Map(prev.facts.filter((x) => x.p.startsWith('status/')).map((x) => [decodeURIComponent(x.p.slice(7)), x.s]));
    const ids = new Set(prev.managers.map((m) => m.id)), hit = cur.rosters.filter((r) => ids.has(bossOf(y, r.roster_id))).flatMap((r) => r.players.filter((p) => s.lineups[lastWk][r.roster_id]?.s.includes(p) && OUT.has(live.players[p]?.injury_status) && was.get(p) !== live.players[p].injury_status).map((p) => ({ r: r.roster_id, p, st: live.players[p].injury_status }))); if (!hit.length) return null;
    const S = (q) => f(`status/${en(q.p)}`, q.st), q = hit[0];
    return article({ key: `status:${y}:${w}:${hit.map((x) => `${x.p}${x.st}`).sort().join()}`, cls: 'news', rank: 75, season: y, topic: 'preview', label: 'Confirmed', headline: t`${P(q.p)} is now listed as ${S(q)}`, tpl: 'status', body: [sure(t`Sleeper has changed the status of these recent starters since this week’s preview. Sleeper gives no further details.`), grid('confirmed', ['Player', 'Manager', 'Sleeper status'], hit.map((x) => [[P(x.p)], [Who(y, x.r)], [S(x)]]))], covers: hit.map((x) => `status:${y}:${w}:${x.p}:${x.st}`), managers: hit.map((x) => bossOf(y, x.r)), players: hit.map((x) => x.p), sources: [sl] });
  }

  // ---- Season, draft order, draft capital -------------------------------------------
  function season(s) {
    const at = atIn(s.season);
    const y = s.season, c = s.champ, u = s.runnerUp, g = s.final, C = f(`champ/${y}`, nameOf(c.m)), U = f(`second/${y}`, nameOf(u.m)), S = (r) => f(`side/${y}/${g.wk}/${r}`, pts([g.a, g.b].find((x) => x.r === r).p)), best = s.rows.find((r) => r.rank === 1), v = s.finalsMvp;
    const h = vary('champ', [t`${C} wins the ${Y(y)} championship`, t`${C} is the ${Y(y)} champion`], y), high = Math.max(...L.scores.filter((x) => x.season === y).map((x) => x.p));
    return article({ key: `season:${y}`, cls: 'news', rank: old(y) ? 47 : 100, season: y, topic: 'season', label: 'Confirmed', headline: h.x, tpl: h.tpl, covers: [`season:${y}`], asOf: asOf(y, at.week), needsDb: y, managers: [c.m, u.m, best.m], players: [v.pid], note: old(y) ? 'This story ran late. It describes an earlier season as it finished.' : note, sources: [db1],
      body: [sure(t`${C} beat ${U} in the final, ${S(c.roster)} to ${S(u.roster)}.`), sure(t`${f(`mvp/${y}/name`, L.player(v.pid).n)} is the Finals MVP, with ${f(`mvp/${y}/pts`, pts(v.p))} points.`), sure(t`${M(best.m)} had the best regular season, at ${Rec(y, best.roster, at.regular)} through Week ${WK(y, at.regular)}. The highest score by any team in any week, through Week ${WK(y, at.week)}, was ${f(`high/${y}`, pts(high))}.`), sure(t`Final regular-season standings, through Week ${WK(y, at.regular)}:`), table(y, at.regular)] });
  }
  function draft() {
    if (order?.status !== 'confirmed' || !picks.has(`${order.for}-1-${order.slots[0].r}`)) return null; /* that draft has been held */ const y = order.for, Own = (rd, x) => f(`slot/${rd}/${x.slot}`, nameOf(bossOf(order.season, picks.get(`${y}-${rd}-${x.r}`).owner))), Or = (x) => f(`orig/${x.slot}`, nameOf(bossOf(order.season, x.r))), h = vary('order', [t`The ${Y(y)} rookie draft order is set`, t`${Own(1, order.slots[0])} is on the clock for ${Y(y)}`], y);
    return article({ key: `order:${y}`, cls: 'news', rank: 85, season: order.season, topic: 'draft', label: 'Confirmed', headline: h.x, tpl: h.tpl, covers: [`order:${y}`], needsDb: order.season, needsPicks: true, managers: order.slots.map((x) => bossOf(order.season, x.r)), sources: [db1, sl, 'Order confirmed by the commissioner'],
      body: [sure(t`${Own(1, order.slots[0])} holds the first pick. The draft is linear, so every round uses the same order.`), grid('confirmed', ['Pick order from', 'Round one', 'Round two', 'Round three'], order.slots.map((x) => [[Or(x)], ...[1, 2, 3].map((rd) => [Own(rd, x), ' (no. ', f(`no/${rd}/${x.slot}`, (rd - 1) * 8 + x.slot), ')'])])), sure(t`Teams that missed the playoffs pick first, from the worst regular-season record up. The two semifinal losers, the runner-up and the champion follow. Consolation games don’t count.`)] });
  }
  function capital() {
    const all = [...picks.values()], rs = cur.rosters.map((r) => r.roster_id), n = (r, q = () => true) => all.filter((p) => p.owner === r && q(p)).length, sorted = [...rs].sort((a, b) => n(b) - n(a) || n(b, (p) => p.round === 1) - n(a, (p) => p.round === 1)), [a, b] = sorted, yrs = [...new Set(all.map((p) => p.season))], N = (r) => f(`npicks/${r}`, words(n(r)));
    if (all.every((p) => p.owner === p.orig)) return null; const clear = n(a) > n(b), h = clear ? vary('cap', [t`${Who(cy, a)} holds the most draft picks`, t`Draft capital check: ${Who(cy, a)} leads the way`], date) : { x: t`Where every future draft pick stands`, tpl: 'capx' };
    return article({ key: `capital:${print(all.map((p) => [p.season, p.round, p.orig, p.owner])).slice(0, 12)}`, cls: 'outlook', rank: 40, season: cy, topic: 'draft', label: 'Confirmed', headline: h.x, tpl: h.tpl, needsPicks: true, managers: sorted.map((r) => bossOf(cy, r)), sources: [sl], note: 'This counts picks. It does not say what they are worth.',
      body: [sure(clear ? t`${Who(cy, a)} owns ${N(a)} picks across the next three rookie drafts, the most in the league.` : t`No team has more picks than every other team across the next three rookie drafts.`), grid('confirmed', ['Manager', 'All picks', 'First-round', 'Second-round', 'Third-round', 'From other teams'], sorted.map((r) => [[Who(cy, r)], [N(r)], ...[1, 2, 3].map((rd) => [f(`nround/${r}/${rd}`, words(n(r, (p) => p.round === rd)))]), [f(`extra/${r}`, words(n(r, (p) => p.orig !== r)))]])), sure(t`The count covers ${join(yrs.map((q) => Y(q)))}.`)] });
  }

  // ---- History, for quiet offseason days --------------------------------------------
  function managerReview(s, r) {
    const y = s.season, x = rowOf(y, r), m = x.m, my = L.scores.filter((q) => q.season === y && q.r === r && q.wk < s.settings.playoffStart), hi = [...my].sort((a, b) => b.p - a.p || a.wk - b.wk)[0], lo = [...my].sort((a, b) => a.p - b.p || a.wk - b.wk)[0], lk = L.luck({ season: y }).find((q) => q.m === m), lg = L.legacyScores.find((q) => q.m === m); if (!lk || !lg || L.rows.filter((q) => q.season === y && q.m === m).length !== 1) return null;
    const h = vary('review', [t`${M(m)}’s ${Y(y)} season in review`, t`Looking back: ${M(m)} in ${Y(y)}`, t`How ${M(m)}’s ${Y(y)} season unfolded`], m), stage = x.champ ? t`, and it ended with the championship` : x.runnerUp ? t`, and it ended in the final` : x.playoffs ? t`, and it ended in the semifinals` : t`, and outside the playoffs`;
    return article({ key: `review:${y}:${m}`, cls: 'outlook', rank: 30 - x.rank / 10, season: y, topic: 'history', label: 'Confirmed', headline: h.x, tpl: h.tpl, needsDb: y, asOf: asOf(y, at.week), managers: [m], note, sources: [db1, site],
      body: [sure(t`${M(m)} went ${Rec(y, r, at.regular)} in the regular season, through Week ${WK(y, at.regular)}. That was ${f(`place/${y}/${r}/${at.regular}`, nth(x.rank))} in the standings${stage}.`), sure(t`The best regular-season week was Week ${f(`bestwk/${y}/${r}`, hi.wk)}, with ${f(`mbest/${y}/${r}`, pts(hi.p))} points. The lowest was Week ${f(`worstwk/${y}/${r}`, lo.wk)}, with ${f(`mworst/${y}/${r}`, pts(lo.p))}.`),
        ...(x.eff != null ? [sure(t`${M(m)} scored ${f(`eff/${y}/${r}`, `${one(100 * x.eff)}%`)} of the points the best possible lineups would have scored, through Week ${WK(y, at.week)}.`)] : []), sure(t`By the site’s Luck Index, the regular-season schedule was worth ${f(`luck/${y}/${en(m)}`, one(Math.abs(lk.extra)))} wins ${lk.extra >= 0 ? 'more' : 'fewer'} than the scores alone would suggest. Through Week ${WK(y, at.week)}, the Legacy Score is ${f(`legacy/${en(m)}`, Math.round(lg.score))}.`)] });
  }
  function rivalry(p) {
    const A = M(p.a), B = M(p.b), H = f(`h2h/${en(p.a)}/${en(p.b)}`, record(p.all.a, p.all.b, p.all.t)), h = vary('riv', [t`${A} and ${B}: the series so far`, t`Rivalry file: ${A} against ${B}`], p.a + p.b), lastGames = L.games.filter((g) => g.type !== 'consolation' && [g.a.m, g.b.m].includes(p.a) && [g.a.m, g.b.m].includes(p.b)).slice(-5);
    return article({ key: `rivalry:${[p.a, p.b].sort().join(':')}:${p.n}`, cls: 'outlook', rank: 20, season: last.season, topic: 'history', label: 'Confirmed', headline: h.x, tpl: h.tpl, needsDb: last.season, asOf: asOf(last.season, at.week), managers: [p.a, p.b], note, sources: [db1],
      body: [sure(t`${A} is ${H} against ${B} in ${f(`games/${en(p.a)}/${en(p.b)}`, words(p.n))} games that counted, through Week ${WK(last.season, at.week)} of ${Y(last.season)}.`), grid('confirmed', ['Season', 'Week', 'Result', 'Margin'], lastGames.map((g) => { const [x, z] = g.tie ? [g.a, g.b] : g.w === g.a.m ? [g.a, g.b] : [g.b, g.a]; return [[Y(g.season)], [WK(g.season, g.wk)], [M(x.m), ' ', f(`result/${g.season}/${g.wk}/${x.r}`, g.tie ? 'tied' : 'beat'), ' ', M(z.m)], [f(`margin/${g.season}/${g.wk}/${g.a.r}`, pts(g.margin))]]; }))] });
  }

  // Everything that could run today. The publication rules decide what does.
  return (covered, prevPreview) => {
    const out = [], add = (a) => { if (a && !covered.has(a.key) && !(a.covers?.length && a.covers.every((c) => covered.has(c)))) out.push({ ...a, covers: [...new Set([a.key, ...(a.covers ?? [])])] }); };
    const fresh = live.leagues.flatMap((l) => l.tx.filter((x) => x.status === 'complete' && !covered.has(`tx:${x.transaction_id}`) && (x.status_updated ?? x.created) >= ctx.since).map((tx) => ({ tx, y: l.league.season }))), seen = new Set(), un = fresh.filter((x) => !seen.has(x.tx.transaction_id) && seen.add(x.tx.transaction_id));
    for (const { tx, y } of un.filter((x) => x.tx.type === 'trade')) add(trade(tx, y));
    const mv = un.filter((x) => ['waiver', 'free_agent', 'commissioner'].includes(x.tx.type) && (Object.keys(x.tx.adds ?? {}).length || Object.keys(x.tx.drops ?? {}).length)); const good = mv.filter((x) => ctx.test?.(moves([x])) ?? true); if (good.length) add(moves(good));
    // Every week and championship since the Newsroom began stays available until an edition
    // containing it is approved, however late the import and even after a new season starts.
    // The championship week is told by the season story instead of a recap.
    const began = ctx.firstWeek ?? { season: last.season, week: 1 };
    for (const s of db.seasons.filter((q) => q.season >= began.season)) { const b = L.seasons.find((q) => q.season === s.season), done = b?.champ && b.final && b.complete; if (!b) continue; if (done) add(season(b)); for (const w of s.weeks) if (w >= (s.season === began.season ? began.week : 1) && !(done && w >= b.final.wk)) add(recap(s.season, w)); }
    add(preview()); add(statusChange(prevPreview)); add(draft());
    const off = !live.matchups.length && live.state.season_type !== 'regular';
    if (off && !at.behind) { add(capital()); if (built?.complete) { for (const r of built.rows) add(managerReview(built, r.roster)); for (const p of [...L.pairs].filter((q) => q.n >= 2).sort((a, b) => b.n - a.n || Math.abs(a.all.a - a.all.b) - Math.abs(b.all.a - b.all.b)).slice(0, 4)) add(rivalry(p)); } }
    return { stories: out, off };
  };
}

// The finished article, as members read it and as it stays in the archive: plain words,
// with the address of every fact kept beside them.
export const FROM_SLEEPER = 'Sleeper, read twice on the day this was written';
export function finish(a, id, date) {
  const facts = new Map(); for (const x of [a.headline, ...a.body.flatMap((b) => (b.rows ? b.rows.flat() : [b.x]))].flat()) if (typeof x !== 'string') facts.set(`${x.p}|${x.s}`, { p: x.p, s: x.s });
  return { id, date, season: a.season, topic: a.topic, label: a.label, ...(a.confidence ? { confidence: a.confidence } : {}), ...(a.note ? { note: a.note } : {}), ...(a.asOf ? { asOf: a.asOf } : {}), ...(a.sources.includes(FROM_SLEEPER) ? { read: date } : {}), title: textOf(a.headline), body: a.body.map((b) => (b.rows ? { kind: b.kind, head: b.head, rows: b.rows.map((r) => r.map(textOf)) } : { kind: b.kind, text: textOf(b.x) })),
    managers: a.managers, players: a.players, sources: a.sources, facts: [...facts.values()], key: a.key, covers: a.covers, type: a.cls, tpl: a.tpl, ...(a.week ? { week: a.week } : {}) };
}
