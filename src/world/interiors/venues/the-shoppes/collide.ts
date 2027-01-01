import type { Vec3 } from '../../../../core/math';
import type { Floor, WalkPose, WalkSpace, WalkWall } from '../../../../explore/api';
import { heading, lx, lz, VENUE_ID, world, wx, wz } from './frame';
import * as L from './layout';
import type { P2 } from './layout';

interface Wall { ax: number; az: number; bx: number; bz: number; r: number; y0: number; y1: number }
const CELL = 4;
const { F0, F1 } = L;

/** Pairs of escalator lanes sharing one truss. `z(s)` maps distance from the bottom edge to plan z. */
export const PAIRS = L.ESCALATORS.filter((_, i) => i % 2 === 0).map((a, i) => ({
  cx: (a.x + L.ESCALATORS[i * 2 + 1].x) / 2, e: a, z: (s: number) => L.escBase(a) + a.dir * s,
}));

/** Approach aprons outside each group of doors. */
interface Apron { x: number; z: number; tx: number; tz: number; ox: number; oz: number; half: number; sill: number; reach: number }
const APRONS: Apron[] = [...new Set(L.DOORS.map((d) => d.id))].map((id) => {
  const ds = L.DOORS.filter((d) => d.id === id), a = ds[0], b = ds[ds.length - 1];
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, tx: a.out[1], tz: -a.out[0], ox: a.out[0], oz: a.out[1], half: Math.hypot(a.x - b.x, a.z - b.z) / 2 + a.half + 1, sill: a.sill, reach: a.reach };
});
const onApron = (p: Apron, t: number, o: number): P2 => [p.x + p.tx * t + p.ox * o, p.z + p.tz * t + p.oz * o];
/** Apron under a point and the distance outside its wall, or null. */
function apronDist(x: number, z: number): { p: Apron; o: number } | null {
  for (const p of APRONS) {
    const dx = x - p.x, dz = z - p.z, t = dx * p.tx + dz * p.tz, o = dx * p.ox + dz * p.oz;
    if (Math.abs(t) < p.half + 1 && o > -3 && o < p.reach + 1) return { p, o };
  }
  return null;
}

/** Collision for both levels: thick segments with a height band, hashed on a plan grid. */
export class Colliders {
  private cells = new Map<number, Wall[]>();
  constructor() { this.shell(); }

