// Planting on the open ground beside the route, drawn by the vegetation system.
// Roadside beds follow Marina Way (kartaview-1880808105-f100, kartaview-1881252809-f123) and Commerce Street
// (kartaview-1880808521-f123); island beds follow commons-136670758; the promenade follows mapillary-2821590231491648.
import type { Track } from '../../sim/track';
import { headingAlong, type PlantSpec, type SpeciesId } from '../../world/vegetation/api';
import { rng, UP, v, type Soup, type V } from './mesh';

export interface Ground {
  /** Whether a plant of radius r fits here, at least `gap` metres off the track. */
  fits(x: number, z: number, r: number, gap: number): boolean;
  height(x: number, z: number): number;
  claim(x: number, z: number, r: number): void;
  soup(s: number): Soup;
  plants: PlantSpec[];
  /** Keep onlookers out of a planted strip. */
  keep(s0: number, s1: number, side: number, back0: number, back1: number): void;
}

type Mix = [SpeciesId, number, number][]; // species, weight, height

const MARINA_WAY: Mix = [['heliconia', 4, 1.9], ['ti-plant', 3, 1.9], ['ixora', 1.5, 1.5]];
const COMMERCE: Mix = [['ornamental-grass', 3, 1.6], ['broadleaf-cluster', 3, 1.8], ['ixora', 1.5, 1.5]];
const ISLAND: Mix = [['ixora', 3, 1.4], ['ti-plant', 2, 1.9], ['ornamental-grass', 3, 1.5], ['broadleaf-cluster', 2, 1.8]];
const WATERSIDE: Mix = [['ornamental-grass', 4, 1.3], ['broadleaf-cluster', 2, 1.4], ['fern-clump', 1, 1.0]];
const EDGING: Mix = [['ornamental-grass', 4, 0.95], ['broadleaf-cluster', 2, 1.0], ['fern-clump', 1, 0.85]];

