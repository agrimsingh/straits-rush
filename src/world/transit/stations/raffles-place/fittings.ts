/** Screen doors, gates, kiosks, lift and shop units. */
import type { UV } from '../../kit/atlas';
import { bevelBox } from '../../kit/bevel';
import type { Face, Gate, Group } from '../../kit/build';
import { subSolid } from '../../kit/furnish';
import { MeshBuf, P, type Surf } from '../../kit/mesh';
import { flatLight } from '../../kit/moving';
import { consistDoors } from '../../kit/stock';
import { AD_COUNT } from './adverts';
import { artUV } from './art';
import { F, Q, lit, paper } from './finish';
import { FE, FW, PI, face4, lathe, type Kit } from './kit';
import { spill, type Shop } from './layout';
import { card, colOf, fascia, headLetter, headName, headRoute, type HeadInfo } from './signage';

const hex = (s: string) => parseInt(s.slice(1), 16);
/** Printed vinyl or lightbox from the art texture. */
export const print = (e = 0.25, r = 0.35): Surf => ({ c: 0xffffff, p: Q.print, r, e });

/** First-generation full-height screen doors: stainless frames, solid lower panels, stainless header. */
export function screenDoors(K: Kit, face: Omit<Face, 'doors' | 'screen' | 'psdX' | 'half'>, H: HeadInfo, half: number, ceil: number, door: () => number): Face {
  const { side, x, y } = face, px = x - side * 1.82, A = K.atlas, o = K.o;
  const doors = consistDoors(6), Fc: Face = { ...face, doors, half, psdX: px, screen: A.slot(224, 104) };
  K.faces.push(Fc);
  const rot = side > 0 ? FW : FE, hw = 1.0, DH = 2.2, TOP = 2.8;
  const I = (d: number) => px - side * d;
  const bx = (f: Surf, d0: number, d1: number, y0: number, y1: number, z0: number, z1: number, skip = '') => o.box(f, I(d0), y + y0, z0, I(d1), y + y1, z1, skip);
  const bv = (f: Surf, d0: number, d1: number, y0: number, y1: number, z0: number, z1: number, skip = '') => bevelBox(o, f, I(d0), y + y0, z0, I(d1), y + y1, z1, 0.012, skip);
  const seed = H.l.charCodeAt(0);
  const name = headName(A, H.code), route = headRoute(A, H), letter = headLetter(A, H);
  const col: Surf = { c: hex(colOf(H.code)), r: 0.4 };
  const back = side > 0 ? 'X' : 'x';
  const t = o.tess; o.tess = 0;
  const fixed = (a: number, b: number, i: number) => {
    const L = b - a; if (L < 0.1) return;
    K.walk.solid(px - 0.1, y - 0.5, a, px + 0.1, y + 3, b);
    const n = Math.max(1, Math.round(L / 1.85)), w = L / n;
    for (let k = 0; k < n; k++) {
      const p = a + k * w, q = p + w, c = (p + q) / 2;
      bv(F.steel, -0.06, 0.07, 0, DH, p, p + 0.09, 'yY'); bv(F.steel, -0.06, 0.07, 0, DH, q - 0.09, q, 'yY');
      bv(F.steel, -0.05, 0.05, DH - 0.08, DH, p, q);
      // Most bays carry a campaign, two panels to a campaign; the rest stay glazed.
      const camp = Math.floor((i + seed) / 2);
      if (w > 1.2 && (camp * 7 + seed) % 6 !== 0 && Math.abs(c) < 66) {
        bv(F.steel, -0.05, 0.05, 0, 0.14, p, q, 'y');
        bx(F.dark, -0.04, 0.0, 0.14, DH - 0.08, p + 0.09, q - 0.09, 'yY');
        // The advert fills the bay; narrow bays take the tall cut of the same design.
        const aw = w - 0.2, ah = DH - 0.23, ad = (camp * 5 + k + seed * 3 + 15) % AD_COUNT;
        o.panel(print(0.35, 0.3), I(0.012), y + 0.145 + ah / 2, c, aw, ah, rot, artUV((aw / ah > 0.7 ? 'wide' : 'ad') + ad));
      } else {
        bv(F.steel, -0.05, 0.05, 0, 0.85, p, q, 'y');
        bx(F.satin, 0.05, 0.058, 0.12, 0.74, p + 0.1, q - 0.1, back);
        bv(F.steel, -0.05, 0.05, 0.85, 0.95, p, q);
        K.g.wall(F.glass, px, p + 0.09, px, q - 0.09, y + 0.95, y + DH - 0.08);
      }
    }
    if (L > 3) o.panel(lit(0.25), I(0.166), y + 2.5, (a + b) / 2, Math.min(L - 0.2, 3.3), 0.55, rot, route);
    else o.panel(lit(0.25), I(0.166), y + 2.5, (a + b) / 2, L - 0.1, (L - 0.1) / 3, rot, letter);
  };
  const red: Surf = { c: 0xc8402a, p: Q.mark, r: 0.4 }, grn: Surf = { c: 0x1f8a50, p: Q.mark, r: 0.4 };
  const mark = (f: Surf, d0: number, z0: number, d1: number, z1: number, w = 0.035) => {
    const ax = I(d0), bx2 = I(d1), l = Math.hypot(bx2 - ax, z1 - z0), nx = (-(z1 - z0) / l) * w, nz = ((bx2 - ax) / l) * w, e = y + 0.006;
    face4(o, f, [ax + nx, e, z0 + nz], [bx2 + nx, e, z1 + nz], [bx2 - nx, e, z1 - nz], [ax - nx, e, z0 - nz], [0, 1, 0]);
  };
  let p = -half;
  doors.forEach((d, i) => {
    fixed(p, d - hw, i); p = d + hw;
    K.walk.solid(px - 0.1, y - 0.5, d - hw, px + 0.1, y + 3, d + hw, () => door() < 0.7);
    K.walk.flat(Math.min(px, x - side * 1.0) - 0.05, d - hw + 0.1, Math.max(px, x - side * 1.0) + 0.05, d + hw - 0.1, y, y + 2.2, 'metal');
    for (const s of [-1, 1]) {
      bv(F.steel, -0.02, 0.14, 0, DH, d + s * hw, d + s * (hw + 0.1), 'yY');
      if (s < 0 || i === doors.length - 1) bv(F.steel, 0.06, 0.19, DH, ceil - 0.18, d + s * 2.85 - 0.06, d + s * 2.85 + 0.06, 'yY');
      if (i % 2 === 0) o.panel(print(0.2), I(0.146), y + 1.25, d + s * (hw + 0.05), 0.08, 0.16, rot, artUV('qr'));
    }
    o.panel(lit(0.25), I(0.166), y + 2.5, d, 2.1, 0.525, rot, i % 2 ? letter : name);
    bx(i % 3 ? F.redLamp : { c: 0xffa020, p: P.glow, e: 2 }, 0.16, 0.22, 2.22, 2.3, d - 0.06, d + 0.06, back);
    if (i % 4 === 1) { bx(F.dark, 0.16, 0.3, 2.85, 3.05, d + 0.9, d + 1.2, back); bx(F.green, 0.3, 0.31, 2.9, 3.0, d + 0.98, d + 1.12, back); }
    K.decal(F.steel, px - 0.15, d - hw, px + 0.15, d + hw, y, 0.008);
    // queue markings
    mark(grn, 0.7, d, 1.5, d, 0.05); mark(grn, 1.5, d, 1.3, d + 0.16, 0.04); mark(grn, 1.5, d, 1.3, d - 0.16, 0.04);
    for (const s of [-1, 1]) {
      mark(red, 1.9, d + s * 1.5, 1.0, d + s * 1.5); mark(red, 1.0, d + s * 1.5, 0.45, d + s * 0.85);
      mark(red, 1.9, d + s * 2.3, 1.1, d + s * 2.3); mark(red, 1.1, d + s * 2.3, 0.6, d + s * 1.75);
      mark(red, 1.7, d + s * 1.9, 1.3, d + s * 1.9, 0.05); mark(red, 1.3, d + s * 1.9, 1.45, d + s * 1.78, 0.035); mark(red, 1.3, d + s * 1.9, 1.45, d + s * 2.02, 0.035);
    }
  });
  fixed(p, half, doors.length);
  o.tess = 4;
  bx(F.steel, -0.16, 0.16, DH, TOP, -half, half, 'Y');
  bx(F.ribbed, -0.1, 0.06, TOP, ceil, -half, half, 'yY');
  bx({ c: 0x55524e, r: 0.9 }, -0.12, 0.6, -1.3, -0.002, -half, half, 'Y');
  o.tess = 0;
  bx(col, 0.16, 0.163, DH + 0.01, DH + 0.05, -half, half, back + 'yY');
  // tactile guidance strips
  for (let k = 0; k < 4; k++) { const d = 2.0 + k * 0.09; o.floor({ c: 0x8a8c8e, r: 0.4, m: 0.5 }, Math.min(I(d), I(d + 0.03)), -half + 4, Math.max(I(d), I(d + 0.03)), half - 4, y + 0.007); }
  o.tess = t;
  for (const z of [-55, -23, 19, 51]) K.board(Fc.screen.uv, I(2.3), y + 2.75, z, 0.95, 0.44, 0, y + ceil, Fc.screen.uv);
  return Fc;
}

