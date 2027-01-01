// Street fronts: rusticated base, recessed middle storeys between piers, cantilevered top floor and balconies.
import type { Surface, Vec3 } from '../_kit/kit';
import { archivolt, bracket, bx, card, chamfer, fan, flat, front, intrados, mould, pierced, quadUv, reveal, side, spandrel, type G, type Hole } from './geo';
import { M, TINT } from './look';
import { BALC, BASE, CANOPY, DECK, EAVES, FL, hash, REC, SOFFIT, TOP, type Bay, type Face } from './plan';

type Prof = readonly (readonly [number, number])[];
const snap = (v: number) => Math.round(v * 20) / 20;
export const pack = (w: number, h: number) => Math.round(w * 20) + 256 * Math.round(h * 20);

/** Bay coordinate: integers fall on the piers. */
export function bayCoord(f: Face) {
  const bs = f.bays;
  if (!bs.length) return (x: number) => x / 4.6;
  return (x: number) => {
    let i = 0;
    while (i < bs.length - 1 && x > bs[i].x1) i++;
    return i + (x - bs[i].x0) / (bs[i].x1 - bs[i].x0);
  };
}
export const inFace = (b: G, f: Face, fn: () => void, gain = 1) =>
  b.at(f.a[0], 0, f.a[1], f.rot, () => b.shade({ phase: bayCoord(f), glow: gain }, fn));

interface Ctx { b: G; f: Face; rich: boolean; seed: number }

// ---------- windows ----------

function pane(b: G, h: Hole, z: number, type: number, tint: [number, number, number], seed: number, m = M.win, n = 6) {
  const w = h.x1 - h.x0, ht = h.y1 - h.y0;
  b.shade({ glow: pack(w, ht), phase: type * 256 + (Math.floor(seed * 251) & 255), tint }, () => {
    if (type === 1) {
      const r = w / 2, sp = h.y1 - r;
      front(b, m, h.x0, h.x1, h.y0, sp, z, [h.x0, h.y0]);
      fan(b, m, h.x0 + r, sp, r, r, z, n, h.x0, h.y0);
    } else front(b, m, h.x0, h.x1, h.y0, h.y1, z, [h.x0, h.y0]);
  });
}

/** A pair of open leaves hinged at the jambs. */
function leaves(b: G, h: Hole, y1: number, z: number, tint: [number, number, number], open: number) {
  const w = (h.x1 - h.x0) / 2 - 0.02, dx = Math.cos(open) * w, dz = Math.sin(open) * w;
  b.shade({ tint }, () => {
    for (const s of [-1, 1]) {
      const x = s < 0 ? h.x0 + 0.02 : h.x1 - 0.02, X = x - s * dx, Z = z + dz;
      const A: Vec3 = [x, h.y0, z], B: Vec3 = [X, h.y0, Z], C: Vec3 = [X, y1, Z], D: Vec3 = [x, y1, z];
      const uv: [number, number][] = [[0, 0], [0.5, 0], [0.5, 1.5], [0, 1.5]];
      quadUv(b, M.leaf, [A, B, C, D], uv);
      quadUv(b, M.leaf, [B, A, D, C], [uv[1], uv[0], uv[3], uv[2]]);
    }
  });
}

function rail(c: Ctx, x0: number, x1: number, y: number, z: number, inner: boolean) {
  const { b } = c, t = inner ? M.smallIn : M.small;
  if (c.rich) {
    bx(b, t, x0 - 0.08, x1 + 0.08, y - 0.1, y, z, z + 0.16, 'ftblr');
    bx(b, t, x0 - 0.04, x1 + 0.04, y - 0.52, y - 0.44, z, z + 0.1, 'ft');
    const posts = (d: G) => {
      front(d, M.cavity, x0, x1, y - 0.44, y - 0.1, z + 0.01);
      const n = Math.max(3, Math.round((x1 - x0) / 0.22));
      for (let i = 0; i < n; i++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / n; bx(d, t, x - 0.05, x + 0.05, y - 0.44, y - 0.1, z + 0.02, z + 0.11, 'flr'); }
    };
    if (c.f.rank === 2) posts(b);
    else { card(b, inner ? M.railIn : M.rail, x0, x1, y - 0.5, y, z + 0.005, x1 - x0, 0.5); b.detail('high', posts); }
  } else card(b, inner ? M.railIn : M.rail, x0, x1, y - 0.5, y, z + 0.04, x1 - x0, 0.5);
}

interface WinOpts { type?: number; depth?: number; inner?: boolean; open?: number; hood?: boolean; balustrade?: boolean; apron?: boolean; m?: Surface }

