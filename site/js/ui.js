// Shared display helpers and the small SVG charts. No chart library needed.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const f2 = (x) => (x == null ? '' : x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const f1 = (x) => (x == null ? '' : x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const p3 = (x) => (x == null ? '' : x >= 1 ? '1.000' : x.toFixed(3).replace(/^0/, ''));
export const rec = (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`;
// A player's honors, the same list on every page that shows them.
export const honorList = (L, pid) => { const K = kit(L), l = L.honorsOf(pid); return l.length ? `<ul class="reclist">${l.map((x) => `<li><span class="big">${x.season}</span><div><b>${esc(x.title)}</b>${x.tied ? ' <span class="sub">(tied)</span>' : ''}<br><span class="sub">${f2(x.p)} points${x.key === 'finals' ? ' in the final' : ''}, with ${x.ms.map(K.plain).join(', ')}</span></div></li>`).join('')}</ul>` : '<p class="note">None yet. League MVP and the All-Fantasy team are named when a season ends.</p>'; };
export const ord = (n) => (n == null ? '' : n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
export const url = (...p) => '#/' + p.map(encodeURIComponent).join('/');

export function kit(L) {
  const color = (id) => SERIES[L.manager(id).slot] ?? '#8a9ba5', name = (id) => esc(L.manager(id).name);
  const av = (id, cls = '') => { const m = L.manager(id), i = esc((m.name.match(/[\p{L}\p{N}]/u) ?? ['?'])[0].toUpperCase()); return `<span class="av ${cls}" style="--c:${color(id)}" aria-hidden="true">${/^[a-f0-9]{8,64}$/i.test(m.avatar ?? '') ? `<img src="https://sleepercdn.com/avatars/thumbs/${m.avatar}" alt="" loading="lazy" data-i="${i}">` : i}</span>`; };
  const mgr = (id) => `<a class="mgr" href="${url('manager', id)}">${av(id)}<span>${name(id)}</span></a>`;
  return { color, name, av, mgr, plain: (id) => `<a href="${url('manager', id)}">${name(id)}</a>`, cups: (n) => (n ? `<span class="cup">${n} title${n > 1 ? 's' : ''}</span>` : '') };
}

// The small “i” beside a number. It opens the explanation on the same page (see explain.js).
export const WHY = { luck: 'Luck', legacy: 'the Legacy Score', dominant: 'this index' };
export const whyBtn = (k) => `<button type="button" class="why-btn" data-open="${k}" aria-label="How ${WHY[k]} works"><span class="why-i" aria-hidden="true">i</span></button>`;

// cols: [{h, f(row) -> html, v(row) -> sort value, n: numeric, tip, info: explanation to open}]
export function table(cols, rows, { sort = null, rowClass, caption } = {}) {
  const id = 't' + Math.random().toString(36).slice(2, 9), cur = { i: sort?.i ?? null, d: sort?.d ?? -1 };
  const body = () => { const r = [...rows]; if (cur.i != null) { const v = cols[cur.i].v; r.sort((a, b) => { const x = v(a), y = v(b); if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * cur.d; }); } return r.map((x) => `<tr${rowClass?.(x) ? ` class="${rowClass(x)}"` : ''}>${cols.map((c) => `<td class="${c.n ? 'n' : ''} ${c.s ? 'hide-s' : ''}">${c.f(x)}</td>`).join('')}</tr>`).join(''); };
  const head = () => cols.map((c, i) => `<th scope="col" class="${c.n ? 'n' : ''} ${c.s ? 'hide-s' : ''}"${cur.i === i ? ` aria-sort="${cur.d < 0 ? 'descending' : 'ascending'}"` : ''}${c.tip ? ` data-tip="${esc(c.tip)}"` : ''}>${c.v ? `<button type="button" data-c="${i}">${c.h}</button>` : c.h}${c.info ? whyBtn(c.info) : ''}</th>`).join('');
  hooks.push(() => { const t = document.getElementById(id); t?.addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (!b) return; const i = +b.dataset.c; cur.d = cur.i === i ? -cur.d : cols[i].n ? -1 : 1; cur.i = i; t.tHead.rows[0].innerHTML = head(); t.tBodies[0].innerHTML = body(); t.querySelector(`button[data-c="${i}"]`)?.focus(); }); });
  return `<div class="scroll" tabindex="0" role="region" aria-label="${esc(caption ?? 'Table')}"><table id="${id}"><thead><tr>${head()}</tr></thead><tbody>${body()}</tbody></table></div>`;
}
export const hooks = []; // run once after the page is in the document

// Horizontal bars. items: [{label(html), v, text, color, tip}]. base = value where bars start.
export function bars(items, { base = 0, min, max, unit = '' } = {}) {
  const vs = items.map((x) => x.v), lo = Math.min(base, min ?? Math.min(...vs)), hi = Math.max(base, max ?? Math.max(...vs)), span = hi - lo || 1, neg = lo < base;
  const L0 = neg ? 14 : 0, W = neg ? 72 : 82, X = (v) => L0 + ((v - lo) / span) * W;
  return `<div class="hb">${items.map((x) => { const a = X(Math.min(x.v, base)), w = Math.max(0.4, X(Math.max(x.v, base)) - a), n = x.v < base; return `<div>${x.label}</div><div class="t" data-tip="${esc(x.tip ?? x.text + unit)}">${neg ? `<u style="left:${X(base)}%"></u>` : ''}<i class="${n ? 'neg' : ''}" style="left:${a}%;width:${w}%;background:${x.color ?? '#338ced'}"></i><em style="${n ? `right:${100 - a}%;margin-right:6px` : `left:${a + w}%;margin-left:6px`}">${esc(x.text)}</em></div>`; }).join('')}</div>`;
}

// Multi-line chart with one hover column per x position. Unselected lines stay gray.
export function lines(series, xs, { fmt = (v) => v.toFixed(0), ref, height = 300, ticks, whole = false, narrow = innerWidth < 640 } = {}) {
  const W = narrow ? (innerWidth < 640 ? 400 : 540) : 860, H = height, l = 44, r = narrow ? 84 : 120, t = 12, b = 28, all = series.flatMap((s) => s.pts.filter((p) => p != null)); if (!all.length) return '<p class="note">No finished weeks yet.</p>';
  let lo = Math.min(...all, ref ?? Infinity), hi = Math.max(...all, ref ?? -Infinity); const pad = (hi - lo || 1) * 0.08; lo -= pad; hi += pad;
  const X = (i) => l + (xs.length < 2 ? (W - l - r) / 2 : (i / (xs.length - 1)) * (W - l - r)), Y = (v) => t + ((hi - v) / (hi - lo)) * (H - t - b);
  const path = (p) => { let d = '', pen = false; p.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; }); return d; };
  const lo0 = lo + pad, hi0 = hi - pad, unit = Math.max(1, Math.ceil((hi0 - lo0) / 4)), grid = whole ? Array.from({ length: Math.floor((hi0 - lo0) / unit + 1e-9) + 1 }, (_, k) => lo0 + k * unit) : [0, 1, 2, 3, 4].map((k) => lo + pad + ((hi - lo - 2 * pad) * k) / 4), on = series.filter((s) => s.on), off = series.filter((s) => !s.on);
  const ends = on.map((s) => { let i = s.pts.length - 1; while (i >= 0 && s.pts[i] == null) i--; return { s, i, y: Y(s.pts[i]) }; }).filter((e) => e.i >= 0).sort((a, c) => a.y - c.y); ends.forEach((e, k) => { e.ly = k ? Math.max(e.y, ends[k - 1].ly + 15) : e.y; });
  const every = Math.max(1, Math.ceil(xs.length / 8)), marks = ticks ?? xs.map((x, i) => (i % every === 0 ? { i, t: x } : null)).filter(Boolean).filter(((end) => (m) => { const w = String(m.t).length * 7, x = X(m.i) - (m.i ? w / 2 : 0); if (x < end + 8) return false; end = x + w; return true; })(-99)), cw = xs.length < 2 ? W - l - r : (W - l - r) / (xs.length - 1);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart of ${esc(series.map((s) => s.name).join(', '))}">${grid.map((g) => `<line x1="${l}" x2="${W - r}" y1="${Y(g)}" y2="${Y(g)}" stroke="#243a46"/><text x="${l - 8}" y="${Y(g) + 4}" text-anchor="end">${fmt(g)}</text>`).join('')}${ref != null ? `<line x1="${l}" x2="${W - r}" y1="${Y(ref)}" y2="${Y(ref)}" stroke="#6d8794" stroke-dasharray="4 4"/>` : ''}
${marks.map((m) => `<text x="${X(m.i)}" y="${H - 6}" text-anchor="${m.i ? 'middle' : 'start'}">${esc(m.t)}</text>`).join('')}${off.map((s) => `<path d="${path(s.pts)}" fill="none" stroke="#3f5866" stroke-width="1.5"/>`).join('')}${on.map((s) => `<path d="${path(s.pts)}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round"/>${s.pts.map((v, i) => (v != null && (xs.length < 14 || (s.pts[i - 1] == null && s.pts[i + 1] == null)) ? `<circle cx="${X(i)}" cy="${Y(v)}" r="4" fill="${s.color}" stroke="#0c1820" stroke-width="2"/>` : '')).join('')}`).join('')}
${ends.map((e) => `<circle cx="${X(e.i)}" cy="${e.y}" r="4" fill="${e.s.color}"/><text class="lab" x="${X(e.i) + 10}" y="${e.ly + 4}">${esc(e.s.name.length > 13 ? e.s.name.slice(0, 12) + '…' : e.s.name)}</text>`).join('')}
${xs.map((x, i) => { const v = (on.length ? on : series).filter((s) => s.pts[i] != null).sort((a, c) => c.pts[i] - a.pts[i]); return v.length ? `<rect class="hit" x="${X(i) - cw / 2}" y="${t}" width="${cw}" height="${H - t - b}" fill="transparent" data-tip="${esc(x + '\n' + v.map((s) => `${s.name}: ${fmt(s.pts[i])}`).join('\n'))}"/>` : ''; }).join('')}</svg>`;
}

