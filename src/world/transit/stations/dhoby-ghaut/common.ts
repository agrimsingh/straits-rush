/** Finishes, fittings and helpers shared by the three parts of Dhoby Ghaut. */
import type { Atlas, Dir, UV } from '../../kit/atlas';
import { fill, pills, rrect, text, trainIcon, exitBox } from '../../kit/atlas';
import { Build, M, lit, paper, type Group } from '../../kit/build';
import { subSolid } from '../../kit/furnish';
import { P, type MeshBuf, type Surf, type V3 } from '../../kit/mesh';
import { board, dirSign, type Platform, type Row } from '../../kit/signs';
import type { Network, NetStation } from '../../network';
import type { Frame, Rect } from '../../walk';
import type { StationDef } from '../types';
import { Rng } from '../../../../core/rng';
import { B2, B3, B4, B5, ID, NSL, frameOf } from './site';

export const PI = Math.PI, FE = PI / 2, FW = -PI / 2;
export const WARM: V3 = [1, 0.93, 0.84], NEUTRAL: V3 = [1, 0.94, 0.86], COOL: V3 = [1, 0.96, 0.9];

/** Custom shader patterns (see dress.ts). */
export const DP = { nslPlat: 64, nslHall: 65, granite: 66, nelPlat: 67, cclPlat: 68, clad: 69, art: 70, mosaic: 71, dark: 72, perf: 73, belt: 74, belt2: 75, cclHall: 76, relief: 77, pave: 78, paint: 80 } as const;

export const S = {
  nslPlat: { c: 0xb9ab98, p: DP.nslPlat, r: 0.32 }, nslHall: { c: 0xa8a39b, p: DP.nslHall, r: 0.28 },
  granite: { c: 0xa8a49c, p: DP.granite, r: 0.27 }, nelPlat: { c: 0xa8a49c, p: DP.nelPlat, r: 0.3 },
  cclPlat: { c: 0xa8a49c, p: DP.cclPlat, r: 0.3 }, cclHall: { c: 0xa8a49c, p: DP.cclHall, r: 0.28 },
  darkCol: { c: 0x3a3d40, p: DP.dark, r: 0.32 }, greyCol: { c: 0x77736d, p: DP.dark, r: 0.4 },
  silver: { c: 0xc4c5c4, p: DP.clad, r: 0.45, m: 0.4 }, white: { c: 0xd4d1ca, p: DP.clad, r: 0.52, m: 0.05 },
  orange: { c: 0xc8682e, p: DP.clad, r: 0.45, m: 0.1 }, cream: { c: 0xc9c2b4, p: DP.clad, r: 0.55 },
  plaster: { c: 0xcfcdc6, p: DP.paint, r: 0.75 }, maroon: { c: 0x6a3034, p: DP.paint, r: 0.5, m: 0.25 },
  nslCeil: { c: 0xbdb8ae, p: P.ceiling, r: 0.6, m: 0.15 }, perf: { c: 0xa6a7a6, p: DP.perf, r: 0.5, m: 0.45 },
  waffle: { c: 0xb8b4ac, p: DP.paint, r: 0.65 }, void: { c: 0x2a2b2d, r: 0.8 },
  art: { c: 0xffffff, p: DP.art, r: 0.5 }, mosaic: { c: 0xffffff, p: DP.mosaic, r: 0.34 },
  lampSoft: { c: 0xfff1de, p: P.glow, e: 3 }, lampCool: { c: 0xfff4e6, p: P.glow, e: 2.8 },
} satisfies Record<string, Surf>;

/** Regions of the shared artwork texture, in pixels of a 2048 square. */
export const ART_PX = 2048;
const region = (x: number, y: number, w: number, h: number): UV => [(x + 2) / ART_PX, 1 - (y + h - 2) / ART_PX, (x + w - 2) / ART_PX, 1 - (y + 2) / ART_PX];
export const ART_RECTS = {
  mural: [0, 0, 2048, 384], floorMosaic: [0, 384, 1024, 512], glassMural: [1024, 384, 1024, 512],
  pillar0: [0, 896, 512, 512], pillar1: [512, 896, 512, 512], pillar2: [1024, 896, 512, 512], pillar3: [1536, 896, 512, 512],
  lantern0: [0, 1408, 384, 384], lantern1: [384, 1408, 384, 384], lantern2: [768, 1408, 384, 384], lantern3: [1152, 1408, 384, 384],
  mask0: [1536, 1408, 170, 256], mask1: [1706, 1408, 170, 256], mask2: [1876, 1408, 170, 256],
  glyph0: [0, 1792, 256, 256], glyph1: [256, 1792, 256, 256], glyph2: [512, 1792, 256, 256], emblem: [768, 1792, 256, 256],
  comic: [1024, 1792, 1024, 256],
} as const;
export type ArtKey = keyof typeof ART_RECTS;
export const art = (k: ArtKey): UV => { const [x, y, w, h] = ART_RECTS[k]; return region(x, y, w, h); };
export const artPart = (k: ArtKey, u0: number, u1: number): UV => { const a = art(k), w = a[2] - a[0]; return [a[0] + w * u0, a[1], a[0] + w * u1, a[3]]; };

