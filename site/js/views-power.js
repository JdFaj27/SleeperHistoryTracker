// Power rankings and team pages. The model is in power.js. This file reads the league for it
// and explains the results in plain words.
import { esc, f1, hooks, ord, rec, table, url } from './ui.js';
import { CORE, MODEL, rate } from './power.js';
import { currentLeague } from './draft-rules.js';
import { countedStrength } from './strength.js';

const person = (L, id) => (L.managers.has(id) ? L.manager(id) : { ...L.manager(id), id, name: L.corrections.names[id] || L.db.managers.find((m) => m.id === id)?.name || 'Unknown' });
const RESERVE = new Set(['BN', 'IR', 'TAXI']), KIND = { contender: 'Contender', middle: 'Middle of the pack', rebuilding: 'Rebuilding' };
const LISTS = [['overall', 'Overall dynasty'], ['now', 'Current strength'], ['later', 'Long-term value']];

// Turns the saved league into what the model needs. D is the Draft Center's store: current
// rosters, pick owners and the projected order, all from the last import.
export function powerInput(L, D) {
  const C = currentLeague(L), s = [...L.seasons].reverse().find((x) => x.weeks.length); if (!C || !s || !D.owners) return null;
  const set = [...L.db.seasons].reverse().find((x) => x.settings?.positions?.length)?.settings.positions ?? [], slots = set.filter((p) => !RESERVE.has(p)), last = s.lineups[s.weeks.at(-1)] ?? {}; if (!slots.length) return null;
  const { games, baseline: replacement } = countedStrength(L, s);
  const W = D.owners, O = D.order, next = W.years[0], chancesOf = (r) => { if (!O.ready || O.for !== next) return null; const l = O.slots.flatMap((x) => (x.chances.length ? x.chances.filter((c) => c.r === r).map((c) => ({ slot: x.slot, p: c.p })) : (x.r ?? x.stand) === r ? [{ slot: x.slot, p: 1 }] : [])); const t = l.reduce((a, c) => a + c.p, 0); return t > 0 ? l.map((c) => ({ ...c, p: c.p / t })) : null; };
  const picks = [...W.picks.values()].map((p) => ({ ...p, ahead: +p.season - +next, chances: p.season === next ? chancesOf(p.orig) : null }));
  let fallback = false; const teams = C.now.teams.map((t) => {
    const saved = D.raw?.rosters?.find((x) => x.roster_id === t.roster), has = Array.isArray(saved?.players) && saved.players.length, ids = has ? saved.players.map(String) : Object.keys(last[t.roster]?.x ?? {}); if (!has) fallback = true;
    const out = new Set([...(has ? saved.reserve ?? [] : []), ...(has ? saved.taxi ?? [] : [])].map(String));
    return { id: t.roster, players: [...new Set(ids)].map((id) => ({ id, pos: L.player(id).p, out: out.has(id), games: games.get(id) ?? {} })), picks: picks.filter((p) => p.owner === t.roster) }; });
  const weeks = s.weeks;
  return { weeks, slots, replacement, teams, season: s.season, week: weeks.at(-1), fallback, fresh: +C.now.season > +s.season && (C.now.drafts ?? []).some((d) => d.status === 'complete') ? C.now.season : null, now: C.now.season, rows: new Map(s.rows.map((x) => [x.roster, x])), years: W.years, problems: W.problems, provisional: O.ready && !O.settled };
}