/** One recessed window in a wall at z. Returns its opening. */
function win(c: Ctx, cx: number, y0: number, w: number, ht: number, z: number, wall: Surface, tint: [number, number, number], o: WinOpts = {}): Hole {
  const { b } = c;
  w = snap(w); ht = snap(ht);
  const h: Hole = { x0: cx - w / 2, x1: cx + w / 2, y0, y1: y0 + ht }, d = o.depth ?? 0.3;
  const seed = hash(c.seed + cx * 1.37 + y0 * 7.1), inner = !!o.inner;
  // Some shutters on each front are closed.
  const shut = !!o.open && (o.type ?? 0) === 0 && c.f.kind !== 'centre' && hash(seed * 91.7) < 0.2, type = shut ? 2 : o.type ?? 0;
  const t = inner ? M.smallIn : M.small;
  b.shade({ ao: (_x, _y, zz) => (zz < z - 0.01 ? 0.6 : 0.95) }, () => {
    if (type === 1) {
      const r = w / 2, sp = h.y1 - r;
      side(b, M.reveal, h.x0, h.y0, sp, z - d, z, 1); side(b, M.reveal, h.x1, h.y0, sp, z - d, z, -1);
      flat(b, M.reveal, h.x0, h.x1, h.y0, z - d, z);
      intrados(b, M.reveal, cx, sp, r, r, z - d, z, c.rich ? 6 : 4);
    } else reveal(b, M.reveal, h, d, z);
  });
  if (type === 1) {
    const r = w / 2, sp = h.y1 - r, n = c.rich ? 6 : 4;
    spandrel(b, wall, cx, sp, r, r, h.y1, z, n);
    archivolt(b, t, cx, sp, r, r, 0.16, z, 0.07, n);
    bx(b, t, cx - 0.11, cx + 0.11, h.y1 - 0.08, h.y1 + 0.5, z, z + 0.16, 'flrb');
  }
  pane(b, h, z - d, type, tint, seed, o.m, c.rich ? 6 : 4);
  if (o.open && !shut) {
    const top = type === 1 ? h.y1 - w / 2 : h.y0 + ht * 0.7;
    leaves(b, h, top, z - 0.06, tint, o.open + (seed - 0.5) * 0.25);
  }
  if (o.balustrade) rail(c, h.x0, h.x1, h.y0, z, inner);
  if (o.hood) {
    bx(b, t, h.x0 - 0.12, h.x1 + 0.12, h.y1 + 0.04, h.y1 + 0.16, z, z + 0.1, 'ftblr');
    if (c.rich) for (const x of [h.x0 - 0.1, h.x1]) bx(b, t, x, x + 0.1, h.y0, h.y1 + 0.04, z, z + 0.05, 'flr');
  }
  if (o.apron) {
    bx(b, t, h.x0 - 0.06, h.x1 + 0.06, h.y0 - 0.1, h.y0, z, z + 0.1, 'ftb');
    if (c.rich) {
      const y = h.y0 - 0.85, y2 = h.y0 - 0.25;
      bx(b, t, h.x0, h.x1, y, y + 0.08, z, z + 0.05, 'ft'); bx(b, t, h.x0, h.x1, y2 - 0.08, y2, z, z + 0.05, 'fb');
      for (const x of [h.x0, h.x1 - 0.08]) front(b, t, x, x + 0.08, y + 0.08, y2 - 0.08, z + 0.05);
    }
  }
  if ((type === 0 || type === 1) && !o.m) {
    // Modelled mullion, transom and jamb linings.
    const tr = type === 1 ? h.y1 - w / 2 : h.y0 + ht * 0.7, zz = z - d;
    b.shade({ tint, glow: 1 }, () => {
      bx(b, M.joinery, cx - 0.045, cx + 0.045, h.y0, tr, zz, zz + 0.07, 'flr');
      bx(b, M.joinery, h.x0, h.x1, tr - 0.07, tr + 0.07, zz, zz + 0.08, 'ftb');
    });
    b.detail('ultra', (dd) => dd.shade({ tint, glow: 1 }, () => {
      bx(dd, M.joinery, h.x0, h.x0 + 0.1, h.y0, tr, zz, zz + 0.06, 'fr');
      bx(dd, M.joinery, h.x1 - 0.1, h.x1, h.y0, tr, zz, zz + 0.06, 'fl');
      bx(dd, M.joinery, h.x0, h.x1, h.y0 + (tr - h.y0) * 0.72, h.y0 + (tr - h.y0) * 0.72 + 0.04, zz, zz + 0.04, 'ft');
    }));
  }
  return h;
}

/** Centres and width of n windows in a clear span. */
function row(x0: number, x1: number, n: number, maxW = 1.3) {
  const span = x1 - x0, pitch = n === 1 ? span : Math.min(span / n, n === 2 ? 1.8 : 1.4);
  const w = Math.min(maxW, n === 1 ? span - 0.4 : pitch - (n === 2 ? 0.45 : 0.24)), mid = (x0 + x1) / 2;
  return { w, pitch, xs: Array.from({ length: n }, (_, i) => mid + (i - (n - 1) / 2) * pitch) };
}

// ---------- mouldings ----------

const shift = (p: Prof, z: number, y = 0): Prof => p.map(([a, b]) => [a + z, b + y] as const);
const CORNICE: Prof = [[0, BASE - 0.75], [0.12, BASE - 0.7], [0.12, BASE - 0.5], [0.55, BASE - 0.42], [0.75, BASE - 0.38], [0.75, BASE - 0.14], [0.85, BASE - 0.1], [0.85, BASE], [-REC - 0.1, BASE]];
const CORNICE1: Prof = [[0, BASE - 0.6], [0.8, BASE - 0.4], [0.8, BASE], [-REC - 0.1, BASE]];
const EAVE: Prof = [[0, EAVES], [0.12, EAVES + 0.05], [0.12, EAVES + 0.25], [0.5, EAVES + 0.32], [0.6, EAVES + 0.4], [0.6, EAVES + 0.62], [0.3, EAVES + 0.68], [0.3, TOP], [-0.4, TOP], [-0.4, DECK]];
const EAVE1: Prof = [[0, EAVES + 0.1], [0.6, EAVES + 0.35], [0.6, EAVES + 0.65], [0.3, TOP], [-0.4, TOP], [-0.4, DECK]];
const EAVE2: Prof = [[0, EAVES], [0.6, EAVES + 0.4], [0.6, TOP], [0, TOP]];
const BAND: Prof = [[0, -0.12], [0.1, -0.08], [0.14, 0.04], [0.14, 0.12], [0, 0.16]];
const SLAB: Prof = [[-REC, 0], [0.15, 0], [0.22, 0.08], [0.22, 0.3], [0.1, 0.36], [0, 0.4]];

