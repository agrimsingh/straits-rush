import { drawSectors, sectorRows } from '../sky/registry';
import { BASE_PARAMS } from './classify';
import type { FacadeSpec } from './facade';
import { facadeFrom } from './facade';
import { Rng, clamp, orient, shadeHex } from './geom';
import { Sink } from './sink';
import type { MeshData } from './sink';
import type { Hex, Material, Params, Vec2, Vec3 } from './types';

const GENERIC = 0, HDB = 1, CONDO = 2, OFFICE = 3, HOTEL = 4, INDUSTRIAL = 5, CIVIC = 6;
const GROUND = 4;

interface Look { p: Partial<Params>; f?: Partial<FacadeSpec>; trim: Hex; glass?: boolean }

const L = (pattern: Params['pattern'], wall: Hex, trim: Hex, glass: Hex, win: [number, number], bay: number, floor: number, extra: Partial<Params> = {}, f: Partial<FacadeSpec> = {}, isGlass = false): Look =>
  ({ p: { pattern, wall, trim, frame: shadeHex(trim, 0.7), glass, win, bay, floor, mat: isGlass ? 'metal' : 'concrete', sill: (1 - win[1]) / 2, ...extra }, f, trim, glass: isGlass });
const home: Partial<Params> = { interior: 'home', warm: 0.75, lit: 0.42 };
const office: Partial<Params> = { interior: 'office', warm: 0.3, lit: 0.45, mat: 'glass' };
const hotel: Partial<Params> = { interior: 'hotel', warm: 0.85, lit: 0.5 };