// Diverging cell color: red below the midpoint, blue above, neutral slate at it.
export function diverge(v, mid, reach) {
  const k = Math.max(-1, Math.min(1, (v - mid) / reach)), mix = (a, b, q) => a.map((x, i) => Math.round(x + (b[i] - x) * q)), z = [44, 62, 73];
  return `rgb(${(k < 0 ? mix(z, [172, 58, 58], -k) : mix(z, [30, 104, 190], k)).join(',')})`;
}

export function tips() {
  const tip = document.getElementById('tip'); let el = null;
  const show = (t, x, y) => { tip.textContent = t.dataset.tip; tip.hidden = false; const b = tip.getBoundingClientRect(); tip.style.left = Math.max(6, Math.min(innerWidth - b.width - 6, x + 14)) + 'px'; tip.style.top = (y + b.height + 22 > innerHeight ? Math.max(6, y - b.height - 12) : y + 16) + 'px'; };
  const hide = () => { tip.hidden = true; el = null; };
  addEventListener('pointermove', (e) => { const t = e.target.closest?.('[data-tip]'); if (t) { el = t; show(t, e.clientX, e.clientY); } else if (el) hide(); });
  addEventListener('pointerdown', (e) => { const t = e.target.closest?.('[data-tip]'); if (t) { el = t; show(t, e.clientX, e.clientY); } else hide(); });
  // An “i” opens the nearest explanation: in the same section if there is one, otherwise the first on the page.
  addEventListener('click', (e) => { const b = e.target.closest?.('button[data-open]'); if (!b) return; const q = `details.why[data-why="${b.dataset.open}"]`, d = b.closest('section')?.querySelector(q) ?? document.querySelector(`#main ${q}`); if (!d) return; hide(); d.open = true; const s = d.querySelector('summary'), y = s.getBoundingClientRect().top; if (y < 64 || y > innerHeight - 160) d.scrollIntoView({ block: 'start' }); s.focus({ preventScroll: true }); });
  addEventListener('scroll', hide, true); addEventListener('hashchange', hide);
  addEventListener('error', (e) => { const i = e.target; if (i?.tagName === 'IMG' && i.dataset.i) i.replaceWith(i.dataset.i); }, true);
}
