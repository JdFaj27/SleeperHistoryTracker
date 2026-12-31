// Pages for Legacy Score, Luck Index, Finals MVP and Greatest Players.
import { esc, f1, f2, honorList, p3, rec, url, kit, table, bars, lines, hooks, whyBtn } from './ui.js';
import { LEGACY_RULES as R, LUCK_RULES, LEVELS } from './careers.js';
import { pct, signed, fmtHalf } from './engine.js';
import { legacyExplain, legacyWhy, luckExplain, luckWhy } from './explain.js';
import { RING_NOTE, ringBoard, ringCount } from './views-player-careers.js';

const none = (t) => `<p class="note">${t}</p>`;
const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
const on = (sel, ev, f) => hooks.push(() => document.querySelectorAll(sel).forEach((e) => e.addEventListener(ev, f)));
const idx = (v) => (v > 99.5 ? '>99' : v < 0.5 ? '<1' : v.toFixed(0));
const level = (l) => `<span class="lvl" data-tip="${esc(l.note)}">${l.label}</span>`;
const seasonsText = (n) => `${n} season${n === 1 ? '' : 's'}`;

// Shown above every career-style page until three seasons are finished.
export const CAREER_PAGES = new Set(['', 'managers', 'manager', 'legacy', 'luck', 'dominant', 'rivalries', 'rivalry', 'records', 'hall', 'finals', 'players', 'player', 'careers', 'career', 'rings', 'drafts', 'analytics', 'ask', 'bench', 'trades', 'cards', 'card']);
export function earlyNote(L) {
  const { seasons, finished, live } = L.record; if (finished >= 3 || !seasons) return '';
  return `<p class="early"><b>Short history:</b> ${finished === 0 ? `${seasonsText(seasons)} on file, not finished yet. Read career numbers as “this season so far”, not a verdict.` : `${seasonsText(finished)} finished${live ? ' and one in progress' : ''}. One good or bad year still decides most career numbers.`}</p>`;
}

export function legacySummary(L, id) {
  const x = L.legacyScores.find((y) => y.m === id); if (!x) return '';
  return `<section><h2>Legacy Score</h2><p><span class="big">${f1(x.score)}</span>${whyBtn('legacy')} ${level(x.level)}. Regular season ${f1(x.regular)}, playoffs ${x.playoff == null ? 'not rated yet' : f1(x.playoff)}. <a href="#/legacy">See how it works</a>, or <a href="${url('card', id)}">see the trading card</a>.</p>${legacyWhy(L, { m: id })}</section>`;
}