/** Sweep a profile along a face, split per bay so the bay-based light stays in step. */
function run(b: G, f: Face, m: Surface, p: Prof, x0 = 0, x1 = f.len, caps = false) {
  const cuts = [x0, ...f.bays.map((k) => k.x1).filter((x) => x > x0 + 0.01 && x < x1 - 0.01), x1];
  if (b.lod > 0) { mould(b, m, x0, x1, p, x0 === 0 ? f.e0 : 0, x1 === f.len ? f.e1 : 0, caps); return; }
  for (let i = 0; i + 1 < cuts.length; i++) mould(b, m, cuts[i], cuts[i + 1], p, i === 0 && x0 === 0 ? f.e0 : 0, i === cuts.length - 2 && x1 === f.len ? f.e1 : 0);
  if (caps) {
    b.poly(m, p.map(([z, y]) => [x0, y, z] as Vec3));
    b.poly(m, p.map(([z, y]) => [x1, y, z] as Vec3).reverse());
  }
}

/** Scroll bracket under an overhang. */
function corbel(c: Ctx, x: number, top: number, z0: number, reach: number) {
  const { b } = c, w = 0.3, drop = 2.2;
  if (b.lod > 0) {
    bracket(b, M.trimIn, x - w, x + w, [[z0, top - drop], [z0 + reach, top - 0.3], [z0 + reach, top], [z0, top]]);
    return;
  }
  const P: [number, number][] = [[z0, top - drop], [z0 + 0.22, top - drop], [z0 + 0.3, top - drop + 0.15]];
  const n = 5;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI / 2;
    P.push([z0 + reach - (reach - 0.3) * Math.cos(t), top - drop + 0.3 + (drop - 0.75) * Math.sin(t)]);
  }
  P.push([z0 + reach + 0.05, top - 0.4], [z0 + reach + 0.05, top], [z0, top]);
  bracket(b, M.trimIn, x - w, x + w, P);
  b.detail('high', (d) => {
    // Reeding on the face of the bracket.
    for (const o of [-0.12, 0, 0.12]) bx(d, M.smallIn, x + o - 0.03, x + o + 0.03, top - 0.38, top - 0.02, z0 + reach + 0.05, z0 + reach + 0.09, 'flrb');
  });
}

/** Pier with real channelled courses. */
function rusticated(c: Ctx, x0: number, x1: number, y0: number, y1: number, z: number, d: number) {
  const { b } = c;
  if (!c.rich) { bx(b, M.baseRustic, x0, x1, y0, y1, z, z + d, 'flr'); return; }
  bx(b, M.base, x0 + 0.04, x1 - 0.04, y0, y1, z, z + d - 0.05, 'flr');
  const n = Math.round((y1 - y0) / 0.6), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    bx(b, M.base, x0, x1, y + 0.04, y + h - 0.04, z, z + d, 'flrtb');
  }
}

// ---------- base ----------

function baseStoreys(c: Ctx, z: number, pier: number) {
  const { b, f } = c, centre = f.kind === 'centre';
  const wall = M.baseRustic;
  bx(b, M.plinth, 0, f.len, -3, 0.35, z - 0.2, z + (centre ? 0.75 : 0.12), 'ft');
  f.bays.forEach((k, i) => {
    const tint = TINT[k.hue], holes: Hole[] = [];
    const x0 = k.x0 + pier / 2, x1 = k.x1 - pier / 2, r = row(x0, x1, k.n[0], 1.2);
    const mid = (k.x0 + k.x1) / 2;
    // Ground floor
    if (k.ground === 'pass') {
      const hw = centre ? 1.35 : (x1 - x0) / 2 - 0.1, h = { x0: mid - hw, x1: mid + hw, y0: 0.35, y1: 3.45 };
      holes.push(h);
      b.shade({ ao: 0.6 }, () => reveal(b, M.lobby, h, 2.6, z));
      front(b, M.entry, h.x0, h.x1, h.y0, h.y1, z - 2.6, [h.x0, h.y0]);
      bx(b, M.lamp, mid - 0.5, mid + 0.5, h.y1 - 0.05, h.y1, z - 1.6, z - 1.0, 'b');
    } else if (k.ground === 'door') {
      holes.push(win(c, mid, 0.35, 1.4, 2.75, z, wall, tint[0], { type: 3, depth: 0.4 }));
      bx(b, M.small, mid - 0.95, mid + 0.95, 3.15, 3.35, z, z + 0.15, 'ftblr');
      for (const s of [-1, 1]) {
        const x = mid + s * 1.35;
        if (k.n[0] > 1) bx(b, M.small, x - 0.35, x + 0.35, 1.0, 3.1, z, z + 0.04, 'flrt');
      }
    } else if (k.ground === 'blind') {
      for (const x of r.xs) bx(b, M.small, x - r.w / 2, x + r.w / 2, 1.0, 3.2, z, z + 0.04, 'flrt');
    } else if (k.ground === 'glass' && !centre) {
      // Gallery front with an abstract panel.
      const h = { x0: x0 + 0.25, x1: x1 - 0.25, y0: 0.9, y1: 3.3 };
      holes.push(h);
      b.shade({ ao: 0.7 }, () => reveal(b, M.reveal, h, 0.35, z));
      b.shade({ phase: i + 3 }, () => front(b, M.panel, h.x0, h.x1, h.y0, h.y1, z - 0.35, [h.x0, h.y0]));
      bx(b, M.iron, mid - 0.04, mid + 0.04, h.y0, h.y1, z - 0.35, z - 0.28, 'flr');
      if (i % 2 === 0) b.shade({ phase: i + 20 }, () => front(b, M.panel, k.x0 - 0.4, k.x0 + 0.4, 1.3, 3.4, z + 0.75, [k.x0 - 0.4, 1.3]));
    } else {
      for (const x of r.xs) holes.push(win(c, x, 1.0, r.w, 2.3, z, wall, tint[0], { type: centre ? 0 : 2, depth: 0.3, apron: false }));
      if (c.rich) for (const x of r.xs) bx(b, M.small, x - r.w / 2, x + r.w / 2, 0.9, 1.0, z, z + 0.08, 'ft');
    }
    // Second floor
    for (const x of r.xs) {
      if (k.blind) bx(b, M.small, x - r.w / 2, x + r.w / 2, 5.2, 7.1, z, z + 0.04, 'flrt');
      else holes.push(win(c, x, 5.2, r.w, 1.9, z, wall, tint[1], { depth: 0.3, apron: true, open: 1.7 }));
    }
    pierced(b, wall, k.x0, k.x1, 0.35, BASE - 1.3, holes, z);
    if (c.rich) b.detail('ultra', (d) => {
      // Channelled courses between the openings.
      for (let y = 4.25; y < BASE - 1.4; y += 0.55) {
        const cut = holes.filter((h) => h.y0 - 0.9 < y + 0.5 && h.y1 > y).sort((p, q) => p.x0 - q.x0);
        let x = x0;
        for (const e of [...cut, { x0: x1, x1 }]) { if (e.x0 - x > 0.08) bx(d, M.small, x, e.x0, y + 0.04, y + 0.5, z, z + 0.03, 'ftb'); x = e.x1; }
      }
    });
    front(b, M.frieze, k.x0, k.x1, BASE - 1.3, BASE - 0.6, z + 0.06);
    flat(b, M.trim, k.x0, k.x1, BASE - 1.3, z, z + 0.06, false);
    if (!centre) {
      rusticated(c, k.x0, k.x0 + pier / 2, 0.35, BASE - 1.3, z, 0.14);
      rusticated(c, k.x1 - pier / 2, k.x1, 0.35, BASE - 1.3, z, 0.14);
    }
  });
}

