/** Exits D and C at the north end of the rotunda, and the modelled shopfronts seen through them. */
import { Rng } from '../../../../../core/rng';
import { M, type Build } from '../../../kit/build';
import { bevelBox } from '../../../kit/bevel';
import { serviceDoor } from '../../../kit/fixtures';
import { P, type MeshBuf, type Surf, type V3 } from '../../../kit/mesh';
import { LIGHT, PI, Q, S, WARM, glow, hang, paintF } from '../common';
import { directory, exitHang, wrapAd } from '../signs';
import { F, gfx, plaster, timber } from './finish';
import { cashMachine } from './gates';
import { At, face, lamp, lightbox, niche, pierced, shade, type Hole } from './parts';
import { FASCIA_BG, GFX } from './sheet';

const clear: Surf = { c: 0x3c4c4c, r: 0.05, e: 0.1 * 8 };
const steel: Surf = { c: 0xb4b6b8, r: 0.32, m: 0.75 };
const clad: Surf = { c: 0xbcbcba, p: Q.wall, r: 0.35, m: 0.15 };
const cool: V3 = [0.94, 0.97, 1];

/** Recessed downlight without a bake fixture. */
function spot(o: MeshBuf, x: number, y: number, z: number, r = 0.09) {
  o.disc(S.dark, x, y - 0.004, z, r * 1.35, 10, true, r); o.disc(lamp(0xfff0dc, 5), x, y - 0.008, z, r, 10, true);
}

/** Potted ficus: a tapered planter, a trunk and a crown of separate leaves. */
function plant(o: MeshBuf, x: number, z: number, r: Rng, h = 1.9) {
  const pot: Surf = { c: 0x4a4642, r: 0.55 };
  o.tube(pot, [x, 0, z], [x, 0.6, z], 0.26, 14, false, 0.34);
  o.disc(pot, x, 0.6, z, 0.34, 14, false, 0.3); o.disc({ c: 0x2a2018, r: 1 }, x, 0.56, z, 0.31, 12);
  const bark: Surf = { c: 0x5a4634, r: 0.9 };
  o.tube(bark, [x, 0.55, z], [x + 0.03, h - 0.5, z], 0.035, 6, false, 0.018);
  const greens = [0x2f4a26, 0x3c5a2c, 0x486a34, 0x28401f];
  for (let i = 0; i < 420; i++) {
    const a = r.range(0, PI * 2), v = r.range(-1, 1), q = Math.sqrt(1 - v * v), k = r.range(0.4, 1);
    const cx = x + Math.cos(a) * q * 0.42 * k, cy = h - 0.45 + v * 0.5 * k, cz = z + Math.sin(a) * q * 0.42 * k;
    const t = a + r.range(-0.8, 0.8), L = r.range(0.13, 0.2), dx = Math.cos(t) * L, dz = Math.sin(t) * L, dy = r.range(-0.1, 0.04);
    const f: Surf = { c: r.pick(greens), p: P.leaf, r: 0.5, ao: 0.55 + 0.45 * k * (0.6 + 0.4 * (v * 0.5 + 0.5)) };
    const A: V3 = [cx, cy, cz], B: V3 = [cx + dx * 0.5 - dz * 0.35, cy + dy * 0.5, cz + dz * 0.5 + dx * 0.35], C: V3 = [cx + dx, cy + dy, cz + dz], D: V3 = [cx + dx * 0.5 + dz * 0.35, cy + dy * 0.5, cz + dz * 0.5 - dx * 0.35];
    const uv: [number, number, number, number] = [0, 0.2, 1, 1];
    o.quad(f, A, B, C, D, uv, 0); o.quad(f, A, D, C, B, uv, 0);
  }
}

