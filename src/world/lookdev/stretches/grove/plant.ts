// Planting and lighting of the grove stretch. Plants come from the vegetation library.
import type { LocalLightDesc } from '../../../../render/lighting/shared';
import { SPECIES, type PlantSpec, type SpeciesId } from '../../../vegetation/core/api';
import type { Lamp } from '../../stretch/nature/field';
import { v3, type C3, type Mesh, type Rng, type V } from '../../stretch/nature/mesh';
import { fbm, noise } from '../../stretch/nature/site';
import { buildEvent, eventGround, type Prints } from './event';
import { booth, fingerpost, hook, local, mast, spike } from './fittings';
import { BOOTH, ISLANDS, SIZE, TRUNKS, X0, Z0, canopy, inClearing, inPalmGrove, inVista, lawnDist, zoneAt, type Zone } from './layout';
import { FOAM_FROM } from './span';

// Warm white garden LEDs, as in dusk photos of the paths.
const LAMP: C3 = [1.0, 0.88, 0.72], WARM: C3 = [1.0, 0.8, 0.58];

export interface Site {
  R: Rng; density: number; lite: boolean; s0: number; s1: number; reach: number;
  solid: Mesh; lamps: Lamp[]; real: LocalLightDesc[]; plants: PlantSpec[];
  y(x: number, z: number): number;
  track(x: number, z: number): number;
  /** Metres outside any paving, the track included. */
  edge(x: number, z: number): number;
  region(x: number, z: number): boolean;
  /** Open ground at least `gap` from the track. */
  free(x: number, z: number, gap: number, r?: number): boolean;
  /** Headroom under overhead decks. */
  headroom(x: number, z: number): number;
  beside(s: number, side: number, out: number): V;
  occlude(x: number, z: number, r: number, k: number): void;
  /** Soft contact shadow on the ground. */
  shade(p: V, along: V, a: number, b: number): void;
  /** Places where visitors gather. */
  spots: { x: number; z: number; heading: number }[];
  prints: Prints;
  /** Ground free of trunks, buildings and decks, whatever else is planned there. */
  open(x: number, z: number, r: number): boolean;
}

const TREES: Record<Zone, SpeciesId[]> = {
  secret: ['angsana', 'tembusu', 'sea-almond', 'mahogany', 'angsana'],
  bamboo: ['gelam', 'macarthur-palm', 'golden-cane-palm', 'tembusu', 'alexandra-palm'],
  palms: ['foxtail-palm', 'royal-palm', 'fan-palm', 'coconut-palm', 'alexandra-palm', 'travellers-palm'],
  grove: ['angsana', 'tembusu', 'fan-palm', 'sea-almond', 'mahogany', 'foxtail-palm', 'angsana', 'tembusu'],
  south: ['angsana', 'tembusu', 'sea-almond', 'mahogany', 'rain-tree'],
};
/** [front, back] of each drift. */
const DRIFTS: Record<Zone, [SpeciesId, SpeciesId][]> = {
  secret: [['fern-clump', 'heliconia'], ['groundcover', 'ti-plant'], ['ornamental-grass', 'hero-shrub']],
  bamboo: [['groundcover', 'fern-clump'], ['ornamental-grass', 'golden-cane-palm']],
  palms: [['groundcover', 'fern-clump'], ['ornamental-grass', 'ti-plant']],
  grove: [['groundcover', 'fern-clump'], ['fern-clump', 'ixora'], ['ornamental-grass', 'ti-plant'], ['groundcover', 'hero-shrub']],
  south: [['ornamental-grass', 'ixora'], ['fern-clump', 'heliconia'], ['groundcover', 'hero-shrub']],
};
const drift = (x: number, z: number) => { const d = DRIFTS[zoneAt(x, z)]; return d[Math.floor(noise(x * 0.07, z * 0.07) * 7.3) % d.length]; };
const SIZE_OF: Partial<Record<SpeciesId, number>> = { 'golden-cane-palm': 0.55, 'ti-plant': 0.75, heliconia: 0.8, groundcover: 1.1 };

/** 0..1 cover of planted beds. */
export function bedAt(x: number, z: number, e: number) {
  if (lawnDist(x, z) < 1) return 0;
  const depth = 5 + 8 * fbm(x * 0.05, z * 0.05);
  return Math.max(1 - Math.min(1, Math.max(0, (e - depth) / 3)), Math.min(1, Math.max(0, (canopy(x, z) - 4) / 4)) * 0.8);
}

