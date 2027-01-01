import type { Vec3 } from '../../../../core/math';
import type { Floor, WalkPose, WalkSpace, WalkWall } from '../../../../explore/api';
import { heading, LIVE, lx, lz, SILL, VENUE_ID, world, wx, wz } from './frame';
import * as L from './layout';
import type { Box2, P2 } from './layout';

const { F0, F1, F2, FB } = L;
interface Wall { ax: number; az: number; bx: number; bz: number; r: number; y0: number; y1: number }
interface Patch { b: Box2; at(x: number, z: number): number; top: number; thick: number; surf: string; flow?: P2; ceil?: number }
const CELL = 4;
const NONE = -Infinity;

/** Floors and walls for every level, in the local frame. */
export class Colliders {
  private cells = new Map<number, Wall[]>();
  patches: Patch[] = [];
  /** Footprints of furniture for contact shading. */
  blobs: { x: number; z: number; rx: number; rz: number; y: number; round: boolean }[] = [];
  constructor(readonly open = LIVE) { this.shell(); }

  seg(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, r = 0.05) {
    const w = { ax, az, bx, bz, r, y0, y1 };
    for (let i = Math.floor((Math.min(ax, bx) - r) / CELL); i <= Math.floor((Math.max(ax, bx) + r) / CELL); i++)
      for (let j = Math.floor((Math.min(az, bz) - r) / CELL); j <= Math.floor((Math.max(az, bz) + r) / CELL); j++) {
        const k = i * 4096 + j; let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(w);
      }
  }
  path(p: P2[], y0: number, y1: number, r = 0.05) { for (let i = 0; i < p.length - 1; i++) this.seg(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], y0, y1, r); }
  post(x: number, z: number, r: number, y: number, h = 2.5, shade = true) {
    this.seg(x, z, x, z, y - 0.5, y + h, r);
    if (shade) this.blobs.push({ x, z, rx: r, rz: r, y, round: true });
  }
  /** Axis-aligned solid. */
  block(x0: number, z0: number, x1: number, z1: number, y: number, h = 2.5, shade = true) {
    this.path([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], y - 0.5, y + h, 0.03);
    if (shade) this.blobs.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2, y, round: false });
  }
  /** Oriented solid; rot as rotation.y. */
  rect(x: number, z: number, hw: number, hd: number, rot: number, y: number, h = 2.5) {
    const c = Math.cos(rot), s = Math.sin(rot), P = (a: number, b: number): P2 => [x + a * c + b * s, z - a * s + b * c];
    this.path([P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd), P(-hw, -hd)], y - 0.5, y + h, 0.03);
    this.blobs.push({ x, z, rx: Math.abs(c) * hw + Math.abs(s) * hd, rz: Math.abs(s) * hw + Math.abs(c) * hd, y, round: false });
  }
  arc(cx: number, cz: number, r: number, a0: number, a1: number, y0: number, y1: number, t = 0.05) {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / 0.8));
    this.path(Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }), y0, y1, t);
  }
  floor(b: Box2, y: number, surf: string, ceil = 30, thick = L.SLAB) { this.patches.push({ b, at: () => y, top: y, thick, surf, ceil }); }

  /** Wall along z = const or x = const with gaps. */
  run(axis: 'x' | 'z', c: number, a: number, b: number, y0: number, y1: number, gaps: [number, number][] = []) {
    let s = a;
    const put = (p: number, q: number) => { if (q > p) axis === 'x' ? this.seg(c, p, c, q, y0, y1) : this.seg(p, c, q, c, y0, y1); };
    for (const [g0, g1] of [...gaps].sort((m, n) => m[0] - n[0])) { put(s, g0); s = g1; }
    put(s, b);
  }
  room(b: Box2, y: number, surf: string, h: number, gaps: { w?: [number, number][]; e?: [number, number][]; n?: [number, number][]; s?: [number, number][] }) {
    this.floor(b, y, surf, h);
    this.run('x', b.x0, b.z0, b.z1, y - 0.5, y + 3, gaps.w); this.run('x', b.x1, b.z0, b.z1, y - 0.5, y + 3, gaps.e);
    this.run('z', b.z0, b.x0, b.x1, y - 0.5, y + 3, gaps.n); this.run('z', b.z1, b.x0, b.x1, y - 0.5, y + 3, gaps.s);
  }
  /** Doorway tunnel. */
  neck(b: Box2, y: number, h: number, alongX: boolean, surf = 'wood') {
    this.floor(alongX ? { ...b, x0: b.x0 - 0.1, x1: b.x1 + 0.1 } : { ...b, z0: b.z0 - 0.1, z1: b.z1 + 0.1 }, y, surf, h);
    if (alongX) for (const z of [b.z0, b.z1]) this.seg(b.x0, z, b.x1, z, y - 0.5, y + 3);
    else for (const x of [b.x0, b.x1]) this.seg(x, b.z0, x, b.z1, y - 0.5, y + 3);
  }
  flight(f: L.Flight, surf: string) {
    this.patches.push({ b: L.fbox(f, f.x0, f.x1, f.za, f.zb), at: (x, z) => L.flightY(f, L.flightS(f, f.ax ? x : z)), top: f.yb, thick: 20, surf, ceil: 20 });
  }
  /** A sunken well holding one flight and its escalators. */
  private well(W: Box2, f: L.Flight, es: L.Esc[]) {
    this.flight(f, 'stone');
    const dir = Math.sign(f.zb - f.za), wall = (a: number, b: number, s0: number, s1: number, y0 = FB - 1) => this.seg(...L.fpt(f, a, s0), ...L.fpt(f, b, s1), y0, F0 + 2.5, 0.1);
    const edge = es[0].x > f.x1 ? f.x1 : f.x0, sg = edge === f.x1 ? 1 : -1;
    wall(edge + sg * 0.15, edge + sg * 0.15, f.za, f.zb);
    for (const e of es) {
      const flow = L.fpt(e, 0, dir * L.ESC_SPEED);
      this.patches.push({ b: L.fbox(e, e.x - 0.7, e.x + 0.7, e.za, e.zb), at: (x, z) => L.escY(e, ((e.ax ? x : z) - e.za) * dir), top: e.yb, thick: 20, surf: 'metal', flow, ceil: 20 });
      this.patches.push({ b: L.fbox(e, e.x - 0.6, e.x + 0.6, e.zb, e.zb + dir * 0.8), at: () => e.yb + 0.001, top: e.yb, thick: 0.5, surf: 'metal', flow, ceil: 20 });
      for (const s of [-0.7, 0.7]) wall(e.x + s, e.x + s, e.za, e.zb);
    }
    // close the gaps between lanes at both ends
    const far = sg > 0 ? (f.ax ? W.z1 : W.x1) : (f.ax ? W.z0 : W.x0);
    let a = edge;
    for (const e of [...es].sort((p, q) => (p.x - q.x) * sg)) { for (const s of [f.za, f.zb]) wall(a, e.x - sg * 0.7, s, s, s === f.zb ? F0 - 0.5 : FB - 1); a = e.x + sg * 0.7; }
    for (const s of [f.za, f.zb]) wall(a, far, s, s, s === f.zb ? F0 - 0.5 : FB - 1);
    const m = (f.x0 + f.x1) / 2;
    for (const r of L.flightRuns(f)) this.seg(...L.fpt(f, m, L.flightZ(f, r.s0 + 0.3)), ...L.fpt(f, m, L.flightZ(f, r.s1 - 0.3)), r.y0 - 0.5, r.y1 + 1.2, 0.04);
  }

  private shell() {
    const { XR, XL, XI, ZI0, ZI1, ZF, ZB, B1, B2, PIT, LIB, LST, LSTH, SPINE, CT, CT_OUT, WELL, box } = L;
    const gap = (d: { z: number; half: number }): [number, number] => [d.z - d.half, d.z + d.half];
    const gx = (d: { x: number; half: number }): [number, number] => [d.x - d.half, d.x + d.half];
    // street level around the pit
    for (const b of [box(XL, PIT.x0, ZB, ZF), box(PIT.x1, XR, ZB, ZF), box(PIT.x0, PIT.x1, PIT.z1, ZF), box(PIT.x0, PIT.x1, ZB, PIT.z0), box(XI, XL + 0.1, ZI0, ZI1)]) this.floor(b, F0, 'wood', L.ROOF);
    this.floor(box(PIT.x0, PIT.x1, L.REAR.za, L.FRONT.za), FB, 'wood', 40);
    this.well(PIT, L.REAR, [L.ESCS[0]]); this.well(PIT, L.FRONT, [L.ESCS[1]]);
    this.seg(PIT.x0, PIT.z0, PIT.x0, PIT.z1, FB - 1, F0 + 2.5);
    this.run('x', PIT.x1, PIT.z0, PIT.z1, FB - 1, -0.6, [[SPINE.z0 + L.JAMB, SPINE.z1 - L.JAMB]]);
    this.seg(PIT.x1, PIT.z0, PIT.x1, PIT.z1, -0.6, F0 + 2.5);
    for (const [y0, y1, lv] of [[-2, 8, 0], [8, 13.5, 1], [13.5, 30, 2]]) {
      this.run('x', XR, ZB, ZF, y0, y1, lv === 1 ? [gap(L.D_U3)] : lv === 2 ? [gap(L.D_U4)] : []);
      this.run('x', XI, ZI0, ZI1, y0, y1, lv === 1 ? [gap(L.D_CORR)] : []);
      for (const d of L.DOORS) this.run('z', d.z, XL, XR, y0, y1, lv === 0 && this.open ? [[d.x - d.half, d.x + d.half]] : []);
    }
    this.path([[XL, ZF], [XL, ZI1], [XI, ZI1]], -2, 30); this.path([[XL, ZB], [XL, ZI0], [XI, ZI0]], -2, 30);
    for (const [b, y] of [[B1, F1], [B2, F2]] as const) { this.floor(b, y, 'wood'); this.run('z', b.z0, XI, XR, y - 0.5, y + 2.5); this.run('z', b.z1, XI, XR, y - 0.5, y + 2.5); }
    for (const t of L.TREES) this.post(t.x, t.z, 0.5, t.y, 30);

    // City Hall wing
    this.room(SPINE, FB, 'wood', L.SPINE_H, { w: [[SPINE.z0 + L.JAMB, SPINE.z1 - L.JAMB]], e: [[SPINE.z0, SPINE.z1]] });
    this.well(WELL, L.CST, L.ESCS.slice(2));
    for (const z of [WELL.z0, WELL.z1]) this.seg(WELL.x0, z, WELL.x1, z, FB - 1, F0 + 2.5);
    this.seg(WELL.x0, WELL.z0, WELL.x0, WELL.z1, -0.6, F0 + 2.5);
    for (const b of [box(CT_OUT.x0, WELL.x0, CT_OUT.z0, CT_OUT.z1), box(WELL.x1, CT_OUT.x1, CT_OUT.z0, CT_OUT.z1), box(WELL.x0, WELL.x1, CT_OUT.z0, WELL.z0), box(WELL.x0, WELL.x1, WELL.z1, CT_OUT.z1)]) this.floor(b, F0, 'stone', 20);
    this.run('x', CT_OUT.x0, CT_OUT.z0, CT_OUT.z1, -0.5, 3); this.run('x', CT_OUT.x1, CT_OUT.z0, CT_OUT.z1, -0.5, 3);
    this.run('z', CT_OUT.z0, CT_OUT.x0, CT_OUT.x1, -0.5, 3, [gx(L.D_G2)]); this.run('z', CT_OUT.z1, CT_OUT.x0, CT_OUT.x1, -0.5, 3, [gx(L.D_G1)]);
    this.neck(box(L.D_G1.x - 1.6, L.D_G1.x + 1.6, CT_OUT.z1, L.G1.z0), F0, 3.2, false); this.room(L.G1, F0, 'wood', L.G1_H, { n: [gx(L.D_G1)] });
    this.neck(box(L.D_G2.x - 1.6, L.D_G2.x + 1.6, L.G2.z1, CT_OUT.z0), F0, 3.2, false); this.room(L.G2, F0, 'wood', L.G2_H, { s: [gx(L.D_G2)] });
    for (const [d, y] of [[L.D_U3, F1], [L.D_U4, F2]] as const) {
      const B = L.BAL3;
      this.neck(box(XR, L.U3.x0, d.z - d.half, d.z + d.half), y, d.h, true);
      this.room(L.U3, y, 'wood', L.U_H, { w: [gap(d)], e: [[L.U3.z0, L.U3.z1]] });
      this.floor(B, y, 'wood', 4);
      this.path([[B.x0, L.U3.z0], [B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1], [B.x0, L.U3.z1]], y - 0.5, y + 2.5);
    }

    // Supreme Court wing
    const C = L.CORR, K = L.LINK;
    this.room(C, F1, 'marble', L.CORR_H + 1, { e: [gap(L.D_CORR)], w: [gap(L.D_CORR)], s: [[K.x0, K.x1]] });
    this.neck(box(C.x1, XI, -7, -4.2), F1, 3.4, true, 'marble');
    this.room(K, F1, 'marble', L.CORR_H + 1, { n: [[K.x0, K.x1]], s: [[K.x0, K.x1]] });
    this.room(L.LOBBY, F1, 'marble', L.LOBBY_H, { n: [[K.x0, K.x1]] });
    this.block(L.VOID.x0, L.VOID.z0, L.VOID.x1, L.VOID.z1, F1);
    const disc = (y: number, keep: (r: number) => boolean = () => true) =>
      this.patches.push({ b: box(LIB.x - LIB.r, LIB.x + LIB.r, LIB.z - LIB.r, LIB.z + LIB.r), top: y, thick: 0.4, surf: 'wood', ceil: 20,
        at: (x, z) => { const r = Math.hypot(x - LIB.x, z - LIB.z); return r <= LIB.r && keep(r) ? y : NONE; } });
    const TAU = Math.PI * 2, M = F1 + LIB.mezz, hc = Math.asin(1.4 / LIB.r), hs = Math.asin(1.0 / LIB.r), H = LSTH, mid = LST.yb;
    disc(F1); disc(M, (r) => r >= LIB.col - 0.1);
    this.arc(LIB.x, LIB.z, LIB.r, hc, Math.PI - hs, F1 - 0.5, M - 0.6); this.arc(LIB.x, LIB.z, LIB.r, Math.PI + hs, TAU - hc, F1 - 0.5, M - 0.6);
    this.arc(LIB.x, LIB.z, LIB.r, Math.PI + hs, Math.PI * 3 - hs, M - 0.5, M + 2.5);
    this.arc(LIB.x, LIB.z, LIB.col, 0, TAU, M - 0.5, M + 2.5, 0.08);
    this.neck(box(LIB.x + 7, C.x0, -7, -4.2), F1, 3.4, true, 'marble');
    for (const y of [F1, M]) this.neck(box(H.x1, LIB.x - 7.5, LIB.z - 1, LIB.z + 1), y, 2.8, true);
    const g: [number, number] = [LIB.z - 1, LIB.z + 1];
    this.room(box(LST.za, H.x1, H.z0, H.z1), F1, 'wood', 7, { w: [[H.z0, LST.x1]], e: [g] });
    this.room(box(LST.za, H.x1, H.z0, H.z1), M, 'wood', 3, { w: [[L.LST2.x0, H.z1]], e: [g] });
    this.room(box(H.x0, LST.zb, H.z0, H.z1), mid, 'wood', 5, { e: [[H.z0, H.z1]] });
    this.flight(LST, 'wood'); this.flight(L.LST2, 'wood');
    for (const z of [H.z0, LIB.z, H.z1]) this.seg(LST.za, z, LST.zb, z, F1 - 0.5, M + 2.5, z === LIB.z ? 0.1 : 0.05);
  }

  /** Highest floor at or below y + step. */
  find(x: number, y: number, z: number, step: number): Patch | null {
    let best: Patch | null = null, top = NONE;
    const lim = y + step;
    for (const p of this.patches) {
      const b = p.b;
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const h = p.at(x, z);
      if (h <= lim && (h > top || (h === top && p.flow))) { top = h; best = p; }
    }
    this.found = top;
    return best;
  }
  found = NONE;
  ceiling(x: number, y: number, z: number) {
    const here = this.find(x, y, z, 0.5);
    let c = here ? this.found + (here.ceil ?? 30) : y + 30;
    if (here && here.ceil === L.ROOF) c = L.ROOF;
    for (const p of this.patches) {
      const b = p.b;
      if (p === here || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const h = p.at(x, z);
      if (h > y + 1.8 && h - p.thick < c) c = Math.max(y + 1.8, h - p.thick);
    }
    return c;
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
/** Outline of the exclusive volume. */
export function outline(open: boolean): P2[] {
  const m = 1, [f, b] = L.DOORS;
  const tab = (d: L.Door, dir: number): P2[] => (open ? [[d.x - dir * 3.4, d.z + d.out * m], [d.x - dir * 3.4, d.z + d.out * L.APRON], [d.x + dir * 3.4, d.z + d.out * L.APRON], [d.x + dir * 3.4, d.z + d.out * m]] : []);
  const e = L.CT_OUT.x1 + m, w = L.LSTH.x0 - m, s = L.LOBBY.z1 + m;
  return [[w, s], [L.XL - m, s], [L.XL - m, L.ZF + m], ...tab(f, 1), [e, L.ZF + m], [e, L.ZB - m], ...tab(b, -1), [w, L.ZB - m]];
}

export const REFUGES: [number, number, number, number, number][] = [
  [-16, F0, 19.8, 0, -1], [-22, F0, 0, 0, -1], [-16, F0, -28, 0, 1], [-14, FB, -4, -1, 0], [-14, FB, 2, 0, -1], [-15, FB, -11, 0, 1],
  [0, FB, -5, 1, 0], [28, F0, -5, -1, 0], [15, F0, 1.3, 1, 0], [15, F0, -11.3, 1, 0], [20, F0, 12, -1, 0], [18, F0, -23, -1, 0],
  [-16, F1, -5.6, -1, 0], [-2, F1, -5, 1, 0], [-42, F1, -5.6, -1, 0], [-52, F1, 4, 0, 1], [L.RX + 4.6, F1, -5.6, -1, 0], [L.RX, F1, -5.6, 1, 0],
  [-56, F1, 18.8, -1, 0], [-64, F1, 15.6, 0, 1], [L.RX - 6.6, F1 + L.LIB.mezz, L.LIB.z, 1, 0],
  [-16, F2, -9.6, 0, 1], [-2, F2, -6, 1, 0],
];
export function refuge(p: Vec3, base: number): WalkPose {
  const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
  let best = REFUGES[0], bd = Infinity;
  for (const r of REFUGES) {
    const d = Math.hypot(r[0] - x, r[2] - z), cost = d + Math.abs(r[1] - y) * 12 + (d < 3 ? 30 : 0);
    if (cost < bd) { bd = cost; best = r; }
  }
  return { pos: world(best[0], best[1], best[2], base), heading: heading(best[3], best[4]) };
}
/** Street spot outside a door, clear of the building footprint. */
export const streetZ = (d: L.Door) => (d.out > 0 ? 36 : -38);

export function makeSpace(col: Colliders, base: number, ground: (x: number, z: number) => number): WalkSpace {
  const flow = { x: 0, y: 0, z: 0 }, fl: Floor = { y: 0, surface: 'wood' };
  const hit: WalkWall = { nx: 0, nz: 0, depth: 0 }, out: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const ux = wx(1, 0) - wx(0, 0), uz = wz(1, 0) - wz(0, 0), vx = wx(0, 1) - wx(0, 0), vz = wz(0, 1) - wz(0, 0);
  const apron = (x: number, z: number) => {
    if (!col.open) return null;
    for (const d of L.DOORS) if ((z - d.z) * d.out > 0 && Math.abs(x - d.x) < 4) return d;
    return null;
  };
  return {
    id: VENUE_ID,
    ring: outline(col.open).map(([x, z]) => [wx(x, z), wz(x, z)] as [number, number]),
    minY: base + FB - 1.5, maxY: base + 20,
    exclusive: true, noKart: true,
    exitAt: (p) => {
      const d = col.open && lz(p.x, p.z) < -14 ? L.DOORS[1] : L.DOORS[0], pos = world(d.x, 0, streetZ(d) + d.out * 4, base);
      pos.y = ground(pos.x, pos.z);
      return { pos, heading: heading(d.out, 0) };
    },
    refugeAt: (p) => refuge(p, base),
    indoor(p) {
      const z = lz(p.x, p.z), d = apron(lx(p.x, p.z), z);
      return d ? Math.max(0, 1 - ((z - d.z) * d.out) / 3) : 1;
    },
    groundAt(p, step) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z), y = p.y - base;
      fl.flow = undefined;
      const d = apron(x, z);
      if (d) {
        // The landmark paves both approaches at its sill height.
        const h = Math.max(ground(p.x, p.z), base + SILL);
        if (h > p.y + step) return null;
        fl.y = h; fl.surface = 'stone'; return fl;
      }
      const f = col.find(x, y, z, step);
      if (!f) return null;
      fl.y = base + col.found; fl.surface = f.surf;
      if (f.flow) { flow.x = ux * f.flow[0] + vx * f.flow[1]; flow.z = uz * f.flow[0] + vz * f.flow[1]; fl.flow = flow; }
      return fl;
    },
    wallAt(p, r, h) {
      if (!col.hit(lx(p.x, p.z), p.y - base, lz(p.x, p.z), r, h, hit)) return null;
      out.nx = ux * hit.nx + vx * hit.nz; out.nz = uz * hit.nx + vz * hit.nz; out.depth = hit.depth;
      return out;
    },
    ceilingAt(p) {
      const x = lx(p.x, p.z), z = lz(p.x, p.z);
      return apron(x, z) ? null : base + col.ceiling(x, p.y - base, z);
    },
  };
}
