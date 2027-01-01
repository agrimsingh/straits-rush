// How floodlit bough trees take the sizes and places a refit plan gives them.
/** Forms that suit each species, best first. */
const SUITS: Record<string, readonly string[]> = {
  'trumpet-tree': ['hopea', 'yellow-flame', 'street-tree'],
  pulai: ['mahogany', 'tembusu', 'hopea'],
  tembusu: ['tembusu', 'hopea', 'yellow-flame'],
  mahogany: ['mahogany', 'tembusu'],
  'yellow-flame': ['yellow-flame', 'angsana', 'hopea'],
  'young-street-tree': ['young-street-tree', 'street-tree'],
  sterculia: ['street-tree', 'hopea'],
};
const ANY = ['angsana', 'tembusu', 'yellow-flame', 'hopea', 'mahogany', 'street-tree', 'young-street-tree', 'rain-tree'];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Picks the bough model that best fills the wanted size and scales it to fit. */
export function fitForm(models: readonly { form: string; h: number; w: number }[], species: string, height: number, crown: number, u: number) {
  const suits = SUITS[species] ?? [species, ...ANY];
  let best = -1, low = Infinity;
  models.forEach((m, i) => {
    const rank = suits.indexOf(m.form);
    if (rank < 0) return;
    const k = height / m.h;
    // Small per-tree jitter keeps neighbouring trees of one species from sharing a model.
    const c = Math.abs(Math.log(k)) + 1.6 * Math.abs(Math.log(crown / (m.w * k))) + 0.12 * rank + 0.08 * ((u * 7.13 + i * 0.618) % 1);
    if (c < low) { low = c; best = i; }
  });
  if (best < 0) return null;
  const m = models[best], s = clamp(height / m.h, 0.5, 1.8);
  return { m: best, s, spread: clamp(crown / (m.w * s), 0.72, 1.25) };
}

/** Along each side of the route, neighbouring trees take turns between catching the light and sitting back in shade. */
export function alternate(trees: readonly { at: number; seed: number; beat: number }[]) {
  let prev = 0.5;
  for (const t of [...trees].sort((a, b) => a.at - b.at)) { t.beat = prev > 0.5 ? t.seed * 0.5 : 0.5 + t.seed * 0.5; prev = t.beat; }
}

/** How far along the route a refitted tree's lit side turns: a little toward oncoming drivers, so spaced crowns keep their form. */
export const fitTurn = (u: number) => -0.55 + 0.45 * u;

interface Spaced { at: number; seed: number; beat: number; gap: number; r: number }

/**
 * Refitted trees stand apart, so each row alternates on its own and within a narrower range. The first tree after a
 * gap catches the light; trees standing behind another start in shade.
 */
export function alternateRows(trees: readonly Spaced[]) {
  const side = (t: Spaced) => Math.floor(t.at / 1e5), off = (t: Spaced) => t.gap + t.r * 0.5;
  const behind = new Set(trees.filter((t) => trees.some((o) => o !== t && side(o) === side(t) && Math.abs(o.at - t.at) < 14 && off(o) < off(t) - 6)));
  const rows = new Map<number, { lit: boolean; last: number }>();
  for (const t of [...trees].sort((a, b) => a.at - b.at)) {
    const back = behind.has(t), k = side(t) * 2 + (back ? 1 : 0), row = rows.get(k) ?? { lit: back, last: -Infinity };
    const lit = (!back && t.at - row.last > 35) || !row.lit;
    t.beat = (lit ? 0.6 : 0.2) + t.seed * 0.25;
    rows.set(k, { lit, last: t.at });
  }
}