export function plantGrove(S: Site) {
  const { R, solid: m, lamps } = S, seg = S.lite ? 5 : 8;
  const taken = new Map<number, [number, number, number][]>();
  const key = (x: number, z: number) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
  const reserve = (x: number, z: number, r: number) => { const k = key(x, z); let l = taken.get(k); if (!l) taken.set(k, (l = [])); l.push([x, z, r]); };
  const clear = (x: number, z: number, r: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = taken.get(key(x + i * 8, z + j * 8));
      if (l) for (const [a, b, c] of l) if ((a - x) ** 2 + (b - z) ** 2 < (c + r) ** 2) return false;
    }
    return true;
  };
  const G = (x: number, z: number) => v3(x, S.y(x, z), z);
  const add = (species: string, x: number, y: number, z: number, scale: number) => S.plants.push({ species, position: [x, y, z], scale });
  let realN = 0;
  const realLight = (x: number, y: number, z: number, intensity: number, range: number, every: number) => {
    if (realN++ % every === 0) S.real.push({ position: { x, y, z }, color: 0xffdcb8, intensity, range, preset: 'window', ownerBaked: true });
  };

  // ---- light around the trunks
  for (const t of TRUNKS) {
    if (!S.region(t.x, t.z)) continue;
    S.occlude(t.x, t.z, t.seat + 3, 0.4);
    if (t.door !== null) {
      const x = t.x + Math.cos(t.door) * (t.wall + 1), z = t.z - Math.sin(t.door) * (t.wall + 1);
      lamps.push({ x, y: S.y(x, z) + 3.5, z, c: WARM, power: 30, range: 12, kind: 1 });
    }
  }
  for (const b of ISLANDS) {
    if (!S.region(b.x, b.z) || S.track(b.x, b.z) < b.r + 0.5) continue;
    const y = S.y(b.x + b.r + 0.5, b.z) + 0.4;
    for (let j = 0; j < 3; j++) { const a = j * 2.1 + b.x; add(j ? 'fan-palm' : 'foxtail-palm', b.x + Math.cos(a) * b.r * 0.45, y, b.z + Math.sin(a) * b.r * 0.45, R.r(0.8, 1.1)); }
    reserve(b.x, b.z, b.r + 1);
  }

  // ---- ticket booth and fingerposts
  const face = (a: V, b: V) => Math.atan2(b.x - a.x, b.z - a.z);
  search: for (let r = 0; r < 30; r += 1.5) for (let i = 0; i < 16; i++) {
    const x = BOOTH[0] + Math.cos(i * 0.3927) * r, z = BOOTH[1] + Math.sin(i * 0.3927) * r;
    if (!S.free(x, z, 3.5, 3) || !clear(x, z, 3)) continue;
    const rot = face(v3(x, 0, z), v3(1246, 0, 90)), y = S.y(x, z), o = v3(x, y, z), L = local(o, rot);
    booth(m, o, rot, WARM);
    for (const px of [-1.75, 1.75]) S.prints.face('ticket', L(px - 0.17, 0.4, 1.6), L(px + 0.17, 0.4, 1.6), L(px + 0.17, 2.55, 1.6), L(px - 0.17, 2.55, 1.6), 0, true);
    lamps.push({ x: x + Math.sin(rot) * 3, y: y + 2.6, z: z + Math.cos(rot) * 3, c: WARM, power: 22, range: 9, kind: 1 });
    reserve(x, z, 3.5);
    S.spots.push({ x: x + Math.sin(rot) * 3.2, z: z + Math.cos(rot) * 3.2, heading: rot });
    break search;
  }
  for (const [s, side] of [[630, -1], [742, 1], [766, -1]]) {
    const c = S.beside(s, side, 3.2);
    if (S.free(c.x, c.z, 1.2, 0.8)) { fingerpost(m, G(c.x, c.z), face(c, S.beside(s - 20, side, -4))); reserve(c.x, c.z, 1); }
  }

  const event = buildEvent(S, S.prints, S.open, reserve);

  // ---- light along the route: separate pools with darker ground between them
  let n = 0;
  for (let s = S.s0 + 8; s < S.s1 - 4; s += 22, n++) {
    const side = n % 2 ? 1 : -1;
    let p: V | null = null, sd = side;
    for (const [k, o] of [[side, 3.4], [-side, 3.4], [side, 6.5], [-side, 6.5], [side, 9], [-side, 9]] as const) {
      const c = S.beside(s, k, o);
      if ((k > 0 && s > FOAM_FROM - 4) || eventGround(s, k, o) || inClearing(c.x, c.z) || Math.hypot(c.x - 1249, c.z - 197) < 30) continue;
      if (S.free(c.x, c.z, 1, 0.6) && clear(c.x, c.z, 1) && S.headroom(c.x, c.z) > 12) { p = G(c.x, c.z); sd = k; break; }
    }
    if (!p) continue;
    const to = S.beside(s + 3, sd, -7), L = Math.hypot(to.x - p.x, to.z - p.z);
    const head = mast(m, p, 8.5, (to.x - p.x) / L, (to.z - p.z) / L, LAMP, seg);
    lamps.push({ x: head.x, y: head.y, z: head.z, c: LAMP, power: 650, range: 26, kind: 3, aim: [to.x, to.y, to.z], cone: 0.88 });
    if (n % (S.lite ? 2 : 1) === 0) S.real.push({ position: { x: head.x, y: head.y, z: head.z }, color: 0xffe6cc, intensity: 110, range: 24, preset: 'window', ownerBaked: true });
    reserve(p.x, p.z, 0.8);
  }
  for (let s = S.s0 + 4, i = 0; s < S.s1 - 2; s += 9, i++) {
    const side = i % 2 ? 1 : -1;
    if ((side > 0 && s > FOAM_FROM - 3) || eventGround(s, side, 1)) continue;
    const c = S.beside(s, side, 0.8), o = S.beside(s, side, 0);
    if (S.edge(c.x, c.z) < 0.3 || !S.free(c.x, c.z, 0.4, 0.3) || !clear(c.x, c.z, 0.3)) continue;
    const L = Math.hypot(o.x - c.x, o.z - c.z), dx = (o.x - c.x) / L, dz = (o.z - c.z) / L, p = G(c.x, c.z);
    hook(m, p, dx, dz, LAMP, S.lite ? 4 : 6);
    lamps.push({ x: p.x + dx * 2, y: p.y + 2.2, z: p.z + dz * 2, c: LAMP, power: 30, range: 7, kind: 1 });
    realLight(p.x, p.y + 3, p.z, 24, 12, S.lite ? 3 : 1);
    reserve(p.x, p.z, 0.5);
  }

  // ---- trees
  let trees = 0;
  const isBig = (k: SpeciesId) => SPECIES[k].kind === 'tree' && SPECIES[k].height > 10;
  const tree = (k: SpeciesId, x: number, z: number, h: number) => {
    const big = isBig(k), y = S.y(x, z), w = (SPECIES[k].crown * h) / SPECIES[k].height;
    S.plants.push({ species: k, position: [x, y - 0.1, z], height: h });
    trees++;
    reserve(x, z, big ? Math.min(3.2, w * 0.22) : 1.3);
    S.occlude(x, z, Math.max(3, w * 0.6), big ? 0.6 : 0.3);
    if (S.track(x, z) < 18 && trees % 3 === 0) {
      const gx = S.edge(x + 1, z) - S.edge(x - 1, z), gz = S.edge(x, z + 1) - S.edge(x, z - 1), L = Math.hypot(gx, gz) || 1;
      const lx = x - (gx / L) * 1.5, lz = z - (gz / L) * 1.5;
      if (S.edge(lx, lz) > 0.3) { spike(m, G(lx, lz), WARM); realLight(lx, y + 3, lz, 16, 11, S.lite ? 3 : 1); }
    }
  };
  const fits = (k: SpeciesId, x: number, z: number) => {
    const big = isBig(k);
    if (inClearing(x, z) || S.edge(x, z) < (big ? 2 : 1.2) || !S.region(x, z) || !clear(x, z, big ? 2.4 : 1.3) || !S.free(x, z, big ? 4 : 3, big ? 2 : 1.2)) return false;
    if (S.headroom(x, z) < (big ? 18 : 12)) return false;
    if (big && TRUNKS.some((t) => Math.hypot(x - t.x, z - t.z) < t.crown * 0.7)) return false;
    return !(big && inVista(x, z) && S.track(x, z) < 14);
  };
  const heightOf = (k: SpeciesId, c: number) => (isBig(k) ? Math.min(SPECIES[k].height * 1.1, Math.max(10, 9 + c * 0.6 + R.r(-1, 2))) : SPECIES[k].height * R.r(0.85, 1.2));
  // Tall fan palms behind the ticket booth, with broad crowns further back to close the view.
  for (let i = 0; i < 900; i++) {
    const far = i > 600, b = ((far ? R.r(56, 72) : R.r(44, 76)) * Math.PI) / 180, d = far ? R.r(85, 120) : R.r(34, 80), x = 1246 + Math.sin(b) * d, z = 90 - Math.cos(b) * d;
    const k: SpeciesId = far ? R.pick(['tembusu', 'mahogany', 'rain-tree'] as const) : 'fan-palm';
    if (S.track(x, z) > 4 && S.edge(x, z) > 1 && clear(x, z, far ? 3 : 1.6) && S.open(x, z, 2)) tree(k, x, z, far ? R.r(18, 22) : R.r(10, 15));
  }
  // A front row along the route, so the verges read from the chase camera.
  for (const side of [1, -1]) for (let s = S.s0 + R.r(0, 6); s < S.s1 + 10; s += R.r(7, 11)) {
    const p = S.beside(s, side, R.r(4.5, 16));
    if (inPalmGrove(p.x, p.z)) continue;
    const list: SpeciesId[] = s > 735 && s < 800 ? ['coconut-palm', 'foxtail-palm', 'angsana', 'tembusu'] : TREES[zoneAt(p.x, p.z)];
    for (let i = 0; i < 3; i++) { const k = R.pick(list); if (fits(k, p.x, p.z)) { tree(k, p.x, p.z, heightOf(k, canopy(p.x, p.z))); break; } }
  }
  const step = S.lite ? 7 : 6;
  for (let z = Z0 + 6; z < Z0 + SIZE - 6; z += step) for (let x = X0 + 6; x < X0 + SIZE - 6; x += step) {
    const px = x + R.r(-3, 3), pz = z + R.r(-3, 3);
    if (!S.region(px, pz) || S.edge(px, pz) < 1.2 || inPalmGrove(px, pz)) continue;
    const k = R.pick(TREES[zoneAt(px, pz)]);
    if (fits(k, px, pz)) tree(k, px, pz, heightOf(k, canopy(px, pz)));
  }

  // ---- beds in layers behind the kerb
  const sp = S.lite ? 1.9 : 1.25;
  for (const side of [1, -1]) for (let s = S.s0; s < S.s1; s += sp) for (let row = 0; row < 3; row++) {
    const q = s + R.r(0, sp), out = 1.1 + row * 1.5 + R.r(0, 0.8);
    if (eventGround(q, side, out)) continue;
    const p = S.beside(q, side, out);
    if (S.edge(p.x, p.z) < 0.6 || !clear(p.x, p.z, 0.3) || !S.free(p.x, p.z, 0.8, 0.4)) continue;
    const k = drift(p.x, p.z)[row ? 1 : 0];
    add(k, p.x, S.y(p.x, p.z) - 0.04, p.z, (SIZE_OF[k] ?? 1) * R.r(0.85, 1.15) * (1 + row * 0.12));
  }
  const far = S.lite ? 22 : 34, g = S.lite ? 3.2 : 2.2;
  for (let z = Z0 + 4; z < Z0 + SIZE - 4; z += g) for (let x = X0 + 4; x < X0 + SIZE - 4; x += g) {
    const px = x + R.r(-0.4, 0.4) * g, pz = z + R.r(-0.4, 0.4) * g, d = S.track(px, pz);
    if (d < 5.5 || d > far) continue;
    const e = S.edge(px, pz);
    if (e < 0.6 || e > 6 || !S.region(px, pz) || bedAt(px, pz, e) < 0.5 || !clear(px, pz, 0.3) || !S.free(px, pz, 0.5, 0.4)) continue;
    const k = drift(px, pz)[e < 1.8 ? 0 : 1];
    add(k, px, S.y(px, pz) - 0.04, pz, (SIZE_OF[k] ?? 1) * R.r(0.9, 1.3));
  }
  return { ...event, trees };
}
