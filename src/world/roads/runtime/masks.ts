import type { Exclusion } from '../../../core/masks';
import { PROP_KINDS, type ClearanceSpec, type ClearKind, type ClearZone } from '../kit/clearance';
import { COVER_TARGET } from '../race/cover';
import { isSurfaceMask } from '../race/spec';

/** Engine mask targets and flags understood by the roads layer. */
const TARGETS: Record<string, ClearKind[]> = {
  props: ['props'], lamps: ['lamps'], furniture: ['furniture'], signs: ['signs'], signals: ['signals'],
  [COVER_TARGET]: ['paint'], paint: ['paint'], markings: ['paint'], wear: ['paint'],
  medians: ['edges'], kerbs: ['edges'], edges: ['edges'], flatten: ['edges'], flattenEdges: ['edges'],
  ground: ['cut'], roads: ['cut'], cut: ['cut'], cutGround: ['cut'],
  walks: ['walks'], linkways: ['walks'],
  clearProps: ['props'],
  all: ['props', 'edges', 'cut', 'walks'],
};

/** Translate engine exclusions into the roads clearance spec. */
export function clearanceFromMasks(list: readonly Exclusion[], owner = 'roads', known: string[] = []): ClearanceSpec {
  const zones: ClearZone[] = [], replaced = new Set<string>(), landmarks = new Set<string>(known);
  list.forEach((m, i) => {
    if (m.owner === owner) return;
    const track = m.owner.startsWith('track:');
    const landmark = !!m.flags?.includes('landmark') || landmarks.has(m.owner);
    if (!track) landmarks.add(m.owner);
    for (const r of m.replaces ?? []) replaced.add(r);
    const kinds = new Set<ClearKind>();
    for (const t of [...m.appliesTo, ...(m.flags ?? [])]) for (const k of TARGETS[t] ?? []) kinds.add(k);
    // The race pass clears beneath resurfaced stretches; a full cut would remove bridge decks.
    if (isSurfaceMask(m.owner)) { kinds.clear(); kinds.add('edges'); kinds.add('props'); kinds.add('walks'); }
    if (kinds.has('cut')) { kinds.add('props'); kinds.add('edges'); kinds.add('walks'); }
    if (track && kinds.has('edges')) kinds.add('walks');
    // `props` already covers every single kind.
    if (kinds.has('props')) for (const k of PROP_KINDS) kinds.delete(k);
    if (!kinds.size) return;
    const z: ClearZone = { id: `${m.owner}#${i}`, source: track ? 'track' : landmark ? 'landmark' : 'other', kinds: [...kinds].sort(), minY: m.minY, maxY: m.maxY };
    if (m.corridor) { if (m.corridor.path.length < 2) return; z.path = m.corridor.path.flat(); z.halfWidth = m.corridor.halfWidth; }
    else if (m.ring.length >= 3) z.ring = m.ring.flat();
    else return;
    zones.push(z);
  });
  return { zones, replaced: [...replaced].sort(), landmarks: [...landmarks].sort() };
}

interface P { x: number; y: number; z: number }
/** Split a route outline into short overlapping polygons, each with its own height band. */
export function corridorZones(id: string, lines: { center: P[]; left: P[]; right: P[] }[], margin = 1.5): ClearZone[] {
  const out: ClearZone[] = [];
  for (const { center, left, right } of lines) {
    for (let a = 0; a < center.length - 1; a += 8) {
      const b = Math.min(center.length - 1, a + 8), ring: number[] = [];
      const push = (e: P, i: number) => {
        const c = center[i], dx = e.x - c.x, dz = e.z - c.z, l = Math.hypot(dx, dz) || 1;
        ring.push(+(e.x + (dx / l) * margin).toFixed(1), +(e.z + (dz / l) * margin).toFixed(1));
      };
      for (let i = a; i <= b; i++) push(left[i], i);
      for (let i = b; i >= a; i--) push(right[i], i);
      const ys = center.slice(a, b + 1).map((c) => c.y);
      out.push({ id: `race:${id}#${out.length}`, source: 'track', kinds: ['edges', 'props', 'walks'], ring, minY: Math.min(...ys) - 3, maxY: Math.max(...ys) + 5.5 });
    }
  }
  return out;
}