// Where a team finishes this season. A results question, kept apart from the rankings: this
// isn't an input to the model, and nothing in the model comes in here. It reads the Draft Center's
// order, where slot 8 is the champion and slot 1 is last, so the two can't disagree. That order
// uses record, points for, then head-to-head, and never the third-place game.
//   set: one place, settled   open: the places still possible   review: a tie the league's
//   rules can't settle   wait: regular season or bracket not finished   null: nothing to show
export function seasonFinish(O, id) {
  if (!O?.ready) return null; const n = O.slots.length, place = (x) => n + 1 - x.slot, own = O.slots.find((x) => x.r === id && ['results', 'confirmed'].includes(x.status)); if (own) return { kind: 'set', places: [place(own)] };
  const tied = O.slots.filter((x) => x.status === 'decision' && x.options.includes(id)); if (tied.length) return { kind: 'review', places: tied.map(place).sort((a, b) => a - b), why: tied[0].why };
  if (!O.regularDone || !O.slots.some((x) => x.status !== 'projected')) return { kind: 'wait', places: [] };
  const places = O.slots.filter((x) => x.chances.some((c) => c.r === id && c.p > 0)).map(place).sort((a, b) => a - b); return places.length ? { kind: places.length > 1 ? 'open' : 'set', places } : { kind: 'wait', places };
}
const listed = (l) => (l.length < 3 ? l.map(ord).join(' or ') : `${ord(l[0])} to ${ord(l.at(-1))}`);
const FINISH = (y) => `The ${esc(y)} finish comes from standings and playoff results, not from these rankings. The only link the other way is draft position, which slightly changes what next year’s picks are worth. Playoff seeds decide 3rd and 4th, as in the draft order, not the third-place game. <a href="#/draft/picks">See the draft order</a>`;
export const finishText = (f) => (f.kind === 'wait' ? 'Not decided yet' : `${listed(f.places)}${f.kind === 'review' ? ' (needs commissioner review)' : ''}`);

const cache = new WeakMap();
function model(L, D) { let c = cache.get(L); if (!c || c.D !== D) { const I = powerInput(L, D); c = { D, I, R: I && rate(I) }; cache.set(L, c); } return c; }

const FACTOR = { now: 'starting lineup', players: 'player value', picks: 'draft picks' }, rankKey = { now: 'lineup', players: 'players', picks: 'picks' };
// Why a team ranks where it does: what lifts it most and what holds it back most.
export function why(t, n) {
  const l = Object.keys(FACTOR).map((k) => ({ k, z: t.z[k], text: `${FACTOR[k]} (${ord(t.rank[rankKey[k]])} of ${n})` })).sort((a, b) => b.z - a.z), up = l.filter((x) => x.z >= 0.25), down = l.filter((x) => x.z <= -0.25).reverse(), join = (a) => a.map((x) => x.text).join(' and ');
  if (!up.length && !down.length) return 'Close to the league average in lineup, player value and draft picks.';
  return `${up.length ? `Lifted by its ${join(up.slice(0, 2))}.` : 'None of the three parts is clearly above average.'} ${down.length ? `Held back by its ${join(down.slice(0, 2))}.` : 'None of the three parts is clearly below average.'}`;
}
export function outlook(t) {
  const far = t.z.later >= 0.5 ? 'strong' : t.z.later <= -0.5 ? 'thin' : 'average';
  return { contender: { strong: 'Strong now, and well set up for later.', average: 'Strong now, with average long-term value.', thin: 'Strong now, but thin on long-term value.' }, middle: { strong: 'Average now, with more behind it for later.', average: 'Average now and later.', thin: 'Average now, with little behind it for later.' }, rebuilding: { strong: 'Weak now, but well stocked for later.', average: 'Weak now, with average long-term value.', thin: 'Weak now, and short on long-term value too.' } }[t.kind][far];
}
const signed = (d) => (Math.abs(d) < 0.05 ? '0.0' : `${d > 0 ? '+' : '−'}${f1(Math.abs(d))}`);
const span = ([a, b]) => (a === b ? ord(a) : `${ord(a)} to ${ord(b)}`), bar = (label, v, cls = '') => `<div class="pw-bar ${cls}"><span>${label}</span><span class="pw-track" aria-hidden="true"><i style="width:${v.toFixed(0)}%"></i></span><span class="pw-num">${v.toFixed(0)}</span></div>`;
const chip = (t, early) => (early ? '<span class="pw-kind">Too early to say</span>' : `<span class="pw-kind pw-${t.kind}">${KIND[t.kind]}</span>${t.sure < 0.7 ? ' <span class="sub">close call</span>' : ''}`);
const LIMITS = (I) => [
  'Player ages aren’t saved, so a team of older stars and a team of young ones look the same here. That makes long-term value a partial view.',
  'It doesn’t project future seasons, injuries, trades or NFL role changes.',
  `Strength comes from the ${I.season} season only, through week ${I.week}. Players with few games are pulled toward a player you could pick up for free.`,
  ...(I.fresh ? [`Rookies drafted in ${I.fresh} have no scores yet, so they add nothing until the season starts.`] : []),
  'Consolation and third-place games are left out, as they are in Player Careers.',
  'It sees weeks when a player was on a roster in this league. Weeks when nobody had him aren’t counted.'];

