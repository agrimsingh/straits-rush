// Hand-fitted placement of the hero props, read from street photographs. Pure: shared by geometry and collision.
import type { City } from '../kit/city';
import { Clearance, type PropKind } from '../kit/clearance';
import { asphaltAt, surfaceY } from '../kit/footway';
import { cumulative, frameAt, headingOf, inRect } from '../kit/geom';
import type { RoadEdge } from '../kit/types';
import { HERO, inHero } from './region';

/** Footprint: half extents along local X and Z and height. */
export const SHAPES = {
  shelter: [5.2, 1.6, 4.0], seat: [1.8, 0.55, 1.0], boards: [1.45, 0.1, 2.3], totem: [0.8, 0.22, 2.6],
  chevron: [0.12, 0.12, 1.0], globe: [0.25, 0.25, 4.3], picket: [1.6, 1.2, 0.8], pot: [0.28, 0.28, 1.0], urn: [0.38, 0.38, 1.4],
  chain: [0.08, 0.08, 1.0], post: [0.08, 0.08, 1.0], bench: [0.9, 0.35, 1.0], benchStone: [1.1, 0.4, 0.9],
  attenuator: [0.62, 1.4, 1.85], cushion: [0.52, 0.62, 1.1], trough: [1.3, 0.6, 1.5], barrierRed: [0.95, 0.26, 0.85], barrierWhite: [0.95, 0.26, 0.85],
} satisfies Record<string, [number, number, number]>;
export type HeroKind = keyof typeof SHAPES;

export interface Placed {
  k: HeroKind; x: number; y: number; z: number; h: number;
  /** Members of one group are kept or dropped together. */
  g: number;
  /** Part of a larger object; its footprint is covered by the group's first member. */
  part?: boolean;
  /** Stands on a median or kerb line and is dropped, never moved, for a race. */
  island?: boolean;
}