const LOOKS: Record<number, Look[]> = {
  [HDB]: [
    L('punched', '#cfc8b8', '#b5654a', '#4a5458', [0.6, 0.5], 3.4, 2.9, home),
    L('corridor', '#d4d0c4', '#7f9a8c', '#4a5458', [0.9, 0.5], 3.6, 2.9, { ...home, sill: 0.36 }),
    L('punched', '#c9bba0', '#c9953f', '#4a5458', [0.62, 0.52], 3.4, 2.9, home),
    L('grid', '#d2d3d0', '#5f7c96', '#46525a', [0.7, 0.6], 3.6, 2.9, home),
    L('bands', '#c4c2ba', '#d9d8d2', '#46525a', [0.95, 0.48], 3.4, 2.9, home),
    L('punched', '#bfb3ae', '#8c6f86', '#4a5458', [0.6, 0.5], 3.4, 2.9, home),
  ],
  [CONDO]: [
    L('balcony', '#c8c2b6', '#8d8478', '#4e5c60', [0.85, 0.7], 4.5, 3.2, home, { balustrade: 'solid' }),
    L('balcony', '#d3d1cb', '#6d7378', '#4a5a62', [0.9, 0.75], 4.5, 3.2, home, { balustrade: 'glass' }),
    L('mullion', '#8d9296', '#b8bab8', '#55707c', [0.92, 0.78], 3, 3.3, { ...home, mat: 'glass' }, { freeSpandrel: true }, true),
    L('fins', '#6f6660', '#a58c6e', '#4c5560', [0.9, 0.85], 1.8, 3.3, { ...home, mat: 'glass' }, {}, true),
    L('vertical', '#b7b0a4', '#d0cabf', '#4e5a60', [0.6, 0.9], 3.6, 3.2, home),
    L('balcony', '#a39a8e', '#d4cfc6', '#505c62', [0.85, 0.7], 5, 3.2, home, { balustrade: 'glass' }),
    L('grid', '#5d6166', '#8a8d90', '#50606a', [0.75, 0.7], 3.8, 3.3, home),
  ],
  [OFFICE]: [
    L('mullion', '#7b8286', '#9aa0a4', '#4f6c80', [0.94, 0.85], 3, 4, office, { panelVar: 0.4 }, true),
    L('mullion', '#6e7a78', '#8e9a98', '#4f7a74', [0.94, 0.85], 3, 4, office, { panelVar: 0.3, glassSpandrel: true }, true),
    L('fins', '#9c9a94', '#c4c2bc', '#4c5c66', [0.96, 0.86], 1.8, 4, office, {}, true),
    L('mullion', '#4c5056', '#6a6e74', '#3c4650', [0.94, 0.9], 3, 4, { ...office, warm: 0.45 }, { glassSpandrel: true }, true),
    L('ribbon', '#b4b0a6', '#c4c0b8', '#47545c', [0.95, 0.5], 4, 4, { ...office, mat: 'stone' }),
    L('grid', '#a89a88', '#bdb09e', '#4a5058', [0.7, 0.6], 3.6, 4, { ...office, mat: 'granite' }),
    L('bands', '#8a8c8e', '#c8c8c6', '#50667a', [0.98, 0.5], 4, 4, office, {}, true),
    L('mullion', '#8a8070', '#a89c88', '#7a6a55', [0.94, 0.85], 3, 4, { ...office, warm: 0.6 }, {}, true),
  ],
  [HOTEL]: [
    L('ribbon', '#d2cdc2', '#b8b2a6', '#4c5860', [0.95, 0.55], 4, 3.3, hotel),
    L('balcony', '#bdb5a8', '#ddd8ce', '#4c5860', [0.9, 0.7], 4.2, 3.3, hotel, { balustrade: 'glass' }),
    L('mullion', '#7c7a76', '#a8a49c', '#58687a', [0.92, 0.75], 2.1, 3.3, { ...hotel, mat: 'glass' }, { freeSpandrel: true }, true),
    L('grid', '#c0b49e', '#d0c6b2', '#4c5860', [0.65, 0.65], 4, 3.3, hotel),
  ],
  [INDUSTRIAL]: [
    L('louvre', '#a4a8a8', '#8c9092', '#4a5258', [0.8, 0.3], 6, 4.5, { interior: 'civic', warm: 0.3, lit: 0.25, mat: 'metal' }),
    L('ribbon', '#b8b6ae', '#a0a4a4', '#4a5258', [0.9, 0.35], 6, 4.5, { interior: 'civic', warm: 0.3, lit: 0.3 }),
    L('punched', '#9aa2a8', '#b0b4b6', '#4a5258', [0.5, 0.4], 6, 4.5, { interior: 'civic', warm: 0.3, lit: 0.25 }),
  ],
  [CIVIC]: [
    L('ribbon', '#c6c0b2', '#a8a294', '#4c5860', [0.9, 0.5], 4, 3.8, { interior: 'civic', warm: 0.4, lit: 0.35 }),
    L('grid', '#b9b2a4', '#9a6c58', '#4c5860', [0.6, 0.55], 4, 3.8, { interior: 'civic', warm: 0.4, lit: 0.35 }),
    L('vertical', '#cfcfc9', '#b0b0aa', '#4c5860', [0.55, 0.9], 4, 3.8, { interior: 'civic', warm: 0.4, lit: 0.4 }),
  ],
};
LOOKS[GENERIC] = [LOOKS[CIVIC][0], LOOKS[OFFICE][4], LOOKS[CONDO][4], LOOKS[OFFICE][5]];

type Roof = 'plant' | 'screen' | 'stepped' | 'sloped' | 'pyramid' | 'barrel' | 'frame' | 'mast';
interface Box { x: number; z: number; c: number; s: number; hu: number; hv: number }

