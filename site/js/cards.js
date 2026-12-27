// Manager trading cards. The same drawing is shown on the page and saved as an image,
// made entirely in the viewer's browser. Saved copies never include the league name or any other manager.
import { SERIES } from './ui.js';
import { mean, pct, signed } from './engine.js';
import { isRookieDraft } from './draft-rules.js';

// Titles are handed out so that each manager gets the one he or she ranks highest in and no
// title is used twice. Ties go to the earlier title in this list, then the higher Legacy Score.
const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
export function traits(L) {
  const cs = L.careers.filter((c) => c.games), luck = new Map(L.luck().map((x) => [x.m, x])), bench = new Map(L.bench().rows.map((x) => [x.m, x])), deals = new Map(); for (const t of L.trades()) for (const x of t.sides) deals.set(x.m, (deals.get(x.m) ?? 0) + 1);
  const draft = (m) => { const d = L.drafts.filter((q) => q.graded && isRookieDraft(q)).flatMap((q) => q.managers).filter((x) => x.m === m); return d.length ? mean(d.map((x) => x.z)) : null; };
  const upsets = (m) => L.counted.filter((g) => g.w === m && g.prob[m] < 0.5).length, close = (m) => { const c = luck.get(m)?.close; return c && c.w + c.l >= 3 ? c.w / (c.w + c.l) : null; };
  const list = [
    { title: 'The Champion', what: 'championships', f: (c) => c.titles || null, show: (v) => `${v} title${v > 1 ? 's' : ''}` },
    { title: 'The Scorer', what: 'scoring', f: (c) => c.idx, show: (v) => `scores ${v.toFixed(1)}% of the league average` },
    { title: 'The Tactician', what: 'lineup decisions', f: (c) => bench.get(c.m)?.eff ?? null, show: (v) => `${pct(v)} of possible points` },
    { title: 'The Giant Killer', what: 'beating favorites', f: (c) => upsets(c.m) || null, show: (v) => `${v} wins as the underdog` },
    { title: 'The Metronome', what: 'steady weekly scoring', dir: 1, f: (c) => c.cv || null, show: (v) => `scores swing by only ${v.toFixed(1)}%` },
    { title: 'The Closer', what: 'close games', f: (c) => close(c.m), show: (v) => `wins ${pct(v)} of close games` },
    { title: 'The Drafter', what: 'rookie draft grades', f: (c) => draft(c.m), show: (v) => `average draft ${signed(v)} against the field` },
    { title: 'The Dealmaker', what: 'trades made', f: (c) => deals.get(c.m) ?? null, show: (v) => `${v} trade${v > 1 ? 's' : ''}` },
    { title: 'The Charmed One', what: 'good luck', f: (c) => luck.get(c.m)?.index ?? null, show: (v) => `Luck Index ${v.toFixed(0)}` },
    { title: 'The Hard-Luck Case', what: 'bad luck', dir: 1, f: (c) => luck.get(c.m)?.index ?? null, show: (v) => `Luck Index ${v.toFixed(0)}` },
    { title: 'The Overthinker', what: 'points left on the bench', f: (c) => bench.get(c.m)?.avg || null, show: (v) => `leaves ${v.toFixed(1)} points a week on the bench` }];
  const pairs = list.flatMap((t, i) => { const vals = cs.map((c) => ({ m: c.m, v: t.f(c) })).filter((x) => x.v != null); return vals.map((x) => ({ i, t, m: x.m, v: x.v, rank: 1 + vals.filter((y) => (t.dir === 1 ? y.v < x.v - 1e-9 : y.v > x.v + 1e-9)).length, tied: vals.filter((y) => Math.abs(y.v - x.v) <= 1e-9).length > 1, legacy: L.legacyScores.find((y) => y.m === x.m)?.score ?? 0 })); }).sort((a, b) => a.rank - b.rank || a.i - b.i || b.legacy - a.legacy);
  const out = new Map(), used = new Set();
  for (const p of pairs) if (!out.has(p.m) && !used.has(p.i)) { used.add(p.i); out.set(p.m, { title: p.t.title, rank: p.rank, why: `${p.tied ? `Tied for ${p.rank === 1 ? 'first' : ord(p.rank)} in the league` : p.rank === 1 ? 'Leads the league' : `${ord(p.rank)} in the league`} in ${p.t.what}: ${p.t.show(p.v)}.` }); }
  for (const c of cs) if (!out.has(c.m)) out.set(c.m, { title: 'The Competitor', rank: null, why: 'Every other title went to a manager who ranked higher.' });
  return out;
}