export function powerView(L, S, arg, redraw) {
  const D = S.get(redraw); if (!D) return '<h1>Power rankings</h1><p class="lede" role="status">Opening rosters and picks…</p>';
  const { I, R } = model(L, D); if (!I) return '<h1>Power rankings</h1><p class="lede">Rankings appear after the first finished week.</p>';
  const who = (id) => person(L, D.who(id)).name, one = arg != null && arg !== '' && R.teams.find((t) => String(t.id) === String(arg)); if (one) return teamPage(L, I, R, one, who, D.order);
  const by = S.powerBy ?? 'overall', list = [...R.teams].sort((a, b) => a.rank[by] - b.rank[by] || b.score[by] - a.score[by] || a.id - b.id), names = (l) => l.map((t) => `<b>${esc(who(t.id))}</b>`).join(', ');
  hooks.push(() => document.querySelectorAll('.pw-by').forEach((b) => b.addEventListener('click', () => { S.powerBy = b.dataset.k; redraw(); document.querySelector(`.pw-by[data-k="${b.dataset.k}"]`)?.focus(); })));
  const O = D.order, finish = (t) => { const f = seasonFinish(O, t.id); return f ? `<p>${esc(O.season)} finish: <b>${finishText(f)}</b></p>` : ''; }, ties = [...new Set(R.teams.map((t) => seasonFinish(O, t.id)).filter((f) => f?.kind === 'review').map((f) => f.why))];
  const nowOnly = R.teams.filter((t) => t.rank.later - t.rank.now >= 3), laterOnly = R.teams.filter((t) => t.rank.now - t.rank.later >= 3);
  const lead = { overall: 'Half current strength, half long-term value.', now: 'The best lineup each roster could start today, in points a week. This says nothing about next year.', later: 'Half the value of every player on the roster, half future draft picks. Ages aren’t known, so treat this as a partial view.' }[by];
  return `<h1>Power rankings</h1><p class="lede">How strong each team is today, and how much it holds for later. Those are different questions, so they get separate scores.</p>
  ${R.early ? `<p class="early"><b>Very early.</b> Only ${R.weeks} finished ${R.weeks === 1 ? 'week' : 'weeks'}. Expect these to move a lot.</p>` : ''}${I.fresh ? `<p class="early"><b>The ${I.fresh} rookies aren’t counted yet.</b> They have no scores, and the picks used on them are gone, so teams that drafted well look weaker than they are.</p>` : ''}${I.fallback ? '<p class="early">The latest saved rosters weren’t available for every team, so some use the last finished week.</p>' : ''}
  <div class="sugs" role="group" aria-label="Which ranking" style="margin-top:20px">${LISTS.map(([k, t]) => `<button class="pw-by" data-k="${k}" aria-pressed="${k === by}">${t}</button>`).join('')}</div><p class="note" style="margin-top:12px">${lead} A score of 50 is the league average.</p>
  <ol class="pw-list">${list.map((t) => `<li class="pw-team"><span class="pw-rank" aria-label="Rank ${t.rank[by]}">${t.rank[by]}</span><div><h3><a href="${url('power', String(t.id))}">${esc(who(t.id))}</a></h3><p>${chip(t, R.early)}</p><p>${by === 'now' ? `Best lineup: ${f1(t.lineup)} points a week, ${gap(t.lineup - R.mean.lineup)}.` : by === 'later' ? `Player value ${ord(t.rank.players)}, draft picks ${ord(t.rank.picks)} of ${R.n}.` : why(t, R.n)}</p><p class="note">Power ranking range: ${span(t.range[by])}</p>${finish(t)}</div><div class="pw-bars">${bar('Now', t.score.now)}${bar('Long term', t.score.later, 'pw-later')}</div></li>`).join('')}</ol>
  <p class="note" style="margin-top:14px"><b>Power ranking range</b> shows how steady a team’s spot in this ranking is. It’s where the team lands when the weeks are drawn again at random and the model’s own choices are changed. It isn’t a prediction of where the team finishes the season.</p>${seasonFinish(O, list[0].id) ? `<p class="note">${FINISH(O.season)}</p>` : ''}${ties.map((w) => `<p class="early"><b>Commissioner review:</b> ${esc(w)} The finish lists every place still possible.</p>`).join('')}
  ${nowOnly.length || laterOnly.length ? `<section><h2>Strong now isn’t the same as strong later</h2>${nowOnly.length ? `<p>Better today than in long-term value: ${names(nowOnly)}.</p>` : ''}${laterOnly.length ? `<p>Better in long-term value than today: ${names(laterOnly)}.</p>` : ''}</section>` : ''}
  <section><h2>Strengths and weaknesses by position</h2><p class="note">Points a week from each team’s likely starters, compared with the league average.</p><div class="scroll" tabindex="0" role="region" aria-label="Position strength"><table class="pw-pos"><thead><tr><th scope="col">Team</th>${R.core.map((p) => `<th scope="col">${p}</th>`).join('')}</tr></thead><tbody>${list.map((t) => `<tr><th scope="row"><a href="${url('power', String(t.id))}">${esc(who(t.id))}</a></th>${R.core.map((p) => { const x = t.positions[p]; return `<td class="pw-${x.word.toLowerCase()}">${x.word}<small>${signed(x.gap)}</small></td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>
  <section><h2>Future draft picks</h2>${I.problems.map((p) => `<p class="early"><b>Check this:</b> ${esc(p)}</p>`).join('')}${table([{ h: 'Rank', n: 1, f: (t) => t.rank.picks }, { h: 'Team', f: (t) => `<a href="${url('power', String(t.id))}">${esc(who(t.id))}</a>` }, { h: 'Firsts', n: 1, f: (t) => t.picks0.filter((p) => p.round === 1).length }, { h: 'Seconds', n: 1, f: (t) => t.picks0.filter((p) => p.round === 2).length }, { h: 'Thirds', n: 1, f: (t) => t.picks0.filter((p) => p.round === 3).length }, { h: 'Value', n: 1, f: (t) => t.picks.toFixed(2) }], withPicks(I, R).sort((a, b) => a.rank.picks - b.rank.picks || a.id - b.id), { caption: 'Future draft picks' })}<p class="note" style="margin-top:10px">Covers ${I.years[0]} to ${I.years.at(-1)}. A value of 1 equals the first pick of the ${I.years[0]} draft. ${I.provisional ? `The ${I.years[0]} order is still provisional. ` : ''}<a href="#/draft/picks">See who owns every pick</a></p></section>
  ${method(I)}`;
}
const gap = (d) => (Math.abs(d) < 0.05 ? 'about average' : `${f1(Math.abs(d))} ${d > 0 ? 'above' : 'below'} average`), withPicks = (I, R) => R.teams.map((t) => ({ ...t, picks0: I.teams.find((x) => x.id === t.id).picks }));

const method = (I) => `<section><h2>How it works</h2><div class="pw-facts"><div><h3>Current strength</h3><p class="note">The best legal lineup from players who can start today. Players on injured reserve or the taxi squad are left out. An empty spot counts as a free pickup: the best player left once every team’s starting spots are filled.</p></div><div><h3>Long-term value</h3><p class="note">Half is every quarterback, back, receiver and tight end’s scoring above a free pickup, bench included. Half is draft picks, where each pick is worth ${Math.round(100 * (1 - MODEL.pickFade))}% less than the one before and each later year ${Math.round(100 * (1 - MODEL.yearFade))}% less. Those rates are judgment calls.</p></div><div><h3>Contender, middle or rebuilding</h3><p class="note">Based on current strength only, compared with this league. It describes the roster, not what the manager plans to do. “Close call” means the label changed in more than 30% of the retests.</p></div></div>
  <h3 style="margin-top:28px">What it can’t see</h3><ul>${LIMITS(I).map((x) => `<li>${x}</li>`).join('')}</ul></section>`;

function teamPage(L, I, R, t, who, O) {
  const row = I.rows.get(t.id), mine = I.teams.find((x) => x.id === t.id), P = (id) => esc(L.player(id).n), nm = esc(who(t.id)), best = R.core.filter((p) => t.positions[p].word === 'Strong'), worst = R.core.filter((p) => t.positions[p].word === 'Weak'), blank = t.players.filter((p) => CORE.includes(p.pos) && !Object.keys(p.games).length).length;
  const list = [...t.players].sort((a, b) => b.starts - a.starts || b.ppg - a.ppg), spot = (p) => (p.starts ? 'Best lineup' : p.out ? 'Can’t start now' : 'Bench'), picks = [...mine.picks].sort((a, b) => a.season - b.season || a.round - b.round || a.orig - b.orig);
  const end = seasonFinish(O, t.id), games = row ? row.w + row.l + row.t : 0, pf = row && games ? 1 + [...I.rows.values()].filter((x) => x.pf > row.pf).length : null;
  return `<p><a href="#/power">All power rankings</a></p><h1>${nm}</h1><p>${chip(t, R.early)}</p><p class="lede">${ord(t.rank.overall)} overall. ${outlook(t)}</p>
  <div class="pw-bars" style="max-width:560px;margin-top:20px">${bar('Now', t.score.now)}${bar('Long term', t.score.later, 'pw-later')}</div><p class="note" style="margin-top:12px">A score of 50 is the league average. Power ranking range: ${span(t.range.overall)}. That’s how steady the ranking is, not a season finish.</p>
  <section><h2>Why this ranking</h2><p>${why(t, R.n)}</p><div class="pw-facts"><div><h3>Current strength: ${ord(t.rank.now)}</h3><p>Best lineup of ${f1(t.lineup)} points a week, ${gap(t.lineup - R.mean.lineup)}.${t.holes ? ` ${t.holes} ${t.holes === 1 ? 'spot is' : 'spots are'} better filled by a free pickup.` : ''}</p></div><div><h3>Long-term value: ${ord(t.rank.later)}</h3><p>Player value is ${ord(t.rank.players)} and draft picks are ${ord(t.rank.picks)} of ${R.n}. Ages aren’t included.</p></div>${games ? `<div><h3>Results so far: ${rec(row)}</h3><p>${ord(pf)} in points scored in the ${I.season} regular season. Wins and losses aren’t part of the rankings.</p></div>` : ''}${end ? `<div><h3>${esc(O.season)} finish: ${finishText(end)}</h3><p>${end.kind === 'review' ? `${esc(end.why)} ` : ''}${FINISH(O.season)}</p></div>` : ''}</div></section>
  <section><h2>Positions</h2><p>${best.length ? `Strongest at ${best.join(', ')}.` : 'No position clearly above average.'} ${worst.length ? `Weakest at ${worst.join(', ')}.` : 'No position clearly below average.'}</p>${table([{ h: 'Position', f: (p) => `<b>${p}</b>` }, { h: 'Rating', f: (p) => t.positions[p].word }, { h: 'Rank', n: 1, s: 1, f: (p) => t.positions[p].rank }, { h: 'Gap', n: 1, f: (p) => signed(t.positions[p].gap) }, { h: 'Top players', f: (p) => t.players.filter((x) => x.pos === p).sort((a, b) => b.ppg - a.ppg).slice(0, 3).map((x) => P(x.id)).join(', ') || 'Nobody' }], R.core, { caption: 'Positions' })}<p class="note" style="margin-top:10px">Gap is points a week above or below the league average.</p></section>
  <section><h2>Draft picks it owns</h2>${picks.length ? table([{ h: 'Year', f: (p) => p.season }, { h: 'Round', f: (p) => ord(p.round) }, { h: 'From', f: (p) => (p.orig === t.id ? 'Its own' : esc(who(p.orig))) }], picks, { caption: 'Draft picks' }) : '<p class="note">It has traded away every pick for the years on record.</p>'}</section>
  <section><h2>Roster</h2>${blank ? `<p class="note">${blank} ${blank === 1 ? 'player has' : 'players have'} no scores on record in ${I.season}, so ${blank === 1 ? 'he counts' : 'they count'} as a free pickup. That can undersell rookies and injured players.</p>` : ''}${table([{ h: 'Player', f: (p) => P(p.id) }, { h: 'Position', f: (p) => esc(p.pos) }, { h: 'Points a week', n: 1, f: (p) => f1(p.ppg) }, { h: 'Games', n: 1, s: 1, f: (p) => Object.keys(p.games).length }, { h: 'Role', f: spot }], list, { caption: 'Roster' })}<p class="note" style="margin-top:10px">Points a week are adjusted toward a free pickup when a player has few games.</p></section>
  ${method(I)}`;
}