/** Suspended glass canopy on tie rods. */
function canopy(c: Ctx, x0: number, x1: number) {
  const { b, f } = c, y = CANOPY, d = 2.2;
  bx(b, M.canopy, x0, x1, y, y + 0.05, 0.05, d, 'tb');
  bx(b, M.steel, x0, x1, y - 0.06, y + 0.06, d - 0.05, d + 0.03, 'ftb');
  if (b.lod > 0) return;
  bx(b, M.steel, x0, x1, y - 0.08, y + 0.06, 0.1, 0.2, 'ftb');
  for (const k of f.bays) {
    if (k.x0 < x0 - 0.1 || k.x1 > x1 + 0.1) continue;
    const x = k.x0 + 0.05;
    bx(b, M.steel, x - 0.03, x + 0.03, y - 0.08, y, 0.1, d, 'lrb');
    b.strut(M.steel, [x, y + 0.05, d - 0.2], [x, 6.5, 0.16], 0.025, 3);
    bx(b, M.steel, x - 0.12, x + 0.12, 6.38, 6.62, 0.12, 0.2, 'flrtb');
    bx(b, M.lamp, k.x0 + 0.6, k.x1 - 0.6, y - 0.12, y - 0.08, 0.3, 0.38, 'fb');
  }
}

// ---------- upper storeys ----------

function middle(c: Ctx, k: Bay, z: number, pier: number, floors: number[], inner: boolean) {
  const { b } = c, wall = inner ? M.inner : M.wall, t = inner ? M.trimIn : M.trim;
  const x0 = k.x0 + pier / 2, x1 = k.x1 - pier / 2, r = row(x0, x1, k.n[1]);
  const ceil = floors[floors.length - 1] === 4 ? SOFFIT : BALC;
  const ao = (_x: number, y: number) => (inner ? 0.95 - 0.4 * Math.max(0, 1 - (ceil - y) / 5) : 1);
  for (const s of floors) {
    const y = FL[s], top = s === floors[floors.length - 1] ? (inner ? (s === 4 ? SOFFIT : BALC) : FL[5]) : FL[s + 1];
    const y0 = y + (s === 2 ? 0.35 : 0.8), ht = s === 2 ? 2.6 : 2.2;
    const holes = r.xs.map((x) => win(c, x, y0, r.w, ht, z, wall, TINT[k.hue][s], { inner, hood: true, balustrade: s > 2, open: 1.7 }));
    b.shade({ ao }, () => pierced(b, wall, x0, x1, y, top, holes, z));
    if (s > 2) mould(b, t, x0, x1, shift(BAND, z, y + 0.05));
    // Consoles under each hood and a framed panel on the pier.
    b.detail('high', (d) => {
      const sm = inner ? M.smallIn : M.small, top = y0 + ht;
      for (const x of r.xs) for (const e of [x - r.w / 2 - 0.1, x + r.w / 2]) bx(d, sm, e, e + 0.1, top - 0.3, top + 0.04, z, z + 0.12, 'flrb');
      if (inner) for (const e of [x0 - 0.3, x1 + 0.22]) bx(d, sm, e, e + 0.08, y + 0.5, y + 3.2, z + 0.5, z + 0.55, 'flrtb');
    });
  }
}

function arched(c: Ctx, k: Bay, s: number, z: number, pier: number, top: number) {
  const { b } = c, y = FL[s], r = row(k.x0 + pier / 2, k.x1 - pier / 2, k.n[2], 1.15);
  const holes = r.xs.map((x) => win(c, x, y + 0.85, r.w, s === 5 ? 2.5 : 2.3, z, M.wall, TINT[k.hue][s], { type: 1, balustrade: true, open: 1.7 }));
  pierced(b, M.wall, k.x0, k.x1, y, top, holes, z);
  if (c.rich) for (const x of [k.x0, k.x1 - 0.25]) bx(b, M.small, x, x + 0.25, y + 0.1, top, z, z + 0.08, 'flr');
}