export const inR = (r: Rect, x: number, z: number, e = 0) => x > r[0] - e && x < r[2] + e && z > r[1] - e && z < r[3] + e;
export const nr = (x0: number, z0: number, x1: number, z1: number): Rect => [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
export const hole = (r: Rect, dir: number, len = 8): Rect => (dir > 0 ? [r[0], r[3] - len, r[2], r[3]] : [r[0], r[1], r[2], r[1] + len]);
export const view = (p: V3, t: V3, fov = 64) => ({ p, t, fov });

export function newBuild(f: Frame, A: Atlas, amb: V3 = [0.34, 0.34, 0.35]) {
  const B = new Build(f, A, 1.4);
  B.bakes.gain = 5.6; B.bakes.contrast = 1; B.bakes.defaultAmb = amb;
  return B;
}
export function zone(B: Build, r: Rect, y0: number, y1: number, amb: V3, share?: number) {
  const z = B.bakes.zone(r[0], y0, r[1], r[2], y1, r[3], amb);
  B.bakes.zones[z].corners = false; if (share !== undefined) B.bakes.zones[z].share = share;
  return z;
}
export function group(B: Build, id: string, level: string, share: number, style = 'commuter'): Group {
  const g: Group = { id, level, share, spots: [], paths: [], areas: [], style }; B.groups.push(g); return g;
}
export function fine(B: Build, fn: (o: MeshBuf) => void, tess = 0) { const t = B.o.tess; B.o.tess = tess; fn(B.o); B.o.tess = t; }

type Open = Partial<Record<'n' | 's' | 'e' | 'w', [number, number, number?][]>>;
export interface HallOpts { floor?: Surf; wall?: Surf; ceil?: Surf; holes?: Rect[]; ceilHoles?: Rect[]; light?: number; spacing?: number; strips?: 'x' | 'z' | 'none'; color?: V3; lift?: number; fittings?: boolean }
/** Floor, ceiling, walls, walkable area and lighting for one room. */
export function hall(B: Build, r: Rect, y: number, h: number, open: Open = {}, o: HallOpts = {}) {
  const [x0, z0, x1, z1] = r, top = y + h;
  B.slab(o.floor ?? S.granite, x0, z0, x1, z1, y, o.holes ?? []);
  B.slab(o.ceil ?? S.perf, x0, z0, x1, z1, top + (o.lift ?? 0), o.ceilHoles ?? [], true);
  B.walk.flat(x0, z0, x1, z1, y, top, 'marble', o.holes ?? []);
  B.room(x0, z0, x1, z1, y, top + (o.lift ?? 0), open, o.wall ?? S.white);
  const mode = o.strips ?? (x1 - x0 > z1 - z0 ? 'x' : 'z');
  if (o.fittings !== false) ceilingKit(B, r, top, [...(o.ceilHoles ?? []), ...(o.holes ?? [])], mode !== 'none');
  if (mode !== 'none') strips(B, r, top, mode, o.spacing ?? 4.5, o.light ?? 1.5, o.color ?? NEUTRAL, o.ceilHoles ?? []);
}
/** Runs of linear ceiling lights. */
export function strips(B: Build, r: Rect, y: number, axis: 'x' | 'z', sp = 4.5, power = 1.5, color: V3 = NEUTRAL, holes: Rect[] = []) {
  const [x0, z0, x1, z1] = r, along = axis === 'z';
  const a0 = along ? x0 : z0, a1 = along ? x1 : z1, b0 = along ? z0 : x0, b1 = along ? z1 : x1;
  const n = Math.max(1, Math.round((a1 - a0) / sp)), f = color === WARM ? S.lampSoft : S.lampCool;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + 0.5) * (a1 - a0)) / n;
    const cuts = holes.filter((h) => a > (along ? h[0] : h[1]) - 0.4 && a < (along ? h[2] : h[3]) + 0.4).map((h) => (along ? [h[1], h[3]] : [h[0], h[2]])).sort((p, q) => p[0] - q[0]);
    let p = b0 + 0.8;
    for (const [c0, c1] of [...cuts, [b1 - 0.4, b1]]) {
      const q = Math.min(c0 - 0.4, b1 - 0.8);
      if (q - p > 1) {
        fine(B, (o) => {
          if (along) { o.box(M.darkMetal, a - 0.13, y - 0.03, p, a + 0.13, y, q, 'Y'); o.floor(f, a - 0.09, p + 0.03, a + 0.09, q - 0.03, y - 0.036, true); }
          else { o.box(M.darkMetal, p, y - 0.03, a - 0.13, q, y, a + 0.13, 'Y'); o.floor(f, p + 0.03, a - 0.09, q - 0.03, a + 0.09, y - 0.036, true); }
        });
        B.bakes.light(B.zone, along ? [a, y - 0.35, p] : [p, y - 0.35, a], along ? [a, y - 0.35, q] : [q, y - 0.35, a], power, color, 7, 0.65);
      }
      p = Math.max(p, c1 + 0.4);
    }
  }
}

/** Deep open-grid ceiling hanging `d` below `y`. */
export function waffle(B: Build, r: Rect, y: number, cell = 1.2, d = 0.4, holes: Rect[] = [], f: Surf = S.waffle) {
  const [x0, z0, x1, z1] = r, t = 0.05;
  const nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell);
  const lo: Surf = { ...f, ao: 0.95 }, hi: Surf = { ...f, ao: 0.55 };
  const rib = (ax: number, az: number, bx: number, bz: number) => {
    const o = B.o, l = Math.hypot(bx - ax, bz - az), nx2 = -(bz - az) / l, nz2 = (bx - ax) / l;
    const k = o.vert(lo, ax, y - d, az, nx2, 0, nz2, 0, 0); o.vert(lo, bx, y - d, bz, nx2, 0, nz2, l, 0);
    o.vert(hi, bx, y, bz, nx2, 0, nz2, l, d); o.vert(hi, ax, y, az, nx2, 0, nz2, 0, d);
    o.tri(k, k + 1, k + 2); o.tri(k, k + 2, k + 3);
  };
  fine(B, (o) => {
    const run = (alongX: boolean, c: number, p: number, q: number) => {
      const seg = Math.ceil((q - p) / 6);
      for (let i = 0; i < seg; i++) {
        const a = p + ((q - p) * i) / seg, b = p + ((q - p) * (i + 1)) / seg;
        if (alongX) { rib(a, c + t, b, c + t); rib(b, c - t, a, c - t); o.floor(f, a, c - t, b, c + t, y - d, true); }
        else { rib(c + t, b, c + t, a); rib(c - t, a, c - t, b); o.floor(f, c - t, a, c + t, b, y - d, true); }
      }
    };
    const split = (alongX: boolean, c: number, p0: number, p1: number) => {
      const cuts = holes.filter((h) => c > (alongX ? h[1] : h[0]) && c < (alongX ? h[3] : h[2])).map((h) => (alongX ? [h[0], h[2]] : [h[1], h[3]])).sort((a, b) => a[0] - b[0]);
      let p = p0;
      for (const [a, b] of [...cuts, [p1, p1]]) { if (a - p > 0.2) run(alongX, c, p, a); p = Math.max(p, b); }
    };
    for (let i = 1; i < nx; i++) split(false, x0 + ((x1 - x0) * i) / nx, z0, z1);
    for (let j = 1; j < nz; j++) split(true, z0 + ((z1 - z0) * j) / nz, x0, x1);
  });
}
/** Recessed square luminaires in a waffle grid. */
export function waffleLights(B: Build, r: Rect, y: number, cell: number, every = 3, power = 2.4, holes: Rect[] = []) {
  const [x0, z0, x1, z1] = r, nx = Math.round((x1 - x0) / cell), nz = Math.round((z1 - z0) / cell), cx = (x1 - x0) / nx, cz = (z1 - z0) / nz;
  for (let i = 1; i < nx; i += every) for (let j = 1; j < nz; j += every) {
    const x = x0 + (i + 0.5) * cx, z = z0 + (j + 0.5) * cz;
    if (holes.some((h) => inR(h, x, z, 0.8))) continue;
    fine(B, (o) => { o.box(M.darkMetal, x - cx / 2 + 0.08, y - 0.3, z - cz / 2 + 0.08, x + cx / 2 - 0.08, y - 0.2, z + cz / 2 - 0.08, 'Y'); o.floor(S.lampSoft, x - 0.3, z - 0.3, x + 0.3, z + 0.3, y - 0.31, true); });
    B.bakes.light(B.zone, [x, y - 0.6, z], null, power, NEUTRAL, 9, 0.6);
  }
}
/** Linear baffles along z under a dark plenum. */
export function baffles(B: Build, r: Rect, y: number, pitch = 0.3, d = 0.18, holes: Rect[] = [], f: Surf = { c: 0x9c9fa2, r: 0.4, m: 0.6 }) {
  const [x0, z0, x1, z1] = r;
  fine(B, (o) => {
    for (let x = x0 + pitch / 2; x < x1; x += pitch) {
      const cuts = holes.filter((h) => x > h[0] - 0.1 && x < h[2] + 0.1).sort((a, b) => a[1] - b[1]);
      let p = z0;
      for (const h of [...cuts, [0, z1, 0, z1] as Rect]) {
        const q = h[1];
        for (let a = p; a < q - 0.1; a += 8) {
          const b = Math.min(q, a + 8);
          o.wall(f, x + 0.02, b, x + 0.02, a, y - d, y); o.wall(f, x - 0.02, a, x - 0.02, b, y - d, y); o.floor(f, x - 0.02, a, x + 0.02, b, y - d, true);
        }
        p = Math.max(p, h[3]);
      }
    }
  });
}