export function plantVerges(t: Track, G: Ground, tier: number) {
  const A = t.data.paths[0].anchors, rich = tier >= 2, R = rng(1880);
  const step = rich ? 1.2 : 1.9, grow = rich ? 1 : 1.15;
  const spot = (s: number, side: number, back: number) => {
    const p = t.pointAt(0, s, side * (t.sampleAt(0, s).halfWidth + back));
    return v(p.x, G.height(p.x, p.z), p.z);
  };
  const pick = (mix: Mix, r = R()) => { let a = r * mix.reduce((n, m) => n + m[1], 0); for (const m of mix) if ((a -= m[1]) <= 0) return m; return mix[0]; };
  const put = (species: SpeciesId, p: V, height: number, o: Partial<PlantSpec> = {}) => G.plants.push({ species, position: [p.x, p.y - 0.05, p.z], height, ...o });

  /** A drift of one species for a few metres, then the next, as landscapers plant. */
  const drifts = (mix: Mix) => { let cur = pick(mix), left = 0; return () => { if (left-- <= 0) { cur = pick(mix); left = 2 + Math.floor(R() * 4); } return R() < 0.15 ? pick(mix) : cur; }; };

  /** Strip of planting parallel to the track. */
  const strip = (s0: number, s1: number, side: number, back: number, rows: number, mix: Mix, trees?: SpeciesId[]) => {
    for (let r = 0; r < rows; r++) {
      const next = drifts(mix);
      for (let s = s0 + r * 0.5; s < s1; s += step) {
        const p = spot(s + (R() - 0.5) * 0.4, side, back + r * 1.1 + (R() - 0.5) * 0.3);
        if (!G.fits(p.x, p.z, 0.5, back - 0.6)) continue;
        const [sp, , h] = next();
        put(sp, p, h * (0.85 + R() * 0.3) * (r ? 1.15 : 1));
      }
    }
    if (trees) for (let s = s0 + 6, i = 0; s < s1; s += rich ? 16 : 26, i++) {
      const p = spot(s + R() * 4, side, back + rows * 1.1 + 0.6);
      if (G.fits(p.x, p.z, 1.2, 4)) { put(trees[i % trees.length], p, 7 + R() * 3); G.claim(p.x, p.z, 3); }
    }
  };

  /** Layered bed segments facing the track, cheaper than single shrubs. */
  const layered = (s0: number, s1: number, side: number, back: number, variant: number) => {
    for (let s = s0; s + 5 <= s1; s += 5) {
      const a = spot(s, side, back), b = spot(s + 5, side, back), c = a.clone().lerp(b, 0.5);
      if (!G.fits(c.x, c.z, 0.9, back - 0.6)) continue;
      // The front of a segment (-Z) lies to the left of travel.
      const h = headingAlong(b.x - a.x, b.z - a.z) + (side > 0 ? Math.PI : 0);
      G.plants.push({ species: 'bed-layered', position: [c.x, c.y - 0.08, c.z], heading: h, scale: 1.3, variant });
    }
  };

  /** Curved island bed on mulch, tallest in the middle. */
  const island = (s: number, side: number, back: number, len: number, wid: number, mix: Mix, accent?: SpeciesId) => {
    const m = t.sampleAt(0, s), c = spot(s, side, back);
    const f = v(m.tangent.x, 0, m.tangent.z).normalize(), o = v(m.left.x, 0, m.left.z).normalize().multiplyScalar(side);
    const bend = (R() - 0.5) * 3;
    const at = (u: number, w: number) => {
      const half = wid * 0.5 * Math.sqrt(Math.max(0, 1 - u * u));
      const p = c.clone().addScaledVector(f, u * len * 0.5).addScaledVector(o, w * half + bend * (1 - u * u));
      return p.setY(G.height(p.x, p.z));
    };
    for (const u of [-0.8, -0.4, 0, 0.4, 0.8]) { const p = at(u, 0); if (!G.fits(p.x, p.z, wid * 0.35, 2.5 + wid * 0.3)) return false; }
    const g = G.soup(s).use('soil'); g.foot = -1e4;
    const N = rich ? 10 : 6;
    for (let i = 0; i < N; i++) {
      const u0 = -1 + (2 * i) / N, u1 = -1 + (2 * (i + 1)) / N;
      const lift = (p: V, h: number) => p.setY(p.y + h);
      for (const [w0, w1, h0, h1] of [[-1.15, -0.9, 0.02, 0.1], [-0.9, 0.9, 0.1, 0.1], [0.9, 1.15, 0.1, 0.02]])
        g.quad(lift(at(u0, w0), h0), lift(at(u1, w0), h0), lift(at(u1, w1), h1), lift(at(u0, w1), h1), 0x5a4a3c, UP);
    }
    const n = Math.round(len / step), rows = Math.max(2, Math.round(wid / step));
    for (let r = 0; r < rows; r++) {
      const next = drifts(mix), w = -0.8 + (1.6 * r) / (rows - 1);
      for (let i = 0; i < n; i++) {
        const u = -0.9 + (1.8 * (i + 0.5 * (r % 2) + R() * 0.4)) / n;
        if (u > 0.92) continue;
        const [sp, , h] = next();
        put(sp, at(u, w + (R() - 0.5) * 0.3), h * grow * (0.75 + 0.4 * (1 - Math.abs(w)) * (1 - u * u * 0.6) + R() * 0.15));
      }
    }
    if (accent) { const p = at(0.2, 0.2); put(accent, p, accent === 'golden-cane-palm' ? 4.5 : 4.5 + R() * 1.5); }
    for (const u of [-0.6, 0, 0.6]) { const p = at(u, 0); G.claim(p.x, p.z, wid * 0.6); }
    return true;
  };

  const young: SpeciesId[] = ['young-street-tree', 'trumpet-tree', 'young-street-tree'];
  /** Roadside bed: single shrubs at high, layered segments backed by a row of shrubs at medium. */
  const bed = (a: number, b: number, side: 1 | -1, back: number, mix: Mix, variant: number, trees?: SpeciesId[]) => {
    // Onlookers stand in front of the bed.
    G.keep(a, b, side, back - 0.5, back + 3.5);
    if (rich) strip(a, b, side, back, 2, mix, trees);
    else { layered(a, b, side, back + 0.5, variant); strip(a, b, side, back + 2.2, 1, mix, trees); }
  };

  // Straits View and Commerce Street: beds between the road and the open lawn, stopping short of the owned stretch.
  for (let s = A.straits - 45, i = 0; s + 32 < A['field-in'] - 25; s += 40, i++) bed(s, s + 32, 1, 6.2, COMMERCE, i % 2 ? 1 : 4, young);

  // Meadow beyond the owned stretch: heliconia and red-leaved beds, with gaps for the event clusters.
  const meadow: [number, number, 1 | -1][] = [[1360, 1405, 1], [1440, 1555, 1], [1336, 1364, -1]];
  meadow.forEach(([a, b, side], i) => bed(a, b, side, 6.2, MARINA_WAY, i % 2 ? 5 : 0, i === 2 ? undefined : young));

  // Island beds out on the lawn.
  const beds: [number, 1 | -1, number, number, number][] = [
    [645, 1, 14, 16, 5], [715, 1, 15, 16, 5], [1392, 1, 14, 16, 5], [1465, 1, 14, 16, 5], [1535, 1, 14, 16, 5], [800, 1, 14, 16, 5],
    [870, 1, 16, 16, 5], [905, 1, 14, 14, 4.5], [1375, -1, 17, 12, 4], [1540, -1, 22, 12, 4], [1440, 1, 26, 18, 5], [690, 1, 26, 18, 5],
  ];
  beds.forEach(([s, side, back, len, wid], i) => {
    if (!rich && i > 6) return;
    const accent: SpeciesId | undefined = i % 3 === 0 ? 'golden-cane-palm' : i % 3 === 1 ? 'frangipani' : 'golden-cane-palm';
    for (const [ds, db] of [[0, 0], [8, 0], [-8, 0], [0, 5]]) if (island(s + ds, side, back + db, len, wid, ISLAND, accent)) break;
  });

  // A few spreading trees standing alone on the lawn, as seen across the field from Marina Way.
  const lone: [number, number][] = [[262, 500], [330, 420], [390, 425], [250, 455], [360, 520], [-110, 540]];
  lone.forEach(([x, z], i) => {
    if (!rich && i > 2) return;
    if (G.fits(x, z, 6, 14)) { put(i % 3 === 2 ? 'sea-almond' : 'rain-tree', v(x, G.height(x, z), z), 13 + R() * 4); G.claim(x, z, 6); }
  });

  // Promenade: low strap-leaved edging behind the railing, with onlookers between it and the planters.
  for (const side of [1, -1]) {
    strip(A['shore-in'] - 10, A.plaza - 45, side, 1.5, 1, EDGING);
    if (rich) {
      G.keep(A['shore-in'] - 10, A.plaza - 45, side, 6.6, 8.6);
      strip(A['shore-in'] - 10, A.plaza - 45, side, 7.2, 1, WATERSIDE);
      for (let s = A['shore-in']; s < A.plaza - 50; s += 24) island(s + (side > 0 ? 0 : 10), side, 12, 12, 4, WATERSIDE, 'frangipani');
    }
  }
  // Lawn beside the last approach to the Lawn Cut, past the wall ride.
  layered(A.plaza + 54, A['central-west'] - 114, -1, 3.8, 3);
  if (rich) strip(A.plaza + 54, A['central-west'] - 114, -1, 5.6, 1, COMMERCE, young);
}