/** Distant stand-in for one storey of one bay. */
export function farBay(b: G, k: Bay, s: number, n: number, style: number, x0: number, x1: number, y0: number, y1: number, z: number, m = M.far, pier = 0.9) {
  const r = row(k.x0 + pier / 2, k.x1 - pier / 2, n), pitch = n === 1 ? 1.7 : r.pitch, start = (k.x0 + k.x1) / 2 - (n * pitch) / 2;
  const lift = s === 0 ? 0 : s === 1 ? 0.15 : s === 2 ? -0.4 : 0;
  b.shade({ glow: n + 8 * style, phase: pitch, tint: TINT[k.hue][s] }, () =>
    card(b, m, x0, x1, y0, y1, z, (x1 - x0) / pitch, y1 - y0, (x0 - start) / pitch, y0 - FL[s] - lift));
}

function dentils(c: Ctx, z: number) {
  const { b, f } = c;
  front(b, M.dentil, 0, f.len, EAVES + 0.05, EAVES + 0.25, z + 0.13);
  const teeth = (d: G) => {
    for (let x = 0.15; x < f.len; x += 0.3) bx(d, M.small, x - 0.07, x + 0.07, EAVES + 0.07, EAVES + 0.25, z + 0.12, z + 0.24, 'flrb');
  };
  if (f.rank === 2) teeth(b); else b.detail('high', teeth);
  for (let x = 0.6; x < f.len - 0.3; x += 1.2) bx(b, M.small, x - 0.15, x + 0.15, BASE - 0.62, BASE - 0.42, z, z + 0.6, 'flrb');
}

// ---------- wings and chamfers ----------

export function wing(b: G, f: Face) {
  const c: Ctx = { b, f, rich: true, seed: f.len };
  const z = -REC, pier = 1.0, pd = 0.5, near = b.lod === 0;
  // Extend or trim the recessed plane to meet its neighbours.
  const a0 = -z * f.e0, a1 = f.len + z * f.e1;
  inFace(b, f, () => {
    run(b, f, M.trim, near ? CORNICE : CORNICE1);
    run(b, f, M.trim, near ? EAVE : EAVE1);
    run(b, f, M.soffit, shift(SLAB, 0, SOFFIT).slice(0, 2));
    run(b, f, M.trim, shift(SLAB, 0, SOFFIT).slice(1));
    if (near) {
      baseStoreys(c, 0, pier);
      dentils(c, 0);
      front(b, M.inner, a0, 0, BASE, SOFFIT, z); front(b, M.inner, f.len, a1, BASE, SOFFIT, z);
      f.bays.forEach((k, i) => {
        const prev = f.bays[i - 1], next = f.bays[i + 1];
        middle(c, k, z, pier, k.balc ? [2, 3] : [2, 3, 4], true);
        const ptop = k.balc ? BALC : SOFFIT;
        for (const [p0, p1] of [[k.x0, k.x0 + pier / 2], [k.x1 - pier / 2, k.x1]]) {
          chamfer(b, M.inner, p0, p1, BASE, ptop, z, z + pd, 0.04, '');
        }
        arched(c, k, 5, 0, 0.6, EAVES + 0.05);
        if (k.balc) {
          const e0 = prev?.balc ? 0 : 0.3, e1 = next?.balc ? 0 : 0.3, bx0 = k.x0 - e0, bx1 = k.x1 + e1;
          mould(b, M.soffit, bx0, bx1, [[z, BALC], [0.15, BALC]]);
          mould(b, M.trim, bx0, bx1, shift(SLAB, 0, BALC).slice(1), 0, 0, true);
          arched(c, k, 4, 0, 0.6, SOFFIT);
          if (e0) { front(b, M.wall, bx0, k.x0, FL[4], SOFFIT, 0); side(b, M.wall, bx0, BALC, SOFFIT, z, 0, -1); corbel(c, k.x0, BALC, z + pd, REC - pd - 0.1); }
          if (e1) { front(b, M.wall, k.x1, bx1, FL[4], SOFFIT, 0); side(b, M.wall, bx1, BALC, SOFFIT, z, 0, 1); corbel(c, k.x1, BALC, z + pd, REC - pd - 0.1); }
          if (!e1) corbel(c, k.x1, BALC, z + pd, REC - pd - 0.1);
        } else {
          if (!prev?.balc) corbel(c, Math.max(k.x0, 0.5), SOFFIT, z + pd, REC - pd - 0.1);
          if (i === f.bays.length - 1) corbel(c, f.len - 0.5, SOFFIT, z + pd, REC - pd - 0.1);
        }
      });
    } else {
      f.bays.forEach((k, i) => {
        const x0 = i === 0 ? a0 : k.x0, x1 = i === f.bays.length - 1 ? a1 : k.x1;
        farBay(b, k, 0, k.n[0], 3, k.x0, k.x1, -3, FL[1], 0);
        farBay(b, k, 1, k.n[0], 4, k.x0, k.x1, FL[1], BASE - 0.5, 0);
        for (let s = 2; s < (k.balc ? 4 : 5); s++) farBay(b, k, s, k.n[1], 0, x0, x1, FL[s], s === 4 ? SOFFIT : s === 3 && k.balc ? BALC : FL[s + 1], z);
        farBay(b, k, 5, k.n[2], 2, k.x0, k.x1, SOFFIT, EAVES + 0.15, 0, M.far, 0.6);
        const ptop = k.balc ? BALC : SOFFIT;
        if (f.rank === 2) {
          // Keep sills, string courses and open leaves as geometry on the side the chase camera sees.
          const r = row(k.x0 + pier / 2, k.x1 - pier / 2, k.n[1]);
          for (let s = 2; s < (k.balc ? 4 : 5); s++) {
            const y = FL[s] + (s === 2 ? 0.45 : 0.85);
            if (s > 2) bx(b, M.trimIn, k.x0, k.x1, FL[s], FL[s] + 0.2, z, z + 0.15, 'ftb');
            for (const x of r.xs) {
              bx(b, M.trimIn, x - 0.65, x + 0.65, y - 0.12, y, z, z + 0.2, 'ft');
              leaves(b, { x0: x - 0.6, x1: x + 0.6, y0: y, y1: y + 2.2 }, y + 1.6, z, TINT[k.hue][s], 1.6);
            }
          }
        }
        bx(b, M.inner, k.x0, k.x0 + pier / 2, BASE, ptop, z, z + pd, 'fr');
        bx(b, M.inner, k.x1 - pier / 2, k.x1, BASE, ptop, z, z + pd, 'fl');
        if (k.balc) {
          farBay(b, k, 4, k.n[2], 2, k.x0, k.x1, BALC, SOFFIT, 0, M.far, 0.6);
          flat(b, M.soffit, k.x0, k.x1, BALC, z, 0, false);
          if (!f.bays[i - 1]?.balc) side(b, M.wall, k.x0, BALC, SOFFIT, z, 0, -1);
          if (!f.bays[i + 1]?.balc) side(b, M.wall, k.x1, BALC, SOFFIT, z, 0, 1);
          corbel(c, k.x0, BALC, z + pd, REC - pd - 0.1);
          if (!f.bays[i + 1]?.balc) corbel(c, k.x1, BALC, z + pd, REC - pd - 0.1);
        } else if (!f.bays[i - 1]?.balc) corbel(c, Math.max(k.x0, 0.5), SOFFIT, z + pd, REC - pd - 0.1);
      });
    }
    if (f.kind === 'wing') canopy(c, f.id === 'river' ? f.bays[1].x0 : 0, f.len);
  });
}