  seg(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, r = 0.05) {
    const w = { ax, az, bx, bz, r, y0, y1 };
    for (let i = Math.floor((Math.min(ax, bx) - r) / CELL); i <= Math.floor((Math.max(ax, bx) + r) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - r) / CELL); j <= Math.floor((Math.max(az, bz) + r) / CELL); j++) {
        const k = i * 4096 + j; let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(w);
      }
  }
  path(p: P2[], y0: number, y1: number, r = 0.05, closed = false) {
    for (let i = 0; i < p.length - (closed ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; this.seg(a[0], a[1], b[0], b[1], y0, y1, r); }
  }
  post(x: number, z: number, r: number, y: number, h = 2.5) { this.seg(x, z, x, z, y - 0.5, y + h, r); }
  /** Oriented rectangle: centre, half extents, rotation as rotation.y. */
  rect(x: number, z: number, hw: number, hd: number, rot: number, y: number, h = 2.5) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (a: number, b: number): P2 => [x + a * c + b * s, z - a * s + b * c];
    this.path([P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)], y - 0.5, y + h, 0.03, true);
  }

  private end(fz: (x: number) => number, doors: L.Door[], y0: number, y1: number) {
    const knee = L.footprint()[1][0];
    const span = (a: number, b: number) => {
      if (b <= a) return;
      if (fz === L.frontZ && knee > a && knee < b) { this.seg(a, fz(a), knee, fz(knee), y0, y1); this.seg(knee, fz(knee), b, fz(b), y0, y1); }
      else this.seg(a, fz(a), b, fz(b), y0, y1);
    };
    let x = L.XW;
    for (const d of [...doors].sort((p, q) => p.x - q.x)) { const w = d.half * Math.abs(d.out[1]); span(x, d.x - w); x = d.x + w; }
    span(x, L.XE);
  }

  private shell() {
    this.end(L.frontZ, L.DOORS.filter((d) => d.out[1] < 0), -2, F1 - 0.4);
    this.end(L.backZ, L.DOORS.filter((d) => d.out[1] > 0), -2, F1 - 0.4);
    this.end(L.frontZ, [], F1 - 0.4, F1 + 4); this.end(L.backZ, [], F1 - 0.4, F1 + 4);
    for (const side of [-1, 1]) for (const level of [0, 1]) {
      const fx = side < 0 ? L.FC : L.FV, y = level ? F1 : F0, y0 = y - 0.6, y1 = y + 3.2;
      let z = L.frontZ(fx) - 0.3;
      if (side > 0 && level) { this.path([[L.GALLERY_X, L.frontZ(L.GALLERY_X) - 0.3], [L.GALLERY_X, L.GALLERY_END], [fx, L.GALLERY_END]], y0, y1); z = L.GALLERY_END; }
      for (const s of L.SLOTS) {
        if (s.side !== side || s.level !== level || !s.open) continue;
        const m = (s.z0 + s.z1) / 2, a = s.z0 + L.PIER, b = s.z1 - L.PIER, o = s.gap;
        this.seg(fx, z, fx, m - o, y0, y1);
        z = m + o;
        const ix = fx + side * L.INSET, bx = fx + side * (s.depth - 0.45);
        this.path([[fx, m - o], [ix, m - o], [ix, a], [bx, a], [bx, b], [ix, b], [ix, m + o], [fx, m + o]], y0, y1);
      }
      this.seg(fx, z, fx, L.backZ(fx) + 0.3, y0, y1);
    }
    for (const r of L.rails()) this.path(r, F1 - 0.3, F1 + 3, 0.08);
    for (const p of PAIRS) {
      this.seg(p.cx, p.z(0.2), p.cx, p.z(L.UNDER), -2, F1 + 3, (L.PITCH - L.LANE) / 2 - 0.1);
      this.seg(p.cx, p.z(L.UNDER), p.cx, p.z(L.ELEN - 0.15), F0 + 2.1, F1 + 3, (L.PITCH - L.LANE) / 2 - 0.1);
      for (const s of [-1, 1]) {
        const x = p.cx + s * (L.ESC_HALF - 0.17);
        this.seg(x, p.z(0.2), x, p.z(L.UNDER), -2, F1 + 3, 0.17);
        this.seg(x, p.z(L.UNDER), x, p.z(L.ELEN), F0 + 2.1, F1 + 3, 0.17);
        this.post(p.cx + s * 1.1, p.z(L.COLUMN), 0.15, F0);
      }
      // Close the low end; beyond it the space under the truss is open.
      this.seg(p.cx - L.ESC_HALF + 0.2, p.z(L.UNDER), p.cx + L.ESC_HALF - 0.2, p.z(L.UNDER), -2, F0 + 2.5, 0.1);
    }
  }

  hit(x: number, y: number, z: number, r: number, h: number, o: WalkWall) {
    o.depth = 0;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const c = this.cells.get(i * 4096 + j); if (!c) continue;
        for (const w of c) {
          if (w.y1 <= y + 0.4 || w.y0 >= y + h) continue;
          const dx = w.bx - w.ax, dz = w.bz - w.az, l2 = dx * dx + dz * dz;
          let t = l2 > 0 ? ((x - w.ax) * dx + (z - w.az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const nx = x - w.ax - dx * t, nz = z - w.az - dz * t, d = Math.hypot(nx, nz), depth = r + w.r - d;
          if (depth > o.depth) { o.depth = depth; o.nx = d > 1e-6 ? nx / d : 1; o.nz = d > 1e-6 ? nz / d : 0; }
        }
      }
    return o.depth > 0;
  }
}

/** Plan outline of the walk volume: the footprint grown by a metre plus the door aprons. */
export function spaceOutline(): P2[] {
  const fp = L.footprint();
  const g: P2[] = fp.map(([x, z], i) => [x + (x < 0 ? -1 : 1), z + (i < 3 ? -1.2 : 1.2)]);
  const tab = (p: Apron, from: P2): P2[] => {
    const a = onApron(p, -p.half, 0), b = onApron(p, p.half, 0);
    const k = Math.hypot(a[0] - from[0], a[1] - from[1]) < Math.hypot(b[0] - from[0], b[1] - from[1]) ? -1 : 1;
    return [onApron(p, k * p.half, 0.8), onApron(p, k * p.half, p.reach), onApron(p, -k * p.half, p.reach), onApron(p, -k * p.half, 0.8)];
  };
  const front = APRONS.find((p) => p.oz < 0)!, back = APRONS.find((p) => p.oz > 0)!;
  return [g[0], ...tab(front, g[0]), g[1], g[2], g[3], ...tab(back, g[3]), g[4]];
}

/** Height of the floor under a local point, or -Infinity. */
export function floorY(x: number, y: number, z: number, step: number): number {
  const lim = y + step;
  for (const e of L.ESCALATORS) {
    const s = L.escS(e, z);
    if (s >= 0 && s <= L.ELEN + 0.3 && Math.abs(x - e.x) <= L.PITCH / 2) { const h = L.escY(s); if (h <= lim) return h; }
  }
  return y + step >= F1 && !L.inVoid(x, z) ? F1 : F0;
}

/** Street spot outside the entrance nearest a world point. */
export function nearestExit(p: Vec3, base: number, ground: (x: number, z: number) => number): WalkPose {
  const x = lx(p.x, p.z), z = lz(p.x, p.z);
  const a = APRONS.reduce((m, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(m.x - x, m.z - z) ? q : m));
  const [ex, ez] = onApron(a, 0, 14), pos = world(ex, 0, ez, base);
  pos.y = ground(pos.x, pos.z);
  return { pos, heading: heading(a.ox, a.oz) };
}