export function toWorld(x: number, z: number, h: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(h), s = Math.sin(h);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

/** Shared review cameras at street level. */
const CAMERAS: [number, number][] = [[72, -388], [52, -305], [16, -252], [110, -388], [74.7, -254.4], [68.9, -291.4], [62.1, -263.1], [33.6, -197.8]];

const road = (e: RoadEdge) => e.name === 'Fullerton Road' && e.grade === 'ground' && e.kind === 'trunk';

export function layoutOf(city: City): Placed[] {
  return city.memo('hero.layout', () => (HERO.enabled && inRect(city.data.coverage, 45, -290) ? build(city) : []));
}

function build(c: City): Placed[] {
  const out: Placed[] = [];
  let group = 0;
  const onRoad = (x: number, z: number) => asphaltAt(c, x, z, c.ground(x, z)) !== null;
  const trunks = c.featuresIn(HERO.rect, 'tree', 5);
  const lamps = c.featuresIn(HERO.rect, 'lamp', 5).filter((f) => f.props?.subtype === 'street');

  const fits = (k: HeroKind, x: number, z: number, h: number, gap = 0.25) => {
    const [hx, hz] = SHAPES[k];
    if (!inHero(x, z) || !c.isLand(x, z)) return false;
    if (CAMERAS.some(([a, b]) => Math.hypot(a - x, b - z) < 2.5 + Math.max(hx, hz))) return false;
    for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) {
      const [qx, qz] = toWorld(x, z, h, u * (hx + gap), v * (hz + gap));
      if (onRoad(qx, qz) || c.buildingAt(qx, qz)) return false;
    }
    return !trunks.some((t) => Math.hypot(t.x - x, t.z - z) < 0.8 + Math.min(hx, hz));
  };
  const add = (k: HeroKind, x: number, z: number, h: number, o: Partial<Placed> = {}) => {
    const p: Placed = { k, x, y: surfaceY(c, x, z), z, h, g: ++group, ...o };
    out.push(p);
    return p;
  };
  const put = (k: HeroKind, x: number, z: number, h: number) => (fits(k, x, z, h) ? add(k, x, z, h) : null);

  /** Kerb on the left of a one-way carriageway near (x, z), found on the generated surface. */
  const kerb = (x: number, z: number) => {
    const hit = c.nearEdges(x, z, 40, (e) => { if (!road(e)) return false; const f = c.at(e.id, e.length / 2); return f.dz < 0; })[0];
    if (!hit) return null;
    const f = c.at(hit.edge.id, hit.s), nx = f.dz, nz = -f.dx;
    let d = 0;
    while (d < 25 && (onRoad(f.x + nx * d, f.z + nz * d) || d < 3)) d += 0.1;
    if (d >= 25) return null;
    const kx = f.x + nx * d, kz = f.z + nz * d;
    return { at: (o: number): [number, number] => [kx + nx * o, kz + nz * o], h: headingOf(-nx, -nz), dx: f.dx, dz: f.dz };
  };
  /** Along the west kerb (northbound) at a given z. */
  const west = (z: number) => kerb(30.3 + (-238.9 - z) * 0.41, z);
  const byKerb = (k: HeroKind, q: ReturnType<typeof kerb>, o: number, turn = 0) => {
    if (!q) return null;
    for (const extra of [0, 0.5, 1, 1.5]) { const p = put(k, ...q.at(o + extra), q.h + turn); if (p) return p; }
    return null;
  };

  // ---- stop 03011, Fullerton Square
  const stop = west(-285);
  if (stop) {
    const [x, z] = stop.at(1.4 + 1.6), h = stop.h, g = ++group;
    let y = surfaceY(c, x, z);
    for (const u of [-2.8, 2.8]) y = Math.max(y, Math.min(y + 0.3, surfaceY(c, ...toWorld(x, z, h, u, 0))));
    add('shelter', x, z, h, { g, y });
    add('seat', ...toWorld(x, z, h, 0, 0), h, { g, y, part: true });
    // Local +X points back toward oncoming traffic, where the boards and the advertising case stand.
    add('boards', ...toWorld(x, z, h, 4.5, 0.7), h, { g, y, part: true });
    for (let i = 0; i < 7; i++) add('chevron', ...toWorld(x, z, h, 8 - i * 2.2, -1.75), h, { g, part: true });
    const [tx, tz] = toWorld(x, z, h, 7.4, 0.3);
    add('totem', tx, tz, h - Math.PI / 2 + 0.5, { g });
  }

  // ---- Fullerton Square forecourt: globe posts and picket beds
  for (const z of [-251, -262, -271]) byKerb('globe', west(z), 2.2);
  byKerb('picket', west(-256.5), 6.2); byKerb('picket', west(-267), 6.2);
  for (const [x, z] of [[24, -281], [12, -281], [0, -282], [22, -272]]) put('globe', x, z, 0.3);
  for (const [x, z] of [[10.5, -258], [7, -265.5], [17.6, -264.5]]) {
    if (trunks.some((t) => Math.hypot(t.x - x, t.z - z) < 2.3)) continue;
    put('picket', x, z, -0.25);
  }
  put('picket', 6, -281.5, 0.12); put('picket', 18, -281.5, 0.12);
  put('bench', 6, -278.8, Math.PI + 0.12); put('bench', 18, -278.8, Math.PI + 0.12);

  // ---- east frontage of the hotel
  for (const z of [-318, -330, -346, -362]) {
    const q = west(z);
    if (q && !lamps.some((l) => Math.hypot(l.x - q.at(3.6)[0], l.z - q.at(3.6)[1]) < 4)) byKerb('globe', q, 3.4);
  }
  // along the garden edge of the path that rounds the hotel's north-east corner
  for (const [x, z] of [[63.2, -373.8], [58.5, -385.5], [52, -394]]) put('globe', x, z, 0.4);

  // ---- riverside quay
  /** Frame on a straight quay edge from a to b: t metres along, o metres inland. */
  const quay = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    const k = c.isLand(ax + dx * L / 2 - dz * 3, az + dz * L / 2 + dx * 3) ? 1 : -1, nx = -dz * k, nz = dx * k;
    return { at: (t: number, o: number): [number, number] => [ax + dx * t + nx * o, az + dz * t + nz * o], along: Math.atan2(-dz, dx), out: headingOf(-nx, -nz) };
  };
  {
    // Between the pool podium and Anderson Bridge: chain posts with pots between them, benches and globe posts behind.
    const q = quay(-20.5, -419.6, -1.8, -436.4), g = ++group, t0 = 5, n = 8;
    for (let i = 0; i <= n; i++) {
      add(i < n ? 'chain' : 'post', ...q.at(t0 + i * 2.4, 1.6), q.along, { g, part: i > 0 });
      if (i < n) add(i % 3 === 1 ? 'urn' : 'pot', ...q.at(t0 + i * 2.4 + 1.2, 2.3), i * 1.7, { g, part: true });
    }
    for (const t of [8, 21]) put('globe', ...q.at(t, 6.5), 0);
    for (const t of [13, 15.6]) put('bench', ...q.at(t, 6.2), q.out);
    for (const [x, z] of [[3, -425], [14.5, -425]]) put('urn', x, z, 0);
    put('globe', 8.8, -431, 0.2);
  }
  {
    // In front of the pool podium: clustered pots just inside the railing.
    const q = quay(-20.5, -419.6, -47, -381.3);
    for (const [t, k] of [[15, 'pot'], [16.2, 'urn'], [24, 'pot'], [33, 'urn'], [34.3, 'pot'], [42, 'pot']] as const) put(k, ...q.at(t, 1.4), t * 2.1);
    // Between the podium and Cavenagh Bridge.
    for (const [x, z] of [[-43, -378.5], [-50.5, -369.5]]) put('globe', x, z, 0.6);
    put('urn', -42.3, -380.6, 1); put('pot', -44.6, -376.2, 2);
  }

  // ---- foot of Esplanade Bridge
  {
    const hit = c.nearEdges(86, -406, 20, (e) => e.name === 'Esplanade Drive' && c.at(e.id, 1).dz < 0)[0];
    if (hit) {
      const f = c.at(hit.edge.id, hit.s), l = hit.edge.width / 2 + 0.9;
      const x = f.x + f.dz * l, z = f.z - f.dx * l, y = f.y + 0.1, g = ++group;
      add('attenuator', x, z, headingOf(-f.dx, -f.dz), { g, y });
      add('trough', x + f.dz * 2.1 + f.dx * 0.6, z - f.dx * 2.1 + f.dz * 0.6, headingOf(-f.dz, f.dx), { g, y, part: true });
    }
  }

  // ---- waterfront benches
  for (const f of c.featuresIn(HERO.rect, 'bench')) add('bench', f.x, f.z, f.heading ?? 0);
  for (const sh of c.data.shores) {
    if (sh.kind !== 'promenade' && sh.kind !== 'quay') continue;
    const p3: number[] = [];
    for (let i = 0; i < sh.pts.length; i += 2) p3.push(sh.pts[i], 0, sh.pts[i + 1]);
    const cum = cumulative(p3), L = cum[cum.length - 1];
    for (let s = 30; s < L; s += 48) {
      const f = frameAt(p3, cum, s);
      if (!inHero(f.x, f.z)) continue;
      // the hotel forecourt and podium frontage are dressed above
      if (f.x < 35 && f.z < -375) continue;
      if (f.x > 60 && f.x < 125 && f.z < -420) continue;
      const o = sh.kind === 'quay' ? 5 : 6;
      for (const a of [-1.6, 1.6]) put('benchStone', f.x + f.dz * o + f.dx * a, f.z - f.dx * o + f.dz * a, headingOf(-f.dz, f.dx));
    }
  }
  return out;
}