/** Moving half of a first-generation screen door, spanning z 0..1. */
export function doorLeaf() {
  const o = new MeshBuf(), g = new MeshBuf(), H = 2.2, fr: Surf = { c: 0xb8babc, r: 0.35, m: 0.7 };
  const b = (x: number, y0: number, z0: number, y1: number, z1: number) => bevelBox(o, fr, -x, y0, z0, x, y1, z1, 0.008, '');
  b(0.03, 0.02, 0, H, 0.1); b(0.03, 0.02, 0.92, H, 0.985); o.box(F.rubber, -0.02, 0.02, 0.985, 0.02, H, 1.0);
  b(0.028, 0.02, 0.1, 0.2, 0.92); b(0.028, H - 0.12, 0.1, H, 0.92); b(0.028, 0.92, 0.1, 1.04, 0.92);
  o.box({ c: 0x8e8c88, r: 0.4, m: 0.65 }, -0.015, 0.2, 0.1, 0.015, 0.92, 0.92);
  // Leaves alternate by a half turn, so each face shows a different pair of stickers.
  for (const s of [-1, 1]) {
    o.panel(print(0.3), s * 0.006, 1.4, 0.2, 0.13, 0.16, s * FE, artUV(s > 0 ? 'st0' : 'st2'));
    o.panel(print(0.3), s * 0.006, 1.4, 0.82, 0.13, 0.16, s * FE, artUV(s > 0 ? 'st1' : 'st3'));
  }
  g.wall(F.glass, 0, 0.1, 0, 0.92, 1.04, H - 0.12);
  return { o: flatLight(o.build(), 1.3), g: flatLight(g.build(), 1) };
}