export function cardData(L, id, all = traits(L)) {
  const c = L.careerOf(id), m = L.manager(id), leg = L.legacyScores.find((x) => x.m === id); if (!c || !c.games || !leg) return null;
  const play = L.career(id, { type: 'playoff' }), rows = L.rows.filter((r) => r.m === id && r.g), done = rows.filter((r) => r.regularComplete), rec = (x) => `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`;
  const best = [...(done.length ? done : rows)].sort((a, b) => (a.finish ?? a.rank) - (b.finish ?? b.rank) || b.dom - a.dom)[0];
  const place = (r) => (r.champ ? 'champion' : r.finish ? `finished ${ord(r.finish)}` : r.regularComplete ? `${ord(r.rank)} in the regular season` : 'in progress');
  // League records, with everyone who shares them
  const R = L.records(), holders = (x) => [...new Set(x.rows.filter((q) => Math.abs(q.v - x.rows[0].v) < 1e-9).map((q) => q.m))], held = [...R.team, ...R.manager].filter((x) => holders(x).includes(id)), order = ['high', 'wstreak', 'blowout', 'seasonpf', 'bestrec', 'prun', 'seasonavg', 'cw', 'cp', 'cavg', 'cpf'];
  const top = order.map((k) => held.find((x) => x.id === k)).find(Boolean), val = (x) => (x.unit === 'pts' ? x.rows[0].v.toFixed(2) : x.unit === 'pct' ? pct(x.rows[0].v) : x.unit === 'idx' ? x.rows[0].v.toFixed(1) : `${x.rows[0].v} ${x.unit}`), others = top ? holders(top).filter((m2) => m2 !== id) : [];
  // Finals MVPs belong to the manager who started that player in that season's final.
  const mvps = L.finalsBoard.list.filter((f) => f.mvp.m === id).map((f) => ({ season: f.season, name: L.player(f.mvp.pid).n })).sort((a, b) => a.season - b.season), and = (l) => (l.length > 2 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l.join(' and '));
  const won = rows.filter((r) => r.champ).map((r) => r.season), best1 = rows.filter((r) => r.regularComplete && r.rank === 1).map((r) => r.season), high = L.records({ manager: id }).team.find((x) => x.id === 'high')?.rows[0], mvpText = mvps.length ? `Finals MVP${mvps.length > 1 ? 's' : ''}: ${and(mvps.map((x) => `${x.name} (${x.season})`))}` : '';
  const record = (who) => `${others.length ? 'Shares' : 'Holds'} the league record: ${top.title.toLowerCase()} (${val(top)})${others.length ? `, with ${who}` : ''}`;
  const say = (who) => (c.titles ? `Champion in ${and(won)}.${mvpText ? ` ${mvpText}` : ''}` : mvpText ? `${mvpText}, in a final lost` : top ? record(who) : best1.length ? `Best regular-season record in ${and(best1)}` : high ? `Career-high ${high.v.toFixed(2)} points in week ${high.wk}, ${high.season}` : 'Still to come');
  const feat = say(and(others.map((o) => L.manager(o).name))), featSaved = say(others.length === 1 ? 'one other manager' : `${others.length} other managers`);
  const h = L.pairs.filter((p) => p.a === id || p.b === id).map((p) => ({ o: p.a === id ? p.b : p.a, w: p.a === id ? p.all.a : p.all.b, l: p.a === id ? p.all.b : p.all.a, t: p.all.t, heat: p.heat })), rival = [...h].filter((x) => x.heat != null).sort((a, b) => b.heat - a.heat)[0];
  return { id, name: m.name, team: m.teams.at(-1)?.name ?? '', color: SERIES[m.slot] ?? '#8a9ba5', initial: (m.name.match(/[\p{L}\p{N}]/u) ?? ['?'])[0].toUpperCase(), titles: c.titles, seasons: c.seasons, years: rows.length ? (rows[0].season === rows.at(-1).season ? rows[0].season : `${rows[0].season} to ${rows.at(-1).season}`) : '', trait: all.get(id), score: leg.score, level: leg.level.label, regular: leg.regular, playoff: leg.playoff,
    stats: [['Career record', rec(c)], ['Playoff record', play.games ? rec(play) : 'None yet'], ['Championships', String(c.titles)], ['Points scored', c.pf.toLocaleString('en-US', { maximumFractionDigits: 0 })], ['Points a week', c.avg.toFixed(2)], ['Regular-season rating', leg.regular.toFixed(1)], ['Playoff rating', leg.playoff == null ? 'Not yet' : leg.playoff.toFixed(1)]],
    best: best ? `${best.season}: ${rec(best)}, ${place(best)}` : 'None yet', bestLabel: done.length ? 'Best season' : 'This season', feat, featSaved, mvps, holders: top ? holders(top) : [],
    // A team name that contains the league's name is left off saved copies.
    teamSaved: (() => { const t = m.teams.at(-1)?.name ?? '', k = (v) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return k(L.name ?? '').length > 2 && k(t).includes(k(L.name)) ? '' : t; })(), rival: rival ? `${L.manager(rival.o).name}, ${rec(rival)}` : 'None yet' };
}

