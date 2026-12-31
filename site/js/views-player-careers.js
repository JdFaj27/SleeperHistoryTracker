// Pages for player careers and championship rings.
import { esc, f2, honorList, hooks, kit, ord, table, url } from './ui.js';
import { careerBook, CAREER_RULES } from './player-careers.js';

const none = (t) => `<p class="note">${t}</p>`, plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const opts = (l, cur) => l.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
const STATE = { confirmed: 'Confirmed', provisional: 'Provisional', held: 'On hold', open: 'Not decided' }, state = (s) => `<span class="rs ${s}">${STATE[s]}</span>`;
const WEEK = { complete: 'Complete', partial: 'Incomplete', missing: 'Missing', upcoming: 'Not played yet' };

// The saved Sleeper originals are opened once, when a career page is first visited, and kept
// in memory only. Without them the pages still work, but say what they can't show.
export function careerStore(app) {
  let of = null, book = null, archive, busy = false; const S = { problem: '' };
  S.get = (redraw) => {
    if (archive === undefined) { if (!busy) { busy = true; app.archive().then((a) => { archive = a; }, () => { archive = null; S.problem = 'The saved Sleeper originals couldn’t be opened, so these numbers come from the smaller league file. Players without points are missing.'; }).then(() => { busy = false; if (/^#\/(careers?|rings|players?)(\/|$)/.test(location.hash)) redraw(); }); } return null; }
    if (of !== app.L) { of = app.L; book = careerBook(app.L, archive); } return book;
  };
  return S;
}
const wait = (h) => `<h1>${h}</h1><p class="lede" role="status">Checking which records are available…</p>`;
const warn = (S, B) => {
  const by = new Map(); for (const c of B.coverage) for (const x of c.gaps) by.set(x, [...(by.get(x) ?? []), c.season]);
  const g = [...by].map(([x, y]) => `${y.length > 2 && y.length === y.at(-1) - y[0] + 1 ? `${y[0]} to ${y.at(-1)}` : y.join(', ')}: ${x}`); if (!S.problem && !g.length) return '';
  return `<p class="early" style="margin:18px 0 0"><b>Incomplete records.</b> ${esc([S.problem, ...g].filter(Boolean).join(' '))} A plus sign means “at least”. Nothing missing is counted as zero.</p>`;
};
// "+" marks a minimum. Unknown is written out, never shown as 0.
const n0 = (v, whole) => `${v}${whole ? '' : '+'}`, pts = (v, unknown, whole) => (v == null ? '<span class="sub">Unknown</span>' : `${f2(v)}${unknown || !whole ? '+' : ''}`);
const who = (K, L, m) => (m && L.managers.has(m) ? K.plain(m) : 'an unknown team');
const link = (c) => `<a href="${url('career', c.pid)}">${esc(c.name)}</a> <span class="sub">${esc(c.pos)}${c.twin ? `, ID ${esc(c.pid)}` : ''}</span>`;
const day = (at) => (at ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

// The one ring table. Player careers and Greatest players both show it.
const split = (l) => ['confirmed', 'provisional'].map((k) => [l.filter((r) => r.state === k).length, k]).filter(([n]) => n).map(([n, k]) => `${n} ${k}`).join(', ');
const ringCols = (K, L) => [{ h: 'Rank', n: 1, f: (x) => x.rank }, { h: 'Player', f: (x) => link(x.c) }, { h: 'Rings', n: 1, f: (x) => `<b>${x.v}</b>` }, { h: 'Status', f: (x) => split(x.hits) }, { h: 'Won with', s: 1, f: (x) => x.hits.map((r) => `${who(K, L, r.m)} <span class="sub">${r.season}</span>`).join(', ') }];
const ringEmpty = (B, { season, position, manager, name }) => {
  const t = B.titles.filter((x) => !season || x.season === String(season)), held = t.filter((x) => x.state === 'held').map((x) => x.season); if (season && +season < B.from) return `Rings begin with the ${B.from} season.`;
  if (t.some((x) => ['provisional', 'confirmed'].includes(x.state)) && (position || manager || name)) return 'No player matches. Try fewer filters.'; return held.length ? `Rings for ${held.join(', ')} are on hold because the records disagree. <a href="#/rings">See the checks</a>` : 'No championship has been decided yet.';
};
export const RING_NOTE = 'Everyone on the champion’s roster when the final ended: starters, bench, injured reserve and taxi squad, with or without points.';
// The ring board on Greatest players, or a waiting message while the records are opened.
export function ringBoard(L, S, F, limit, redraw) {
  const B = S?.get(redraw), wait = none('Checking which records are available…'); if (!B) return { html: wait, total: 0 };
  const K = kit(L), rows = B.board('rings', F), cols = ringCols(K, L); cols.splice(3, 0, { h: 'Started the final', n: 1, s: 1, f: (x) => x.hits.filter((r) => r.role === 'Starter').length });
  return { html: `${warn(S, B)}${rows.length ? table(cols, rows.slice(0, limit), { caption: 'Championship rings' }) : none(ringEmpty(B, F))}`, total: rows.length };
}
// A player's ring count for his older page. null while the records are opened.
export function ringCount(S, pid, redraw) { const B = S?.get(redraw); if (!B) return null; const l = B.career(pid)?.rings ?? []; return { n: l.length, provisional: l.some((r) => r.state === 'provisional') }; }

function weeksTable(B) {
  return `<section><h2>What’s on record</h2><p class="note">Checked before any total is added up. History begins with the ${B.from} fantasy season.</p>${table([{ h: 'Fantasy season', f: (c) => `${c.season}${c.live ? ' <span class="sub">in progress</span>' : ''}` },
    { h: 'Weeks', f: (c) => `<div class="wks">${c.weeks.map((w) => `<span class="w-${w.status}" data-tip="${esc(`Week ${w.wk}: ${WEEK[w.status]}${w.notes.length ? `\n${w.notes.join('\n')}` : ''}`)}">${w.wk}</span>`).join('')}</div>` }, { h: 'Moves', n: 1, s: 1, f: (c) => c.moves }, { h: 'Injured reserve and taxi', s: 1, f: (c) => ({ yes: 'Counted in weekly rosters', no: 'Left out by Sleeper', mixed: 'Unclear', untested: 'Not known yet' })[c.feed] }], B.coverage, { caption: 'Records by season' })}
  <p class="wkey sub"><span><span class="wks"><span class="w-complete">1</span></span>Complete</span><span><span class="wks"><span class="w-partial">1</span></span>Incomplete</span><span><span class="wks"><span class="w-missing">1</span></span>Missing</span><span><span class="wks"><span>1</span></span>Not played yet</span></p></section>`;
}
const HOW = [['Fantasy season', 'A season in this league. A player gets credit with a team if he was on its roster for at least one regular-season or championship-bracket week, started or not. A year with two teams is still one fantasy season. This is not his NFL experience, which this site doesn’t track.'], ['Weeks rostered', 'Regular-season and championship-bracket weeks on a roster in this league, once per week, whether he started or not.'], ['Fantasy start', 'A week in the starting lineup in the regular season or championship bracket, even if he didn’t play.'], ['Consolation games', 'Never counted, including the third-place game. They add nothing to starts, points, averages, weeks rostered, fantasy seasons, fantasy teams or any leaderboard.'],
  ['Games played', 'Whether he took the field in the NFL. The league file doesn’t record it. A score other than zero shows he played. A zero could mean he played and scored nothing or that he sat out, so it stays unknown.'], ['Fantasy points', 'Points scored while starting. Points on the bench are shown separately.'], ['Points per start', `Fantasy points divided by the starts with a known score. The leaderboard needs ${CAREER_RULES.minStarts} starts.`], ['Fantasy teams', 'Different managers. Commissioner corrections, such as merged accounts and midseason handovers, are followed.'],
  ['Championship ring', 'Everyone on the champion’s roster at the end of the final’s last week: starters, bench, injured reserve and taxi squad. One ring per season, even for a two-week final.'], ['Championship appearance', 'On either finalist’s roster at that point, win or lose.'], ['Provisional', 'The champion is known, but not every check has passed. The Rings page lists them.'],
  ['What can’t be shown', 'Past injured-reserve and taxi weeks, daily roster changes, offseason moves made while the league isn’t being imported, and anything before the first season on record.']];
const how = () => `<section><h2>How it’s counted</h2><dl class="defs">${HOW.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></section>`;

const F = { board: 'rings', name: '', position: '', manager: '', hideDef: false, all: false };
export function careersView(L, S, redraw) {
  const B = S.get(redraw), H = 'Player careers'; if (!B) return wait(H);
  const K = kit(L), all = [...B.careers.values()], pos = [...new Set(all.map((c) => c.pos))].filter(Boolean).sort(), w = B.whole, rw = B.rosterWhole;
  const body = () => {
    const X = B.BOARDS[F.board], rows = B.board(F.board, { name: F.name, position: F.position || null, manager: F.manager || null, defenses: !F.hideDef }), shown = F.all ? rows : rows.slice(0, 25), val = (x) => ({ points: () => pts(x.v, x.c.unknown, w), average: () => f2(x.v), rings: () => x.v, finals: () => x.v, starts: () => n0(x.v, w), seasons: () => n0(x.v, rw), teams: () => n0(x.v, rw) })[F.board]();
    const cols = F.board === 'rings' ? ringCols(K, L) : [{ h: 'Rank', n: 1, f: (x) => x.rank }, { h: 'Player', f: (x) => link(x.c) }, { h: X.short, n: 1, f: (x) => `<b>${val(x)}</b>` }];
    if (F.board === 'finals') cols.push({ h: 'Won', n: 1, f: (x) => x.hits.filter((r) => r.won).length });
    if (F.board !== 'starts') cols.push({ h: 'Starts', n: 1, s: 1, f: (x) => n0(x.c.starts, w) }); if (!['points', 'average'].includes(F.board)) cols.push({ h: 'Points', n: 1, s: 1, f: (x) => pts(x.c.pts, x.c.unknown, w) });
    if (!['rings'].includes(F.board)) cols.push({ h: 'Managers', s: 1, f: (x) => x.c.teams.map((m) => who(K, L, m)).join(', ') });
    const empty = F.board === 'rings' ? ringEmpty(B, F) : F.name || F.position || F.manager ? 'No player matches. Try fewer filters.' : F.board === 'finals' ? 'No championship has been decided yet.' : F.board === 'average' ? `Nobody has ${CAREER_RULES.minStarts} starts with a known score yet.` : 'Nothing on record yet.';
    return `<h2>${X.title}</h2>${['rings', 'finals'].includes(F.board) && F.manager ? `<p class="note">Only those with ${who(K, L, F.manager)}.</p>` : ''}${rows.length ? table(cols, shown, { caption: X.title }) : none(empty)}${rows.length > shown.length ? `<p style="margin-top:14px"><button class="btn" id="cmore">Show all ${rows.length}</button></p>` : ''}`;
  };
  const paint = () => { document.getElementById('cres').innerHTML = body(); hooks.splice(0).forEach((f) => f()); more(); }, more = () => document.getElementById('cmore')?.addEventListener('click', () => { F.all = true; paint(); });
  hooks.push(() => {
    more(); document.querySelectorAll('.cf').forEach((e) => e.addEventListener(e.type === 'text' ? 'input' : 'change', () => { F[e.name] = e.type === 'checkbox' ? e.checked : e.value; F.all = false; paint(); }));
    document.querySelectorAll('.cb').forEach((b) => b.addEventListener('click', () => { F.board = b.dataset.b; F.all = false; document.querySelectorAll('.cb').forEach((o) => o.setAttribute('aria-pressed', o === b)); paint(); }));
  });
  return `<h1>${H}</h1><p class="lede">Every player who has been on a roster in this league since ${B.from}: who had him, what he did, and which titles he was part of. <a href="#/rings">See the championship rosters</a></p>${warn(S, B)}
  <div class="sugs tabs" style="margin-top:22px" role="group" aria-label="Leaderboard">${Object.entries(B.BOARDS).map(([k, b]) => `<button class="cb" data-b="${k}" aria-pressed="${k === F.board}">${b.title}</button>`).join('')}</div>
  <div class="filters"><label>Player<input type="text" class="cf" name="name" value="${esc(F.name)}" placeholder="Search by name" autocomplete="off"></label><label>Position<select class="cf" name="position">${opts([['', 'All positions'], ...pos.map((p) => [p, p === 'DEF' ? 'Team defenses' : p])], F.position)}</select></label><label>Manager<select class="cf" name="manager">${opts([['', 'All managers'], ...L.ids.map((m) => [m, L.manager(m).name])], F.manager)}</select></label><label class="tick"><input type="checkbox" class="cf" name="hideDef"${F.hideDef ? ' checked' : ''}>Hide team defenses</label></div>
  <section id="cres" style="margin-top:20px" aria-live="polite">${body()}</section>${weeksTable(B)}${how()}`;
}

function eventText(K, L, e) {
  const to = who(K, L, e.to?.m), from = who(K, L, e.from?.m);
  switch (e.kind) {
    case 'draft': return `Drafted by ${to}${e.rd ? `, round ${e.rd}` : ''}${e.no ? `, ${ord(e.no)} overall` : ''}`;
    case 'keeper': return `Kept by ${to}`;
    case 'trade': return e.from && e.to ? `Traded from ${from} to ${to}` : e.to ? `Traded to ${to}` : `Traded away by ${from}`;
    case 'commissioner': return e.from && e.to ? `Moved by the commissioner from ${from} to ${to}` : e.to ? `Added to ${to} by the commissioner` : `Removed from ${from} by the commissioner`;
    case 'add': return e.how === 'waiver' ? `Claimed off waivers by ${to}${e.bid != null ? `, bid ${e.bid}` : ''}` : `Added by ${to} as a free agent`;
    case 'drop': return `Dropped by ${from}`;
    default: {
      const when = e.offseason ? ' in the offseason' : '';
      if (!e.to) return `No longer with ${from}${when}. No transaction is on record.`;
      if (e.from) return `Moved from ${from} to ${to}${when}. No transaction is on record.`;
      return e.opening ? `With ${to} in the first week on record. How that began isn’t recorded.` : `With ${to}${when}. No transaction is on record.`;
    }
  }
}

export function careerView(L, S, pid, redraw) {
  const B = S.get(redraw); if (!B) return wait('Player career');
  const c = B.career(pid), K = kit(L); if (!c) return `<h1>Player not found</h1><p>No roster, draft or move since ${B.from} includes this player. <a href="#/careers">See all player careers</a></p>`;
  const w = c.whole, rw = c.rosterWhole, left = c.other.weeks ? `Consolation weeks, not counted: ${c.other.weeks}. ` : '', d = (k, v, tip) => `<div><dt${tip ? ` data-tip="${esc(tip)}"` : ''}>${k}</dt><dd>${v}</dd></div>`;
  const rings = c.rings.length ? `<ul class="rings">${c.rings.map((r) => `<li><span class="ring ${r.state === 'confirmed' ? '' : 'p'}" aria-hidden="true">${r.season}</span><div><p><b>${r.season}</b> with ${who(K, L, r.m)}</p><p class="sub">${esc(r.team ?? '')}. ${r.role}. <a href="${url('rings', r.season)}">${STATE[r.state]}</a></p></div></li>`).join('')}</ul>` : none('No championship ring yet.');
  // Championships join the timeline after the last week of the final.
  const items = c.events.map((e) => ({ season: e.season, wk: e.wk, cls: e.kind === 'unrecorded' ? 'gap' : '', when: e.wk ? `${e.season}, week ${e.wk}${e.at ? `, ${day(e.at)}` : ''}` : `${e.season} draft${e.at ? `, ${day(e.at)}` : ''}`, html: eventText(K, L, e) }));
  for (const f of c.finals) { const t = B.titles.find((x) => x.season === f.season), wk = t.weeks?.at(-1) ?? 18, i = items.findLastIndex((x) => +x.season < +f.season || (x.season === f.season && x.wk <= wk)); items.splice(i + 1, 0, { season: f.season, wk, cls: f.won ? 'win' : '', when: `${f.season}, week ${wk}`, html: f.won ? `Championship ring with ${who(K, L, f.m)} ${state(f.state)}` : `Lost the final with ${who(K, L, f.m)}` }); }
  const lines = c.lines.flatMap((s) => s.teams.map((t) => ({ ...t, season: s.season, live: B.coverage.find((x) => x.season === s.season).live, ok: s.whole })));
  return `<h1>${esc(c.name)}</h1><p class="lede">${c.def ? 'Team defense' : esc(c.pos)}. ${c.drafted ? `Drafted by ${who(K, L, c.drafted.to?.m)} in ${c.drafted.season}.` : c.firstTeam ? `Not drafted in this league. First with ${who(K, L, c.firstTeam.m)}.` : 'Not drafted in this league.'}</p>${warn(S, B)}
  <dl class="stats four">${d(`Rings${c.provisional ? ' (provisional)' : ''}`, c.rings.length, `${c.confirmed} confirmed, ${c.provisional} provisional`)}${d('Fantasy starts', n0(c.starts, w))}${d('Fantasy points', pts(c.pts, c.unknown, w), 'Scored while starting')}${d('Points per start', c.avg == null ? 'None' : f2(c.avg))}${d('Fantasy seasons', n0(c.seasons.length, rw), 'Seasons on a roster in this league, not years in the NFL')}${d('Fantasy teams', n0(c.teams.length, rw))}${d('Finals', c.finals.length, 'On a finalist’s roster, win or lose')}${d('Weeks rostered', n0(c.rostered, rw))}</dl>
  <p class="note" style="margin-top:18px">${c.rostered ? `On the bench: ${pts(c.benchPts, c.benchUnknown, w)} points in ${plural(c.bench, 'week')}. ${left}NFL games played while rostered: at least ${c.played.sure}${c.played.unknown ? `, with ${c.played.unknown} unknown` : ''}.${c.unknown ? ` ${plural(c.unknown, 'start')} had no score on record.` : ''}${c.disputed ? ` ${plural(c.disputed, 'start')} listed by two teams and not counted.` : ''}` : `${left}Not on a roster for any week that counts yet.`}</p>
  <section><h2>Championship rings</h2>${rings}</section>
  <section><h2>Accomplishments</h2>${honorList(L, c.pid)}</section>
  <section><h2>Season by season</h2>${lines.length ? table([{ h: 'Fantasy season', f: (x) => `<a href="${url('season', x.season)}">${x.season}</a>${x.live ? ' <span class="sub">so far</span>' : ''}` }, { h: 'Team', f: (x) => `${who(K, L, x.m)} <span class="sub">${esc(x.name ?? '')}</span>` }, { h: 'Weeks', n: 1, f: (x) => n0(x.rostered, x.ok) }, { h: 'Starts', n: 1, f: (x) => n0(x.starts, x.ok) }, { h: 'Points', n: 1, f: (x) => pts(x.pts, x.unknown, x.ok) }, { h: 'Per start', n: 1, s: 1, f: (x) => (x.avg == null ? '' : f2(x.avg)) }, { h: 'Bench points', n: 1, s: 1, f: (x) => pts(x.benchPts, x.benchUnknown, x.ok) }], lines, { caption: 'Season by season' }) : none('No week that counts on a roster yet.')}</section>
  <section><h2>Career timeline</h2><ol class="line">${items.map((x) => `<li class="${x.cls}"><p>${x.html}</p><p class="sub">${x.when}</p></li>`).join('')}</ol></section>
  <p class="note" style="margin-top:20px">Sleeper player ID ${esc(c.pid)}. Position is Sleeper’s current listing. ${B.careers.get(c.pid).rows.length ? `<a href="${url('player', c.pid)}">See week-by-week scores</a>. ` : ''}<a href="#/careers">See how everything is counted</a>.</p>`;
}

export function ringsView(L, S, season, redraw) {
  const B = S.get(redraw); if (!B) return wait('Championship rings');
  const K = kit(L), list = [...B.titles].reverse(), ORDER = ['Starter', 'Bench', 'Bench or taxi squad', 'Not starting', 'Injured reserve', 'Taxi squad'], name = (pid) => B.career(pid) ?? { pid, name: L.player(pid).n, pos: L.player(pid).p };
  const one = (t) => (t.state === 'open' ? `<section><h2>${t.season}</h2><p>${esc(t.note)}</p></section>` : `<section><h2>${t.season}: ${K.name(t.m)}</h2><p>${esc(t.team ?? '')}. ${state(t.state)}${t.state === 'held' ? `. No rings are awarded while this is open. ${esc(t.note)}` : t.state === 'provisional' ? '. Rings stay provisional until every check below has passed.' : ''}</p>
  <div class="cols" style="margin-top:20px"><section><h3>${t.state === 'held' ? 'Roster on record' : `Ring winners (${t.members.length})`}</h3>${t.members.length ? table([{ h: 'Player', f: (x) => link(name(x.pid)) }, { h: 'Role', f: (x) => x.role }], [...t.members].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role)), { caption: `${t.season} championship roster` }) : none('No roster is on record.')}${t.disputed.length ? `<p class="note" style="margin-top:12px"><b>Not awarded:</b> ${t.disputed.map((x) => link(name(x.pid))).join(', ')}. The records disagree about whether they were on the roster.</p>` : ''}</section>
  <section><h3>Checks</h3><ul class="chk">${t.checks.map((x) => `<li><span class="lv ${x.ok ? 'ok' : x.bad ? 'fail' : 'warn'}">${x.ok ? 'Passed' : x.bad ? 'Conflict' : 'Waiting'}</span><div><p>${x.name}</p><p class="sub">${esc(x.detail)}</p></div></li>`).join('')}</ul></section></div></section>`);
  const shown = season ? list.filter((t) => t.season === season) : list;
  return `<h1>Championship rings</h1><p class="lede">Everyone on the champion’s roster when the final ended earns a ring, started or not. <a href="${season ? '#/rings' : '#/careers'}">${season ? 'See every season' : 'See player careers'}</a></p>${warn(S, B)}${shown.length ? shown.map(one).join('') : none(season ? 'That season is not on record.' : `Rings begin with the ${B.from} season.`)}<p class="note" style="margin-top:28px">Injured-reserve and taxi roles come from the last saved roster, because past roles aren’t recorded.</p>`;
}