export function legacyView(L, _a, _b, redraw = () => {}) {
  const K = kit(L), xs = L.legacyScores, fin = L.record.finished;
  if (!xs.length) return `<h1>Legacy Score</h1>${none('Ratings begin after the first finished week.')}`;
  const byReg = [...xs].sort((a, b) => b.regular - a.regular), lead = byReg[0], apart = byReg.filter((x) => x.range[1] < lead.range[0]).length;
  return `<h1>Legacy Score</h1><p class="lede">One rating for a whole career. 50 is a league-average manager, and every score is pulled toward 50 until there is enough history to move it.</p>
  ${legacyWhy(L, { here: true })}
  <section>${table([{ h: 'Manager', f: (x) => K.mgr(x.m) }, { h: 'Legacy Score', n: 1, info: 'legacy', f: (x) => `<span class="big">${f1(x.score)}</span>`, v: (x) => x.score }, { h: 'Regular season', n: 1, f: (x) => f1(x.regular), v: (x) => x.regular }, { h: 'Playoffs', n: 1, f: (x) => (x.playoff == null ? '<span class="sub">Not yet</span>' : f1(x.playoff)), v: (x) => x.playoff }, { h: 'Honors', n: 1, tip: `Bonus points for achievements, up to ${R.bonusCap}`, f: (x) => (x.bonus ? `<span data-tip="${esc(x.honors.map((h) => `${h.name}${h.n > 1 ? ` ×${h.n}` : ''}: +${h.pts}`).join('\n'))}">+${fmtHalf(x.bonus)}</span>` : '0'), v: (x) => x.bonus }, { h: 'Evidence', s: 1, f: (x) => `${level(x.level)}<br><span class="sub">${x.games} games</span>`, v: (x) => x.games }], xs, { sort: { i: 1, d: -1 }, caption: 'Legacy Scores' })}
  ${fin ? '' : '<p class="note" style="margin-top:10px">No postseason has finished, so scores come from the regular season plus honors. Playoff ratings begin when a champion is crowned.</p>'}</section>
  <section><h2>How sure is it?</h2><p class="note">The dot is the regular-season rating. The bar covers 80% of the ratings that come from redrawing that manager’s own weeks at random. Where bars overlap, the order could easily be different.</p>
  <div class="hb rng">${byReg.map((x) => `<div>${K.plain(x.m)}</div><div class="t" data-tip="${esc(`${L.manager(x.m).name}: ${f1(x.regular)}\nLikely range ${f1(x.range[0])} to ${f1(x.range[1])}`)}"><u style="left:50%"></u><i style="left:${x.range[0]}%;width:${Math.max(1, x.range[1] - x.range[0])}%"></i><b style="left:${x.regular}%"></b><em style="left:${x.range[1]}%;margin-left:8px">${f1(x.regular)}</em></div>`).join('')}</div>
  <p style="margin-top:14px">${apart === 0 ? `Nobody is clearly separated from ${K.name(lead.m)} at the top yet.` : `${K.name(lead.m)} has the top rating, but only ${apart} of the other ${byReg.length - 1} managers ${apart === 1 ? 'is' : 'are'} clearly behind.`}</p></section>
  <section><h2>Compared with the older ratings</h2><p class="note">All three are calculated from the same games. Legacy points only add up achievements, so they reward years played. The power score uses the default sliders on Analytics. </p>
  ${table([{ h: 'Manager', f: (x) => K.mgr(x.m) }, { h: 'Legacy Score', n: 1, info: 'legacy', f: (x) => `${f1(x.score)} <span class="sub">no. ${x.scoreRank}</span>`, v: (x) => x.score }, { h: 'Legacy points', n: 1, f: (x) => `${x.pts} <span class="sub">no. ${x.ptsRank}</span>`, v: (x) => x.pts }, { h: 'Power score', n: 1, f: (x) => `${f1(x.power)} <span class="sub">no. ${x.powerRank}</span>`, v: (x) => x.power }], L.legacyCompare, { sort: { i: 1, d: -1 }, caption: 'Ratings compared' })}${legacyWhy(L, { here: true })}</section>
  ${legacyExplain(L, redraw)}
  <section><h2>Evidence</h2><p class="note">${[...LEVELS].reverse().map((l) => `${l.label}: ${l.note}`).join(' ')}</p></section>`;
}

