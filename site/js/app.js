import { decryptJson } from './crypto.js';
import { build, EMPTY_CORRECTIONS } from './engine.js';
import { esc, hooks, tips } from './ui.js';
import { extend } from './careers.js';
import { addLineups } from './lineups.js';
import * as V from './views.js';
import * as C from './views-careers.js';
import * as P2 from './views-lineups.js';
import { dominantView, newsHelp } from './explain.js';
import { dataView } from './data.js';
import { draftStore, draftView } from './views-draft.js';
import { powerView } from './views-power.js';
import { BOARDS } from './boards.js';
import { PROSPECTS, SOURCES } from './prospects.js';
import { careerStore, careersView, careerView, ringsView } from './views-player-careers.js';
import { archiveView, deskView, newsStore, newsView } from './views-news.js';

const root = document.getElementById('app');
// The passcode lives only in this page's memory. Refreshing or closing the page forgets it.
// Remove any copy left behind by the first version of the site.
for (const s of ['localStorage', 'sessionStorage']) { try { window[s].removeItem('league-hof-passcode'); } catch { /* storage is blocked */ } }
const app = { db: null, L: null, passcode: null, draft: null, draftDirty: false,
  rebuild(c) { app.L = addLineups(extend(build(app.db, c))); },
  async archive() { const f = await file('archive'); if (!f || f.empty) throw new Error('No archive has been saved yet.'); return decryptJson(f, app.passcode); },
  lock() { app.passcode = app.db = app.L = app.draft = null; location.hash = ''; location.reload(); } };

async function file(name) {
  let r; try { r = await fetch(`data/${name}.enc.json`, { cache: 'no-store' }); } catch { throw new Error('The league file could not be reached. Check your connection and reload the page.'); }
  if (r.status === 404) return null; if (!r.ok) throw new Error('The league file could not be loaded. Check your connection and reload the page.');
  try { return await r.json(); } catch { throw new Error('The league file arrived damaged. Reload the page. If it keeps happening, tell your commissioner.'); }
}
const news = newsStore(() => app.passcode), careers = careerStore(app), mocks = draftStore(app, news, [], [], { prospects: PROSPECTS, boards: BOARDS, sources: SOURCES });
const MENU = [['news', 'News'], ['League', [['power', 'Power rankings'], ['managers', 'Managers'], ['seasons', 'Seasons'], ['rivalries', 'Rivalries'], ['hall', 'Hall of Fame'], ['finals', 'Finals MVPs'], ['cards', 'Trading cards']]], ['Stats', [['records', 'Record book'], ['legacy', 'Legacy Score'], ['luck', 'Luck Index'], ['dominant', 'Most dominant season'], ['players', 'Greatest players'], ['careers', 'Player careers'], ['rings', 'Rings'], ['analytics', 'Analytics']]], ['Moves', [['draft', 'Draft Center'], ['drafts', 'Drafts'], ['trades', 'Trades'], ['bench', 'Bench shame']]], ['ask', 'Ask'], ['data', 'Data']];
const link = ([r, t]) => `<a href="#/${r}" data-r="${r}">${t}</a>`;
const ROUTES = { '': V.home, managers: V.managers, manager: V.manager, rivalries: V.rivalries, rivalry: V.rivalry, records: V.records, seasons: V.seasons, season: V.season, drafts: V.drafts, hall: V.hall, legacy: C.legacyView, luck: C.luckView, dominant: dominantView, finals: C.finalsView, players: (L, _a, _b, redraw) => C.playersView(L, careers, redraw), player: (L, a, _b, redraw) => C.playerView(L, a, careers, redraw), careers: (L, _a, _b, redraw) => careersView(L, careers, redraw), career: (L, a, _b, redraw) => careerView(L, careers, a, redraw), rings: (L, a, _b, redraw) => ringsView(L, careers, a, redraw), draft: (L, a, b, redraw) => draftView(L, mocks, a, b, redraw), power: (L, a, _b, redraw) => powerView(L, mocks, a, redraw), bench: P2.benchView, trades: P2.tradesView, cards: P2.cardsView, card: P2.cardView, analytics: V.analytics, ask: V.askView, news: (L, a, _b, redraw) => newsHelp(L, newsView(L, news, a, redraw), a), archive: (L, _a, _b, redraw) => archiveView(L, news, redraw), desk: (L, _a, _b, redraw) => deskView(L, news, app, redraw), data: (L, _a, _b, redraw) => dataView(L, app, redraw) };
const PARENT = { manager: 'managers', rivalry: 'rivalries', season: 'seasons', player: 'players', career: 'careers', card: 'cards', archive: 'news', desk: 'news' };