// ---------- centre block ----------

function column(b: G, x: number, z: number, y0: number, y1: number, r: number) {
  const seg = 10, o = { from: -Math.PI, to: 0 };
  b.lathe(M.base, [[r + 0.12, y0], [r + 0.12, y0 + 0.25], [r, y0 + 0.35]], x, 0, z, seg, { ...o, crease: true });
  const n = 11, h = (y1 - y0 - 0.8) / n, P: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const y = y0 + 0.35 + i * h, rr = r * (1 - (0.1 * i) / n);
    P.push([rr - 0.05, y], [rr, y + 0.06], [rr, y + h - 0.06], [rr - 0.05, y + h]);
  }
  b.lathe(M.base, P, x, 0, z, seg, o);
  b.lathe(M.trim, [[r * 0.9, y1 - 0.45], [r + 0.08, y1 - 0.2], [r + 0.08, y1 - 0.15]], x, 0, z, seg, { ...o, crease: true });
  bx(b, M.trim, x - r - 0.15, x + r + 0.15, y1 - 0.15, y1, z, z + r + 0.15, 'flrb');
}

function pediment(b: G, cx: number, hw: number, y: number, rise: number, z0: number, z1: number) {
  const L: Vec3 = [cx - hw, y, z1], R: Vec3 = [cx + hw, y, z1], T: Vec3 = [cx, y + rise, z1];
  b.poly(M.trim, [[cx - hw, y, z1 - 0.2], [cx + hw, y, z1 - 0.2], [cx, y + rise, z1 - 0.2]]);
  b.quad(M.trim, L, T, [cx, y + rise, z0], [cx - hw, y, z0]);
  b.quad(M.trim, T, R, [cx + hw, y, z0], [cx, y + rise, z0]);
  if (b.lod === 0) {
    b.beam(M.trim, [cx - hw, y, z1 - 0.1], [cx, y + rise, z1 - 0.1], 0.3, 0.25);
    b.beam(M.trim, [cx, y + rise, z1 - 0.1], [cx + hw, y, z1 - 0.1], 0.3, 0.25);
  }
}

export const CZ = -0.45; // wall plane of the centre block