/** Fare gates along z on the line x; `into` is the +x/-x direction to the paid side. */
export function gates(K: Kit, x: number, y: number, zc: number, n: number, into: 1 | -1): [number, number] {
  const pitch = 1.15, total = n * pitch + 0.35; let z = zc - total / 2; const z0 = z;
  const cab = (cz: number) => {
    K.fine((o) => {
      // rounded stainless cabinet, profile in (x, y)
      const pr: [number, number][] = [[x - 0.85, y + 0.06], [x + 0.85, y + 0.06], [x + 0.9, y + 0.75], [x + 0.82, y + 0.95], [x + 0.6, y + 1.02], [x - 0.6, y + 1.02], [x - 0.82, y + 0.95], [x - 0.9, y + 0.75]];
      o.extrude(F.steel, pr, cz - 0.13, cz + 0.13, { closed: true, caps: true });
      o.box(F.black, x - 0.8, y, cz - 0.11, x + 0.8, y + 0.07, cz + 0.11, 'y');
      for (const s of [-1, 1]) {
        o.box({ c: 0x1c2c6c, r: 0.3 }, x + s * 0.62 - 0.1, y + 1.0, cz - 0.08, x + s * 0.62 + 0.1, y + 1.06, cz + 0.08, 'y');
        o.floor({ c: 0x9fd0ff, p: P.glow, e: 1.6 }, x + s * 0.62 - 0.06, cz - 0.05, x + s * 0.62 + 0.06, cz + 0.05, y + 1.065);
        o.panel(F.black, x + s * 0.905, y + 0.6, cz, 0.16, 0.26, s * FE);
        o.panel(F.green, x + s * 0.91, y + 0.62, cz, 0.07, 0.12, s * FE);
      }
    });
    K.solid(x - 0.9, y, cz - 0.13, x + 0.9, y + 1.2, cz + 0.13);
  };
  cab(z);
  for (let i = 0; i < n; i++) {
    const p = i === n - 1 ? pitch + 0.35 : pitch;
    const g: Gate = { x, y, z: z + p / 2, w: p - 0.26, open: 0, hold: 0, into, axis: 'z' };
    K.gates.push(g);
    K.walk.solid(x - 0.04, y, g.z - g.w / 2, x + 0.04, y + 1.2, g.z + g.w / 2, () => g.open < 0.6);
    z += p; cab(z);
  }
  return [z0, z];
}

/** Chamfered white passenger service kiosk astride the gate line. */
export function kiosk(K: Kit, cx: number, y: number, cz: number, ceil: number, g?: Group) {
  const hx = 2.0, hz = 3.0, c = 1.0, o = K.o;
  const out = (e = 0): [number, number][] => [[-hx - e + c, -hz - e], [hx + e - c, -hz - e], [hx + e, -hz - e + c], [hx + e, hz + e - c], [hx + e - c, hz + e], [-hx - e + c, hz + e], [-hx - e, hz + e - c], [-hx - e, -hz - e + c]].map(([a, b]) => [cx + a, cz + b]);
  const P0 = out(), t = o.tess; o.tess = 0;
  o.prism(F.dark, out(-0.05), y, y + 0.1, false);
  o.prism(F.white, P0, y + 0.1, y + 1.0, false);
  o.prism(F.satin, out(0.12), y + 1.0, y + 1.05, true);
  o.prism(F.white, P0, y + 2.45, ceil, false);
  o.prism(F.dark, out(0.01), y + 2.43, y + 2.47, false);
  P0.forEach(([a, b], i) => {
    const [d, e] = P0[(i + 1) % 8];
    K.g.wall(F.glass, a, b, d, e, y + 1.05, y + 2.45);
    face4(o, F.white, [cx, y + 2.44, cz], [a, y + 2.44, b], [d, y + 2.44, e], [d, y + 2.44, e], [0, -1, 0]);
    o.cyl(F.rail, a, y + 1.05, b, 0.03, 1.4, 6);
    if (i % 2 === 0) o.cyl(F.rail, (a + d) / 2, y + 1.05, (b + e) / 2, 0.025, 1.4, 6);
    o.wall(F.frost, a + (cx - a) * 0.01, b + (cz - b) * 0.01, d + (cx - d) * 0.01, e + (cz - e) * 0.01, y + 1.05, y + 1.5);
    o.wall(F.frost, d + (cx - d) * 0.01, e + (cz - e) * 0.01, a + (cx - a) * 0.01, b + (cz - b) * 0.01, y + 1.05, y + 1.5);
  });
  // interior
  o.box({ c: 0x8a8478, r: 0.6 }, cx - 0.3, y + 1.05, cz - 1.6, cx + 0.3, y + 1.9, cz + 1.6);
  for (const s of [-1, 1]) for (const k of [-1.2, 1.2]) { o.cbox(F.black, cx + s * 1.3, y + 1.05, cz + k, 0.05, 0.4, 0.55); o.floor(F.warm, cx + s - 0.08, cz + k - 0.5, cx + s + 0.08, cz + k + 0.5, y + 2.43, true); }
  const s = card(K.atlas, 'psc');
  o.panel(lit(), cx - hx - 0.01, y + 2.85, cz, 3.6, 0.45, FW, s); o.panel(lit(), cx + hx + 0.01, y + 2.85, cz, 3.6, 0.45, FE, s);
  for (const k of [-1, 1]) o.panel(lit(), cx, y + 2.85, cz + k * (hz + 0.01), 1.9, 0.24, k > 0 ? 0 : PI, s);
  o.tess = t;
  K.strip([cx - hx - 0.6, y + 2.2, cz - 2], [cx - hx - 0.6, y + 2.2, cz + 2], 1.2, 4, 0.2);
  K.walk.solid(cx - hx, y, cz - hz + c, cx + hx, ceil, cz + hz - c); K.walk.solid(cx - hx + c, y, cz - hz, cx + hx - c, ceil, cz + hz);
  K.bakes.block(cx - hx, y, cz - hz, cx + hx, y + 1, cz + hz);
  g?.spots.push({ p: [cx - hx - 0.7, y, cz - 1], h: FW, pose: 'talk' });
}

