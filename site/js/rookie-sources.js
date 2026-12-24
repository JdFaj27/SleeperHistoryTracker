// Where rookie values come from. Every source is optional: the mock engine only ever sees
// the blended list. Nothing here contacts any service. A later stage would hand in readings
// that were already saved: { source, asOf, values: { playerId: { oneQb, twoQb } } }.
export const KINDS = { verified: 'Verified', projection: 'Projection', model: 'Model estimate', commissioner: 'Commissioner entry', market: 'Trade-market value', sample: 'Made up for practice', starter: 'Starter order from a formula', own: 'Your own order' };
export const SOURCES = {
  sample: { name: 'Practice class', kind: 'sample', credit: null },
  rosteraudit: { name: 'RosterAudit', kind: 'market', credit: { text: 'Values by RosterAudit.com', href: 'https://rosteraudit.com' } },
  dynastydealer: { name: 'Dynasty Dealer', kind: 'market', credit: { text: 'Values by Dynasty Dealer', href: 'https://www.dynastydealer.com' } },
  commissioner: { name: 'Commissioner board', kind: 'commissioner', credit: null },
  starter: { name: 'League board', kind: 'starter', own: true, credit: null },
  mine: { name: 'Your board', kind: 'own', own: true, credit: null } };

// players: [{id, name, pos}]. Each source is put on the same 0 to 100 scale, then averaged by
// weight over the sources that cover a player. A player nobody covers is left out, not guessed.
export function blend(players, readings, { twoQb = false, weights = {} } = {}) {
  const used = [], problems = [], key = twoQb ? 'twoQb' : 'oneQb', of = new Map(players.map((p) => [p.id, []]));
  for (const r of readings ?? []) {
    const S = SOURCES[r?.source], w = weights[r?.source] ?? 1; if (!S) { problems.push('An unknown source was ignored.'); continue; } if (!(w > 0)) continue; if (used.some((u) => u.id === r.source)) { problems.push(`${S.name} was given twice. The second copy was ignored.`); continue; }
    const got = players.map((p) => [p.id, r.values?.[p.id]?.[key]]).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v >= 0), top = Math.max(0, ...got.map(([, v]) => v)); if (!(top > 0)) { problems.push(`${S.name} has no usable values and was ignored.`); continue; }
    for (const [id, v] of got) of.get(id).push({ source: r.source, v: (100 * v) / top, w }); used.push({ id: r.source, ...S, asOf: r.asOf ?? null, covers: got.length });
  }
  const list = players.flatMap((p) => { const l = of.get(p.id); if (!l.length) return []; const W = l.reduce((a, x) => a + x.w, 0), v = l.reduce((a, x) => a + x.v * x.w, 0) / W, gap = l.length > 1 ? Math.sqrt(l.reduce((a, x) => a + x.w * (x.v - v) ** 2, 0) / W) : 0;
    return [{ ...p, value: Math.round(v * 100) / 100, ...(l.length > 1 ? { spread: Math.round(Math.max(2, Math.min(12, 2 + gap)) * 100) / 100 } : {}), from: l.map((x) => ({ source: x.source, value: Math.round(x.v * 10) / 10 })) }]; }).sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
  return { list, used, problems, missing: players.length - list.length, credits: used.map((u) => u.credit).filter(Boolean) };
}