/** Dress form on a stand. */
function form(o: MeshBuf, x: number, y: number, z: number, cloth: Surf) {
  const skin: Surf = { c: 0xd8d2c8, r: 0.4 };
  o.cyl(steel, x, y, z, 0.16, 0.02, 10, true); o.cyl(steel, x, y, z, 0.012, 0.7, 5);
  o.tube(cloth, [x, y + 0.6, z], [x, y + 1.08, z], 0.24, 12, false, 0.13);
  o.tube(cloth, [x, y + 1.08, z], [x, y + 1.36, z], 0.13, 12, false, 0.16);
  o.tube(cloth, [x, y + 1.36, z], [x, y + 1.46, z], 0.16, 12, true, 0.07);
  o.cyl(skin, x, y + 1.46, z, 0.045, 0.1, 8, true);
}
/** Rail of hanging garments running along x. */
function rack(o: MeshBuf, x: number, z: number, len: number, r: Rng, pal: number[]) {
  for (const s of [-1, 1]) o.cyl(F.bronze, x + (s * len) / 2, 0, z, 0.015, 1.6, 5);
  o.tube(F.bronze, [x - len / 2, 1.6, z], [x + len / 2, 1.6, z], 0.015, 5);
  let c = r.pick(pal);
  for (let u = -len / 2 + 0.08; u < len / 2 - 0.06; u += 0.075) {
    if (r.chance(0.25)) c = r.pick(pal);
    o.box({ c, r: 0.95 }, x + u - 0.022, 1.52 - r.range(0.6, 0.95), z - 0.24, x + u + 0.022, 1.52, z + 0.24, 'Y');
  }
}
/** Wall of lit display niches holding small goods. */
function vitrines(o: MeshBuf, hw: number, z: number, r: Rng, frame: Surf, pal: number[]) {
  const n = Math.max(2, Math.floor((hw * 2) / 0.9)), w = (hw * 2) / n, holes: [...Hole, number][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = -hw + i * w; holes.push([a + 0.08, 0.75 + j * 0.55, a + w - 0.08, 1.2 + j * 0.55, 0.3]); }
  pierced(o, frame, -hw, 0, hw, 2.5, z, z + 0.35, holes, plaster(0xe0d4c0, 0.35), 'xXyz');
  for (const [a, b, c, d] of holes) {
    o.floor(lamp(0xffe6c0, 2), a + 0.05, z + 0.22, c - 0.05, z + 0.28, d - 0.005, true);
    for (let k = 0; k < 3; k++) {
      const u = a + ((k + 0.5) * (c - a)) / 3, f: Surf = { c: r.pick(pal), r: 0.45, e: 0.12 };
      if (r.chance(0.5)) o.cbox(f, u, b, z + 0.2, 0.18, r.range(0.14, 0.24), 0.1);
      else { o.cyl(f, u, b, z + 0.2, 0.05, 0.16, 8, true); o.cyl(F.bronze, u, b + 0.16, z + 0.2, 0.025, 0.06, 6, true); }
    }
  }
}

const LOOKS = [
  { wall: 0x6a5444, floor: 0x8a7864, trim: 0x2a2420, pal: [0x7a2a24, 0x1e1e20, 0xb08a58, 0xd8ccb8], wood: true },
  { wall: 0xe2d8c8, floor: 0xc8b8a0, trim: 0xb89a68, pal: [0xc89a90, 0xe8dcc8, 0x8a9a88, 0x4a5a70], wood: false },
  { wall: 0x3c4048, floor: 0x5a5c60, trim: 0x18191c, pal: [0x2a3448, 0x8a8c90, 0xd0ccc4, 0x5a4636], wood: false },
  { wall: 0xc8b090, floor: 0x9a7a58, trim: 0x4a3426, pal: [0x8a5a34, 0xc8a878, 0x3a4a3a, 0xe0d6c4], wood: true },
];