/** Glazed lift shaft. Doors face `dir` in z. */
export function glassLift(K: Kit, cx: number, cz: number, levels: { y: number; name: string; ceil: number }[], dir: 1 | -1) {
  const w = 1.35, y0 = levels[0].y, top = levels[levels.length - 1].ceil;
  K.walk.solid(cx - w, y0, cz - w, cx + w, top, cz + w);
  levels.forEach((L, i) => {
    const y = L.y, h = L.ceil - y, rot = dir > 0 ? 0 : PI, fz = cz + dir * w;
    K.fine((o) => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) o.cbox(F.steel, cx + a * w, y, cz + b * w, 0.14, h, 0.14, 'yY');
      for (const k of [0.08, 2.4, h - 0.08]) { o.box(F.steel, cx - w, y + k - 0.06, cz - w - 0.05, cx + w, y + k + 0.06, cz - w + 0.05); o.box(F.steel, cx - w, y + k - 0.06, cz + w - 0.05, cx + w, y + k + 0.06, cz + w + 0.05); for (const a of [-1, 1]) o.box(F.steel, cx + a * w - 0.05, y + k - 0.06, cz - w, cx + a * w + 0.05, y + k + 0.06, cz + w); }
      const c: [number, number][] = [[cx - w, cz - w], [cx + w, cz - w], [cx + w, cz + w], [cx - w, cz + w]];
      c.forEach(([a, b], j) => { const [d, e] = c[(j + 1) % 4]; K.g.wall(F.glass, a, b, d, e, y, y + h); });
      // car and guide rails
      o.box(F.satin, cx - 1.0, y, cz - 1.0, cx + 1.0, y + 0.08, cz + 1.0); o.box(F.satin, cx - 1.0, y + 2.3, cz - 1.0, cx + 1.0, y + 2.4, cz + 1.0);
      o.floor(F.warm, cx - 0.6, cz - 0.6, cx + 0.6, cz + 0.6, y + 2.29, true);
      for (const a of [-1, 1]) { o.cbox(F.dark, cx + a * 1.15, y, cz, 0.08, h, 0.12, 'yY'); o.tube(F.rail, [cx + a * 0.95, y + 0.9, cz - 0.8], [cx + a * 0.95, y + 0.9, cz + 0.8], 0.025, 5); }
    });
    K.sub(cx, y, fz, rot, (o) => {
      for (const s of [-1, 1]) { o.box(F.steel, s * 0.62, 0, 0, s * 0.75, 2.35, 0.08, 'y'); o.box(F.steel, s * 0.01, 0.02, 0.02, s * 0.1, 2.2, 0.06); o.box(F.steel, s * 0.52, 0.02, 0.02, s * 0.62, 2.2, 0.06); o.box(F.steel, s * 0.01, 0.02, 0.02, s * 0.62, 0.25, 0.06); o.box(F.steel, s * 0.01, 2.05, 0.02, s * 0.62, 2.2, 0.06); }
      o.box(F.steel, -0.75, 2.2, 0, 0.75, 2.4, 0.08);
      o.box(F.steel, 0.9, 0.95, 0, 1.1, 1.4, 0.06); o.box(F.green, 0.97, 1.15, 0.06, 1.03, 1.22, 0.07);
      o.panel(lit(), 0, 2.7, 0.07, 1.6, 0.3, 0, card(K.atlas, 'lift'));
    });
    K.light(cx, y + 2.1, cz, 1.2, 4, 0.3);
    const N = levels[(i + 1) % levels.length];
    K.movers.push({ kind: 'lift', id: 'lift' + i, label: `Take lift to ${N.name}`, at: [cx, y, fz + dir * 0.8], to: { p: [cx, N.y, fz + dir * 1.4], h: dir > 0 ? PI : 0 } });
  });
}

