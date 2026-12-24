// The two gates before anything is published: validation, then the publication rules.
import { coverage, textOf } from './stories.mjs';
import { ownership, pickYears, replay, sameOwners } from '../site/js/draft-order.js';

// Facts that describe a season so far, and so must say which week they run through.
const DATED = /^(rec|pf|place|avg|ppts|h2h|games|exp|win|mbest|mworst|eff|luck|legacy|high)\//;
const HOLD = { dated: 'A standing or statistic did not say which week it covers, or a finished week is missing.', facts: 'A name or number could not be confirmed.', text: 'The wording did not match an approved template.', shape: 'The story was incomplete.', trade: 'The two sides of a transaction did not match.', rosters: 'Current rosters do not agree with the transaction.', picks: 'Draft pick ownership could not be fully explained.', database: 'The saved scores have not passed every check.', players: 'A player could not be identified.' };
export const holdReason = (k) => HOLD[k] ?? HOLD.shape;
export const partsOf = (a) => [a.headline, ...a.body.flatMap((b) => (b.rows ? b.rows.flat() : [b.x]))];

// Pick ownership: the list saved at the last import, plus every completed trade since,
// must equal Sleeper's list today.
export function checkPicks({ db, live }) {
  const cur = live.current, y = cur.league.season, saved = db.seasons.at(-1), rs = cur.rosters.map((r) => r.roster_id), drafted = cur.drafts.some((d) => d.status === 'complete') || (saved.season === y && saved.drafts.some((d) => d.status === 'complete'));
  const years = pickYears(y, drafted), now = ownership(rs, years, cur.traded), problems = [...now.problems];
  // Roster numbers must still mean the same managers when a new season's league is created.
  if (saved.season !== y) for (const t of saved.teams) { const r = cur.rosters.find((q) => q.roster_id === t.roster); if (r && r.owner_id && r.owner_id !== t.manager) problems.push('A team’s manager changed between seasons.'); }
  const base = ownership(rs, years, saved.tradedPicks ?? []); problems.push(...base.problems);
  // The saved list already includes trades made before it was saved, even ones the import
  // filed under another season, so both readings are tried. One must explain every pick.
  const known = new Set(db.seasons.flatMap((q) => q.tx.map((t) => t.id))), cut = Date.parse(db.updatedAt ?? 0) || 0, all = live.leagues.flatMap((l) => l.tx).filter((t, i, a) => t.status === 'complete' && t.draft_picks?.length && !known.has(t.transaction_id) && a.findIndex((q) => q.transaction_id === t.transaction_id) === i).map((t) => ({ at: t.status_updated ?? t.created, picks: t.draft_picks.map((p) => ({ season: String(p.season), rd: p.round, orig: p.roster_id, from: p.previous_owner_id, to: p.owner_id })) }));
  const fits = (l) => { const then = replay(base.picks, l); return !then.problems.length && sameOwners(then.picks, now.picks); };
  if (!fits(all) && !fits(all.filter((t) => t.at > cut))) problems.push('Sleeper’s pick list has a change that no completed trade explains.');
  return { ok: !problems.length, problems: [...new Set(problems)], picks: now.picks, years };
}