const S = { season: '' };
export function luckView(L, _a, _b, redraw) {
  const K = kit(L), ss = L.seasons.filter((s) => s.weeks.length), xs = L.luck({ season: S.season || null }), g = L.luckGames({ season: S.season || null }); on('#ls', 'change', (e) => { S.season = e.target.value; redraw(); });
  if (!ss.length) return `<h1>Luck Index</h1>${none('Luck is measured after the first finished week.')}`;
  const odd = xs.filter((x) => x.verdict !== 'Normal range'), gt = (list, word) => (list.length ? table([{ h: 'Manager', f: (x) => K.plain(x.m) }, { h: 'When', f: (x) => `<span class="nw">${x.season}, week ${x.wk}</span>` }, { h: 'Score', n: 1, f: (x) => `${f2(x.p)} to ${f2(x.op)}` }, { h: 'Would have beaten', n: 1, f: (x) => `${fmtHalf(x.beat)} of ${x.of}` }], list.slice(0, 8), { caption: word }) : none('None so far.'));
  return `<h1>Luck Index</h1><p class="lede">Your schedule decides which score you face. This estimates how much that helped or hurt your record. 50 is neutral. Higher means luckier, not better.</p>
  ${ss.length > 1 ? `<div class="filters"><label>Season<select id="ls">${opts([['', 'All seasons'], ...[...ss].reverse().map((s) => [s.season, s.season])], S.season)}</select></label></div>` : ''}
  ${luckWhy(L, { season: S.season || null, here: true })}
  <section>${bars(xs.map((x) => ({ label: K.plain(x.m), v: x.index, text: idx(x.index), color: x.index < 50 ? '#c25252' : '#338ced', tip: `${L.manager(x.m).name}: ${x.verdict}\nWon ${fmtHalf(x.wins)}, earned ${f1(x.expected)}` })), { base: 50, min: 0, max: 100 })}
  <p style="margin-top:16px">${odd.length ? odd.map((x) => `${K.name(x.m)} has been ${x.verdict.toLowerCase()}.`).join(' ') : 'Nobody’s luck is outside the normal range yet.'} <span class="sub">“Unusual” means a result that fewer than ${LUCK_RULES.unusual}% of random schedules would reach. Even with pure chance, about one manager in ten ends up there.</span></p></section>
  <section><h2>Where the luck came from</h2>${table([{ h: 'Manager', f: (x) => K.mgr(x.m) }, { h: 'Wins', n: 1, f: (x) => fmtHalf(x.wins), v: (x) => x.wins }, { h: 'Expected', n: 1, tip: 'The share of the league you outscored, added up week by week', f: (x) => f1(x.expected), v: (x) => x.expected }, { h: 'Extra wins', n: 1, info: 'luck', f: (x) => signed(x.extra), v: (x) => x.extra }, { h: 'All-play', n: 1, s: 1, tip: 'Record if everyone played everyone every week', f: (x) => `${fmtHalf(x.allPlay.w)}-${fmtHalf(x.allPlay.l)} <span class="sub">${p3(x.allPlay.pct)}</span>`, v: (x) => x.allPlay.pct }, { h: 'Close games', n: 1, tip: `Decided by ${LUCK_RULES.close} points or fewer`, f: (x) => rec(x.close), v: (x) => x.close.w - x.close.l }, { h: 'Points faced', n: 1, s: 1, f: (x) => f1(x.against), v: (x) => x.against }, { h: 'Opponents’ form', n: 1, s: 1, tip: 'How far opponents scored above their own average for that season when facing this manager', f: (x) => signed(x.hot), v: (x) => x.hot }, { h: 'Schedule', n: 1, s: 1, tip: 'Average all-play percentage of opponents faced', f: (x) => pct(x.sos), v: (x) => x.sos }], xs, { sort: { i: 3, d: -1 }, caption: 'Luck in detail' })}${luckWhy(L, { season: S.season || null, column: true, here: true })}</section>
  <div class="cols" style="margin-top:44px"><section><h2>Robbed</h2><p class="note">Losses despite outscoring more than half the league.</p>${gt(g.robbed, 'Robbed')}</section><section><h2>Got away with it</h2><p class="note">Wins despite being outscored by more than half the league.</p>${gt(g.escaped, 'Got away with it')}</section></div>
  ${ss.length > 1 && !S.season ? `<section><h2>Luckiest and unluckiest seasons</h2>${table([{ h: 'Season', f: (x) => `${x.season}${x.partial ? ' <span class="sub">so far</span>' : ''}`, v: (x) => x.season }, { h: 'Manager', f: (x) => K.plain(x.m) }, { h: 'Luck Index', n: 1, info: 'luck', f: (x) => esc(idx(x.index)), v: (x) => x.index }, { h: 'Won', n: 1, f: (x) => fmtHalf(x.wins), v: (x) => x.wins }, { h: 'Expected', n: 1, f: (x) => f1(x.expected), v: (x) => x.expected }], L.luckSeasons, { sort: { i: 2, d: -1 }, caption: 'Luck by season' })}</section>` : ''}
  ${luckExplain(L, S.season || null, redraw)}`;
}