/** Clear spots on each level for recovery. */
const REFUGES: [number, number, number][] = [
  ...[[-6, 32], [-7.5, 48], [-7.5, 64], [-7.5, 82], [-7.5, 100], [7.6, 44], [7.6, 62], [7.8, 82], [7.8, 100], [0, 77], [4, 114]].map(([x, z]): [number, number, number] => [x, F0, z]),
  ...[[-2, 36], [-9, 50], [-9, 70], [-9, 90], [-9, 106], [9, 50], [9, 70], [9, 90], [9, 106], [-3, 77], [-3, 113]].map(([x, z]): [number, number, number] => [x, F1, z]),
];
/** Nearest clear spot on the same level that is a few metres away, avoiding the last few in `used`. */
export function refuge(p: Vec3, base: number, used: number[] = []): WalkPose {
  const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base > (F0 + F1) / 2 ? F1 : F0;
  let bi = 0, bd = Infinity;
  REFUGES.forEach((r, i) => { const d = Math.hypot(r[0] - x, r[2] - z); if (r[1] === y && d > 4 && d < bd && !used.includes(i)) { bd = d; bi = i; } });
  used.push(bi); if (used.length > 3) used.shift();
  const best = REFUGES[bi];
  return { pos: world(best[0], best[1], best[2], base), heading: heading(0, best[2] > 90 ? -1 : 1) };
}

export function makeSpace(col: Colliders, base: number, ground: (x: number, z: number) => number): WalkSpace {
  const flow = { x: 0, y: 0, z: 0 }, fl: Floor = { y: 0, surface: 'marble' };
  const hit: WalkWall = { nx: 0, nz: 0, depth: 0 }, out: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const ux = wx(1, 0) - wx(0, 0), uz = wz(1, 0) - wz(0, 0), vx = wx(0, 1) - wx(0, 0), vz = wz(0, 1) - wz(0, 0);
  const used: number[] = [];
  return {
    id: VENUE_ID,
    ring: spaceOutline().map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]),
    // Stays above any underground transit concourse.
    minY: base - 1.5, maxY: base + 13,
    exclusive: true, noKart: true,
    exitAt: (p) => nearestExit(p, base, ground),
    refugeAt: (p) => refuge(p, base, used),
    indoor(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z);
      if (L.insidePlan(x, z)) return 1;
      const o = apronDist(x, z);
      return o === null ? 1 : Math.min(1, Math.max(0, 1 - (o.o - o.p.sill + 0.4) / 3));
    },
    groundAt(p, step) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
      fl.flow = undefined; fl.surface = 'marble';
      if (!L.insidePlan(x, z)) {
        const o = apronDist(x, z);
        if (o === null) { fl.y = base + floorY(x, y, z, step); return y + step >= fl.y - base ? fl : null; }
        const u = Math.min(1, Math.max(0, (o.o - o.p.sill) / 2.2));
        const h = (base + F0) * (1 - u) + ground(p.x, p.z) * u;
        if (h > p.y + step) return null;
        fl.y = h; fl.surface = u > 0.5 ? 'stone' : 'marble';
        return fl;
      }
      const h = floorY(x, y, z, step);
      if (h > y + step) return null;
      fl.y = base + h;
      for (const e of L.ESCALATORS) {
        const s = L.escS(e, z);
        // flow runs on a little past the exit so idle riders clear the landing
        if (s < (e.up ? 0.15 : -0.5) || s > L.ELEN + (e.up ? 0.5 : -0.15) || Math.abs(x - e.x) > L.LANE / 2 + 0.1 || Math.abs(h - L.escY(s)) > 0.01) continue;
        const v = (e.up ? 1 : -1) * e.dir * L.ESC_SPEED;
        flow.x = vx * v; flow.z = vz * v; fl.flow = flow; fl.surface = 'metal';
      }
      return fl;
    },
    wallAt(p: Vec3, r, h) {
      if (!col.hit(lx(p.x, p.z), p.y - base, lz(p.x, p.z), r, h, hit)) return null;
      out.nx = ux * hit.nx + vx * hit.nz; out.nz = uz * hit.nx + vz * hit.nz; out.depth = hit.depth;
      return out;
    },
    ceilingAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z);
      if (!L.insidePlan(x, z)) return null;
      if (p.y - base < F1 - L.SLAB && !L.inVoid(x, z)) return base + F1 - L.SLAB;
      if (p.y - base < F1 - 1) for (const q of PAIRS) { const s = L.escS(q.e, z); if (s > L.UNDER && s < L.ELEN && Math.abs(x - q.cx) < L.ESC_HALF && p.y - base < L.escY(s) - 1) return base + L.escY(s) - 0.72; }
      return base + Math.min(L.F2 - 0.7, L.roofY(x));
    },
  };
}