/** Boutique behind glass: `A` sits at the centre of its front, which faces local +z. */
export function boutique(A: At, w: number, k: number, H = 3.3, D = 3.2, lit = 1) {
  const L = LOOKS[k % 4], hw = w / 2, top = H - 0.65, r = new Rng(`bf-shop-${k}-${w.toFixed(1)}-${A.x.toFixed(0)}`);
  const wall = L.wood ? timber(L.wall, 0.12) : plaster(L.wall, 0.15), trim: Surf = { c: L.trim, r: 0.35, m: 0.5 };
  const floor: Surf = { c: L.floor, p: F.mallFloor.p, r: 0.3, e: 0.1 };
  const inset = 0.3, back = -0.25, door = Math.min(0.75, w * 0.16);
  A.draw((o) => {
    niche(o, -hw + 0.1, 0, hw - 0.1, top, -D, back, wall, wall, plaster(0xd8d2c8, 0.15), floor, 0.5);
    // piers and fascia
    for (const s of [-1, 1]) {
      bevelBox(o, trim, s * hw, 0, back - 0.05, s * (hw - inset), top, 0.06, 0.015, 'yY');
      o.box(wall, s * (hw - inset), 0, back - 0.05, s * (hw - 0.1), top, back, 'yY');
    }
    bevelBox(o, { c: FASCIA_BG[k % 4], r: 0.4, e: 0.25 }, -hw, top, back - 0.05, hw, H, 0.08, 0.015, 'Y');
    const sw = Math.min(w - 0.8, 3.0);
    o.panel(gfx(0.9), 0, top + 0.32, 0.085, sw, sw / 6, 0, GFX.fascia[k % 4]);
    // mullions and an open doorway in the middle
    for (const s of [-1, 1]) {
      o.box(trim, s * door - 0.025, 0, back - 0.03, s * door + 0.025, top, back + 0.03, 'yY');
      o.box(trim, s * door, 0, back - 0.03, s * (hw - inset), 0.06, back + 0.03, 'y');
    }
    o.box(trim, -hw + inset, top - 0.05, back - 0.03, hw - inset, top, back + 0.03, 'Y');
    // ceiling light slots
    for (const d of [1.0, 2.2]) o.floor(lamp(0xffe8cc, 2.5), -hw + 0.6, -d - 0.06, hw - 0.6, -d + 0.06, top - 0.01, true);
    // contents
    const side = (hw - inset + door) / 2, cloth = (): Surf => ({ c: r.pick(L.pal), r: 0.9, e: 0.1 });
    if (k % 2 === 0) {
      vitrines(o, Math.min(hw - 0.3, 2.2), -D, r, k % 4 ? timber(0x6a4a32, 0.1) : paintF(0x3a2e26, 0.4), L.pal);
      for (const s of [-1, 1]) {
        const c = s * side;
        bevelBox(o, plaster(0xd8d0c4, 0.12), c - 0.4, 0, -1.2, c + 0.4, 0.85, -0.7, 0.015);
        o.box(trim, c - 0.42, 0.85, -1.22, c + 0.42, 0.9, -0.68);
        for (let i = 0; i < 3; i++) { o.cbox(cloth(), c + (i - 1) * 0.24, 0.9, -0.95, 0.12, 0.08 + i * 0.03, 0.12); o.cbox({ c: 0xc8a860, r: 0.25, m: 0.8 }, c + (i - 1) * 0.24, 0.98 + i * 0.03, -0.95, 0.05, 0.05, 0.05); }
      }
      bevelBox(o, timber(0x5a4030, 0.1), -0.8, 0, -2.3, 0.8, 0.95, -1.8, 0.015);
    } else {
      rack(o, -hw * 0.45, -D + 0.5, hw * 0.7, r, L.pal); rack(o, hw * 0.45, -D + 0.5, hw * 0.7, r, L.pal);
      for (const s of [-1, 1]) {
        o.cyl(plaster(0xd0c8bc, 0.1), s * side, 0, -1.0, 0.45, 0.15, 16, true);
        form(o, s * side, 0.15, -1.0, cloth());
      }
      bevelBox(o, timber(0x8a6a4a, 0.1), -0.7, 0.72, -2.1, 0.7, 0.78, -1.5, 0.01, '');
      for (const s of [-0.6, 0.6]) o.box(trim, s - 0.02, 0, -2.05, s + 0.02, 0.72, -1.55, 'yY');
      for (let i = 0; i < 4; i++) o.cbox(cloth(), -0.5 + i * 0.33, 0.78, -1.8, 0.26, r.range(0.08, 0.2), 0.3);
      o.at(-hw + 0.1, 0, -1.9, PI / 2, () => { for (const v of [1.2, 1.7]) { o.box(trim, -0.6, v, 0, 0.6, v + 0.04, 0.3, 'z'); for (let i = 0; i < 3; i++) o.cbox(cloth(), -0.4 + i * 0.4, v + 0.04, 0.16, 0.26, 0.2, 0.12); } });
    }
  });
  A.glass((g) => { for (const s of [-1, 1]) g.wall(clear, s * door, back, s * (hw - inset), back, 0.06, top); });
  A.enclose(-hw + 0.1, hw - 0.1, D, top, 0, 'xXzY', back);
  A.light(-hw + 0.8, -1.3, hw - 0.8, -1.3, top - 0.3, 2.4 * lit, WARM, 4.5, 0.35);
}