export function finalsView(L) {
  const K = kit(L), B = L.finalsBoard, P = (id) => `<a href="${url('player', id)}">${esc(L.player(id).n)}</a>`, live = L.seasons.at(-1), perf = B.performances().slice(0, 10);
  const how = `<section><h2>How it’s decided</h2><dl class="defs"><dt>Finals MVP</dt><dd>The player with the most points in the championship game, among everyone started by either finalist. He can come from the losing team. Bench points don’t count, and a two-week final adds both weeks. If players tie, the tie is shown.</dd><dt>What’s missing</dt><dd>Sleeper’s league records hold fantasy points, not yards or touchdowns, so those aren’t shown.</dd></dl></section>`;
  if (!B.list.length) return `<h1>Finals MVPs</h1><p class="lede">The best performance in each championship game, win or lose.</p><section>${none(`The first Finals MVP will be named when the ${live?.season ?? ''} championship is final. Until then there is nothing to rank.`)}</section>${how}`;
  return `<h1>Finals MVPs</h1><p class="lede">The best performance in each championship game, win or lose.</p>
  <section><div class="wall">${B.list.map((f) => `<article class="plaque"><div class="yr">${f.season}</div><h3 style="font-size:1.5rem;margin-top:8px">${P(f.mvp.pid)}</h3><div>${esc(L.player(f.mvp.pid).p)} for ${K.plain(f.mvp.m)}</div><p><span class="big">${f2(f.mvp.p)}</span><br>points${f.weeks > 1 ? ` over ${f.weeks} weeks` : ''}</p><p>${f.share ? `${pct(f.share)} of his team’s score. ` : ''}${f.tied.length ? `Tied with ${f.tied.map((t) => esc(L.player(t.pid).n)).join(' and ')}.` : f.lead != null ? `${f2(f.lead)} clear of the next best.` : ''}</p><p>${f.mvp.won ? 'Won the title' : 'Lost the final'}. <a href="${url('season', f.season)}">See the game</a></p></article>`).join('')}</div></section>
  <div class="cols" style="margin-top:44px"><section><h2>Players</h2>${table([{ h: 'Player', f: (x) => P(x.pid) }, { h: 'Finals MVPs', n: 1, f: (x) => x.n, v: (x) => x.n }, { h: 'Best game', n: 1, tip: 'Average per week for a two-week final', f: (x) => f2(x.best), v: (x) => x.best }, { h: 'Seasons', s: 1, f: (x) => x.seasons.join(', ') }], B.players, { caption: 'Players by Finals MVPs' })}</section><section><h2>Managers</h2>${table([{ h: 'Manager', f: (x) => K.mgr(x.m) }, { h: 'Finals MVPs started', n: 1, f: (x) => x.n, v: (x) => x.n }, { h: 'In a title win', n: 1, f: (x) => x.won, v: (x) => x.won }], B.managers, { caption: 'Managers by Finals MVPs' })}</section></div>
  <section><h2>Best single-week performances in a final</h2>${table([{ h: 'Player', f: (x) => `${P(x.pid)} <span class="sub">${esc(L.player(x.pid).p)}</span>` }, { h: 'Points', n: 1, f: (x) => f2(x.p) }, { h: 'Manager', f: (x) => K.plain(x.m) }, { h: 'When', f: (x) => `<span class="nw">${x.season}, week ${x.wk}</span>` }], perf, { caption: 'Best performances in a final' })}</section>${how}`;
}