export function centre(b: G, f: Face) {
  const c: Ctx = { b, f, rich: true, seed: 77 }, near = b.lod === 0, z = CZ, pier = 1.1;
  const k3 = f.bays[3], mid = f.len / 2, hw = (k3.x1 - k3.x0) / 2 + 0.9;
  inFace(b, f, () => {
    const ent: Prof = near
      ? [[z, BASE - 1.3], [0.55, BASE - 1.3], [0.55, BASE - 0.7], [0.65, BASE - 0.65], [0.65, BASE - 0.45], [1.0, BASE - 0.35], [1.05, BASE - 0.1], [1.1, BASE], [z - 0.1, BASE]]
      : [[z, BASE - 1.3], [0.55, BASE - 1.3], [0.55, BASE - 0.5], [1.05, BASE - 0.35], [1.05, BASE], [z - 0.1, BASE]];
    run(b, f, M.trim, ent);
    run(b, f, M.trim, near ? EAVE : EAVE1);
    mould(b, M.trim, 0, f.len, [[z, FL[5] - 0.3], [0.12, FL[5] - 0.2], [0.12, FL[5] + 0.05], [z, FL[5] + 0.1]], 1, 1);
    // Portico
    bx(b, M.trim, mid - hw, mid + hw, BASE - 1.3, BASE, 0.5, 1.35, 'flrtb');
    pediment(b, mid, hw + 0.2, BASE, 1.15, 0.3, 1.5);
    for (const s of [-1, 1]) {
      const x = mid + s * (hw - 0.45);
      rusticated(c, x - 0.45, x + 0.45, 0.35, BASE - 1.3, z, 1.6);
    }
    f.bays.forEach((k, i) => {
      const edges = i === 0 ? [k.x1] : i === 6 ? [] : i === 2 ? [] : i === 3 ? [] : [k.x1];
      for (const x of edges) {
        if (near) column(b, x, z + 0.05, 0.35, BASE - 1.3, 0.5);
        else bx(b, M.baseRustic, x - 0.45, x + 0.45, 0, BASE - 1.3, z, z + 0.9, 'flr');
      }
      if (near) {
        middle(c, k, z, pier, [2, 3, 4], false);
        arched(c, k, 5, z + 0.25, 0.5, EAVES + 0.05);
      } else {
        farBay(b, k, 0, k.n[0], 4, k.x0, k.x1, -3, FL[1], z);
        farBay(b, k, 1, k.n[0], 4, k.x0, k.x1, FL[1], BASE - 1.2, z);
        for (let s = 2; s < 5; s++) farBay(b, k, s, k.n[1], 1, k.x0, k.x1, FL[s], FL[s + 1], z);
        farBay(b, k, 5, k.n[2], 2, k.x0, k.x1, FL[5], EAVES + 0.15, z + 0.25, M.far, 0.5);
      }
      for (const [p0, p1] of [[k.x0, k.x0 + pier / 2], [k.x1 - pier / 2, k.x1]]) {
        if (near) chamfer(b, M.wall, p0, p1, BASE, FL[5] - 0.2, z, 0, 0.05, '');
        else bx(b, M.wall, p0, p1, BASE, FL[5] - 0.2, z, 0, 'flr');
      }
    });
    for (const s of [-1, 1]) {
      const x = mid + s * (hw - 1.3);
      if (near) column(b, x, 0.6, 0.35, BASE - 1.3, 0.38); else bx(b, M.baseRustic, x - 0.35, x + 0.35, 0, BASE - 1.3, z, 0.95, 'flr');
    }
    // Close the ends of the set-back wall.
    side(b, M.wall, 0, -3, EAVES, z, 0, -1); side(b, M.wall, f.len, -3, EAVES, z, 0, 1);
    if (near) {
      baseStoreys(c, z, pier);
      for (const x of [0, f.len - 0.5]) rusticated(c, x, x + 0.5, 0.35, BASE - 1.3, z, 0.95);
      front(b, M.dentil, 0, f.len, EAVES + 0.05, EAVES + 0.25, 0.13);
      mould(b, M.trim, 0, f.len, [[z + 0.25, EAVES - 0.1], [0, EAVES]]);
      b.detail('high', (d) => { for (let x = 0.15; x < f.len; x += 0.3) bx(d, M.small, x - 0.07, x + 0.07, EAVES + 0.07, EAVES + 0.25, 0.12, 0.24, 'flrb'); });
    } else mould(b, M.trim, 0, f.len, [[z + 0.25, EAVES - 0.1], [0, EAVES + 0.1]]);
  });
}

/** Short flank of the projecting centre block. */
export function flank(b: G, f: Face) {
  const c: Ctx = { b, f, rich: false, seed: 5 };
  const west = f.id === 'return-w', x0 = west ? -REC : 0, x1 = west ? f.len : f.len + REC;
  inFace(b, f, () => {
    front(b, M.baseRustic, 0, f.len, -3, BASE - 0.5, 0);
    run(b, f, M.trim, b.lod === 0 ? CORNICE : CORNICE1);
    run(b, f, M.trim, b.lod === 0 ? EAVE : EAVE1);
    front(b, M.wall, x0, x1, SOFFIT, EAVES + 0.1, 0);
    if (b.lod > 0) { front(b, M.wall, x0, x1, BASE, SOFFIT, 0); return; }
    const holes: Hole[] = [];
    for (let s = 2; s < 5; s++) holes.push(win(c, (x0 + x1) / 2, FL[s] + 0.8, 0.9, 2.1, 0, M.wall, TINT.Y[s], { open: 1.7, balustrade: true }));
    pierced(b, M.wall, x0, x1, BASE, SOFFIT, holes, 0);
  });
}

// ---------- ends ----------

export function endWall(b: G, f: Face) {
  const c: Ctx = { b, f, rich: f.rank === 2, seed: 31 }, near = b.lod === 0;
  // Position of the street front along this face.
  const frontAtEnd = f.id === 'end-w', X = (d: number) => (frontAtEnd ? f.len - d : d);
  const span = (d0: number, d1: number): [number, number] => (frontAtEnd ? [f.len - d1, f.len - d0] : [d0, d1]);
  inFace(b, f, () => {
    run(b, f, M.trim, near ? EAVE : EAVE1);
    const [c0, c1] = span(0, 5);
    mould(b, M.trim, c0, c1, near ? CORNICE : CORNICE1, frontAtEnd ? 0 : 1, frontAtEnd ? 1 : 0, true);
    mould(b, M.trim, c0, c1, [[0, SOFFIT], [0.2, SOFFIT + 0.05], [0.2, SOFFIT + 0.3], [0, SOFFIT + 0.4]], 0, 0, true);
    const lo: Hole[] = [], hi: Hole[] = [];
    const put = (list: Hole[], d: number, y: number, w: number, h: number, s: number, type = 0) => {
      const x = X(d);
      if (near) list.push(win(c, x, y, w, h, 0, list === lo ? M.baseRustic : M.wall, TINT.G[s], { type, open: type === 0 || type === 1 ? 1.7 : 0, balustrade: type === 1 }));
      else pane(b, { x0: x - snap(w) / 2, x1: x + snap(w) / 2, y0: y, y1: y + snap(h) }, 0.05, type, TINT.G[s], hash(d + y), M.win, 3);
    };
    for (let s = 1; s < 5; s++) put(s < 2 ? lo : hi, 2.6, FL[s] + 0.9, 1.1, 2.0, s);
    if (frontAtEnd) {
      for (const d of [5.6, 7.1, 8.6]) put(hi, d, FL[5] + 0.85, 1.1, 2.4, 5, 1);
      put(hi, 2.6, FL[5] + 0.85, 1.1, 2.4, 5, 1);
      for (const s of [2, 3, 4]) for (const d of [10.6, 11.6]) put(hi, d, FL[s] + 2.0, 0.7, 0.7, s, 2);
      put(lo, 11.2, 3.2, 1.1, 1.6, 1, 2);
    } else {
      put(hi, 2.6, FL[5] + 0.85, 1.1, 2.4, 5, 1);
      for (let s = 1; s < 5; s++) put(s < 2 ? lo : hi, 6.8, FL[s] + 0.9, 1.1, 2.0, s);
    }
    pierced(b, M.baseRustic, 0, f.len, -3, BASE, lo, 0);
    pierced(b, M.wall, 0, f.len, BASE, EAVES + 0.1, hi, 0);
    if (near && frontAtEnd) {
      const [p0, p1] = span(4.2, 9.8);
      bx(b, M.wall, p0, p1, BASE, SOFFIT, 0, 0.25, 'flr');
    }
  });
}