/** Static escalator for scenery, rising along local -z from (cx, z0). */
function escalator(o: MeshBuf, g: MeshBuf, cx: number, z0: number, rise: number) {
  const run = rise / 0.55, w = 0.5, steps = Math.round(rise / 0.2);
  const Z = (s: number) => z0 - s, Y = (s: number) => Math.max(0, Math.min(rise, s * 0.55));
  const tread: Surf = { c: 0x5a5d60, p: P.tread, r: 0.45, m: 0.6 }, edge: Surf = { c: 0xb8962a, r: 0.5 };
  o.floor(tread, cx - w, Z(0), cx + w, Z(-1.2), 0.02);
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * run, b = ((i + 1) / steps) * run, h = Y(b);
    o.floor(tread, cx - w, Z(b), cx + w, Z(a), h); o.wall({ c: 0x3a3c40, r: 0.5, m: 0.5 }, cx - w, Z(a), cx + w, Z(a), Y(a), h);
    o.floor(edge, cx - w, Z(a) - 0.04, cx + w, Z(a), h + 0.004);
  }
  o.floor(tread, cx - w, Z(run + 1.2), cx + w, Z(run), rise + 0.01);
  const prof: [number, number][] = [[-1.2, 0], [0, 0], [run, rise], [run + 1.2, rise]];
  const truss: Surf = { c: 0xd4d4d2, r: 0.4, m: 0.1 };
  for (const s of [-1, 1]) {
    const x = cx + s * 0.68;
    for (let i = 0; i < 3; i++) {
      const [a, ya] = prof[i], [b, yb] = prof[i + 1], lo = i ? 0.75 : 0;
      for (const e of [-1, 1]) {
        const xx = x + e * 0.16;
        face(o, e === s ? truss : steel, [xx, Math.max(0, ya - lo), Z(a)], [xx, Math.max(0, yb - lo), Z(b)], [xx, yb + 0.15, Z(b)], [xx, ya + 0.15, Z(a)], [e, 0, 0], undefined, 1.2);
      }
      face(o, steel, [x - 0.16, ya + 0.15, Z(a)], [x + 0.16, ya + 0.15, Z(a)], [x + 0.16, yb + 0.15, Z(b)], [x - 0.16, yb + 0.15, Z(b)], [0, 1, 0]);
      g.wall(M.glass, x, Z(a), x, Z(b), ya + 0.15, ya + 1.0, undefined, yb + 0.15, yb + 1.0);
    }
    // rounded newel
    const arc: V3[] = []; for (let i = 0; i <= 6; i++) { const t = -PI / 2 + (i / 6) * PI; arc.push([x, 0.72 + Math.sin(t) * 0.3, Z(-1.2) + Math.cos(t) * 0.3]); }
    o.pipe(M.rubber, [[x, 0.42, Z(-0.9)], ...arc, [x, 1.02, Z(0)], [x, rise + 1.02, Z(run)], [x, rise + 1.02, Z(run + 1.2)]], 0.04, 6);
    for (const e of [-1, 1]) o.tube(steel, [x, 0.72, Z(-1.2)], [x + e * 0.012, 0.72, Z(-1.2)], 0.27, 12, true);
  }
  face(o, shade(truss, 0.8), [cx - 0.84, -0.75, Z(0)], [cx + 0.84, -0.75, Z(0)], [cx + 0.84, rise - 0.75, Z(run)], [cx - 0.84, rise - 0.75, Z(run)], [0, -1, -0.5], undefined, 1.5);
  o.box(truss, cx - 0.84, rise - 0.75, Z(run + 1.2), cx + 0.84, rise - 0.005, Z(run), 'Y');
}