const at = (b: Box, u: number, v: number): Vec2 => [b.x + b.c * u - b.s * v, b.z + b.s * u + b.c * v];
const sub = (b: Box, u: number, v: number, hu: number, hv: number): Box => { const [x, z] = at(b, u, v); return { ...b, x, z, hu, hv }; };
const rectRing = (b: Box, k = 1): Vec2[] => { const u = b.hu * k, v = b.hv * k; return orient([at(b, -u, -v), at(b, u, -v), at(b, u, v), at(b, -u, v)]); };
const chamfer = (b: Box, f = 0.3): Vec2[] => {
  const u = b.hu, v = b.hv, c = v * f;
  return orient([at(b, -u + c, -v), at(b, u - c, -v), at(b, u, -v + c), at(b, u, v - c), at(b, u - c, v), at(b, -u + c, v), at(b, -u, v - c), at(b, -u, -v + c)]);
};
const oval = (b: Box, n = 10): Vec2[] => orient(Array.from({ length: n }, (_, i) => at(b, Math.cos((i / n) * 6.2832) * b.hu * 1.05, Math.sin((i / n) * 6.2832) * b.hv * 1.05)));
const cross = (b: Box): Vec2[] => {
  const u = b.hu * 1.08, v = b.hv * 1.08, a = u * 0.45, c = v * 0.45;
  return orient(([[-a, -v], [a, -v], [a, -c], [u, -c], [u, c], [a, c], [a, v], [-a, v], [-a, c], [-u, c], [-u, -c], [-a, -c]] as Vec2[]).map(([p, q]) => at(b, p, q)));
};
const ell = (b: Box): Vec2[] => { const u = b.hu * 1.1, v = b.hv * 1.15, t = v * 0.1; return orient([at(b, -u, -v), at(b, u, -v), at(b, u, t), at(b, -u + v * 1.1, t), at(b, -u + v * 1.1, v), at(b, -u, v)]); };
const scaled = (r: Vec2[], b: Box, k: number): Vec2[] => r.map((q) => [b.x + (q[0] - b.x) * k, b.z + (q[1] - b.z) * k]);
const P3 = (q: Vec2, y: number): Vec3 => [q[0], y, q[1]];

interface Mass { kind: number; fill: number; base: number; detail: number }

/** Rows are [x, z, w, d, rot, h, residential]. Detail follows apparent height from Marina Bay. */
function decode([x, z, w, d, , h, res]: number[]): Mass | null {
  const k = Math.abs(Math.floor(x * 7 + z * 13)), asp = Math.max(w, d) / Math.max(1, Math.min(w, d));
  const ang = h / Math.max(1500, Math.hypot(x - 400, z + 400));
  if (ang < 0.0055 && w * d < 6000) return null; // pays for shaped towers
  const kind = res ? (asp > 2.6 || k % 3 === 0 ? HDB : CONDO) : h > 45 ? (k % 4 ? OFFICE : HOTEL) : w * d > 5000 ? INDUSTRIAL : k % 3 ? CIVIC : GENERIC;
  return { kind, fill: k % 5 === 0 ? 0.65 : 0.85, base: 0, detail: h >= 90 && ang > 0.03 ? 2 : h >= 60 && ang > 0.016 ? 1 : 0 };
}

/** A tall outline far wider than a tower is a podium carrying slimmer shafts. */
function split(rows: number[][]): [number[], Mass][] {
  const out: [number[], Mass][] = [];
  for (const row of rows) {
    const m = decode(row); if (!m) continue;
    let [x, z, w, d, rot, h, res] = row;
    if (d > w) { [w, d] = [d, w]; rot += Math.PI / 2; }
    if (h < 60 || w * d < 4500 || m.kind === HDB) { out.push([[x, z, w, d, rot, h, res], m]); continue; }
    const pod = Math.min(20, h * 0.2), n = clamp(Math.round(w / 70), 1, 3), side = Math.min(d * 0.8, w / n * 0.75, res ? 32 : 45);
    out.push([[x, z, w, d, rot, pod, res], { ...m, detail: 0 }]);
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n - 0.5) * w;
      out.push([[x + Math.cos(rot) * u, z + Math.sin(rot) * u, Math.min(w / n * 0.75, side * 1.4), side, rot, h, res], { ...m, base: pod }]);
    }
  }
  return out;
}