/** Square column with chamfered corners, plinth and reveal bands. */
export function pier(B: Build, x: number, y: number, z: number, w: number, d: number, h: number, f: Surf = S.darkCol, solid = true) {
  const c = 0.06, hw = w / 2, hd = d / 2;
  const pts = (g = 0): [number, number][] => [[x + hw + g, z - hd + c], [x + hw + g, z + hd - c], [x + hw - c, z + hd + g], [x - hw + c, z + hd + g], [x - hw - g, z + hd - c], [x - hw - g, z - hd + c], [x - hw + c, z - hd - g], [x + hw - c, z - hd - g]];
  const P8 = pts();
  for (let i = 0; i < 8; i++) {
    const a = P8[i], b = P8[(i + 1) % 8];
    B.o.wall(f, b[0], b[1], a[0], a[1], y + 0.12, y + h);
  }
  B.o.prism(M.skirt, pts(-0.02), y, y + 0.12, false);
  if (solid) B.walk.solid(x - hw, y, z - hd, x + hw, y + Math.min(h, 3), z + hd);
  B.bakes.block(x - hw, y, z - hd, x + hw, y + h, z + hd);
}
/** Round clad column. */
export function drum(B: Build, x: number, y: number, z: number, r: number, h: number, f: Surf = S.white, uv?: UV, seg = 24) {
  const o = B.o, base = o.count, nv = Math.max(1, Math.ceil(h / 1.5));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * PI * 2, c = Math.cos(a), s = Math.sin(a), v = j / nv;
    o.vert(f, x + c * r, y + 0.15 + v * (h - 0.15), z + s * r, c, 0, s, uv ? uv[2] + ((uv[0] - uv[2]) * i) / seg : (i / seg) * r * 6.28, uv ? uv[1] + (uv[3] - uv[1]) * v : y + v * h);
    if (i && j) { const k = base + j * (seg + 1) + i; o.tri(k - seg - 2, k - 1, k); o.tri(k - seg - 2, k, k - seg - 1); }
  }
  o.cyl(M.skirt, x, y, z, r - 0.03, 0.15, seg);
  B.walk.solid(x - r * 0.85, y, z - r * 0.85, x + r * 0.85, y + Math.min(h, 3), z + r * 0.85);
  B.bakes.block(x - r * 0.8, y, z - r * 0.8, x + r * 0.8, y + h, z + r * 0.8);
}

/** Enclosure of a stairwell between a lower ceiling and the floor above. */
export function well(B: Build, h: Rect, y0: number, y1: number, dir: number, f: Surf = M.soffit) {
  B.vquad(f, h[0], h[1], y0, y1, h[3], y0, y1, 1); B.vquad(f, h[2], h[1], y0, y1, h[3], y0, y1, -1);
  const zb = dir > 0 ? h[1] : h[3], zt = dir > 0 ? h[3] : h[1], cx = (h[0] + h[2]) / 2;
  B.o.panel(f, cx, (y0 + y1) / 2, zb, h[2] - h[0], y1 - y0, dir > 0 ? 0 : PI);
  B.o.panel(f, cx, y1 - 0.5, zt, h[2] - h[0], 1.0, dir > 0 ? PI : 0);
  B.bakes.light(B.zone, [cx, y1 - 0.3, (h[1] + h[3]) / 2], null, 3, NEUTRAL, 8, 0.4);
}
/** A flight between two stacked rooms with its guarded opening. Returns the opening. */
export function flight(B: Build, cx: number, zLo: number, yLo: number, yHi: number, dir: 1 | -1, lanes: ('u' | 'd' | 's')[], ceilLo: number, g?: Group, len = 8) {
  const r = B.bank(cx, zLo, yLo, yHi, dir, lanes, g), h = hole(r, dir, Math.min(len, r[3] - r[1]));
  B.guard(h, yHi, dir, 0.3);
  well(B, h, ceilLo, yHi - 0.3, dir);
  // close the gap under the head of the flight
  const zt = dir > 0 ? h[3] : h[1];
  B.o.panel(M.soffit, cx, yHi - 0.15, zt, h[2] - h[0], 0.3, dir > 0 ? PI : 0);
  return { r, h, dir, top: zt, lo: zLo, cx };
}
/** Clad the wedge beneath a flight. */
export function underclad(B: Build, r: Rect, y: number, dir: number, hMax: number, f: Surf = S.white) {
  const run = r[3] - r[1], Z = (s: number) => (dir > 0 ? r[1] + s : r[3] - s);
  const s0 = 2.4, s1 = Math.min(run, (hMax + 1.1) / 0.6), Y = (s: number) => y + Math.min(hMax, s * 0.6 - 1.1);
  for (const [x, sg] of [[r[0] - 0.01, -1], [r[2] + 0.01, 1]]) {
    B.vquad(f, x, Z(s0), y, Y(s0), Z(s1), y, Y(s1), sg);
    if (run > s1) B.vquad(f, x, Z(s1), y, y + hMax, Z(run), y, y + hMax, sg);
  }
  const hh = Y(run) - y;
  B.o.panel(f, (r[0] + r[2]) / 2, y + hh / 2, Z(run), r[2] - r[0], hh, dir > 0 ? 0 : PI);
  B.bakes.block(r[0], y, Math.min(Z(s0 + 2), Z(run)), r[2], y + hh, Math.max(Z(s0 + 2), Z(run)));
}

// ---------- wayfinding ----------
export type Dest = Omit<Row, 'd'> & { at: [number, number]; d?: Dir };
const DIRS: Dir[] = ['u', 'ul', 'l', 'l', 'l', 'r', 'r', 'r', 'ur'];
/** Arrow for a reader facing a sign whose front points along `rot`. */
export function arrowTo(x: number, z: number, rot: number, at: [number, number]): Dir {
  // reader looks along -(sin rot, cos rot); reader's right is (cos rot, -sin rot)
  const dx = at[0] - x, dz = at[1] - z, fwd = -(dx * Math.sin(rot) + dz * Math.cos(rot)), right = dx * Math.cos(rot) - dz * Math.sin(rot);
  const a = Math.atan2(-right, fwd); // positive left
  const k = Math.round(a / (PI / 4));
  if (k === 0) return 'u';
  if (Math.abs(k) === 4) return right > 0 ? 'r' : 'l';
  return DIRS[(k + 8) % 8];
}
const rows = (x: number, z: number, rot: number, list: Dest[]): Row[] => list.map(({ at, d, ...r }) => ({ d: d ?? arrowTo(x, z, rot, at), ...r }));
/** Hanging sign whose arrows follow from where each destination lies. */
export function way(B: Build, x: number, y: number, z: number, rot: number, ceil: number, front: Dest[], back?: Dest[], w = 2.3) {
  B.sign(rows(x, z, rot, front), x, y, z, rot, ceil, back ? rows(x, z, rot + PI, back) : undefined, w);
}
export function wayWall(B: Build, x: number, y: number, z: number, rot: number, list: Dest[], w = 2.6) {
  const r = rows(x, z, rot, list);
  B.onWall(dirSign(B.atlas, r), x, y, z, w, (w * (r.length * 34 + 12)) / 384, rot, lit());
}