export function validate(a, { lookup, source, live, db, picksOk }) {
  const no = (why) => ({ ok: false, why }), parts = partsOf(a), flat = parts.flat();
  if (!textOf(a.headline).trim() || !a.body.length || !a.sources.length || !a.managers.length || a.managers.some((m) => !m.name || m.name === 'Unknown') || !['Confirmed', 'Projection', 'Opinion'].includes(a.label)) return no('shape');
  if (a.body.some((b) => !['confirmed', 'projection', 'opinion'].includes(b.kind) || (b.rows ? !b.rows.length || b.rows.some((r) => r.length !== b.head.length) : !b.x.length))) return no('shape');
  if (a.body.some((b) => b.kind === 'projection') !== (a.label === 'Projection')) return no('shape');
  // Fixed wording must appear in the story templates, and may not contain a digit.
  for (const x of flat) if (typeof x === 'string' && (/\d/.test(x) || !source.includes(x))) return no('text');
  for (const s of [a.note, a.confidence, ...a.sources, ...a.body.flatMap((b) => b.head ?? [])]) if (s && (/\d/.test(s) || !source.includes(s))) return no('text');
  for (const x of flat) if (typeof x !== 'string') { if (!x || typeof x.p !== 'string' || !x.s || /undefined|NaN|null|Infinity/.test(x.s)) return no('facts'); if (lookup(x.p) !== x.s) return no(x.p.startsWith('player/') && lookup(x.p) === undefined ? 'players' : 'facts'); }
  for (const k of a.covers.filter((c) => c.startsWith('tx:'))) {
    const id = k.slice(3), l = live.leagues.find((q) => q.tx.some((t) => t.transaction_id === id)), t = l?.tx.find((q) => q.transaction_id === id), rs = new Set(l?.rosters.map((r) => r.roster_id)); if (!t || t.status !== 'complete') return no('trade');
    const adds = Object.entries(t.adds ?? {}), drops = t.drops ?? {}; if ([...adds.map((e) => e[1]), ...Object.values(drops)].some((r) => !rs.has(r))) return no('trade');
    if (t.type === 'trade') {
      const ids = new Set(t.roster_ids); if (ids.size < 2) return no('trade');
      for (const [p, to] of adds) if (drops[p] == null || drops[p] === to || !ids.has(to) || !ids.has(drops[p])) return no('trade');
      if (Object.keys(drops).some((p) => t.adds?.[p] == null)) return no('trade');
      for (const p of t.draft_picks ?? []) if (!ids.has(p.owner_id) || !ids.has(p.previous_owner_id) || p.owner_id === p.previous_owner_id) return no('trade');
      for (const r of ids) if (!adds.some((e) => e[1] === r || drops[e[0]] === r) && !(t.draft_picks ?? []).some((p) => [p.owner_id, p.previous_owner_id].includes(r)) && !(t.waiver_budget ?? []).some((b) => [b.sender, b.receiver].includes(r))) return no('trade');
    }
    // Each added player is on that roster now, unless a later completed move explains it.
    if (l === live.leagues.at(-1)) for (const [p, to] of adds) if (!l.rosters.find((r) => r.roster_id === to).players.includes(p) && !l.tx.some((q) => q.status === 'complete' && q !== t && (q.status_updated ?? q.created) >= (t.status_updated ?? t.created) && q.drops?.[p] === to)) return no('rosters');
  }
  if (flat.some((x) => typeof x !== 'string' && DATED.test(x.p))) {
    const c = a.asOf && coverage(db, live, a.asOf.season), said = partsOf(a).some((x) => x.some((q, i) => typeof q === 'string' && /through Week $/.test(q) && [a.asOf?.week, c?.regular].some((w) => x[i + 1]?.p === `week/${a.asOf?.season}/${w}`)));
    // A recap describes its own week. Everything else must be current.
    if (!c || !said || (a.topic === 'recap' ? a.asOf.week > c.week : c.behind || a.asOf.week !== c.week)) return no('dated');
  }
  if (a.needsPicks && !picksOk) return no('picks');
  // Gaps that don't touch scores or results don't count. Transactions are read live.
  if (a.needsDb) { const s = db.seasons.find((q) => q.season === a.needsDb), d = (s?.audit ?? []).filter((q) => ['fail', 'missing'].includes(q.level) && !/^(Player points|NFL-wide|Transactions$)/.test(q.check)); if (!s || d.length || db.audit?.some((q) => q.level === 'fail')) return no('database'); }
  return { ok: true };
}

export const LIMITS = { outlooksPerWeek: 2, heldDays: 7 };
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// passed: validated stories. editions: everything already published.
export function choose(passed, editions, date, off) {
  if (editions.some((e) => e.date >= date)) return { articles: [], why: 'An edition has already been published today.' };
  const news = passed.filter((a) => a.cls === 'news').sort((a, b) => b.rank - a.rank); if (news.length) return { articles: news, why: '' };
  if (!off) return { articles: [], why: 'No new developments.' };
  const isOutlook = (e) => e.articles.some((a) => a.type === 'outlook'), week = editions.filter((e) => isOutlook(e) && days(e.date, date) < 7);
  if (week.some((e) => days(e.date, date) < 2)) return { articles: [], why: 'An offseason outlook ran yesterday and nothing new has happened.' };
  if (week.length >= LIMITS.outlooksPerWeek) return { articles: [], why: 'Two offseason outlooks have already run in the past week.' };
  const o = passed.filter((a) => a.cls === 'outlook').sort((a, b) => b.rank - a.rank)[0]; return o ? { articles: [o], why: '' } : { articles: [], why: 'Nothing new to report.' };
}