/** Shutter guides and housing in the reveal of an opening. */
function shutter(o: MeshBuf, hw: number, h: number) {
  o.box(steel, -hw, h - 0.16, -0.5, hw, h, -0.15, 'Y');
  for (const s of [-1, 1]) { o.box(steel, s * hw, 0, -0.4, s * (hw - 0.06), h - 0.16, -0.25, 'yY'); o.box(M.black, s * (hw - 0.06), 0, -0.34, s * (hw - 0.065), h - 0.16, -0.31, 'yY'); }
}
/** The pair of hanging boards at each exit: a blank dark one and the exit board. */
function exitBoards(A: At, ex: string, t: string, at: number, gap: number, ceil: number) {
  const [sx, sz] = A.T(at, 0.6), [bx, bz] = A.T(at - gap, 0.6);
  hang(A.B, exitHang(A.B.atlas, ex, t), sx, A.y + 2.6, sz, 3.2, 3.2 / 7, A.rot, ceil, null, 0.9);
  hang(A.B, exitHang(A.B.atlas, ex, t), bx, A.y + 2.6, bz, 2.6, 3.2 / 7, A.rot + PI, ceil, null, 0.9);
}

export const EXIT_H = 3.3;

/** Exit D: a wide opening onto the mall atrium, where escalators climb to the right beside a balcony carrying a lit screen. */
export function exitD(B: Build, x: number, y: number, z: number, rot: number, w: number) {
  const A = new At(B, x, y, z, rot), hw = w / 2, T = 2.6, X0 = -hw - 4, X1 = hw + 6, D = 15.6, H = 6.4, rise = 3.2, run = rise / 0.55;
  const white = plaster(0xdcdcd8, 0.1), ceil = plaster(0xd0d0cc, 0.12), floor: Surf = { c: 0xb8b4ae, p: Q.tiles, r: 0.16 };
  const bal = -11.2, under = rise - 0.35, ez = -9.4, ex = -hw - 1.8, xl = ex + run + 1.2, front = ez + 1.75;
  // threshold passage and atrium
  A.shell(-hw, hw, T, EXIT_H, floor, white, ceil, 'yxXY');
  A.shell(X0, X1, D, H, floor, white, ceil, 'yY', -T);
  A.enclose(X0 - 3, X1 + 3, D + 0.6, H, 0, 'xXz', -T);
  A.coarse((o) => {
    o.wall(white, X1, -T, hw, -T, 0, H); o.wall(white, -hw, -T, X0, -T, 0, H); o.wall(white, hw, -T, -hw, -T, EXIT_H, H);
    o.wall(white, X0, -T, X0, -D, under, H); o.wall(white, X1, -D, X1, -T, under, H);
    o.wall(white, X0, -D, X1, -D, under, H);
    // balcony slab across the back, reaching forward to meet the head of the escalators
    o.box(white, X0, under, -D, X1, rise, bal, 'zxX');
    o.box(white, xl, under, bal, X1, rise, front, 'zX');
  });
  A.block(X0, under + 0.05, -D, X1, rise - 0.05, bal - 0.05);
  A.block(xl + 0.05, under + 0.05, bal, X1, rise - 0.05, front - 0.05);
  A.block(X0 - 0.6, -0.2, -T, -hw, H, -T + 0.6); A.block(hw, -0.2, -T, X1 + 0.6, H, -T + 0.6);
  const n = 4, bw = (X1 - X0) / n, sw = (-bal - T) / 2;
  for (let i = 0; i < n; i++) boutique(A.child(X0 + (i + 0.5) * bw, -D + 2.4), bw, i + 1, under, 2.8, 1.3);
  for (let i = 0; i < 2; i++) {
    boutique(A.child(X0, -T - (i + 0.5) * sw, PI / 2), sw, i, under, 2.8, 1.3);
    boutique(A.child(X1, -T - (i + 0.5) * sw, -PI / 2), sw, i + 2, under, 2.8, 1.3);
  }
  A.draw((o) => {
    shutter(o, hw, EXIT_H);
    o.wall(white, X0, bal, X0, -D, 0, under); o.wall(white, X1, -D, X1, bal, 0, under);
    for (const s of [-1, 1]) o.box(M.skirt, s * hw, 0, -T, s * (hw - 0.015), 0.1, 0, 'y');
    for (const d of [1.1, 2.1]) for (let u = -hw + 1.5; u < hw; u += 2.6) spot(o, u, EXIT_H, -d);
    for (const s of [-1, 1]) o.box(S.dark, s * hw, 1.2, -T, s * (hw - 0.005), 1.215, -0.5, 'zZ');
    // escalators climbing toward +x
    o.at(ex, 0, ez, -PI / 2, () => A.glass((g) => g.at(ex, 0, ez, -PI / 2, () => { for (const e of [-0.86, 0.86]) escalator(o, g, e, 0, rise); })));
    // lit screen along the edge of the landing
    const sw2 = 7.68, sh = sw2 / 6.4, sm = xl + 0.3 + sw2 / 2;
    o.box(S.dark, sm - sw2 / 2 - 0.05, under, front, sm + sw2 / 2 + 0.05, under + sh + 0.1, front + 0.12, 'z');
    o.panel(gfx(1.25), sm, under + 0.05 + sh / 2, front + 0.125, sw2, sh, 0, GFX.atriumScreen);
    const rail = (a: number, b: number, c: number, d: number) => { o.tube(steel, [a, rise + 1.1, b], [c, rise + 1.1, d], 0.025, 6); A.glass((g) => g.wall(M.glass, a, b, c, d, rise, rise + 1.08)); };
    rail(X0, bal - 0.05, xl, bal - 0.05); rail(sm + sw2 / 2, front - 0.05, X1, front - 0.05);
    for (const cx of [X0 + bw * 2, X0 + bw * 3, X1 - 1.5]) { const cz = cx > xl ? front - 0.5 : bal - 0.4; o.cyl(white, cx, 0, cz, 0.32, under, 16); o.cyl(steel, cx, 0, cz, 0.33, 0.12, 16); }
    // upper gallery in deep frames
    const r = new Rng('bf-upper');
    for (let i = 0; i < 5; i++) {
      const c = X0 + ((i + 0.5) * (X1 - X0)) / 5, k = i % 4;
      pierced(o, { c: LOOKS[k].trim, r: 0.4 }, c - 1.9, rise, c + 1.9, rise + 2.9, -D, -D + 0.8, [[c - 1.6, rise + 0.02, c + 1.6, rise + 2.3, 0.7]], plaster(0xe8dcc8, 0.5), 'yz');
      o.panel(gfx(0.8), c, rise + 2.6, -D + 0.805, 2.4, 0.4, 0, GFX.fascia[k]);
      for (let j = 0; j < 5; j++) o.cbox({ c: r.pick(LOOKS[k].pal), r: 0.8, e: 0.15 }, c - 1.2 + j * 0.6, rise, -D + 0.4, 0.35, r.range(0.8, 1.6), 0.3);
    }
    for (let d = T + 2.4; d < D; d += 3.4) {
      o.box(ceil, X0, H - 0.35, -d - 0.25, X1, H, -d + 0.25, 'YxX');
      for (let u = X0 + 1.5; u < X1; u += 2.5) spot(o, u, H, -d + 1.4, 0.12);
    }
    for (let u = X0 + 1.5; u < X1; u += 2.5) spot(o, u, under, bal - 1.0);
    // inlaid border, a directory and seating on the atrium floor
    o.floor({ c: 0x6e6c68, r: 0.2 }, X0 + 1, -T - 1.2, X1 - 1, -T - 1.0, 0.005);
    o.at(hw + 1.2, 0, -5, -0.5, () => {
      bevelBox(o, S.dark, -0.45, 0, -0.12, 0.45, 2.3, 0.12, 0.03);
      o.panel(glow(0.8), 0, 1.3, 0.125, 0.8, 1.33, 0, directory(B.atlas));
    });
    bevelBox(o, timber(0x7a5a40), 3.2, 0.38, -10.6, 5.4, 0.46, -10.1, 0.015, '');
    for (const u of [3.5, 5.1]) o.box(S.dark, u - 0.03, 0, -10.55, u + 0.03, 0.38, -10.15, 'yY');
    plant(o, -hw - 1.0, -4.6, r, 2.1); plant(o, 6.6, -10.3, r, 2.0);
  });
  exitBoards(A, 'D', 'Marina Bay Sands – Shoppes / Expo / Theatres', 1.6, 3.4, y + 3.9);
  A.solid(-hw, -D, hw, -0.4, 3, null);
  A.light(-hw + 1.5, -1.4, hw - 1.5, -1.4, 3.0, 2.6, LIGHT, 6, 0.5);
  A.light(X0 + 2, -5.5, X1 - 2, -5.5, 5.6, 7, cool, 11, 0.35);
  A.light(X0 + 2, -10, X1 - 2, -10, 5.6, 7, cool, 11, 0.35);
  A.light(X0 + 2, -13.8, X1 - 2, -13.8, 6.0, 3, WARM, 5, 0.3);
  A.light(X0 + 2, bal - 1, X1 - 2, bal - 1, under - 0.3, 2.5, WARM, 5, 0.4);
}