export const to = {
  nsl: (at: [number, number], d?: Dir): Dest => ({ at, d, codes: ['NS24'], t: 'North South Line' }),
  nel: (at: [number, number], d?: Dir): Dest => ({ at, d, codes: ['NE6'], t: 'North East Line' }),
  ccl: (at: [number, number], d?: Dir): Dest => ({ at, d, codes: ['CC1'], t: 'Circle Line' }),
  je: (at: [number, number], d?: Dir): Dest => ({ at, d, to: true, codes: ['NS1'], t: 'Jurong East' }),
  msp: (at: [number, number], d?: Dir): Dest => ({ at, d, to: true, codes: ['NS28'], t: 'Marina South Pier' }),
  hf: (at: [number, number], d?: Dir): Dest => ({ at, d, to: true, codes: ['NE1'], t: 'HarbourFront' }),
  pc: (at: [number, number], d?: Dir): Dest => ({ at, d, to: true, codes: ['NE18'], t: 'Punggol Coast' }),
  prom: (at: [number, number], d?: Dir): Dest => ({ at, d, codes: ['CC4'], t: 'via Promenade' }),
  out: (at: [number, number], ex: string, d?: Dir): Dest => ({ at, d, ex, t: 'Way out' }),
  place: (at: [number, number], t: string, ex?: string, d?: Dir): Dest => ({ at, d, ex, t }),
  trains: (at: [number, number], d?: Dir): Dest => ({ at, d, codes: ['NS24', 'NE6', 'CC1'], t: 'Trains' }),
};

/** Platform face with the arrow derived from side and direction. */
export function face(B: Build, net: Network, route: string, letter: string, side: number, dirZ: number, x: number, y: number, level: string, door: (i: number) => number, o: { dest?: string; next?: string } = {}) {
  const r = net.route(route)!, k = r.stopIndex(ID), L = net.line(r.line)!, i = B.faces.length;
  const plat: Platform = { letter, code: r.stops[k].code, dest: o.dest ?? r.mainHead, next: o.next ?? r.stops[k + 1]?.station ?? r.stops[k - 1].station, toward: side * dirZ > 0 ? 'r' : 'l', st: net.stations.get(ID)!, color: L.color, lineName: L.name };
  return B.psd({ plat, route, side, x: side * x, y, level, dirZ }, L.cars, () => door(i));
}
export function queue(B: Build, g: Group, rng: Rng, keep = 0.6) {
  for (const F of B.faces) for (const d of F.doors) for (const k of [-1, 1]) {
    if (!rng.chance(keep)) continue;
    g.spots.push({ p: [F.psdX - F.side * rng.range(1.5, 2.7), F.y, d + k * rng.range(1.0, 1.4)], h: F.side > 0 ? FW : FE, pose: rng.chance(0.35) ? 'phone' : 'wait' });
  }
}

// ---------- fittings ----------
export function label(A: Atlas, s: string, bg = '#141b2a', fg = '#fff', w = 512, h = 72): UV {
  return A.add(`dgl${s}${bg}${fg}${w}`, w, h, (g) => { fill(g, bg, 0, 0, w, h); text(g, s, w / 2, h / 2 + 2, h * 0.56, fg, { a: 'center', max: w - 24 }); });
}
export function plaque(B: Build, title: string, by: string, x: number, y: number, z: number, rot: number) {
  const uv = B.atlas.add('pl' + title, 192, 128, (g, w, h) => {
    fill(g, '#e9e5dc', 0, 0, w, h); text(g, title, 12, 24, 20, '#222', { max: w - 24 }); text(g, by, 12, 48, 13, '#555', { w: 500, max: w - 24 });
    for (let i = 0; i < 7; i++) fill(g, '#999', 12, 68 + i * 7, w - 24 - (i % 3) * 18, 2.5);
  });
  B.onWall(uv, x, y + 1.5, z, 0.6, 0.4, rot, paper);
}
export function entrySign(A: Atlas, st: NetStation, exit: string): UV {
  return A.add(`dge${exit}`, 768, 80, (g, w, h) => {
    fill(g, '#141b2a', 0, 0, w, h);
    g.save(); g.translate(44, h / 2); g.rotate(PI / 5); rrect(g, null, -22, -12, 44, 24, 10, '#f2b21b', 7); g.restore();
    trainIcon(g, 96, h / 2, 36);
    pills(g, st.codes, 128, h / 2, 34);
    text(g, st.name, 340, h / 2 + 2, 42, '#fff', { max: w - h - 356 });
    exitBox(g, exit, w - h, h / 2, h);
  });
}

