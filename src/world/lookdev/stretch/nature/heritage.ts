// Planting, fittings and light of the Heritage Gardens stretch.
import type { LocalLightDesc } from '../../../../render/lighting/shared';
import type { Lamp } from './field';
import { Mesh, Rng, v3, type C3, type V } from './mesh';
import { COURTS, FRAMES, back, canopy, paved, rel, zoneAt, type Frame, type XZ, type Zone } from './plan';
import { Signs, arch, bollard, facing, infoPylon, kerb, lampPost, mapBoard, moonGate, pond, shelter, signpost, spike, wall, washroom, wayPylon } from './props';
import { fbm, noise } from './site';

// Near-white garden LED, measured off the 19:32 photo of the path.
export const LAMP: C3 = [1.0, 0.93, 0.84], WARM: C3 = [1.0, 0.9, 0.78];

export interface Site {
  R: Rng; density: number; s0: number; s1: number; x0: number; z0: number; size: number;
  solid: Mesh; signs: Signs; lamps: Lamp[]; real: LocalLightDesc[];
  add(k: string, x: number, y: number, z: number, s: number, rot?: number, tint?: C3, sy?: number): void;
  y(x: number, z: number): number;
  /** Metres outside the track. */
  track(x: number, z: number): number;
  free(x: number, z: number, gap: number, r?: number): boolean;
  region(x: number, z: number): boolean;
  beside(s: number, side: number, out: number): { x: number; z: number; y: number; walled: boolean };
  occlude(x: number, z: number, r: number, k: number): void;
  /** Race hardware, placed after the composed views and before the general planting. */
  event?(S: Site, t: { clearOf(x: number, z: number, r: number): boolean; reserve(x: number, z: number, r: number): void }): void;
}

const BIG = new Set(['mango', 'breadfruit', 'tamarind', 'bodhi', 'banyan', 'pistache']);
/** Sight lines kept clear of tall crowns: from the entry toward the conservatory and the raised walkway. */
const VISTAS: [number, number, number, number, number][] = [[1119, 76, 1298, -169, 12], [1133, 62, 1298, -169, 10], [1125, 70, 1240, 60, 8], [1160, -18, 1000, -130, 10]];
function inVista(x: number, z: number) {
  return VISTAS.some(([ax, az, bx, bz, w]) => {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, t = (x - ax) * ux + (z - az) * uz;
    return t > 15 && Math.abs((x - ax) * uz - (z - az) * ux) < w + t * 0.08;
  });
}
/** Ground in front of each photographed composition, planted by hand only. */
function staged(x: number, z: number, reach = 40) {
  return Object.values(FRAMES).some((F: Frame) => {
    const a = (F.b * Math.PI) / 180, dx = x - F.x, dz = z - F.z, f = dx * Math.sin(a) - dz * Math.cos(a), r = dx * Math.cos(a) + dz * Math.sin(a);
    return f > -6 && f < reach && Math.abs(r) < 8 + f * 0.6;
  });
}

const TREES: Record<Zone, string[]> = {
  malay: ['coco0', 'coco1', 'coco0', 'coco1', 'breadfruit', 'mango', 'frangi'],
  chinese: ['bamboo', 'bamboo', 'pistache', 'pistache', 'tamarind'],
  indian: ['palmyra', 'tamarind', 'banyan', 'mango', 'ashoka', 'dracaena'],
  grove: ['fanpalm', 'fanpalm', 'coco1', 'mango', 'frangi2'],
  park: ['mango', 'tamarind', 'bodhi', 'frangi', 'fanpalm', 'coco1', 'coco0', 'frangi2'],
};
/** [edge, middle, back] per drift. */
const BEDS: Record<Zone, string[][]> = {
  malay: [['border', 'galangal', 'pandan'], ['border', 'coverg', 'fern'], ['cover', 'pandan', 'shrub'], ['border', 'fern', 'galangal']],
  chinese: [['liriope', 'mound', 'fern'], ['liriope', 'fern', 'moundg'], ['liriope', 'liriope', 'cycad']],
  indian: [['cover', 'coverg', 'moundg'], ['liriope', 'ixora', 'shrub'], ['cover', 'fern', 'shrub']],
  grove: [['liriope', 'fern', 'shrub'], ['border', 'cover', 'lady'], ['cover', 'philo', 'fern']],
  park: [['border', 'cover', 'lady'], ['liriope', 'fern', 'shrub'], ['border', 'gold', 'lady'], ['cover', 'philo', 'shrub'], ['liriope', 'cover', 'purple']],
};