export function staffDoor(K: Kit, x: number, y: number, z: number, rot: number, exit = true) {
  K.sub(x, y, z, rot, (o) => {
    o.box(F.satin, -0.6, 0, 0, 0.6, 2.25, 0.05, 'yz'); o.box({ c: 0xb8b4aa, r: 0.45 }, -0.52, 0, 0.05, 0.52, 2.17, 0.06, 'yz');
    o.box(F.rail, 0.32, 1.0, 0.06, 0.46, 1.04, 0.12); o.box(F.dark, -0.15, 1.5, 0.06, 0.15, 1.62, 0.065);
    if (exit) o.panel(lit(1.2), 0, 2.55, 0.02, 0.5, 0.19, 0, card(K.atlas, 'exit'));
  });
}
export function reel(K: Kit, x: number, y: number, z: number, rot: number) {
  K.sub(x, y, z, rot, (o) => { o.box(F.dark, -0.42, 0.75, 0, 0.42, 1.8, 0.03, 'z'); o.box(F.steel, -0.4, 0.77, 0.03, 0.4, 1.78, 0.045, 'z'); o.panel(paper, 0, 1.6, 0.05, 0.5, 0.125, 0, card(K.atlas, 'fire')); });
}
export function machines(K: Kit, x: number, y: number, z: number, rot: number, n: number, kind: 'kiosk' | 'atm' = 'kiosk') {
  const w = n * 1.1;
  K.sub(x, y, z, rot, (o) => {
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + (i + 0.5) * 1.1;
      bevelBox(o, kind === 'atm' ? { c: 0x123a8c, r: 0.4 } : F.satin, c - 0.45, 0, 0, c + 0.45, 2.0, 0.55, 0.02, 'yz');
      o.panel(lit(0.5), c, 1.05, 0.556, 0.8, kind === 'atm' ? 1.6 : 1.2, 0, card(K.atlas, kind));
      o.box(F.dark, c - 0.3, 0.85, 0.55, c + 0.3, 0.9, 0.7);
    }
  });
  subSolid(K, x, y, z, rot, -w / 2, 0, w / 2, 0.55);
}
export function posterStand(K: Kit, x: number, y: number, z: number, rot: number, i: number) {
  K.sub(x, y, z, rot, (o) => {
    bevelBox(o, F.black, -0.45, 0, -0.1, 0.45, 2.1, 0.1, 0.02);
    o.panel(print(0.6), 0, 1.3, 0.105, 0.8, 1.4, 0, artUV('ad' + (i % AD_COUNT))); o.panel(print(0.6), 0, 1.3, -0.105, 0.8, 1.4, PI, artUV('ad' + ((i + 2) % AD_COUNT)));
  });
  subSolid(K, x, y, z, rot, -0.45, -0.1, 0.45, 0.1);
}
export function poster(K: Kit, x: number, y: number, z: number, rot: number, i: number) { K.mount(artUV('ad' + (((i % AD_COUNT) + AD_COUNT) % AD_COUNT)), x, y + 1.65, z, 1.0, 1.75, rot, print(0.35), 0.05); }

/** Double-faced platform clock. */
export function clock(K: Kit, x: number, y: number, z: number, ceil: number) {
  K.sub(x, y, z, 0, (o) => { o.tube(F.dark, [0, 0, -0.07], [0, 0, 0.07], 0.24, 16, true); o.cyl(F.rail, 0, 0.2, 0, 0.02, ceil - y - 0.2, 5); });
  for (const s of [-1, 1]) K.fine((o) => {
    const uv = card(K.atlas, 'clock'), c0 = o.vert(lit(0.6), x, y, z + s * 0.075, 0, 0, s, (uv[0] + uv[2]) / 2, (uv[1] + uv[3]) / 2);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; o.vert(lit(0.6), x + s * Math.cos(a) * 0.22, y + Math.sin(a) * 0.22, z + s * 0.075, 0, 0, s, uv[0] + (uv[2] - uv[0]) * (0.5 + 0.46 * Math.cos(a)), uv[1] + (uv[3] - uv[1]) * (0.5 + 0.46 * Math.sin(a))); }
    for (let i = 0; i < 16; i++) o.tri(c0, c0 + 1 + i, c0 + 1 + ((i + 1) % 16));
  });
}