const F = { board: 'value', season: '', manager: '', position: '', name: '', type: 'all', all: false };
// Rings come from the player-career records, never from L.players, so they match the Rings page.
const RINGS = { kind: 'Team success', title: 'Championship rings', note: RING_NOTE };
export function playersView(L, store = null, redraw = () => {}) {
  const K = kit(L), POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'], have = new Set(Object.values(L.db.players).map((p) => p.p));
  const results = () => {
    if (F.board === 'titles') { const r = ringBoard(L, store, F, F.all ? Infinity : 25, redraw); return `<h2>${RINGS.title}</h2><p class="note"><b>${RINGS.kind}.</b> ${RINGS.note} <a href="#/rings">See each roster and its status</a></p>${r.html}${r.total > 25 && !F.all ? `<p style="margin-top:14px"><button class="btn" id="more">Show all ${r.total}</button></p>` : ''}`; }
    const B = L.BOARDS[F.board], list = L.players({ board: F.board, season: F.season || null, manager: F.manager || null, position: F.position || null, name: F.name, type: F.type }), shown = F.all ? list : list.slice(0, 25), fmt = (v) => (F.board === 'steady' ? `${f1(v)}%` : F.board === 'value' || F.board === 'burst' ? signed(v) : f2(v));
    const cols = [{ h: 'Rank', n: 1, f: (x) => x.i }, { h: 'Player', f: (x) => `<span class="nw"><a href="${url('player', x.pid)}">${esc(L.player(x.pid).n)}</a> <span class="sub">${esc(L.player(x.pid).p)}</span></span>` }, { h: B.unit[0].toUpperCase() + B.unit.slice(1), n: 1, f: (x) => `<b>${fmt(x.v)}</b>` }];
    if (['game', 'burst'].includes(F.board)) cols.push({ h: 'When', f: (x) => `<span class="nw">${x.season}, week ${x.wk}</span>` }); if (F.board === 'season') cols.push({ h: 'Season', f: (x) => x.season });
    if (F.board === 'burst') cols.push({ h: 'Scored', n: 1, s: 1, f: (x) => f2(x.p) }); if (F.board !== 'game') cols.push({ h: 'Starts', n: 1, f: (x) => x.n });
    if (['value', 'season', 'steady'].includes(F.board)) cols.push({ h: 'Average', n: 1, s: 1, f: (x) => f2(x.avg) });
    cols.push({ h: F.board === 'game' || F.board === 'burst' ? 'Started by' : 'Managers', f: (x) => x.ms.map(K.plain).join(', ') });
    return `<h2>${B.title}</h2><p class="note"><b>${B.kind}.</b> ${B.note}</p>${list.length ? table(cols, shown.map((x, i) => ({ ...x, i: i + 1 })), { caption: B.title }) : none('No player matches. Try fewer filters.')}${list.length > shown.length ? `<p style="margin-top:14px"><button class="btn" id="more">Show all ${list.length}</button></p>` : ''}`;
  };
  const paint = () => { document.getElementById('res').innerHTML = results(); hooks.splice(0).forEach((f) => f()); more(); };
  const more = () => document.getElementById('more')?.addEventListener('click', () => { F.all = true; paint(); });
  hooks.push(() => {
    more(); document.querySelectorAll('.pf').forEach((e) => e.addEventListener(e.tagName === 'INPUT' ? 'input' : 'change', () => { F[e.name] = e.value; F.all = false; paint(); }));
    document.querySelectorAll('.bd').forEach((b) => b.addEventListener('click', () => { F.board = b.dataset.b; F.all = false; document.querySelectorAll('.bd').forEach((o) => o.setAttribute('aria-pressed', o === b)); paint(); }));
  });
  return `<h1>Greatest players</h1><p class="lede">Every player who has been on a roster in this league, judged by what he did here. <a href="#/finals">See the Finals MVPs</a> or <a href="#/careers">full player careers and rings</a></p>
  <div class="kinds" role="group" aria-label="Leaderboard">${[['Cumulative', 'Totals that build up'], ['Peak', 'One great week'], ['Reliability', 'Week-to-week steadiness'], ['Team success', 'Winning rosters']].map(([kind, what]) => `<div><p><b>${kind}</b><br><span class="sub">${what}</span></p><div class="sugs tabs">${Object.entries(L.BOARDS).filter(([, b]) => b.kind === kind).map(([k, b]) => `<button class="bd" name="b-${k}" data-b="${k}" aria-pressed="${k === F.board}">${k === 'titles' ? RINGS.title : b.title}</button>`).join('')}</div></div>`).join('')}</div>
  <div class="filters"><label>Player<input type="text" class="pf" name="name" value="${esc(F.name)}" placeholder="Search by name" autocomplete="off"></label><label>Position<select class="pf" name="position">${opts([['', 'All positions'], ...POS.filter((p) => have.has(p)).map((p) => [p, p])], F.position)}</select></label><label>Season<select class="pf" name="season">${opts([['', 'All seasons'], ...[...L.seasons].reverse().map((s) => [s.season, s.season])], F.season)}</select></label><label>Manager<select class="pf" name="manager">${opts([['', 'Everyone'], ...L.ids.map((i) => [i, L.manager(i).name])], F.manager)}</select></label><label>Games<select class="pf" name="type">${opts([['all', 'Regular season and playoffs'], ['regular', 'Regular season'], ['playoff', 'Playoffs']], F.type)}</select></label></div>
  <section id="res" style="margin-top:20px" aria-live="polite">${results()}</section>
  <p class="note" style="margin-top:20px">Only weeks on a roster in this league are known. Consolation games are left out. Positions are Sleeper’s current listing. Championship rings ignore the Games filter.</p>`;
}