export function plantHeritage(S: Site) {
  const { R, solid: m, signs, lamps } = S;
  // Occupied circles, bucketed on an 8 m grid.
  const taken = new Map<number, { x: number; z: number; r: number }[]>();
  const cellOf = (v: number) => Math.floor(v / 8), keyOf = (i: number, j: number) => i * 4096 + j;
  const clearOf = (x: number, z: number, r: number) => {
    const reach = r + 4;
    for (let i = cellOf(x - reach); i <= cellOf(x + reach); i++) for (let j = cellOf(z - reach); j <= cellOf(z + reach); j++) {
      const l = taken.get(keyOf(i, j));
      if (l) for (const o of l) if (Math.hypot(o.x - x, o.z - z) <= o.r + r) return false;
    }
    return true;
  };
  const reserve = (x: number, z: number, r: number) => {
    const k = keyOf(cellOf(x), cellOf(z)), l = taken.get(k);
    if (l) l.push({ x, z, r }); else taken.set(k, [{ x, z, r }]);
  };
  const G = ([x, z]: XZ, dy = 0) => v3(x, S.y(x, z) + dy, z);
  const edge = (x: number, z: number) => Math.min(S.track(x, z), paved(x, z));
  const gravel: [number, number, number][] = [];

  const tree = (k: string, x: number, z: number, s = 1, rot = R.r(0, 6.28)) => {
    const v = R.r(0.9, 1.1), big = BIG.has(k);
    S.add(k, x, S.y(x, z) - 0.1, z, s, rot, [v, v, v], R.r(0.95, 1.05));
    reserve(x, z, big ? 2.5 : 1.2);
    S.occlude(x, z, (big ? 7 : 4) * s, big ? 0.45 : 0.25);
  };
  const put = (k: string, [x, z]: XZ, s = 1, rot?: number) => { S.add(k, x, S.y(x, z) - 0.03, z, s, rot); reserve(x, z, 0.7 * s); };
  const uplight = (x: number, z: number, power = 70, c = WARM) => {
    lamps.push({ x, y: S.y(x, z) + 0.2, z, c, power, range: 13, kind: 2 });
    lamps.push({ x, y: S.y(x, z) + 0.4, z, c, power: 3, range: 3.5, kind: 0 });
    spike(m, G([x, z]), c);
  };
  /** Small bright patch on a bed. */
  const patch = (x: number, z: number, power = 9) => lamps.push({ x, y: S.y(x, z) + 1.6, z, c: WARM, power, range: 4, kind: 1 });
  const post = (x: number, z: number, tx: number, tz: number, live = true) => {
    const L = Math.hypot(tx - x, tz - z), head = lampPost(m, G([x, z]), (tx - x) / L, (tz - z) / L, LAMP), ty = S.y(tx, tz);
    // Dark paving needs more light to read.
    const k = zoneAt(tx, tz) === 'chinese' ? 3 : 1;
    lamps.push({ x: head.x, y: head.y, z: head.z, c: LAMP, power: 170 * k, range: 22, kind: 3, aim: [tx, ty, tz], cone: k > 1 ? 0.72 : 0.8 });
    lamps.push({ x: head.x, y: head.y - 1.5, z: head.z, c: LAMP, power: 30, range: 7, kind: 0 });
    if (live) S.real.push({ position: { x: head.x, y: head.y, z: head.z }, color: 0xfff1e0, intensity: 60, range: 22, preset: 'window' });
    reserve(x, z, 0.5);
  };
  const boll = (x: number, z: number) => {
    const o = G([x, z]);
    bollard(m, o, LAMP);
    lamps.push({ x, y: o.y + 1.1, z, c: LAMP, power: 7, range: 5, kind: 1 });
  };

  // ---- Malay Garden: coconut grove, plum arches, shelter, one lamp over the path
  {
    const F = FRAMES.malay, at = (f: number, r: number) => rel(F, f, r), face = back(F);
    infoPylon(m, signs, G(at(4.2, -2.6)), face + 0.5);
    tree('breadfruit', ...at(7, -6.5), 1.0); uplight(...at(6, -5), 35, LAMP);
    const grove: [number, number, string][] = [[9, 4.2, 'coco0'], [12, 7, 'coco1'], [14, 3.6, 'coco1'], [18, 4, 'coco0'], [21, 7, 'coco1'], [22, 1.5, 'coco0'], [26, -0.5, 'coco1'], [30, 2, 'coco0'], [27, 6, 'coco1'], [17, 9, 'coco0'], [34, -3, 'coco1'], [38, 3, 'coco0']];
    for (const [f, r, k] of grove) { const [x, z] = at(f, r); if (S.free(x, z, 1.2)) tree(k, x, z, 0.95, face - 1.57 + R.r(-0.9, 0.9)); }
    for (const [f, r, k] of [[20, -7, 'coco1'], [25, -10, 'coco0'], [30, -14, 'coco1'], [38, -8, 'coco0'], [40, -14, 'coco1']] as const) tree(k, ...at(f, r), 1);
    tree('mango', ...at(44, -2), 1.1); tree('breadfruit', ...at(36, 9), 1); tree('mango', ...at(46, -18), 1.1);
    post(...at(10, 4.8), ...at(9, 0.5));
    signpost(m, signs, G(at(7, 3.4)), face - 0.3); reserve(...at(7, 3.4), 0.6);
    for (const [f, r] of [[26, 3], [31, 1], [36, -1], [41, -3]]) { const q = at(f, r); if (S.free(q[0], q[1], 2)) arch(m, G(q), face + 1.0); }
    const sh = at(15, 10.5);
    if (S.free(sh[0], sh[1], 4)) { shelter(m, G(sh), face - 0.6, WARM); reserve(sh[0], sh[1], 3.5); lamps.push({ x: sh[0], y: S.y(sh[0], sh[1]) + 2.4, z: sh[1], c: WARM, power: 14, range: 7, kind: 1 }); }
    boll(...at(21, -0.6)); boll(...at(27, -9.5));
    patch(...at(11, 5), 14); patch(...at(22, 1), 12); patch(...at(19, -6.5), 10);
    uplight(...at(24, 0.5), 40);
  }
  // Palms, a pylon and a signpost along the track where it crosses the garden.
  for (const [s, side, out, k] of [[1168, -1, 3, 'coco0'], [1174, -1, 6, 'coco1'], [1181, -1, 3.5, 'coco1'], [1188, -1, 7, 'coco0'], [1196, -1, 4, 'coco1'], [1170, 1, 3.5, 'coco1'], [1179, 1, 4, 'coco0'], [1186, 1, 8, 'coco1'], [1193, 1, 3, 'frangi'], [1203, -1, 4, 'frangi2'], [1212, -1, 5, 'coco1'], [1219, -1, 8, 'coco0'], [1224, 1, 4, 'frangi2'], [1236, -1, 5, 'coco0'], [1316, -1, 4, 'coco1'], [1322, -1, 7, 'coco0'], [1330, -1, 4, 'frangi'], [1314, 1, 4, 'fanpalm'], [1322, 1, 5, 'coco0'], [1334, 1, 4, 'fanpalm'], [1246, 1, 4, 'tamarind']] as const) {
    const a = S.beside(s, side, Math.max(out, 4.8)), b = S.beside(s, side, 0);
    if (!S.free(a.x, a.z, 2, 0.8) || paved(a.x, a.z) < 1.2 || !clearOf(a.x, a.z, 1.5)) continue;
    tree(k, a.x, a.z, R.r(0.95, 1.15), Math.atan2(-(b.z - a.z), b.x - a.x) + R.r(-0.7, 0.7));
    if (s % 2 === 0) uplight(a.x + (b.x - a.x) * 0.4, a.z + (b.z - a.z) * 0.4, 60);
  }
  for (const [s, side] of [[1176, 1], [1200, -1]] as const) {
    const a = S.beside(s, side, 1.0), b = S.beside(s - 8, side, -4);
    infoPylon(m, signs, G([a.x, a.z]), facing(b.x - a.x, b.z - a.z)); reserve(a.x, a.z, 0.8);
  }

  // ---- Main path by the washroom
  {
    const F = FRAMES.path, at = (f: number, r: number) => rel(F, f, r), face = back(F);
    const w = at(29, 3);
    washroom(m, signs, G(w), face - 0.25);
    for (const r of [-2, 3, 8]) reserve(...at(29, r), 4);
    lamps.push({ x: w[0], y: S.y(w[0], w[1]) + 2.6, z: w[1], c: WARM, power: 14, range: 9, kind: 1 });
    tree('tamarind', ...at(18, -13), 0.9); tree('mango', ...at(28, -17), 1.0); tree('bodhi', ...at(44, -20), 1); 
    tree('frangi', ...at(10, 6.5), 1.3); tree('frangi2', ...at(21, 6.5), 1.25); tree('frangi', ...at(23.5, 1), 1.15);
    uplight(...at(11, 5.5), 45);
    mapBoard(m, signs, G(at(19, 3.6)), face - 0.5); reserve(...at(19, 3.6), 1);
    signpost(m, signs, G(at(22, 2.6)), face - 0.3);
    boll(...at(8, -3.8)); boll(...at(9, 3.8));
    for (const [f, r] of [[24.5, -2], [24.5, 5], [25, 8], [17, 5], [12, -6], [18, -7], [30, 10], [33, 8], [34, 3], [27, 9.5]]) put('lady', at(f, r), 1.2);
    post(...at(27, -12.5), ...at(28, -7.5), false);
  }

  // ---- Chinese Garden court
  {
    const F = FRAMES.chinese, at = (f: number, r: number) => rel(F, f, r), face = back(F);
    wall(m, G(at(21, 0)), face, 18, 3.2, 1.0, 1.6);
    for (let r = -8; r <= 8; r += 4) reserve(...at(21, r), 1.5);
    const g = at(13.2, 11.5), g2 = at(14, 14), gr = facing(g2[0] - g[0], g2[1] - g[1]);
    moonGate(m, G(g), gr, 2);
    for (const k of [-5, 5]) reserve(g[0] + Math.cos(gr) * k, g[1] - Math.sin(gr) * k, 1.5);
    const pd = at(16.5, -3.5);
    pond(m, G(pd), face, 5, 3); reserve(pd[0], pd[1], 3);
    S.add('scholar1', pd[0], S.y(pd[0], pd[1]), pd[1], 1.15, 0.4);
    put('scholar0', at(13, -5.6), 1.35, 1); put('scholar1', at(19.5, 3), 1.3); put('scholar0', at(19, 8.5), 1.0); put('scholar1', at(19.5, -6.5), 1.1);
    tree('pistache', ...at(19, 0.5), 1.2);
    tree('bamboo', ...at(18.5, 6), 1); tree('bamboo', ...at(23, -5), 1.1); tree('bamboo', ...at(9, 14), 0.9);
    tree('bodhi', ...at(28, 2), 1.15); tree('tamarind', ...at(26, -10), 1.1); tree('mango', ...at(27, 12), 1.1);
    put('mound', at(17, 3.5), 1.3); put('mound', at(18, 1.2), 1.0); put('mound', at(15.5, 7.5), 1.1); put('cycad', at(18.5, -8), 1.2); put('purple', at(19, -1.5), 1.2);
    uplight(...at(14.5, -2.5), 70, LAMP); uplight(...at(17.5, 5.5), 50); patch(...at(16, 3.5), 12);
    lamps.push({ x: g[0], y: S.y(g[0], g[1]) + 4, z: g[1], c: LAMP, power: 40, range: 10, kind: 1 });
  }
  {
    const F = COURTS.gate, at = (f: number, r: number) => rel(F, f, r);
    moonGate(m, G(at(0, 0)), back(F), 2.5);
    for (const r of [-5.5, -3, 3, 5.5]) reserve(...at(0, r), 1.3);
    tree('bamboo', ...at(3, -6), 1.1); tree('bamboo', ...at(4, 6.5), 1); tree('pistache', ...at(10, 1), 1.2); tree('bodhi', ...at(16, -4), 1.1);
    put('scholar0', at(9, -2.5), 1.2); put('scholar0', at(-2, -5), 1.15, 2); put('scholar1', at(6, 4), 1.2);
    put('mound', at(-2.5, -3.6), 1.2); put('mound', at(4, -3.8), 1.2); put('moundg', at(5, 3.8), 1.1); put('cycad', at(-1.5, -7.5), 1.2);
    uplight(...at(-3.5, -4), 80, LAMP); uplight(...at(2, -5), 60); 
    lamps.push({ x: at(-3, 0)[0], y: S.y(...at(-3, 0)) + 3.5, z: at(-3, 0)[1], c: LAMP, power: 30, range: 9, kind: 0 });
  }
  for (const [F, k] of [[COURTS.north, 1], [COURTS.west, -1]] as const) {
    const at = (f: number, r: number) => rel(F, f, r * k), face = back(F);
    wall(m, G(at(3, -1)), face, 14, 3.2, 1.3, 1.7);
    for (let r = -7; r <= 5; r += 3) reserve(...at(3, r), 1.5);
    const pd = at(-0.5, -3.5); pond(m, G(pd), face, 4.5, 2.8); reserve(pd[0], pd[1], 2.8);
    S.add('scholar1', pd[0], S.y(pd[0], pd[1]), pd[1], 1.2, 2);
    put('scholar0', at(-2, 3.5), 1.3); put('scholar0', at(0.5, -7), 1.1); put('scholar1', at(1.5, 5.5), 1.3);
    tree('bamboo', ...at(1, 8), 1); tree('bamboo', ...at(6, -5), 1.1); tree('pistache', ...at(1, 0.5), 1.2); tree('tamarind', ...at(12, 2), 1.1);
    put('mound', at(-1, 1.5), 1.3); put('mound', at(-3, 5.5), 1.1); put('moundg', at(-3.5, -5.5), 1.2); put('cycad', at(1.5, -0.5), 1.1);
    uplight(...at(-3.5, 3), 80, LAMP); uplight(...at(-3, -3), 70, LAMP); patch(...at(-2, 1.5), 12);
    const l = at(-1, 0); lamps.push({ x: l[0], y: S.y(l[0], l[1]) + 3, z: l[1], c: LAMP, power: 25, range: 9, kind: 0 });
  }
  for (const [s, side] of [[1256, 1], [1268, 1], [1306, -1]] as const) {
    const a = S.beside(s, side, 2.5), b = S.beside(s + 4, side, 5), c = S.beside(s - 2.5, side, 1.8), d = S.beside(s, side, 0.8);
    if (!S.free(a.x, a.z, 2) || paved(a.x, a.z) < 1.5 || paved(b.x, b.z) < 2 || !clearOf(a.x, a.z, 1)) continue;
    put('scholar0', [a.x, a.z], 1.15); tree('bamboo', b.x, b.z); put('mound', [c.x, c.z], 1.2);
    uplight(d.x, d.z, 45, LAMP);
  }

  // ---- Walk toward the Indian Garden
  {
    const F = FRAMES.indian, at = (f: number, r: number) => rel(F, f, r), face = back(F);
    for (const [f, r] of [[7, -4.5], [10, -4.5], [13, -5]]) gravel.push([...at(f, r), 3.0]);
    put('agave', at(7, -4.3), 1.25); put('agave', at(11, -4.6), 1.1); put('agave', at(9.5, -6.8), 1.2);
    tree('dracaena', ...at(15, -7.5), 1.3); tree('dracaena', ...at(8, -10), 1.4); tree('coco1', ...at(5, -5.5), 1.2); tree('coco0', ...at(18, -6), 1.1); tree('tamarind', ...at(26, -12), 1.1);
    tree('ashoka', ...at(48, 4), 1); tree('ashoka', ...at(50, 9), 1.1); tree('ashoka', ...at(46, 13), 0.95);
    tree('palmyra', ...at(42, 1), 1); tree('banyan', ...at(40, 12), 1.2); tree('fanpalm', ...at(15, 9), 1.1); tree('mango', ...at(34, 14), 1.1); tree('bodhi', ...at(55, -6), 1.2);
    put('moundg', at(30, 3.5), 1.6); put('moundg', at(32, 6), 1.3);
    wayPylon(m, signs, G(at(13, 5.2)), face - 0.4); wayPylon(m, signs, G(at(30, -6.5)), face + 0.3, [0.02, 0.12, 0.5]);
    signpost(m, signs, G(at(24, 5.5)), face - 0.3);
    const k: V[] = []; for (let f = -2; f <= 20; f += 2) k.push(G(at(f, f < 10 ? -2.4 : -2.6 - (f - 10) * 0.06)));
    kerb(m, k);
    uplight(...at(13, -6), 50); post(...at(20, 5.5), ...at(20, 0.5), false);
  }
  const inGravel = (x: number, z: number) => gravel.some(([gx, gz, r]) => Math.hypot(x - gx, z - gz) < r);

  S.event?.(S, { clearOf, reserve });

  // ---- Lamps and bollards along the track: few posts, each with its own pool
  for (let s = S.s0 + 6, i = 0; s < S.s1 - 6; s += 24, i++) {
    const side = i % 2 ? 1 : -1;
    search: for (const ds of [0, 4, -4, 8]) for (const sd of [side, -side]) {
      const p = S.beside(s + ds, sd, 1.6), t = S.beside(s + ds + 2, sd, -6);
      if (p.walled && paved(p.x, p.z) > 0.5 && S.free(p.x, p.z, 1, 0.3) && clearOf(p.x, p.z, 0.3)) { post(p.x, p.z, t.x, t.z, i % 2 === 0); break search; }
    }
    const q = S.beside(s + 13, -side, 0.6);
    if (q.walled && paved(q.x, q.z) > 0.3 && clearOf(q.x, q.z, 0)) boll(q.x, q.z);
  }
  for (const [s, side] of [[1184, -1], [1215, -1], [1312, -1]] as const) {
    const a = S.beside(s, side, 1.3), b = S.beside(s - 6, side, -3);
    if (S.free(a.x, a.z, 0.8, 0.3) && paved(a.x, a.z) > 0.5 && clearOf(a.x, a.z, 0.3)) signpost(m, signs, G([a.x, a.z]), facing(b.x - a.x, b.z - a.z));
  }

  // ---- Trees by zone and surveyed canopy
  for (let n = 0; n < 5000; n++) {
    const x = S.x0 + R.next() * S.size, z = S.z0 + R.next() * S.size;
    if (!S.region(x, z)) continue;
    const zone = zoneAt(x, z), h = canopy(x, z), e = edge(x, z);
    if (e < 2.5 || (h < 2 && e > 8 && zone === 'park') || (h < 1 && zone !== 'malay')) continue;
    if (staged(x, z)) continue;
    let k = R.pick(TREES[zone]);
    if (inVista(x, z)) continue;
    const big = BIG.has(k), gap = big ? 7 : k.startsWith('coco') ? 3.5 : 4.5;
    if (e < (big ? 4 : 2.5) || !clearOf(x, z, gap) || !S.free(x, z, 2.5, 1.5)) continue;
    tree(k, x, z, big ? R.r(0.85, 1.15) + Math.min(0.2, h * 0.02) : R.r(0.85, 1.2));
    if (e < 9 && R.next() < 0.12) uplight(x + 1.2, z + 0.8, big ? 90 : 55);
  }

  // ---- Beds, packed close so no soil shows
  const step = 0.85 / Math.sqrt(S.density);
  for (let z = S.z0; z < S.z0 + S.size; z += step) for (let x = S.x0; x < S.x0 + S.size; x += step) {
    const px = x + R.r(-0.4, 0.4) * step, pz = z + R.r(-0.4, 0.4) * step;
    if (!S.region(px, pz)) continue;
    const e = edge(px, pz);
    if (e < 0.4 || e > 16 || bedAt(px, pz, e) < 0.4 || inGravel(px, pz) || !clearOf(px, pz, -0.6) || !S.free(px, pz, 0.4, 0.2)) continue;
    const zone = zoneAt(px, pz), set = BEDS[zone], drift = set[Math.floor(noise(px * 0.09 + 7, pz * 0.09) * 2.4 * set.length) % set.length];
    let k = drift[e < 1.8 ? 0 : e < 5 ? 1 : 2];
    if (R.next() < 0.15 && e > 1.8) k = R.pick(drift);
    let sc = (e < 1.8 ? 1.0 : 1.1 + Math.min(0.4, e * 0.04)) * R.r(0.85, 1.2) * (S.density < 1 ? 1.2 : 1);
    if (k === 'mound' || k === 'moundg' || k === 'cycad' || k === 'lady' || k === 'purple') {
      if (R.next() < (k === 'lady' ? 0.3 : 0.12)) sc = R.r(0.8, 1.2); else k = zone === 'chinese' ? 'liriope' : 'cover';
    }
    if (e > 9 && R.next() < 0.4) continue;
    const v = R.r(0.88, 1.12);
    S.add(k, px, S.y(px, pz) - 0.03, pz, sc, undefined, [v, v, v]);
    if (e > 2 && e < 6 && R.next() < 0.003) patch(px, pz, 14);
  }
  return { inGravel };
}

/** Planted ground beside every walk; lawn beyond. */
export function bedAt(x: number, z: number, e: number) {
  const zone = zoneAt(x, z), depth = zone === 'indian' ? 6 : zone === 'park' ? 9 : 14;
  return Math.max(0, Math.min(1, (depth - e + (fbm(x * 0.05, z * 0.05) - 0.5) * 10) / 3));
}