/** Closed linkway: a short modelled recess ending in glazing. The host wall needs an opening of width w. */
export function linkway(K: Kit, x: number, y: number, z: number, rot: number, w: number, h: number, sign: UV, signAspect: number) {
  const D = 5;
  K.sub(x, y, z, rot, (o) => {
    o.floor(F.mallFloor, -w / 2, -D, w / 2, 0, 0); o.floor(F.mallCeil, -w / 2, -D, w / 2, 0, h, true);
    o.wall(F.mallWall, -w / 2, 0, -w / 2, -D, 0, h); o.wall(F.mallWall, w / 2, -D, w / 2, 0, 0, h);
    o.panel(lit(0.7), 0, h / 2, -D, w, h, 0, card(K.atlas, 'corridor'));
    for (let i = 1; i < 4; i++) o.floor({ c: 0xf4f6ff, p: P.glow, e: 1.8 }, -w / 3, -i * 1.3, w / 3, -i * 1.3 + 0.15, h - 0.01, true);
    for (let i = 0; i <= 4; i++) o.cbox(F.steel, -w / 2 + (w * i) / 4, 0, -2.5, 0.07, h, 0.07, 'yY');
    o.box(F.steel, -w / 2, 2.3, -2.54, w / 2, 2.38, -2.46);
    const sw = Math.min(w - 0.6, 3); o.box(F.black, -sw / 2 - 0.03, h + 0.35 - sw / signAspect / 2 - 0.03, 0, sw / 2 + 0.03, h + 0.35 + sw / signAspect / 2 + 0.03, 0.16); o.panel(lit(), 0, h + 0.35, 0.166, sw, sw / signAspect, 0, sign);
  });
  const c = Math.cos(rot), s = Math.sin(rot), P2 = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  const [ax, az] = P2(-w / 2, -2.5), [bx, bz] = P2(w / 2, -2.5);
  K.g.wall(F.glass, ax, az, bx, bz, y, y + h);
  const [mx, mz] = P2(0, -1.2); K.light(mx, y + h - 0.4, mz, 2.2, 6, 0.4, [0.75, 0.82, 1]);
  subSolid(K, x, y, z, rot, -w / 2, -1.0, w / 2, -0.6);
  const [p, q] = P2(-w / 2, -1), [r, t] = P2(w / 2, 0); K.walk.flat(p, q, r, t, y, y + h);
  for (const e of [-1, 1]) subSolid(K, x, y, z, rot, e * w / 2, -1.2, e * (w / 2 + 0.3), 0);
}

/** Tall backlit panel set into a linkway wall. */
export function glowPanel(K: Kit, x: number, y: number, z: number, rot: number, c: [number, number, number]) {
  const col = c.reduce((a, v) => (a << 8) | Math.round(255 * Math.min(1, v)), 0);
  K.sub(x, y, z, rot, (o) => {
    bevelBox(o, F.satin, -0.45, 0.3, 0, 0.45, 2.6, 0.08, 0.01, 'z');
    o.panel({ c: col, p: P.glow, e: 1.2 }, 0, 1.45, 0.085, 0.8, 2.2, 0);
    if (c[2] > c[0]) for (let i = 0; i < 9; i++) o.panel(F.dark, 0, 0.6 + i * 0.21, 0.09, i % 3 ? 0.5 : 0.62, 0.05, 0);
    else o.panel(print(0.7), 0, 1.45, 0.09, 0.7, 1.22, 0, artUV('ad' + (c[1] > 0.5 ? 1 : 5)));
  });
  const ox = x + Math.sin(rot) * 0.7, oz = z + Math.cos(rot) * 0.7;
  K.light(ox, y + 1.5, oz, 1.1, 4, 0, c);
}