/** Skyline masses beyond the detailed city, seated at lowland level (the terrain grid ends at coverage). */
export function buildHorizon(rows: number[][], ox: number, oz: number): MeshData {
  const g = new Sink(ox, oz);
  const slots = new Map<number, number>();
  const slotFor = (kind: number, li: number, h: number, variant: number, coarse = 0) => {
    const hc = h > 60 ? 100 : 30;
    const key = (((kind * 8 + li) * 128 + hc) * 4 + variant) * 2 + coarse;
    // beyond a few kilometres single windows fall under a pixel; larger cells keep lit clusters readable
    const k = coarse ? 1.8 : 1.25;
    let s = slots.get(key);
    if (s === undefined) {
      const l = LOOKS[kind][li], p = { ...BASE_PARAMS, wear: 0.15, recess: 0.3, ...l.p };
      s = g.addFacade(facadeFrom(p, GROUND, hc, key % 991, { ...l.f, bay: Math.max(p.bay, 3) * k, floor: p.floor * k, split: [2, 1], group: 1, lit: clamp(p.lit * [0.7, 0.9, 1.1, 0.8][variant], 0, 0.6), emit: [1.4, 1.7, 1.6, 1.9][variant], warm: clamp(p.warm + (variant === 3 ? 0.2 : 0), 0, 1), zone: 4, floorRun: 3, glowMode: 'none' }));
      slots.set(key, s);
    }
    return s;
  };
  const neutral = slotFor(CIVIC, 0, 30, 0);
  const roofs: Hex[] = ['#77756f', '#6d6e6c', '#85817a', '#62666a'];

  const roofCol = (r: Rng) => g.surf('membrane', r.pick(roofs));
  const walls = (ring: Vec2[], slot: number, y0: number, y1: number, G: number) => { g.facade(slot); g.walls(ring, y0, y1, 0, y0 < G + 2 ? 0.75 : 0.95, 1, G); };

  const { rest, own } = sectorRows(rows);
  for (const [[x, z, w, d, rot, h], m] of split(rest)) {
    const r = new Rng(Math.imul(x | 0, 73856093) ^ Math.imul(z | 0, 19349663) ^ (h | 0));
    // estates share a palette
    const estate = new Rng(Math.imul(Math.floor(x / 350), 83492791) ^ Math.imul(Math.floor(z / 350), 2971215073));
    const G = GROUND;
    g.groundY = G;
    const looks = LOOKS[m.kind], li = Math.floor(((m.kind === HDB && r.chance(0.7)) || (m.kind === CONDO && r.chance(0.5)) ? estate : r).next() * looks.length);
    const look = looks[li], b: Box = { x, z, c: Math.cos(rot), s: Math.sin(rot), hu: w / 2, hv: d / 2 };
    const tall = h - m.base, y0 = m.base > 0 ? G + m.base : G - 4, yT = G + h;
    const variant = r.int(0, 3);

    if (m.detail === 0 || tall < 12) {
      g.baseSlot = neutral;
      const slot = slotFor(m.kind, li, h, variant & 1, 1), ring = rectRing(b);
      if (m.kind === INDUSTRIAL && b.hv < 30 && h < 40 && r.chance(0.5)) {
        const rh = Math.min(b.hv * 0.4, h * 0.3);
        walls(ring, slot, y0, yT - rh, G); pitched(g, b, yT - rh, rh, '#8a8f92', look.trim);
      } else { walls(ring, slot, y0, yT, G); roofCol(r); g.cap(ring, yT); }
      continue;
    }

    const rich = m.detail === 2, biz = m.kind === OFFICE || m.kind === HOTEL;
    const slot = slotFor(m.kind, li, h, rich ? variant : variant & 1, rich ? 0 : 1);
    g.baseSlot = slot;
    const squarish = w / d < 1.7;

    // body plan
    let ring: Vec2[], body = b, type: 'box' | 'cut' | 'round' | 'cross' | 'ell' = 'box';
    const f = r.next();
    if (m.kind === HDB && rich) type = squarish && (m.fill < 0.8 || f < 0.3) ? 'cross' : m.fill < 0.6 ? 'ell' : 'box';
    else if (m.kind === CONDO) type = rich && squarish && (m.fill < 0.68) ? 'cross' : !squarish && m.fill < 0.6 && rich ? 'ell' : f < 0.25 ? 'cut' : 'box';
    else if (rich && biz) type = m.fill < 0.82 && squarish && f < 0.5 ? 'round' : f < 0.45 ? 'cut' : 'box';
    else if (rich) type = f < 0.3 ? 'cut' : 'box';
    if (!rich && type === 'cut') type = 'box';
    ring = type === 'cross' ? cross(b) : type === 'ell' ? ell(b) : type === 'round' ? oval(b) : type === 'cut' ? chamfer(b) : rectRing(b);

    let roof: Roof = 'plant';
    const q = r.next();
    if (m.kind === HDB) roof = rich && q < 0.4 && type === 'box' ? 'frame' : 'plant';
    else if (m.kind === OFFICE) roof = !rich ? (q < 0.6 ? 'screen' : 'plant') : q < 0.3 ? 'screen' : q < 0.5 ? 'sloped' : q < 0.68 ? 'stepped' : q < 0.78 ? 'barrel' : q < 0.86 ? 'pyramid' : 'mast';
    else if (m.kind === HOTEL) roof = !rich ? 'plant' : q < 0.3 ? 'screen' : q < 0.55 ? 'stepped' : q < 0.75 ? 'sloped' : 'frame';
    else if (m.kind === CONDO) roof = !rich ? 'plant' : q < 0.3 ? 'frame' : q < 0.55 ? 'stepped' : q < 0.7 ? 'sloped' : 'plant';
    if (type === 'cross' || type === 'ell') roof = 'plant';
    if (type === 'round' && (roof === 'sloped' || roof === 'barrel')) roof = 'stepped';
    if (roof === 'barrel' && type === 'cut') { type = 'box'; ring = rectRing(b); }
    const rh = roof === 'plant' ? 0 : roof === 'sloped' ? clamp(h * 0.14, 6, 26) : roof === 'stepped' ? clamp(h * 0.16, 8, 28) : roof === 'pyramid' ? clamp(b.hv * 0.9, 6, 24) : roof === 'barrel' ? clamp(b.hv * 0.5, 4, 12) : roof === 'mast' ? clamp(h * 0.12, 8, 20) : clamp(h * 0.06, 3.5, 8);
    const yS = yT - Math.min(rh, tall * 0.4);
    const R = yT - yS;

    // setback on some tall commercial shafts
    if (rich && biz && type !== 'round' && tall > 80 && r.chance(0.4) && roof !== 'stepped') {
      const ys = yS - tall * r.range(0.25, 0.4);
      walls(ring, slot, y0, ys, G); roofCol(r); g.cap(ring, ys);
      ring = scaled(ring, b, 0.84); body = sub(b, 0, 0, b.hu * 0.84, b.hv * 0.84);
      walls(ring, slot, ys, yS, G);
    } else walls(ring, slot, y0, yS, G);

    const trimMat: Material = look.glass ? 'metal' : 'concrete';
    const crest: Hex = look.glass ? look.trim : shadeHex(look.p.wall!, 0.95);

    switch (roof) {
      case 'screen': {
        const inner = rich && r.chance(0.5) ? scaled(ring, b, 0.86) : ring;
        if (inner !== ring) { roofCol(r); g.cap(ring, yS); }
        g.surf('louvre', shadeHex(crest, 0.8));
        g.walls(inner, yS, yT); g.surf('metal', '#6a6c6e'); g.cap(inner, yT);
        break;
      }
      case 'stepped': {
        roofCol(r); g.cap(ring, yS);
        const s1 = scaled(ring, b, 0.72), s2 = scaled(ring, b, 0.45), ym = yS + R * 0.55;
        walls(s1, slot, yS, ym, G); roofCol(r); g.cap(s1, ym);
        g.surf(trimMat, crest); g.walls(s2, ym, yT);
        roofCol(r); g.cap(s2, yT);
        break;
      }
      case 'sloped': {
        const along = r.chance(0.6), sg = r.chance(0.5) ? 1 : -1, dir = along ? [b.c * sg, b.s * sg] : [-b.s * sg, b.c * sg];
        const ds = ring.map((p) => p[0] * dir[0] + p[1] * dir[1]), lo = Math.min(...ds), span = Math.max(...ds) - lo || 1;
        const H = (i: number) => yS + (R * (ds[i] - lo)) / span;
        g.facade(slot);
        for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; g.quad(P3(ring[i], yS), P3(ring[j], yS), P3(ring[j], H(j)), P3(ring[i], H(i))); }
        g.surf('metal', shadeHex(crest, 0.85));
        for (let i = 1; i < ring.length - 1; i++) g.face3(P3(ring[0], H(0)), P3(ring[i], H(i)), P3(ring[i + 1], H(i + 1)));
        break;
      }
      case 'pyramid': {
        g.surf('metal', shadeHex(crest, 0.9));
        for (let i = 0; i < ring.length; i++) g.face3(P3(ring[i], yS), P3(ring[(i + 1) % ring.length], yS), [x, yT, z]);
        break;
      }
      case 'barrel': {
        const n = 4, u = body.hu, v = body.hv;
        const pt = (a: number, i: number, k = 1) => { const t = (i / n) * Math.PI; return P3(at(body, a * k, -Math.cos(t) * v * k), yS + Math.sin(t) * R); };
        g.surf('metal', shadeHex(crest, 0.85));
        for (let i = 0; i < n; i++) g.quad(pt(u, i), pt(-u, i), pt(-u, i + 1), pt(u, i + 1));
        g.facade(slot);
        // gable ends
        for (let i = 1; i < n; i++) { g.face3(pt(-u, 0), pt(-u, i), pt(-u, i + 1)); g.face3(pt(u, 0), pt(u, i + 1), pt(u, i)); }
        break;
      }
      case 'frame': {
        roofCol(r); g.cap(ring, yS);
        const fr = type === 'cut' ? rectRing(body, 0.85) : ring;
        g.surf({ mat: trimMat, color: crest });
        g.prism(fr, yT - 1.6, yT, [], true);
        for (const p of scaled(fr, b, 0.93)) g.block(p[0], yS, p[1], 2, R - 1.6, 2, b.c, b.s, 15);
        break;
      }
      case 'mast': {
        roofCol(r); g.cap(ring, yS);
        g.surf({ mat: trimMat, color: crest }); g.prism(scaled(ring, b, 0.55), yS, yS + R * 0.35);
        g.surf('metal', '#a0a2a4'); g.cyl(x, yS + R * 0.35, z, 1.8, R * 0.65, 4, 0.5, false);
        break;
      }
      default: {
        roofCol(r); g.cap(ring, yT);
        const c2 = type === 'cross' ? sub(b, 0, 0, b.hu * 0.48, b.hv * 0.48) : type === 'ell' ? sub(b, 0, -b.hv * 0.5, b.hu, b.hv * 0.6) : body;
        const ph = m.kind === HDB ? 4 : 4.5, pu = clamp(c2.hu * (m.kind === HDB ? 0.18 : 0.4), 2.5, 9), pv = clamp(c2.hv * 0.5, 2.5, 8);
        const off = !squarish && type === 'box' ? r.range(-0.4, 0.4) * c2.hu : 0;
        const pc = at(c2, off, 0);
        g.surf(m.kind === HDB || m.kind === CONDO ? 'concrete' : 'metal', m.kind === HDB ? look.trim : shadeHex(crest, 0.8));
        // overrun stands proud of the roof, as on real blocks
        g.block(pc[0], yT, pc[1], Math.min(pu * 2, c2.hu * 1.6), ph, Math.min(pv * 2, c2.hv * 1.6), b.c, b.s);
      }
    }
  }
  drawSectors(g, own, GROUND);
  return g.build();
}

/** A pitched roof. */
function pitched(g: Sink, b: Box, y: number, rh: number, col: Hex, end: Hex) {
  const Q = (u: number, v: number, h: number) => P3(at(b, u, v), h), u = b.hu, v = b.hv;
  g.surf('clay', col);
  g.quad(Q(u, -v, y), Q(-u, -v, y), Q(-u, 0, y + rh), Q(u, 0, y + rh));
  g.quad(Q(-u, v, y), Q(u, v, y), Q(u, 0, y + rh), Q(-u, 0, y + rh));
  g.surf('concrete', end);
  g.face3(Q(u, v, y), Q(u, -v, y), Q(u, 0, y + rh)); g.face3(Q(-u, -v, y), Q(-u, v, y), Q(-u, 0, y + rh));
}