// ---- Drawing ---------------------------------------------------------------------------------------
const xml = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f\ufffe\uffff]/g, ' ').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cut = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : a.join(''); };
const wrap = (s, n, max) => { const out = ['']; for (const w of String(s).split(/\s+/)) { const c = cut(w, n); if (out.at(-1) && [...(out.at(-1) + ' ' + c)].length > n) out.push(c); else out[out.length - 1] = (out.at(-1) ? out.at(-1) + ' ' : '') + c; } return out.length > max ? [...out.slice(0, max - 1), cut(out.slice(max - 1).join(' '), n)] : out; };
const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif", COND = "'Avenir Next Condensed','Roboto Condensed','Arial Narrow',system-ui,sans-serif";
const text = (x, y, s, size, { w = 400, fill = '#f1f4ef', a = 'start', f = FONT } = {}) => `<text x="${x}" y="${y}" font-family="${f}" font-size="${size}" font-weight="${w}" text-anchor="${a}" style="fill:${fill};font:${w} ${size}px ${f}">${xml(s)}</text>`;
const fit = (s, width, max, k = 0.56) => Math.min(max, Math.floor(width / (Math.max(1, [...s].length) * k)));
export const CARD = { w: 360, h: 504 };

function frame(d, key, inner, label) {
  const edge = d.titles ? '#f0c24b' : '#dfe8e0';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD.w} ${CARD.h}" width="${CARD.w}" height="${CARD.h}" role="img" aria-label="${xml(label)}"><defs><clipPath id="${key}"><rect x="12" y="12" width="336" height="480" rx="10"/></clipPath></defs><rect width="360" height="504" rx="18" fill="${edge}"/>${d.titles ? '<rect x="5" y="5" width="350" height="494" rx="14" fill="none" stroke="#8a6a17" stroke-width="1.5"/>' : ''}<g clip-path="url(#${key})">${inner}</g></svg>`;
}
// saved = true draws the copy that leaves the site: no other manager's name, no league name.
export function cardFront(d, saved = false) {
  const key = `f${d.id.replace(/\W/g, '')}`, dark = shade(d.color, 0.42), mid = shade(d.color, 0.72), name = cut(d.name, 22), size = fit(name, 306, 40);
  const lines = Array.from({ length: 9 }, (_, i) => `<path d="M${-120 + i * 74} 400L${60 + i * 74} 0h37L${-83 + i * 74} 400z" fill="${mid}"/>`).join('');
  const ball = `<g transform="translate(180 205) rotate(-28)"><ellipse rx="150" ry="88" fill="${dark}"/><ellipse rx="150" ry="88" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="3"/><path d="M-104 -62Q-88 0 -104 62M104 -62Q88 0 104 62" fill="none" stroke="#ffffff" stroke-opacity=".35" stroke-width="7"/></g>`;
  const stars = d.titles ? text(340, 72, `${'★'.repeat(Math.min(d.titles, 5))}`, 22, { fill: '#f0c24b', a: 'end' }) : '';
  return frame(d, key, `<rect width="360" height="504" fill="${d.color}"/>${lines}${ball}${text(180, 272, d.initial, 190, { w: 800, a: 'middle', f: COND })}
  <path d="M12 12h104v74q0 14-14 14H12z" fill="#0c1820"/>${text(62, 62, d.score.toFixed(0), 44, { w: 800, a: 'middle', f: COND })}${text(62, 84, 'Legacy Score', 13, { a: 'middle', fill: '#c5d2d9' })}
  <rect x="${d.seasons === 1 ? 238 : 226}" y="22" width="${d.seasons === 1 ? 110 : 122}" height="28" fill="#0c1820"/>${text(340, 41, d.seasons === 1 ? 'Rookie card' : d.years, 14, { w: 600, a: 'end' })}${stars}
  <path d="M0 366L360 336V504H0z" fill="#0c1820"/><path d="M0 366L360 336v7L0 373z" fill="${d.titles ? '#f0c24b' : '#ffffff'}"/>
  ${text(28, 416, name, size, { w: 800, f: COND })}${text(28, 440, cut(saved ? d.teamSaved : d.team, 36), 15, { fill: '#c5d2d9' })}${text(28, 474, d.trait.title, 21, { w: 700, fill: d.titles ? '#f0c24b' : '#f1f4ef', f: COND })}`, `Trading card, front: ${d.name}, ${d.trait.title}, Legacy Score ${d.score.toFixed(0)}`);
}
export function cardBack(d, saved = false) {
  const key = `b${d.id.replace(/\W/g, '')}`, name = cut(d.name, 24); let y = 122;
  const stats = d.stats.map(([k, v]) => { const s = `${text(28, y, k, 14, { fill: '#a3b5bf' })}${text(332, y, v, 16, { w: 700, a: 'end' })}<path d="M28 ${y + 8}H332" stroke="#2a4250"/>`; y += 26; return s; }).join('');
  const block = (label, value, max) => { const l = wrap(value, 42, max), s = `${text(28, y, label, 13, { fill: '#a3b5bf' })}${l.map((t, i) => text(28, y + 18 + i * 17, t, 14.5, { w: 600 })).join('')}`; y += 28 + l.length * 17; return s; }; y += 4;
  const rest = `${block(d.bestLabel, d.best, 1)}${block('Signature achievement', saved ? d.featSaved : d.feat, 3)}${saved ? '' : block('Top rival', d.rival, 1)}`;
  return frame(d, key, `<rect width="360" height="504" fill="#0c1820"/><rect width="360" height="88" fill="${shade(d.color, 0.55)}"/>${text(28, 54, name, fit(name, 304, 30), { w: 800, f: COND })}${text(28, 76, `${d.trait.title}, ${d.years}`, 14, { fill: '#ffffff' })}${stats}${rest}${text(28, 482, `Evidence: ${d.level}. ${d.seasons} season${d.seasons === 1 ? '' : 's'} on record.`, 12, { fill: '#a3b5bf' })}`, `Trading card, back: ${d.name}. ${d.stats.map((s) => s.join(' ')).join(', ')}. ${d.bestLabel} ${d.best}. ${saved ? d.featSaved : `${d.feat}. Top rival ${d.rival}`}`);
}

// Turns one or two card sides into a PNG, on this device only.
export async function cardImage(svgs, scale = 3) {
  const gap = 24, c = document.createElement('canvas'); c.width = (CARD.w * svgs.length + gap * (svgs.length - 1)) * scale; c.height = CARD.h * scale; const g = c.getContext('2d');
  for (const [i, svg] of svgs.entries()) { const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode(); g.drawImage(img, i * (CARD.w + gap) * scale, 0, CARD.w * scale, CARD.h * scale); }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/png'));
}