/** Shop unit with a modelled interior behind the wall line. The host wall needs an opening of width w and height 2.6. */
export function shop(K: Kit, S: Shop, x: number, y: number, z: number, rot: number, w: number, g?: Group) {
  const D = 4.2, h = 2.6, r = K.rng, acc: Surf = { c: hex(S.bg), r: 0.4 }, hw = w / 2;
  const wallC: Surf = { c: S.kind === 'food' ? 0xb8a48c : S.kind === 'cafe' ? 0xc0a888 : S.kind === 'salon' ? 0xc8b4ae : 0xc0c4c8, r: 0.6, e: 0.12 };
  const goods: Surf = { c: 0xffffff, p: Q.goods, r: 0.5, e: 0.4 };
  const led: Surf = { c: S.kind === 'cafe' || S.kind === 'food' ? 0xffd8a0 : 0xeef4ff, p: P.glow, e: 1.6 };
  const c = Math.cos(rot), s = Math.sin(rot), W = (a: number, b: number): [number, number] => [x + a * c + b * s, z - a * s + b * c];
  K.sub(x, y, z, rot, (o) => {
    o.floor(S.kind === 'goods' || S.kind === 'salon' ? { c: 0xa8a8a6, p: P.tile, r: 0.3 } : F.wood, -hw, -D, hw, 0, 0);
    o.floor({ c: 0x9a9a98, r: 0.7, e: 0.1 }, -hw, -D, hw, 0, h, true);
    o.wall(wallC, -hw, 0, -hw, -D, 0, h); o.wall(wallC, hw, -D, hw, 0, 0, h); o.wall(wallC, -hw, -D, hw, -D, 0, h);
    for (const k of [-1.0, -2.2, -3.4]) for (const a of [-1.8, 0, 1.8]) o.disc(led, a, h - 0.01, k, 0.09, 8, true);
    // frame and fascia
    for (const e of [-1, 1]) bevelBox(o, F.dark, e * hw - 0.08, 0, -0.1, e * hw + 0.08, h, 0.08, 0.015);
    bevelBox(o, acc, -hw - 0.1, h, -0.1, hw + 0.1, h + 0.62, 0.14, 0.015, 'z');
    o.panel(lit(0.7), 0, h + 0.31, 0.146, 3.4, 0.53, 0, fascia(K.atlas, S.name, S.bg, S.fg));
    const open = S.kind === 'cafe' || S.kind === 'food';
    if (!open) {
      o.box(F.dark, -hw, 0, -0.05, -1.1, 0.1, 0.05, 'y'); o.box(F.dark, 1.1, 0, -0.05, hw, 0.1, 0.05, 'y');
      for (const e of [-1.1, 1.1]) o.cbox(F.dark, e, 0, 0, 0.05, h, 0.07, 'yY');
    }
    const shelf = (a: number, b: number, d: number, ht = 2.1) => {
      o.box(F.white, a, 0, d - 0.4, b, ht, d - 0.36, 'y');
      const n = Math.round(ht / 0.4);
      for (let k = 0; k < n; k++) {
        const yy = 0.12 + k * ((ht - 0.15) / n);
        o.box(F.white, a, yy, d - 0.4, b, yy + 0.03, d, 'z'); o.wall(led, a, d + 0.004, b, d + 0.004, yy + 0.005, yy + 0.02);
        o.wall(goods, a + 0.03, d - 0.1, b - 0.03, d - 0.1, yy + 0.03, yy + 0.31, [a * 3 + k + z, k * 7, b * 3 + k + z, k * 7 + 0.28]);
      }
      for (const e of [a, b]) o.box(F.white, e - 0.02, 0, d - 0.4, e + 0.02, ht, d, 'y');
    };
    const sides = (from: number) => {
      for (const e of [-1, 1]) for (let k = 0; k < 5; k++) {
        const yy = 0.15 + k * 0.4, a = e * (hw - 0.3);
        o.box(F.white, e * hw, yy, -D + 0.5, e * (hw - 0.4), yy + 0.03, from);
        face4(o, goods, [a, yy + 0.03, from], [a, yy + 0.03, -D + 0.5], [a, yy + 0.31, -D + 0.5], [a, yy + 0.31, from], [-e, 0, 0], [z, k * 5 + e, z + 2.5, k * 5 + e + 0.28]);
      }
    };
    // Lit display plinth in the window.
    const plinth = (a: number, d: number, ht: number) => {
      bevelBox(o, F.white, a - 0.4, 0, d - 0.3, a + 0.4, ht, d + 0.3, 0.02);
      o.wall(led, a - 0.38, d + 0.305, a + 0.38, d + 0.305, 0.03, 0.06);
      for (let i = 0; i < 6; i++) o.cbox({ c: r.pick([0xe8e4dc, 0xb83a30, 0x2a5aa8, 0xe0a020, 0x2a8a50]), r: 0.4, e: 0.2 }, a - 0.25 + (i % 3) * 0.25, ht, d - 0.12 + (i > 2 ? 0.24 : 0), 0.18, r.range(0.14, 0.32), 0.12);
    };
    const lightbox = (a: number, d: number, i: number) => { bevelBox(o, F.dark, a - 0.42, 0.5, d - 0.08, a + 0.42, 1.95, d, 0.01, ''); o.panel(print(0.75), a, 1.225, d + 0.006, 0.78, 1.37, 0, artUV('ad' + (i % AD_COUNT))); };
    if (S.kind === 'goods') {
      o.panel(print(0.7), 0, 1.25, -D + 0.02, w - 0.6, 2.0, 0, artUV('shop1'));
      for (const e of [-1, 1]) { const a = e * (hw * 0.55); shelf(a - 0.8, a + 0.8, -2.2, 1.4); }
      shelf(-0.6, 0.6, -2.9, 1.2);
      sides(-0.9); plinth(-hw + 1.0, -0.8, 0.8); lightbox(hw - 0.9, -0.5, [11, 13, 15, 1][Math.abs(Math.round(z)) % 4]);
    } else if (S.kind === 'salon') {
      o.panel(print(0.7), 0, 2.05, -D + 0.02, w - 0.8, 0.95, 0, artUV('shop2'));
      for (let i = -1; i <= 1; i++) {
        const a = i * (w / 3.4);
        o.box(F.dark, a - 0.4, 0.85, -D, a + 0.4, 1.55, -D + 0.04); o.panel({ c: 0x8a9498, r: 0.25, m: 0.8 }, a, 1.2, -D + 0.05, 0.72, 0.62, 0);
        o.box(F.white, a - 0.5, 0.78, -D, a + 0.5, 0.84, -D + 0.4);
        o.cyl(F.rail, a, 0, -D + 1.1, 0.06, 0.45, 6); bevelBox(o, F.black, a - 0.27, 0.45, -D + 0.83, a + 0.27, 0.57, -D + 1.37, 0.03, ''); bevelBox(o, F.black, a - 0.27, 0.55, -D + 1.3, a + 0.27, 1.1, -D + 1.4, 0.03, '');
      }
      sides(-1.6); shelf(hw - 2.0, hw - 0.6, -1.3, 1.3);
      bevelBox(o, acc, -hw + 0.5, 0, -1.4, -hw + 2.0, 1.05, -0.9, 0.03); o.box(F.white, -hw + 0.45, 1.05, -1.45, -hw + 2.05, 1.1, -0.85);
      o.wall(led, -hw + 0.55, -0.895, -hw + 1.95, -0.895, 0.98, 1.01);
    } else {
      // counter brought forward, display case, menu boards
      const cz = -1.5;
      bevelBox(o, S.kind === 'cafe' ? F.wood : F.white, -hw + 0.3, 0, cz - 0.6, hw - 0.3, 0.95, cz, 0.02);
      o.wall(led, -hw + 0.35, cz + 0.005, hw - 0.35, cz + 0.005, 0.05, 0.1); o.wall(led, -hw + 0.35, cz + 0.005, hw - 0.35, cz + 0.005, 0.88, 0.91);
      bevelBox(o, F.white, -hw + 0.25, 0.95, cz - 0.65, hw - 0.25, 1.0, cz + 0.05, 0.01, '');
      o.box(F.satin, -hw + 0.3, 0, -D, hw - 0.3, 0.9, -D + 0.6, 'yz');
      o.panel(print(0.75), 0, 1.95, -D + 0.03, w - 1.0, 1.2, 0, artUV('shop0'));
      for (const e of [-1, 1]) for (const k of [1.3, 1.8]) { const a = e * (hw - 0.25); o.box(F.wood, e * hw, k, -D + 0.7, e * (hw - 0.3), k + 0.04, cz - 0.8); face4(o, goods, [a, k + 0.04, cz - 0.8], [a, k + 0.04, -D + 0.7], [a, k + 0.32, -D + 0.7], [a, k + 0.32, cz - 0.8], [-e, 0, 0], [z, 3, z + 1.2, 3.28]); }
      for (const a of [-2, -0.7, 0.7, 2]) { o.cyl(F.dark, a, 2.2, cz - 0.3, 0.01, 0.4, 4); lathe(o, F.dark, a, 2.05, cz - 0.3, [[0.14, 0], [0.04, 0.16]], 10); o.disc(led, a, 2.05, cz - 0.3, 0.13, 10, true); }
      // lit display case
      const d0 = -hw + 0.5, d1 = 0.6;
      o.box(F.satin, d0, 1.0, cz - 0.6, d1, 1.04, cz); o.box(F.satin, d0, 1.62, cz - 0.6, d1, 1.66, cz);
      o.panel(print(0.6), (d0 + d1) / 2, 1.33, cz - 0.58, d1 - d0, 0.58, 0, artUV('shop3'));
      o.box(F.white, d0, 1.3, cz - 0.55, d1, 1.32, cz - 0.05);
      for (let i = 0; i < 16; i++) lathe(o, { c: r.pick([0xc88a40, 0xe8d8b0, 0x8a4a2a, 0xd8a0a0]), r: 0.6, e: 0.2 }, d0 + 0.2 + (i % 8) * ((d1 - d0 - 0.4) / 7), i < 8 ? 1.04 : 1.32, cz - 0.25, [[0.1, 0], [0.1, 0.06], [0.05, 0.11], [0.005, 0.12]], 7);
      for (const e of [d0, d1]) o.cbox(F.satin, e, 1.0, cz, 0.03, 0.64, 0.03);
      bevelBox(o, F.steel, 1.0, 1.0, cz - 0.5, 1.7, 1.45, cz - 0.15, 0.02); o.box(F.black, 1.9, 1.0, cz - 0.4, 2.2, 1.3, cz - 0.3, 'y');
      lightbox(hw - 0.7, -0.4, S.kind === 'cafe' ? 3 : 10);
      if (S.kind === 'food') { o.panel(print(0.7), -1.0, 0.5, cz + 0.008, 2.4, 0.6, 0, artUV('shop3')); }
    }
  });
  if (S.kind === 'goods' || S.kind === 'salon') for (const [a, b] of [[-hw, -1.1], [1.1, hw]]) { const [p, q] = W(a, 0), [u, v] = W(b, 0); K.g.wall(F.glass, p, q, u, v, y + 0.1, y + h); }
  const [ax, az] = W(-hw + 1, -1.8), [bx, bz] = W(hw - 1, -1.8);
  const sc = spill(S);
  K.strip([ax, y + 2.3, az], [bx, y + 2.3, bz], 3.0, 6.5, 0.25, [0.5 + sc[0] / 2, 0.5 + sc[1] / 2, 0.5 + sc[2] / 2]);
  const [cx, cz] = W(-hw + 1, 0.8), [dx, dz] = W(hw - 1, 0.8);
  K.strip([cx, y + 1.6, cz], [dx, y + 1.6, dz], 1.2, 4.5, 0.3, sc);
  subSolid(K, x, y, z, rot, -hw, -0.5, hw, -0.1);
  if (g) {
    const [p, q] = W(r.range(-1.5, 1.5), 0.9); g.spots.push({ p: [p, y, q], h: rot, pose: 'browse' });
    if (S.kind === 'food' || S.kind === 'cafe') { const [u, v] = W(0.3, -2.8); g.spots.push({ p: [u, y, v], h: rot + PI, pose: 'work' }); }
  }
}
