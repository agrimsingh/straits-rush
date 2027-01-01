// Gameplay helpers shared by the river-mouth bridges. Pure data: no three.js.
import { stripSample, type DeckSurface, type EngineMeta, type Vec3 } from '../_kit/meta';

export const r3 = (v: number) => Math.round(v * 1000) / 1000;
export const v3 = (x: number, y: number, z: number): [number, number, number] => [r3(x), r3(y), r3(z)];

/**
 * Makes this bridge's collision exclusive on its decks above the water. Free-roam compositors and the
 * roads collider then ignore any stand-in footbridge deck or railing left over the same span.
 * `keep` (world x, z) excludes the landings, where city collision should carry on.
 */
export function ownDeck(m: EngineMeta, skip: (x: number, z: number, s: DeckSurface) => boolean = () => false, range = 3): EngineMeta {
  const c = m.collisions[0], b = m.world.bounds;
  const strips = m.world.surfaces.filter((s) => s.strip);
  const q = { y: 0, d: 0, i: 0 };
  c.exclusiveAt = (p) => {
    if ((p.x - b.center[0]) ** 2 + (p.z - b.center[2]) ** 2 > b.radius * b.radius) return false;
    for (const s of strips) {
      stripSample(s.strip!.points, p.x, p.z, q);
      if (q.d <= s.strip!.width / 2 && p.y > q.y - 0.6 && p.y < q.y + range && !skip(p.x, p.z, s)) return true;
    }
    return false;
  };
  return m;
}

/** Resample a polyline at a maximum spacing. */
export function densify(pts: readonly Vec3[], step = 2): [number, number, number][] {
  const out: [number, number, number][] = [[...pts[0]]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[2] - a[2]) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n, a[2] + ((c[2] - a[2]) * k) / n]);
  }
  return out;
}