/** Exit C: a passage past a cash machine and through glass doors into the warm mall gallery. */
export function exitC(B: Build, x: number, y: number, z: number, rot: number, w: number) {
  const A = new At(B, x, y, z, rot), hw = w / 2, G = 6, D = 17, H = 3.7, mw = hw + 0.8, r = new Rng('bf-mall');
  const floor: Surf = { c: 0xb4b0aa, p: Q.tiles, r: 0.14 };
  A.shell(-hw, hw, G, EXIT_H, floor, clad, { c: 0xb8b8b6, p: P.metalCeil, r: 0.6 }, 'yxXY');
  const ceil = plaster(0xd8ccb8, 0.15), stone: Surf = { c: 0xc8b498, p: F.mallFloor.p, r: 0.3 };
  A.shell(-mw, mw, D, H, F.mallFloor, stone, ceil, 'yY', -G);
  A.enclose(-mw - 3.2, mw + 3.2, D, H, 0, 'xX', -G);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) boutique(A.child(s * mw, -G - 0.4 - 1.7 - i * 3.4, (-s * PI) / 2), 3.4, i * 2 + (s > 0 ? 1 : 0), 3.2, 3.0, 1.1);
  A.draw((o) => {
    shutter(o, hw, EXIT_H);
    for (const s of [-1, 1]) o.box(M.skirt, s * hw, 0, -G, s * (hw - 0.015), 0.12, 0, 'y');
    for (let d = 1.3; d < G; d += 2) for (const k of [-0.5, 0.5]) spot(o, k * hw, EXIT_H, -d);
    o.at(hw, 0, -4.1, -PI / 2, () => { for (const u of [-0.75, 0.75]) lightbox(o, wrapAd(B.atlas, u > 0 ? 7 : 6), u, 1.6, 0, 1.1, 1.75, 0, 0.1, steel, glow(0.7)); });
    // glass doors: fixed side lights and two pairs folded open
    const gz = -G + 0.3, dh = 2.7, jamb = hw - 1.1;
    o.box(steel, -hw, dh, gz - 0.06, hw, dh + 0.12, gz + 0.06);
    o.floor(steel, -hw, -G - 0.1, hw, -G + 0.1, 0.006);
    for (const s of [-1, 1]) {
      o.box(steel, s * jamb - 0.04, 0, gz - 0.05, s * jamb + 0.04, dh, gz + 0.05, 'yY');
      o.box(steel, s * (hw - 0.03) - 0.03, 0, gz - 0.05, s * (hw - 0.03) + 0.03, dh, gz + 0.05, 'yY');
      o.box(steel, s * jamb, 0, gz - 0.03, s * hw, 0.1, gz + 0.03, 'y');
      o.at(s * (jamb - 0.06), 0, gz, s * 1.45, () => {
        const e = -s * 1.1;
        for (const u of [0, e]) o.box(steel, u - 0.03, 0.02, -0.025, u + 0.03, dh - 0.02, 0.025);
        for (const v of [0.02, dh - 0.1]) o.box(steel, 0, v, -0.025, e, v + 0.08, 0.025);
        for (const k of [-0.07, 0.07]) o.tube(steel, [e * 0.88, 0.8, k], [e * 0.88, 1.6, k], 0.015, 6, true);
        A.glass((g) => g.at(s * (jamb - 0.06), 0, gz, s * 1.45, () => g.wall(clear, 0, 0, e, 0, 0.1, dh - 0.1)));
      });
    }
    // junction between passage and gallery
    o.wall(stone, mw, -G, hw, -G, 0, H); o.wall(stone, -hw, -G, -mw, -G, 0, H); o.wall(stone, hw, -G, -hw, -G, EXIT_H, H);
    for (const s of [-1, 1]) {
      const side = (a: number, b: number, y0: number, y1: number) => (s < 0 ? o.wall(stone, -mw, a, -mw, b, y0, y1) : o.wall(stone, mw, b, mw, a, y0, y1));
      side(-G, -D, 3.2, H); side(-G, -G - 0.4, 0, 3.2); side(-G - 10.6, -D, 0, 3.2);
      // dropped margin with a glowing cove
      o.box(ceil, s * mw, H - 0.4, -D, s * (mw - 1.0), H, -G, 'Y');
      o.box(lamp(0xffd8a0, 2.2), s * (mw - 1.0), H - 0.3, -D + 0.2, s * (mw - 1.02), H - 0.12, -G - 0.2);
      for (let d = G + 1.5; d < D; d += 2) spot(o, s * (mw - 0.5), H - 0.4, -d);
    }
    for (let d = G + 2.6; d < D - 1; d += 4.1) {
      o.box(ceil, -mw + 1, H - 0.25, -d - 0.2, mw - 1, H, -d + 0.2, 'YxX');
      for (const u of [-1.2, 1.2]) spot(o, u, H, -d + 1.8, 0.11);
    }
    // inlaid border in the floor
    for (const s of [-1, 1]) o.floor({ c: 0x5a4a3c, r: 0.25 }, s * (mw - 0.9) - 0.1, -D, s * (mw - 0.9) + 0.1, -G - 0.3, 0.005);
    // cross gallery at the far end
    for (const s of [-1, 1]) {
      bevelBox(o, stone, s * mw, 0, -D - 0.3, s * (mw - 0.5), H, -D + 0.3, 0.02, 'yY');
      if (s > 0) o.wall(stone, mw + 3, -D, mw, -D, 0, H); else o.wall(stone, -mw, -D, -mw - 3, -D, 0, H);
      o.panel(gfx(0.8), s * (mw + 3), H / 2, -D - 1.4, 2.8, H, (-s * PI) / 2, GFX.farMall);
    }
    o.box(ceil, -mw, H - 0.5, -D - 0.3, mw, H, -D + 0.3, 'YxX');
    for (let u = -mw - 1; u < mw + 2; u += 2.2) spot(o, u, H, -D - 1.4, 0.11);
    plant(o, -mw + 0.8, -G - 3.8, r); plant(o, mw - 0.8, -G - 7.2, r, 2.1);
    bevelBox(o, timber(0x6a4a32), -0.9, 0.36, -12.5, 0.9, 0.45, -12.0, 0.015, '');
    for (const u of [-0.7, 0.7]) o.box(F.bronze, u - 0.03, 0, -12.45, u + 0.03, 0.36, -12.05, 'yY');
  });
  A.shell(-mw - 3, mw + 3, D + 2.8, H, F.mallFloor, stone, ceil, 'yY', -D);
  for (const s of [-1, 0, 1]) boutique(A.child(s * 4.9, -D - 2.8), 4.9, s + 2, H, 2.6, 1.4);
  A.glass((g) => {
    const gz = -G + 0.3, jamb = hw - 1.1;
    for (const s of [-1, 1]) g.wall(clear, s * jamb, gz, s * hw, gz, 0.1, 2.7);
    g.wall(clear, -hw, gz, hw, gz, 2.82, EXIT_H);
  });
  const [ax, az] = A.T(hw, -1.6); cashMachine(B, ax, y, az, rot - PI / 2);
  const [dx, dz] = A.T(-hw, -2.6); serviceDoor(B, dx, y, dz, rot + PI / 2);
  exitBoards(A, 'C', 'Marina Bay Sands – Shoppes / Theatres / Hotel', 1.2, 3.2, y + 3.9);
  A.solid(-hw, -D, hw, -0.4, 3, null);
  A.light(-hw + 1, -3, hw - 1, -3, 2.9, 2.8, [1, 0.93, 0.84], 6, 0.5);
  for (const d of [8.5, 12.5, 15.5, 18.4]) A.light(-mw + 1.5, -d, mw - 1.5, -d, 3.2, 3.6, WARM, 7, 0.4);
}