function render(keep) {
  let parts; try { parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); } catch { parts = ['']; }
  const [r, a, b] = parts, y = scrollY, view = ROUTES[r], redraw = () => render(true); hooks.length = 0;
  const main = document.getElementById('main'), open = keep ? [...main.querySelectorAll('details')].map((d) => d.open) : null, act = keep && document.activeElement?.name ? `[name="${document.activeElement.name}"]` : null;
  try { main.innerHTML = view ? (C.CAREER_PAGES.has(r) ? C.earlyNote(app.L) : '') + view(app.L, a, b, redraw) : '<h1>Page not found</h1><p><a href="#/">Go to the home page</a></p>'; } catch (e) { console.error(e); main.innerHTML = '<h1>This page hit a problem</h1><p>The rest of the site still works. Tell your commissioner which page you were on.</p>'; }
  hooks.splice(0).forEach((f) => f()); wide();
  document.querySelectorAll('.nav a').forEach((x) => { if (x.dataset.r === (PARENT[r] ?? r)) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  document.querySelectorAll('.grp').forEach((g) => { g.open = false; g.classList.toggle('on', !!g.querySelector('[aria-current]')); });
  document.querySelector('.nav').classList.remove('open'); document.getElementById('menu').setAttribute('aria-expanded', 'false');
  const h = main.querySelector('h1')?.textContent; document.title = r ? `${h}, ${app.L.name}` : `${app.L.name} Hall of Fame`;
  if (keep) { [...main.querySelectorAll('details')].forEach((d, i) => { if (open[i] && r === 'data' && !d.closest('.nav')) d.open = true; }); scrollTo(0, y); if (act) main.querySelector(act)?.focus({ preventScroll: true }); } else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}

// Marks tables that are wider than the screen, so a fade shows there is more to the right.
const more = (e) => e.classList.toggle('more', e.scrollWidth - e.clientWidth - e.scrollLeft > 4), wide = () => document.querySelectorAll('#main .scroll, #main .bracket').forEach(more);
function shell() {
  root.innerHTML = `<header class="top"><div><a class="brand" href="#/">${esc(app.L.name)}</a><button class="btn menu" id="menu" aria-expanded="false" aria-controls="nav">Menu</button><nav class="nav" id="nav" aria-label="Main">${MENU.map((m) => (Array.isArray(m[1]) ? `<details class="grp"><summary>${m[0]}</summary><div>${m[1].map(link).join('')}</div></details>` : link(m))).join('')}</nav></div></header><main id="main" tabindex="-1"></main><footer>Private to the ${esc(app.L.name)}. Data from Sleeper’s public API. Not affiliated with Sleeper.</footer>`;
  document.getElementById('menu').addEventListener('click', (e) => { const o = document.getElementById('nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); });
  // Opening one group closes the others. On phones every group is open inside the menu.
  const groups = [...document.querySelectorAll('.grp')], small = () => getComputedStyle(document.getElementById('menu')).display !== 'none';
  document.getElementById('menu').addEventListener('click', () => groups.forEach((g) => { g.open = true; }));
  groups.forEach((g) => g.querySelector('summary').addEventListener('click', (e) => { if (small()) e.preventDefault(); else groups.forEach((o) => { if (o !== g) o.open = false; }); }));
  addEventListener('pointerdown', (e) => { if (!small() && !e.target.closest('.grp')) groups.forEach((g) => { g.open = false; }); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !small()) groups.forEach((g) => { if (g.open) { g.open = false; g.querySelector('summary').focus(); } }); });
  tips(); addEventListener('scroll', (e) => { if (e.target.matches?.('.scroll, .bracket')) more(e.target); }, true); addEventListener('resize', wide); addEventListener('hashchange', () => render()); render();
}

async function unlock(league, passcode) {
  app.db = await decryptJson(league, passcode); app.passcode = passcode;
  let c = EMPTY_CORRECTIONS; const f = await file('corrections').catch(() => null);
  if (f && !f.empty) { try { c = await decryptJson(f, passcode); } catch { console.warn('The corrections file uses a different passcode and was ignored.'); } }
  app.rebuild(c);
}

function gate(league) {
  root.innerHTML = `<div class="gate"><form id="g"><h1>League members only</h1><p class="lede" style="margin-bottom:18px">Enter the passcode your commissioner shared.</p><label for="pc">Passcode</label><input id="pc" type="password" autocomplete="off" required><p class="note" style="margin:0">You’ll enter it again each time you open or refresh the site.</p><p class="err" role="alert" id="ge" style="margin:12px 0 0"></p><button class="btn main">Open the league</button></form></div>`;
  document.getElementById('pc').focus();
  document.getElementById('g').addEventListener('submit', async (e) => { e.preventDefault(); const b = e.target.querySelector('button'), p = document.getElementById('pc').value; b.disabled = true; b.textContent = 'Opening…'; document.getElementById('ge').textContent = '';
    try { await unlock(league, p); shell(); } catch (x) { document.getElementById('ge').textContent = x.message; b.disabled = false; b.textContent = 'Open the league'; } });
}

(async () => {
  try {
    const league = await file('league');
    if (!league || league.empty) { root.innerHTML = '<div class="gate"><div class="box"><h1>Almost ready</h1><p class="lede">No league data has been imported yet. In your GitHub repository, open Actions, choose “Update league”, and select Run workflow.</p></div></div>'; return; }
    gate(league);
  } catch (e) { root.innerHTML = `<div class="gate"><div class="box"><h1>Couldn’t load the league</h1><p class="lede">${esc(e.message)}</p></div></div>`; }
})();