export const heroTarget = (k: HeroKind): PropKind => (k === 'globe' ? 'lamps' : 'furniture');

const resolved = new WeakMap<Clearance, Placed[]>();

/** The layout minus whatever a race corridor or landmark claims. Kerbside groups step back off a corridor first. */
export function placedFor(c: City, clear: Clearance): Placed[] {
  const all = layoutOf(c);
  if (clear.empty) return all;
  const hit = resolved.get(clear);
  if (hit) return hit;
  const groups = new Map<number, Placed[]>();
  for (const p of all) { const l = groups.get(p.g); if (l) l.push(p); else groups.set(p.g, [p]); }
  const track = new Clearance({ zones: clear.zones.filter((z) => z.source === 'track') });
  const blocked = (p: Placed, cl: Clearance, x = p.x, z = p.z) => {
    const [hx, hz, ht] = SHAPES[p.k];
    if (p.k === 'chain') return cl.blocked('furniture', ...toWorld(x, z, p.h, 1.2, 0), 1.2, p.y, p.y + ht);
    const r = Math.min(hx, hz), half = Math.max(0, hx - r);
    return (half > 0.3 ? [-half, 0, half] : [0]).some((u) => cl.blocked(heroTarget(p.k), ...toWorld(x, z, p.h, u, 0), r, p.y, p.y + ht));
  };
  const out: Placed[] = [];
  for (const l of groups.values()) {
    const lead = l[0], solid = l.filter((p) => !p.part || p.k === 'chain');
    if (!solid.some((p) => blocked(p, clear))) { out.push(...l); continue; }
    if (lead.island || lead.k === 'attenuator' || lead.k === 'chain' || !blocked(lead, track)) continue;
    for (let back = 1; back <= 8; back++) {
      const [x, z] = toWorld(lead.x, lead.z, lead.h, 0, back);
      if (solid.some((p) => blocked(p, clear, p.x + x - lead.x, p.z + z - lead.z))) continue;
      if (c.buildingAt(x, z) || asphaltAt(c, x, z, lead.y) !== null) break;
      const dy = surfaceY(c, x, z) - surfaceY(c, lead.x, lead.z);
      for (const p of l) if (p.k !== 'chevron') out.push({ ...p, x: p.x + x - lead.x, z: p.z + z - lead.z, y: p.y + dy });
      break;
    }
  }
  resolved.set(clear, out);
  return out;
}