/** Louvred vent panel on a wall. */
export function louvres(B: Build, x: number, y: number, z: number, rot: number, w: number, h: number, f: Surf = S.white) {
  B.sub(x, y, z, rot, (o) => {
    o.wall(S.void, -w / 2, 0.01, w / 2, 0.01, 0, h);
    for (let v = 0.1; v < h - 0.05; v += 0.16) o.quad(f, [-w / 2, v, 0.09], [w / 2, v, 0.09], [w / 2, v + 0.1, 0.02], [-w / 2, v + 0.1, 0.02]);
    for (const s of [-1, 1]) o.box(f, s * w / 2 - 0.04, 0, 0, s * w / 2 + 0.04, h, 0.11, 'z');
    o.box(f, -w / 2, h - 0.06, 0, w / 2, h, 0.11, 'z'); o.box(f, -w / 2, 0, 0, w / 2, 0.06, 0.11, 'z');
  });
}
/** Wide backlit advertisement. */
export function bigAd(B: Build, x: number, y: number, z: number, rot: number, w: number, h: number, i: number) {
  const uv = B.atlas.add('dgad' + (i % 4), 512, 256, (g, W, H) => {
    const pal = [['#e8641e', '#f6b26b', 'Weekends', 'start here'], ['#17457e', '#7fb3e0', 'Fresh air', 'every morning'], ['#2d2a32', '#c94f6d', 'Live music', 'at the Esplanade'], ['#1f6b5a', '#bfe3c0', 'Orchard Road', 'in bloom']][i % 4];
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, pal[0]); gr.addColorStop(1, pal[1]); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const r = new Rng(300 + (i % 4));
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(255,255,255,${r.range(0.05, 0.22)})`; g.beginPath(); g.arc(r.range(250, 520), r.range(0, 256), r.range(10, 70), 0, 7); g.fill(); }
    g.fillStyle = 'rgba(20,20,30,.55)'; for (let k = 0; k < 12; k++) { const bh = r.range(30, 120); g.fillRect(270 + k * 20, H - bh, 16, bh); }
    text(g, pal[2], 28, 100, 52, '#fff', { max: 260 }); text(g, pal[3], 30, 150, 26, '#fff', { w: 500, max: 250 });
  });
  B.onWall(uv, x, y + h / 2, z, w, h, rot, lit(0.5), 0.08);
}

export interface Shop { name: string; bg: string; fg: string; kind: 'store' | 'cafe' | 'clinic' | 'goods' }
/**
 * Shop with a modelled interior set `depth` behind the wall line at (x, z). The caller leaves the opening.
 */
export function shop(B: Build, s: Shop, x: number, y: number, z: number, rot: number, w: number, h: number, depth = 4, g?: Group) {
  const c = Math.cos(rot), sn = Math.sin(rot), W = (a: number, b: number): [number, number] => [x + a * c + b * sn, z - a * sn + b * c];
  const hw = w / 2, fh = Math.min(2.7, h - 0.6), r = new Rng(s.name + x + z);
  const inner: Surf = { c: s.kind === 'cafe' ? 0x8a6a4c : 0xd8d4cc, r: 0.6 };
  const [ax, az] = W(-hw, 0), [bx, bz] = W(hw, -depth);
  const R = nr(ax, az, bx, bz);
  B.room(R[0], R[1], R[2], R[3], y, y + fh, Math.abs(sn) > 0.5 ? (sn > 0 ? { e: [[R[1], R[3]]] } : { w: [[R[1], R[3]]] }) : c > 0 ? { s: [[R[0], R[2]]] } : { n: [[R[0], R[2]]] }, inner);
  B.o.floor({ c: 0xb5ada0, p: P.tile, r: 0.3 }, R[0], R[1], R[2], R[3], y);
  B.o.floor({ c: 0xd0ccc4, r: 0.7 }, R[0], R[1], R[2], R[3], y + fh, true);
  B.walk.solid(R[0], y, R[1], R[2], y + 3, R[3]);
  const goods = s.kind === 'cafe' ? [0xc89a5a, 0x8a5a30, 0xe0c090, 0x6a3a20] : s.kind === 'clinic' ? [0xe8eef0, 0x9cc4d0, 0xd0e0d8] : [0xc8402c, 0xe0a020, 0x2c6cb0, 0x3c8a50, 0xe8e4dc, 0x8a3c8a, 0xe07a30];
  B.sub(x, y, z, rot, (o) => {
    // fascia and piers
    o.box(M.darkMetal, -hw, fh, -0.1, hw, h, 0.12, 'Y');
    const sw = Math.min(w - 0.6, 4.2);
    o.panel(lit(0.9), 0, (fh + h) / 2, 0.125, sw, Math.min(h - fh - 0.1, sw / 7), 0, label(B.atlas, s.name, s.bg, s.fg));
    for (const k of [-1, 1]) o.box(M.steel, k * hw - 0.1, 0, -0.1, k * hw + 0.1, h, 0.14, 'yY');
    for (let k = -1; k <= 1; k += 2) o.floor(S.lampSoft, -hw + 0.6, -depth / 2 + k - 0.08, hw - 0.6, -depth / 2 + k + 0.08, fh - 0.01, true);
    // back shelving
    const shelf: Surf = { c: 0x8c8c88, r: 0.5 };
    o.box(shelf, -hw + 0.3, 0, -depth, hw - 0.3, 0.4, -depth + 0.5, 'yz');
    for (let l = 0; l < 4; l++) {
      const v = 0.4 + l * 0.45;
      if (l) o.box(shelf, -hw + 0.3, v - 0.03, -depth, hw - 0.3, v, -depth + 0.45, 'z');
      for (let a = -hw + 0.4; a < hw - 0.6;) { const gw = r.range(0.18, 0.4), gh = r.range(0.18, 0.36); o.box({ c: r.pick(goods), r: 0.5 }, a, v, -depth + 0.1, a + gw, v + gh, -depth + 0.4, 'yz'); a += gw + 0.03; }
    }
    // counter
    const wood: Surf = { c: s.kind === 'cafe' ? 0x5a3a24 : 0x9a9890, r: 0.4 };
    o.box(wood, -hw + 0.5, 0, -1.9, -hw + 2.6, 1.0, -1.3, 'y'); o.box({ c: 0xe6e2da, r: 0.2 }, -hw + 0.45, 1.0, -1.95, -hw + 2.65, 1.05, -1.25);
    o.box(M.black, -hw + 1.2, 1.05, -1.7, -hw + 1.6, 1.35, -1.6);
    if (s.kind === 'cafe') {
      o.box(M.steel, -hw + 1.8, 1.05, -1.85, -hw + 2.4, 1.5, -1.45);
      for (let a = 0.6; a < hw - 0.5; a += 1.3) { o.cyl(M.darkMetal, a, 0, -1.2, 0.04, 0.75, 6); o.cyl(wood, a, 0.75, -1.2, 0.35, 0.04, 12, true); for (const k of [-0.5, 0.5]) o.cyl(M.darkMetal, a + k, 0, -1.2, 0.16, 0.45, 8, true); }
    } else if (s.kind !== 'clinic') {
      for (let a = 0.4; a < hw - 1; a += 1.8) {
        o.box(shelf, a, 0, -2.8, a + 0.6, 1.3, -1.2, 'y');
        for (let l = 0; l < 3; l++) for (let b = -2.7; b < -1.4; b += 0.3) o.box({ c: r.pick(goods), r: 0.5 }, a - 0.06, 0.2 + l * 0.38, b, a + 0.66, 0.45 + l * 0.38, b + 0.24, 'y');
      }
    } else for (let a = 0.2; a < hw - 0.6; a += 0.6) o.box({ c: 0x4a7a8a, r: 0.5 }, a, 0, -2.6, a + 0.5, 0.45, -2.1, 'y');
    for (const k of [-1, 1]) o.box(M.steel, k * 1.2 - 0.03, 0, -0.03, k * 1.2 + 0.03, fh, 0.03, 'yY');
  });
  B.g.at(x, y, z, rot, () => { B.g.wall(M.glass, -hw, 0, -1.2, 0, 0, fh); B.g.wall(M.glass, 1.2, 0, hw, 0, 0, fh); });
  const [l0x, l0z] = W(-hw + 1, -depth / 2), [l1x, l1z] = W(hw - 1, -depth / 2);
  B.bakes.light(B.zone, [l0x, y + fh - 0.3, l0z], [l1x, y + fh - 0.3, l1z], 3, WARM, 7, 0.2);
  if (g) { const [px, pz] = W(-hw + 1.5, -2.3), [qx, qz] = W(0.3, 0.7); g.spots.push({ p: [px, y, pz], h: rot + PI, pose: 'work' }, { p: [qx, y, qz], h: rot, pose: 'browse' }); }
}
/** Opening for a shop on a room side. */
export const shopGap = (c: number, w: number): [number, number] => [c - w / 2, c + w / 2];

/** Glazed end of a passage that carries on out of reach. */
export function closedLink(B: Build, x: number, y: number, z: number, rot: number, w: number, h: number, rowsIn: Row[]) {
  const c = Math.cos(rot), sn = Math.sin(rot), W = (a: number, b: number): [number, number] => [x + a * c + b * sn, z - a * sn + b * c];
  const hw = w / 2, D = 9, fh = Math.min(2.8, h - 0.5);
  const [ax, az] = W(-hw, 0), [bx, bz] = W(hw, -D), R = nr(ax, az, bx, bz);
  B.room(R[0], R[1], R[2], R[3], y, y + fh, Math.abs(sn) > 0.5 ? (sn > 0 ? { e: [[R[1], R[3]]] } : { w: [[R[1], R[3]]] }) : c > 0 ? { s: [[R[0], R[2]]] } : { n: [[R[0], R[2]]] }, S.cream);
  B.o.floor(S.granite, R[0], R[1], R[2], R[3], y); B.o.floor(S.nslCeil, R[0], R[1], R[2], R[3], y + fh, true);
  B.walk.solid(R[0], y, R[1], R[2], y + 3, R[3]);
  B.sub(x, y, z, rot, (o) => {
    o.box(M.darkMetal, -hw, fh, -0.1, hw, h, 0.1, 'Y');
    const sw = Math.min(w - 0.4, 3.4), sh = Math.min(h - fh - 0.08, (sw * (rowsIn.length * 34 + 12)) / 384);
    o.panel(lit(), 0, (fh + h) / 2, 0.105, (sh * 384) / (rowsIn.length * 34 + 12), sh, 0, dirSign(B.atlas, rowsIn));
    const n = Math.max(2, Math.round(w / 1.5));
    for (let i = 0; i <= n; i++) o.box(M.steel, -hw + (w * i) / n - 0.04, 0, -0.05, -hw + (w * i) / n + 0.04, fh, 0.05, 'yY');
    o.box(M.steel, -hw, 1.0, -0.03, hw, 1.06, 0.03);
    o.panel(lit(0.8), 0, fh / 2, -D + 0.03, w, fh, 0, board(B.atlas, 'mall'));
    for (let b = -1.5; b > -D; b -= 2.5) o.floor(S.lampSoft, -hw * 0.6, b - 0.08, hw * 0.6, b + 0.08, fh - 0.01, true);
  });
  B.g.at(x, y, z, rot, () => B.g.wall(M.glass, -hw, 0, hw, 0, 0, fh));
  const [l0x, l0z] = W(0, -1), [l1x, l1z] = W(0, -D + 1);
  B.bakes.light(B.zone, [l0x, y + fh - 0.3, l0z], [l1x, y + fh - 0.3, l1z], 2.5, WARM, 7, 0.3);
}

/** Squared service centre with a pale counter, straddling a gate line along x. */
export function booth(B: Build, x0: number, z0: number, x1: number, z1: number, y: number, ceil: number, body: Surf = { c: 0xd8d8d4, r: 0.3 }) {
  const o = B.o, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  o.box(M.steel, x0, y, z0, x1, y + 0.3, z1, 'yY'); o.box(body, x0, y + 0.3, z0, x1, y + 1.05, z1, 'y');
  o.box(body, x0, y + 2.5, z0, x1, ceil, z1, 'Y');
  B.g.wall(M.glass, x0 + 0.05, z0 + 0.05, x1 - 0.05, z0 + 0.05, y + 1.05, y + 2.5); B.g.wall(M.glass, x0 + 0.05, z1 - 0.05, x1 - 0.05, z1 - 0.05, y + 1.05, y + 2.5);
  B.g.wall(M.glass, x0 + 0.05, z0, x0 + 0.05, z1, y + 1.05, y + 2.5); B.g.wall(M.glass, x1 - 0.05, z0, x1 - 0.05, z1, y + 1.05, y + 2.5);
  fine(B, () => {
    for (const x of [x0 + 0.05, cx, x1 - 0.05]) for (const z of [z0 + 0.05, z1 - 0.05]) o.cbox(M.steel, x, y + 1.05, z, 0.08, 1.45, 0.08, 'yY');
    for (const x of [x0 + 0.05, x1 - 0.05]) o.cbox(M.steel, x, y + 1.05, cz, 0.08, 1.45, 0.08, 'yY');
    o.box({ c: 0x8a8c8e, r: 0.5 }, cx - 0.5, y + 1.05, cz - 1.2, cx + 0.5, y + 2.0, cz + 1.2, 'y');
    for (const k of [-1, 1]) for (const e of [-0.9, 0.9]) o.cbox(M.black, cx + e, y + 1.05, k > 0 ? z1 - 0.5 : z0 + 0.5, 0.55, 0.4, 0.05);
    o.floor(S.lampCool, x0 + 0.5, cz - 1.8, x1 - 0.5, cz - 1.65, y + 2.49, true); o.floor(S.lampCool, x0 + 0.5, cz + 1.65, x1 - 0.5, cz + 1.8, y + 2.49, true);
    const sw = Math.min(3.2, x1 - x0 - 0.4), sy = Math.min(ceil - 0.25, y + 2.85);
    o.panel(lit(), cx, sy, z1 + 0.01, sw, sw / 8, 0, board(B.atlas, 'psc')); o.panel(lit(), cx, sy, z0 - 0.01, sw, sw / 8, PI, board(B.atlas, 'psc'));
  });
  B.bakes.light(B.zone, [cx, y + 2.2, z0 + 0.6], [cx, y + 2.2, z1 - 0.6], 1.8, NEUTRAL, 4, 0.2);
  B.walk.solid(x0, y, z0, x1, y + 3, z1); B.bakes.block(x0, y, z0, x1, y + 1, z1);
}

/** Glazed lift shaft. */
export function glassLift(B: Build, cx: number, cz: number, levels: { y: number; name: string; id: string }[], top: number, faceDir: 1 | -1) {
  const w = 1.5, y0 = levels[0].y, o = B.o;
  fine(B, () => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) o.cbox(M.steel, cx + a * w, y0, cz + b * w, 0.16, top - y0, 0.16, 'yY');
    for (let y = y0 + 3; y < top; y += 3) o.box(M.steel, cx - w, y, cz - w, cx + w, y + 0.12, cz + w);
    o.box({ c: 0x8e9296, p: P.brushed, r: 0.35, m: 0.7 }, cx - 1.1, y0, cz - 1.1, cx + 1.1, y0 + 2.5, cz + 1.1, 'y');
    o.cyl(M.darkMetal, cx, y0 + 2.5, cz, 0.03, top - y0 - 2.5, 4);
    o.box(S.lampCool, cx - 0.6, y0 + 2.5, cz - 0.6, cx + 0.6, y0 + 2.53, cz + 0.6, 'y');
  });
  B.g.wall(M.glassTint, cx - w, cz - w, cx - w, cz + w, y0, top); B.g.wall(M.glassTint, cx + w, cz - w, cx + w, cz + w, y0, top);
  B.g.wall(M.glassTint, cx - w, cz - faceDir * w, cx + w, cz - faceDir * w, y0, top);
  const zf = cz + faceDir * w;
  o.panel({ c: 0x9a9ea2, p: P.brushed, r: 0.4, m: 0.6 }, cx, (y0 + top) / 2, zf, w * 2, top - y0, faceDir > 0 ? 0 : PI);
  B.walk.solid(cx - w, y0, cz - w, cx + w, top, cz + w);
  levels.forEach((L, i) => {
    B.sub(cx, L.y, zf + faceDir * 0.01, faceDir > 0 ? 0 : PI, () => {
      o.box(M.darkMetal, -0.8, 0, 0, 0.8, 2.35, 0.03, 'yz');
      for (const s of [-1, 1]) o.box({ c: 0xb8bcc0, p: P.brushed, r: 0.35, m: 0.8 }, s * 0.01, 0, 0.03, s * 0.62, 2.2, 0.05, 'yz');
      o.box(M.black, 0.95, 1.0, 0, 1.15, 1.4, 0.04); o.box(M.greenLamp, 1.02, 1.15, 0.04, 1.08, 1.22, 0.05);
      o.panel(lit(), 0, 2.65, 0.02, 1.8, 0.22, 0, dirSign(B.atlas, [{ i: 'lift', t: `Lift · ${L.name}` }]));
    });
    const N = levels[(i + 1) % levels.length];
    B.movers.push({ kind: 'lift', id: L.id, label: `Take lift to ${N.name}`, at: [cx, L.y, zf + faceDir * 0.8], to: { p: [cx, N.y, zf + faceDir * 1.4], h: faceDir > 0 ? PI : 0 } });
  });
}

/** Moving walkway along an axis. */
export function travellator(B: Build, axis: 'x' | 'z', c: number, a: number, b: number, y: number, dir: 1 | -1, g?: Group) {
  const rot = axis === 'z' ? 0 : FE, L = b - a;
  // sub-frame: local z runs along the walkway from 0 to L
  const ox = axis === 'z' ? c : a, oz = axis === 'z' ? a : c;
  const belt: Surf = { c: 0x55585c, p: dir > 0 ? DP.belt : DP.belt2, r: 0.4, m: 0.7 };
  B.sub(ox, y, oz, rot, (o) => {
    o.quad(belt, [-0.55, 0.03, L], [0.55, 0.03, L], [0.55, 0.03, 0], [-0.55, 0.03, 0], [0, L, 1.1, 0], 6);
    for (const e of [0, L]) o.box(M.tread, -0.6, 0, e - 0.8, 0.6, 0.035, e + 0.8, 'y');
    for (const s of [-1, 1]) {
      o.box(M.steel, s * 0.55, 0, -0.6, s * 0.85, 0.12, L + 0.6, 'y');
      o.pipe(M.rubber, [[s * 0.7, 0.5, -0.3], [s * 0.7, 0.8, -0.45], [s * 0.7, 1.0, -0.2], [s * 0.7, 1.0, L + 0.2], [s * 0.7, 0.8, L + 0.45], [s * 0.7, 0.5, L + 0.3]], 0.045, 5);
      o.box({ c: 0xd8b020, r: 0.5 }, s * 0.55 - 0.015, 0.03, 0, s * 0.55 + 0.015, 0.036, L, 'y');
    }
  });
  B.g.at(ox, y, oz, rot, () => { for (const s of [-1, 1]) B.g.wall(M.glass, s * 0.7, -0.2, s * 0.7, L + 0.2, 0.12, 0.97); });
  for (const s of [-1, 1]) subSolid(B, ox, y, oz, rot, s * 0.58, -0.4, s * 0.85, L + 0.4, 1.2);
  const r: Rect = axis === 'z' ? [c - 0.6, a - 0.8, c + 0.6, b + 0.8] : [a - 0.8, c - 0.6, b + 0.8, c + 0.6];
  B.walk.ramp({ r, axis, p0: a, y0: y, p1: b, y1: y, dir, speed: 1.0, kind: 'escalator', flat: 0.8 });
  if (g) { const pts: V3[] = axis === 'z' ? [[c, y, a], [c, y, b]] : [[a, y, c], [b, y, c]]; g.paths.push({ pts: dir > 0 ? pts : pts.reverse(), width: 0.3, kind: 'escalator', speed: 1.0 }); }
}

/** Flat artwork inlay on the floor. */
export function inlay(B: Build, k: ArtKey, x: number, y: number, z: number, w: number, d: number, f: Surf = S.mosaic) {
  const e = y + 0.006;
  B.o.quad(f, [x - w / 2, e, z + d / 2], [x + w / 2, e, z + d / 2], [x + w / 2, e, z - d / 2], [x - w / 2, e, z - d / 2], art(k), 1.5);
}
export function mural(B: Build, uv: UV, x: number, y: number, z: number, w: number, h: number, rot: number, f: Surf = S.mosaic) {
  const cx = Math.cos(rot) * w / 2, cz = -Math.sin(rot) * w / 2, nx = Math.sin(rot) * 0.02, nz = Math.cos(rot) * 0.02;
  B.o.quad(f, [x - cx + nx, y, z - cz + nz], [x + cx + nx, y, z + cz + nz], [x + cx + nx, y + h, z + cz + nz], [x - cx + nx, y + h, z - cz + nz], uv, 1.5);
}

/** Passage between two edges a0-a1 and b0-b1 that need not be parallel. */
export function connector(B: Build, a0: [number, number], a1: [number, number], b0: [number, number], b1: [number, number], y: number, h: number, floor: Surf, wallF: Surf, ceil: Surf) {
  const P3 = (p: [number, number], v: number): V3 => [p[0], v, p[1]];
  const up = (a1[1] - a0[1]) * (b0[0] - a0[0]) - (a1[0] - a0[0]) * (b0[1] - a0[1]) > 0;
  const q = up ? [a0, a1, b1, b0] : [a1, a0, b0, b1];
  B.o.quad(floor, P3(q[0], y), P3(q[1], y), P3(q[2], y), P3(q[3], y));
  B.o.quad(ceil, P3(q[3], y + h), P3(q[2], y + h), P3(q[1], y + h), P3(q[0], y + h));
  const mx = (a0[0] + a1[0] + b0[0] + b1[0]) / 4, mz = (a0[1] + a1[1] + b0[1] + b1[1]) / 4;
  for (const [p, r] of [[a0, b0], [a1, b1]]) {
    const dx = r[0] - p[0], dz = r[1] - p[1], l = Math.hypot(dx, dz);
    const inward = -dz * (mx - p[0]) + dx * (mz - p[1]) > 0;
    if (inward) B.o.wall(wallF, p[0], p[1], r[0], r[1], y, y + h); else B.o.wall(wallF, r[0], r[1], p[0], p[1], y, y + h);
    const nx = (-dz / l) * (inward ? -1 : 1), nz = (dx / l) * (inward ? -1 : 1), n = Math.ceil(l / 0.4);
    for (let i = 0; i <= n; i++) { const x = p[0] + (dx * i) / n + nx * 0.3, z = p[1] + (dz * i) / n + nz * 0.3; B.walk.solid(x - 0.25, y, z - 0.25, x + 0.25, y + 2.5, z + 0.25); }
  }
  // walkable strips inside the quad, assuming the edges run mostly along x
  const edgeX = (p: [number, number], r: [number, number], z: number) => p[0] + ((r[0] - p[0]) * Math.max(0, Math.min(1, (z - p[1]) / (r[1] - p[1]))));
  const za = a0[1], zb = Math.abs(b0[1] - za) > Math.abs(b1[1] - za) ? b0[1] : b1[1], n = Math.ceil(Math.abs(zb - za) / 0.5);
  for (let i = 0; i < n; i++) {
    const z0 = za + ((zb - za) * i) / n, z1 = za + ((zb - za) * (i + 1)) / n, zm = (z0 + z1) / 2;
    B.walk.flat(edgeX(a0, b0, zm) - 0.2, z0, edgeX(a1, b1, zm) + 0.2, z1, y, y + h);
  }
  B.downlight(mx, y + h, mz, 2.6, 9);
}

/** Cameras, speakers, vents and hatches scattered over a ceiling. */
export function ceilingKit(B: Build, r: Rect, y: number, holes: Rect[] = [], flat = true, sp = 7) {
  const rng = new Rng(`ck${r.join()}${y}`), [x0, z0, x1, z1] = r;
  const nx = Math.max(1, Math.round((x1 - x0) / sp)), nz = Math.max(1, Math.round((z1 - z0) / sp));
  const pale: Surf = { c: 0xd8d8d2, r: 0.5 };
  fine(B, (o) => {
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = x0 + ((i + rng.range(0.3, 0.7)) * (x1 - x0)) / nx, z = z0 + ((j + rng.range(0.3, 0.7)) * (z1 - z0)) / nz;
      if (holes.some((h) => inR(h, x, z, 1))) continue;
      const k = rng.int(0, 5);
      if (k === 0) { // CCTV dome
        o.cyl(pale, x, y - 0.12, z, 0.03, 0.12, 6); o.cyl(pale, x, y - 0.2, z, 0.11, 0.08, 10, true); o.tube({ c: 0x15161a, r: 0.2 }, [x, y - 0.2, z], [x, y - 0.3, z], 0.09, 10, true, 0.04);
      } else if (k === 1) { // speaker
        o.cyl(pale, x, y - 0.03, z, 0.14, 0.03, 12, true); o.disc({ c: 0x8a8a88, r: 0.8 }, x, y - 0.033, z, 0.1, 12, true);
      } else if (k === 2 && flat) B.diffuser(x, y, z);
      else if (k === 3 && flat) { // access hatch
        o.box(M.skirt, x - 0.31, y - 0.006, z - 0.31, x + 0.31, y, z + 0.31, 'Y'); o.box({ c: 0xb4b2ac, r: 0.6 }, x - 0.3, y - 0.012, z - 0.3, x + 0.3, y, z + 0.3, 'Y'); o.box(M.darkMetal, x + 0.2, y - 0.02, z - 0.04, x + 0.24, y, z + 0.04, 'Y');
      } else if (k === 4) { // smoke detector and sprinkler
        o.cyl(pale, x, y - 0.05, z, 0.06, 0.05, 8, true); o.cyl(M.steel, x + 0.7, y - 0.06, z, 0.02, 0.06, 5, true);
      } else { o.cyl(pale, x, y - 0.5, z, 0.015, 0.5, 4); o.cyl(pale, x, y - 0.75, z, 0.1, 0.25, 10, true); }
    }
  });
}
/** Extinguisher cabinet with its sign, or a service panel, on a wall. */
export function wallKit(B: Build, x: number, y: number, z: number, rot: number, kind: 0 | 1 | 2 = 0) {
  if (kind === 1) { B.hoseReel(x, y, z, rot); return; }
  B.sub(x, y, z, rot, (o) => {
    if (kind === 0) {
      o.box(M.red, -0.3, 0.5, 0, 0.3, 1.4, 0.16, 'z'); o.box(M.darkMetal, -0.24, 0.58, 0.16, 0.24, 1.32, 0.165, 'z');
      o.box(M.red, -0.07, 0.65, 0.165, 0.07, 1.15, 0.2, 'z');
      o.panel(paper, 0, 1.6, 0.01, 0.5, 0.16, 0, board(B.atlas, 'hydrant'));
      o.box(M.red, 0.5, 1.3, 0, 0.62, 1.42, 0.05, 'z');
    } else {
      o.box(M.skirt, -0.46, 0.3, 0, 0.46, 2.1, 0.008, 'z'); o.box({ c: 0xb8b6b0, r: 0.55 }, -0.45, 0.31, 0, 0.45, 2.09, 0.016, 'z');
      o.box(M.steel, 0.33, 1.1, 0.016, 0.36, 1.25, 0.04); o.panel(paper, 0, 1.6, 0.02, 0.6, 0.1, 0, board(B.atlas, 'notice'));
    }
  });
}
/** Cable tray hung below a ceiling, along z. */
export function tray(B: Build, x: number, y: number, z0: number, z1: number, top: number) {
  fine(B, (o) => {
    o.box(M.darkMetal, x - 0.2, y, z0, x + 0.2, y + 0.05, z1);
    for (const d of [-0.1, 0, 0.1]) o.tube(M.rubber, [x + d, y + 0.08, z0], [x + d, y + 0.08, z1], 0.025, 4);
    for (let z = z0 + 1; z < z1; z += 3) o.cyl(M.darkMetal, x, y, z, 0.012, top - y, 4);
  });
}

/** Double-sided information board. */
export function infoStand(B: Build, x: number, y: number, z: number, rot = 0) {
  B.stand(x, y, z, rot);
  B.sub(x, y, z, rot, (o) => {
    o.panel(lit(0.6), 1.05, 1.45, -0.065, 0.7, 1.3, PI, board(B.atlas, 'ad2')); o.panel(lit(0.6), 0, 1.45, -0.065, 1.25, 1.3, PI, board(B.atlas, 'local'));
    o.panel(lit(0.6), -1.05, 1.45, -0.065, 0.7, 1.3, PI, board(B.atlas, 'info')); o.panel(lit(), 0, 2.375, -0.045, 1.5, 0.3, PI, board(B.atlas, 'wayout'));
  });
}
/** Poster wrapped round a column. */
export function wrapAd(B: Build, x: number, y: number, z: number, r: number, i: number) {
  const uv = board(B.atlas, (['ad0', 'ad1', 'ad3', 'ad2'] as const)[i % 4]), o = B.o, n = 24, f = lit(0.35);
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * PI * 2, a1 = ((k + 1) / n) * PI * 2, h = n / 2, u0 = 1 - (k % h) / h, u1 = 1 - ((k % h) + 1) / h;
    const U = (u: number) => uv[0] + (uv[2] - uv[0]) * u, R = r + 0.012;
    const q = o.vert(f, x + Math.cos(a0) * R, y, z + Math.sin(a0) * R, Math.cos(a0), 0, Math.sin(a0), U(u0), uv[1]);
    o.vert(f, x + Math.cos(a0) * R, y + 2.2, z + Math.sin(a0) * R, Math.cos(a0), 0, Math.sin(a0), U(u0), uv[3]);
    o.vert(f, x + Math.cos(a1) * R, y + 2.2, z + Math.sin(a1) * R, Math.cos(a1), 0, Math.sin(a1), U(u1), uv[3]);
    o.vert(f, x + Math.cos(a1) * R, y, z + Math.sin(a1) * R, Math.cos(a1), 0, Math.sin(a1), U(u1), uv[1]);
    o.tri(q, q + 1, q + 2); o.tri(q, q + 2, q + 3);
  }
}

/** Camera position in the NSL frame, shared by all parts for culling. */
export const eye = { x: 0, y: 0, z: 0 };
const nslF = frameOf(NSL, 0);
export function seeFrom(f: Frame, x: number, y: number, z: number) {
  const [wx, wz] = f.xz(x, z), l = nslF.toLocal({ x: wx, y, z: wz });
  eye.x = l.x; eye.y = y; eye.z = l.z;
}
/**
 * Where the camera is in frame `f`. `enclosed` is skipped aboard a train and for reflection probes,
 * so a stale position means the camera is on this part's own axis.
 */
export function eyeIn(f: Frame, z: number): [number, number] {
  const l = f.toLocal(nslF.w(eye.x, 0, eye.z));
  return Math.abs(l.z - z) < 0.05 ? [l.x, z] : [0, z];
}
/** Bounds covering the whole complex, so that every part is told where the camera is. */
export function allBounds(f: Frame): Rect {
  const pts = [[-30, -200], [230, -200], [230, 110], [-30, 110]].map(([x, z]) => f.toLocal(nslF.w(x, 0, z)));
  return [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.z)), Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.z))];
}
export const LEVELS: StationDef['levels'] = [{ name: 'B2', y: B2, ceil: B2 + 3.8 }, { name: 'B3', y: B3, ceil: B3 + 3.8 }, { name: 'B4', y: B4, ceil: B4 + 3.8 }, { name: 'B5', y: B5, ceil: B5 + 8 }];