// ---------- rear and courtyard ----------

export function rearWall(b: G, f: Face, y0 = -3) {
  const modern = f.kind === 'modern', near = b.lod === 0;
  const c: Ctx = { b, f, rich: false, seed: f.len * 3 };
  inFace(b, f, () => {
    const wall = modern ? M.banded : M.rear;
    mould(b, modern ? M.concrete : M.trim, 0, f.len, [[0, EAVES + 0.3], [0.25, EAVES + 0.4], [0.25, TOP], [-0.4, TOP], [-0.4, DECK]], f.e0, f.e1);
    if (modern) {
      front(b, wall, 0, f.len, y0, EAVES + 0.4, 0);
      // Projecting service cores and glazed strips.
      for (const x of [4, 20, 36]) bx(b, wall, x - 2.5, x + 2.5, y0, TOP + 1.5, 0, 2.2, 'flrt');
      for (const x of [12, 28]) {
        front(b, M.entry, x - 1.5, x + 1.5, 2, EAVES - 1, 0.06, [x, 0]);
        for (let s = 1; s < 6; s++) bx(b, M.concrete, x - 4, x + 4, FL[s], FL[s] + 0.3, 0, 0.5, 'ftb');
      }
      return;
    }
    if (y0 < 0) front(b, wall, 0, f.len, y0, 0, 0);
    for (const k of f.bays) for (let s = 0; s < 6; s++) {
      const a = Math.max(FL[s], y0), e = s === 5 ? EAVES + 0.4 : FL[s + 1];
      if (e <= a) continue;
      if (near && f.kind === 'rear' && s >= 2) {
        const r = row(k.x0 + 0.4, k.x1 - 0.4, 2, 1.1);
        const holes = r.xs.map((x) => win(c, x, FL[s] + 0.9, r.w, 2.0, 0, wall, TINT[k.hue][s], { depth: 0.25, m: M.winRear, type: s === 0 ? 2 : 0 }));
        pierced(b, wall, k.x0, k.x1, a, e, holes, 0);
      } else farBay(b, k, s, 2, 1, k.x0, k.x1, a, e, 0, M.farRear);
    }
    if (near) {
      for (let s = 2; s < 6; s++) mould(b, M.rear, 0, f.len, [[0, FL[s]], [0.15, FL[s] + 0.05], [0.15, FL[s] + 0.25], [0, FL[s] + 0.3]]);
      f.bays.forEach((k, i) => { if (i % 2 === 1) bx(b, wall, k.x0 - 0.3, k.x0 + 0.3, Math.max(y0, 0), EAVES + 0.3, 0, 0.3, 'flr'); });
    }
  }, 0.6);
}

// ---------- skyline ----------

export function skyline(b: G, f: Face) {
  inFace(b, f, () => {
    const recessed = f.kind === 'wing' || f.kind === 'chamfer';
    if (!f.bays.length) { front(b, M.wall, 0, f.len, -3, TOP, 0); return; }
    if (f.kind === 'end' || f.kind === 'modern') { front(b, f.kind === 'end' ? M.wall : M.banded, 0, f.len, -3, TOP, 0); return; }
    const m = recessed || f.kind === 'centre' ? M.far : M.farRear, z = recessed ? -REC : 0;
    // One quad per tier of each bay; the shader repeats the storeys.
    for (const k of f.bays) {
      const strip = (n: number, style: number, y0: number, y1: number, zz: number, s: number) => {
        const r = row(k.x0 + 0.45, k.x1 - 0.45, n), pitch = n === 1 ? 1.7 : r.pitch, start = (k.x0 + k.x1) / 2 - (n * pitch) / 2;
        b.shade({ glow: n + 8 * (style + 8), phase: pitch, tint: TINT[k.hue][s] }, () =>
          card(b, m, k.x0, k.x1, y0, y1, zz, (k.x1 - k.x0) / pitch, y1 - y0, (k.x0 - start) / pitch, y0));
      };
      strip(k.n[0], 4, -3, BASE, 0, 1);
      strip(k.n[1], recessed ? 0 : 1, BASE, SOFFIT, z, 3);
      strip(k.n[2], m === M.far ? 2 : 1, SOFFIT, TOP, 0, 5);
      if (k.balc) {
        strip(k.n[2], 2, BALC, SOFFIT, 0, 4);
        flat(b, M.soffit, k.x0, k.x1, BALC, z, 0, false);
        side(b, M.wall, k.x0, BALC, SOFFIT, z, 0, -1); side(b, M.wall, k.x1, BALC, SOFFIT, z, 0, 1);
      }
    }
    if (recessed) {
      flat(b, M.soffit, 0, f.len, SOFFIT, z, 0, false);
      mould(b, M.trim, 0, f.len, [[0, BASE - 0.6], [0.8, BASE - 0.4], [0.8, BASE], [z, BASE]], f.e0, f.e1);
    }
    if (m === M.far) mould(b, M.trim, 0, f.len, EAVE2, f.e0, f.e1);
  });
}