export function playerView(L, id, store = null, redraw = () => {}) {
  const K = kit(L), g = L.playerGames(id), p = L.player(id); if (!g.length) return `<h1>Player not found</h1><p><a href="#/players">See all players</a></p>`;
  const st = g.filter((x) => x.start && (x.type === 'regular' || x.type === 'playoff')), tot = st.reduce((a, x) => a + x.p, 0), best = [...st].sort((a, b) => b.p - a.p)[0], rings = ringCount(store, id, redraw), mvps = L.finalsBoard.players.find((x) => x.pid === id), val = L.players({ board: 'value' }).find((x) => x.pid === id);
  const won = (k) => L.honorsOf(id).filter((x) => x.key === k).length;
  // Consolation weeks stay on the chart, labeled, but add nothing to any number on this page.
  const main = g.filter((x) => x.type === 'regular' || x.type === 'playoff'), who = new Set((main.length ? main : g).map((x) => x.m));
  const by = [...new Set(main.map((x) => `${x.season}|${x.m}`))].map((k) => { const l = main.filter((x) => `${x.season}|${x.m}` === k), s = l.filter((x) => x.start), t = s.reduce((a, x) => a + x.p, 0); return { season: l[0].season, m: l[0].m, on: l.length, n: s.length, t, avg: s.length ? t / s.length : null, bench: l.filter((x) => !x.start).reduce((a, x) => a + x.p, 0) }; }), d = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<h1>${esc(p.n)}</h1><p class="lede">${esc(p.p)}. On ${who.size === 1 ? `${K.plain([...who][0])}’s roster` : `${who.size} different rosters`} in this league.</p>
  <dl class="stats">${d('Starts', st.length)}${d('Points started', f2(tot))}${d('Average start', st.length ? f2(tot / st.length) : 'None')}${d('Best start', best ? f2(best.p) : 'None')}${d('Above replacement', val ? signed(val.v) : '0')}${d(`Championship rings${rings?.provisional ? ' (provisional)' : ''}`, rings ? `<a href="${url('career', id)}">${rings.n}</a>` : '<span class="sub">Checking…</span>')}${d('Finals MVPs', mvps?.n ?? 0)}${d('League MVPs', won('mvp'))}${d('All-Fantasy teams', won('team'))}</dl>
  <section><h2>Accomplishments</h2>${honorList(L, id)}</section>
  <section><h2>Week by week</h2><p class="note">Every week on a roster in this league, started or not.${main.length < g.length ? ' Consolation weeks are labeled and not counted in any total.' : ''}</p>${lines([{ name: 'Points', pts: g.map((x) => x.p), on: true, color: '#338ced' }], g.map((x) => `${x.season} week ${x.wk}, ${x.start ? 'started' : 'on the bench'}${main.includes(x) ? '' : ' (consolation, not counted)'}`), { height: 230, fmt: (v) => v.toFixed(1), ticks: g.map((x, i) => ({ i, t: L.record.seasons > 1 ? x.season : `Week ${x.wk}` })).filter((t, i, z) => (L.record.seasons > 1 ? !i || z[i - 1].t !== t.t : i % 4 === 0)) })}</section>
  <section><h2>By team</h2>${!by.length ? none('No regular-season or championship-bracket week on a roster yet.') : table([{ h: 'Season', f: (x) => `<a href="${url('season', x.season)}">${x.season}</a>` }, { h: 'Manager', f: (x) => K.mgr(x.m) }, { h: 'Weeks on roster', n: 1, s: 1, f: (x) => x.on }, { h: 'Starts', n: 1, f: (x) => x.n }, { h: 'Points started', n: 1, f: (x) => f2(x.t) }, { h: 'Average start', n: 1, f: (x) => (x.avg == null ? '' : f2(x.avg)) }, { h: 'Points on bench', n: 1, s: 1, f: (x) => f2(x.bench) }], by.reverse(), { caption: 'By team' })}</section>`;
}
