import { pane } from './art';
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { ALL, LOCAL, OUTB } from './kit';
import type { Kit } from './kit';
import { C, CLAY_TILE, Fab, G, M, P, T, clay } from './look';

export const WALK = 0.12;

/** One louvred shutter leaf, hinged at s=0 and spanning +s. */
function leafMod(k: Kit, w: number, h: number, surf: HeroSurface, glazed: boolean) {
  const key = `leaf${w.toFixed(2)}_${h.toFixed(2)}_${surf.tint}_${glazed}`;
  return k.mod(key, (q) => {
    const f = LOCAL, st = 0.055, top = glazed ? h - 0.42 : h;
    q.use(surf);
    q.box(f, 0, 0, -0.02, st, h, 0.02, 15); q.box(f, w - st, 0, -0.02, w, h, 0.02, 15);
    q.box(f, st, 0, -0.02, w - st, 0.09, 0.02, 51); q.box(f, st, h - 0.06, -0.02, w - st, h, 0.02, 51);
    q.box(f, st, (top) * 0.5, -0.02, w - st, top * 0.5 + 0.07, 0.02, 51);
    if (glazed) {
      q.box(f, st, top, -0.02, w - st, top + 0.06, 0.02, 51);
      q.box(f, w / 2 - 0.015, top, -0.015, w / 2 + 0.015, h, 0.015, 3); q.box(f, st, top + 0.2, -0.015, w - st, top + 0.23, 0.015, 3);
    }
    // closed core; slats stand clear of it so the two never fight at distance
    q.box(f, st, 0.09, -0.018, w - st, top, -0.006, 3);
    const n = Math.round((top - 0.2) / 0.1), dh = (top - 0.13) / n;
    for (let i = 0; i < n; i++) {
      const y = 0.09 + i * dh, y1 = y + dh;
      q.quad(q.p(f, st, y + dh * 0.25, 0.014), q.p(f, w - st, y + dh * 0.25, 0.014), q.p(f, w - st, y1, 0.002), q.p(f, st, y1, 0.002));
      q.quad(q.p(f, st, y, 0.002), q.p(f, w - st, y, 0.002), q.p(f, w - st, y + dh * 0.25, 0.014), q.p(f, st, y + dh * 0.25, 0.014));
    }
  });
}

/** Frame rotated about a hinge so that its +s runs along (ds, dd) in f. */
function hinge(f: HeroFrame, s: number, d: number, ds: number, dd: number): HeroFrame {
  const l = Math.hypot(ds, dd), tx = (f.t[0] * ds + f.n[0] * dd) / l, tz = (f.t[1] * ds + f.n[1] * dd) / l;
  return { o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: [tx, tz], n: [-tz, tx], len: 1 };
}

/** Pair of shutters in an opening. open is 0 (closed) to 1 (swung wide), per leaf. */
export function shutters(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, openL = 0, openR = 0, glazed = false) {
  const w = (s1 - s0) / 2, mod = leafMod(k, w, h1 - h0, surf, glazed);
  const a = openL * 1.9, b = openR * 1.9;
  k.place(mod, hinge(f, s0, d, Math.cos(a), Math.sin(a)), 0, h0);
  // right leaf runs from its free edge back to the hinge
  const dx = -Math.cos(b), dd = Math.sin(b);
  k.place(mod, hinge(f, s1 + dx * w, d + dd * w, -dx, -dd), 0, h0);
}

/** Steel or timber casement with glazing bars. */
export function casement(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, win: HeroWindow | string, across = 2, up = 3) {
  if (typeof win === 'string') pane(k, f, [s0, h0, s1, h1], d, win, 0.55); else k.pane(f, s0, h0, s1, h1, d, win);
  k.use(surf);
  const t = 0.06, e = d + 0.05;
  k.box(f, s0, h0, d, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, d, s1, h1, e, 5);
  k.box(f, s0 + t, h0, d, s1 - t, h0 + t, e, 17); k.box(f, s0 + t, h1 - t, d, s1 - t, h1, e, 33);
  for (let i = 1; i < across; i++) { const s = s0 + ((s1 - s0) * i) / across; k.bar(f, s, h0 + t, s, h1 - t, 0.05, d, e); }
  for (let i = 1; i < up; i++) { const h = h0 + ((h1 - h0) * i) / up; k.bar(f, s0 + t, h, s1 - t, h, 0.03, d, e - 0.015); }
}

/** Fanlight glazing bars inside a half ellipse. */
export function fanlight(k: Kit, f: HeroFrame, cs: number, ch: number, rx: number, ry: number, d: number, glass: HeroSurface, bar: HeroSurface, spokes = 5) {
  k.use(glass); k.shape(f, k.oval(cs, ch, rx, ry, 10, 0, Math.PI), d);
  k.use(bar);
  k.bar(f, cs - rx, ch + 0.03, cs + rx, ch + 0.03, 0.07, d, d + 0.05);
  k.arch(f, cs, ch, rx * 0.42, ry * 0.42, 0.04, d, d + 0.04, 6);
  for (let i = 1; i < spokes; i++) {
    const a = (i / spokes) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    k.bar(f, cs + c * rx * 0.44, ch + s * ry * 0.44, cs + c * rx, ch + s * ry, 0.04, d, d + 0.04);
  }
}

export type PlantKind = 'palm' | 'bush' | 'tall' | 'small';
/** Potted plant standing at (s, d). */
export function plant(k: Kit, f: HeroFrame, s: number, d: number, kind: PlantKind, v = 0, h = WALK, scale = 1) {
  const mod = k.mod(`plant_${kind}_${v % 3}`, (q) => {
    const r = q.rng, pot = [M.pot, M.potDark, M.potWhite][v % 3];
    const [pr, ph] = kind === 'small' ? [0.16, 0.26] : kind === 'tall' ? [0.24, 0.45] : [0.22, 0.38];
    q.use(pot); q.lathe(0, 0, [[pr * 0.7, 0], [pr, ph - 0.05], [pr * 1.08, ph - 0.05], [pr * 1.08, ph], [pr * 0.95, ph]], 10);
    q.use({ mat: 'soil' }); q.cyl(0, 0, pr * 0.95, ph - 0.04, ph - 0.03, 8);
    const o: Vec3 = [0, ph - 0.03, 0];
    if (kind === 'palm' || kind === 'small') {
      const n = kind === 'small' ? 20 : 36, L = kind === 'small' ? 0.38 : 0.62;
      for (let i = 0; i < n; i++) {
        q.use(i % 2 ? M.leaf : M.leaf2);
        const up = r.range(0.2, 1), a = i * 2.4 + r.next();
        q.frond([Math.cos(a) * 0.05, o[1], Math.sin(a) * 0.05], a, L * (1.0 - up * 0.55), L * 0.075, L * (0.9 + up * 0.9), L * (1.1 - up * 0.6), 4);
      }
    } else if (kind === 'tall') {
      for (let j = 0; j < 3; j++) {
        const a = j * 2.1 + r.next(), H = r.range(1.0, 1.8), tip: Vec3 = [Math.cos(a) * 0.14, ph + H, Math.sin(a) * 0.14];
        q.use(M.stem); q.rod(o, tip, 0.022, 4);
        for (let i = 0; i < 14; i++) {
          q.use(i % 3 ? M.leaf : M.leaf2);
          const up = (i % 4) / 4;
          q.frond([tip[0], tip[1] - (i % 5) * 0.04, tip[2]], i * 2.4, 0.5 - up * 0.25, 0.035, 0.25 + up * 0.5, 0.45 - up * 0.3, 3);
        }
      }
    } else {
      q.use(M.stem); q.rod(o, [0, ph + 0.4, 0], 0.03, 4);
      for (let j = 0; j < 5; j++) {
        const a = j * 1.3 + r.next(), c: Vec3 = [Math.cos(a) * 0.2 * (j ? 1 : 0), ph + (j ? 0.3 + j * 0.1 : 0.85), Math.sin(a) * 0.2 * (j ? 1 : 0)];
        q.use(M.stem); q.rod(o, c, 0.015, 3);
        for (let i = 0; i < 12; i++) { q.use(i % 3 ? M.leaf : M.leaf2); q.frond([c[0], c[1] - 0.1, c[2]], i * 2.4 + j, r.range(0.2, 0.32), 0.055, r.range(0.15, 0.4), r.range(0.15, 0.4), 3); }
      }
    }
  });
  k.place(mod, f, s, h, d, { scale: [scale, scale, scale] });
}

/** Red Chinese lantern hanging with its centre at h. */
export function lantern(k: Kit, f: HeroFrame, s: number, h: number, d: number, top: number, r = 0.36) {
  const mod = k.mod(`lantern${k.indoor}`, (q) => {
    const pr: [number, number][] = Array.from({ length: 9 }, (_, j) => { const t = ((j - 4) / 4) * 1.2; return [Math.cos(t) * 0.36, Math.sin(t) * 0.26] as [number, number]; });
    for (let i = 0; i < 20; i++) {
      q.use(G(i % 2 ? '#a82a22' : '#b43026', i % 2 ? 0.9 : 1.15, { glowColor: '#ff4a20' }));
      const a0 = (i / 20) * 6.2832, a1 = ((i + 1) / 20) * 6.2832, am = (a0 + a1) / 2, P = (j: number, a: number): Vec3 => [Math.cos(a) * pr[j][0], pr[j][1], Math.sin(a) * pr[j][0]];
      for (let j = 0; j < 8; j++) q.quadT(P(j, a0), P(j, a1), P(j + 1, a1), P(j + 1, a0), [Math.cos(am), 0, Math.sin(am)]);
    }
    q.use(G('#d8a640', 0.6)); q.cyl(0, 0, 0.15, 0.23, 0.3, 8); q.cyl(0, 0, 0.15, -0.3, -0.23, 8);
    q.use(G('#c8281c', 0.8)); q.cyl(0, 0, 0.05, -0.62, -0.3, 5, 0.02, false);
  });
  const sc = r / 0.36;
  k.place(mod, f, s, h, d, { scale: [sc, sc, sc] });
  k.use(M.iron); k.rod(k.p(f, s, h + 0.28 * sc, d), k.p(f, s, top, d), 0.01, 3);
}

export function bin(k: Kit, f: HeroFrame, s: number, d: number, h = WALK) {
  const mod = k.mod('bin', (q) => {
    q.use(M.bin);
    const ring = (w: number, l: number, y: number): Vec3[] => [[-w, y, l], [w, y, l], [w, y, -l], [-w, y, -l]];
    const lo = ring(0.22, 0.26, 0.06), hi = ring(0.29, 0.34, 0.92);
    for (let i = 0; i < 4; i++) q.quad(lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]);
    q.box(LOCAL, -0.31, 0.9, -0.36, 0.31, 0.97, 0.36, 47);
    q.use(C('#34503a', { rough: 0.7 })); q.box(LOCAL, -0.32, 0.97, -0.38, 0.32, 1.03, 0.38, 61); q.box(LOCAL, -0.22, 1.03, -0.26, 0.22, 1.07, 0.26, 29);
    q.use(M.iron); q.rod([-0.3, 0.1, -0.25], [0.3, 0.1, -0.25], 0.1, 8); q.rod([-0.25, 0.95, -0.43], [0.25, 0.95, -0.43], 0.02, 4);
    q.use(C('#c8ccc4')); for (let i = 0; i < 3; i++) q.rect(LOCAL, -0.14, 0.6 + i * 0.07, 0.1 - i * 0.04, 0.63 + i * 0.07, 0.335);
  });
  k.place(mod, f, s, h, d);
}

export function cone(k: Kit, f: HeroFrame, s: number, d: number) {
  k.use(M.cone); k.box(f, s - 0.17, WALK, d - 0.17, s + 0.17, WALK + 0.03, d + 0.17);
  k.post(f, s, d, 0.13, WALK + 0.03, WALK + 0.7, 8, 0.03, true);
}

/** Wall-mounted condenser. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  const mod = k.mod('ac', (q) => {
    q.use(M.ac); q.box(LOCAL, -0.42, 0, 0.08, 0.42, 0.6, 0.4, ALL);
    q.use(M.void); q.shape(LOCAL, q.oval(-0.1, 0.3, 0.23, 0.23, 10), 0.41);
    q.use(M.iron); q.box(LOCAL, -0.35, -0.06, 0, -0.3, 0, 0.42); q.box(LOCAL, 0.3, -0.06, 0, 0.35, 0, 0.42);
  });
  k.place(mod, f, s, h, d);
}

/** Double-sided projecting sign. draw(g, w) paints each face in a frame of width w. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, w: number, face: HeroSurface, edge: HeroSurface, draw: (g: HeroFrame, w: number) => void, gap = 0.15) {
  const t = 0.07, d0 = gap, d1 = gap + w;
  k.use(edge); k.box(f, s - t, h0, d0, s + t, h1, d1, 63 & ~12);
  if (k.near) for (const y of [h0 + 0.25, h1 - 0.25]) k.box(f, s - 0.02, y, -0.05, s + 0.02, y + 0.05, d0, 60);
  for (const dir of [-1, 1] as const) {
    const g = k.side(f, s + dir * t, d0, d1, dir);
    k.use(face); k.rect(g, 0.03, h0 + 0.03, w - 0.03, h1 - 0.03, 0.005);
    k.use(edge); k.wall(g, 0, h0, w, h1, 0.012, [[0.03, h0 + 0.03, w - 0.03, h1 - 0.03]]);
    draw(g, w);
  }
}

/** Fascia signboard. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, face: HeroSurface, edge: HeroSurface = M.steel) {
  k.use(edge); k.box(f, s0, h0, 0, s1, h1, d, 60);
  k.wall(f, s0, h0, s1, h1, d, [[s0 + 0.04, h0 + 0.04, s1 - 0.04, h1 - 0.04]]);
  k.use(face); k.rect(f, s0 + 0.04, h0 + 0.04, s1 - 0.04, h1 - 0.04, d - 0.01);
}

/** Sloped canvas awning with valance. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, proj: number, drop: number, surf: HeroSurface, val = 0.22, d0 = 0) {
  const d1 = d0 + proj, h1 = h - drop, n = k.near ? Math.max(2, Math.round((s1 - s0) / 0.8)) : 1;
  k.use(surf);
  const up: Vec3 = [0, 1, 0], dn: Vec3 = [0, -1, 0];
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    const A = k.p(f, a, h1, d1), B = k.p(f, b, h1, d1), Cc = k.p(f, b, h, d0), D = k.p(f, a, h, d0);
    k.quadT(A, B, Cc, D, up); k.quadT(A, B, Cc, D, dn);
    k.rect(f, a, h1 - val, b, h1, d1);
    k.quad(k.p(f, b, h1 - val, d1 - 0.005), k.p(f, a, h1 - val, d1 - 0.005), k.p(f, a, h1, d1 - 0.005), k.p(f, b, h1, d1 - 0.005));
  }
  if (k.near) {
    k.use(M.alu); k.rod(k.p(f, s0, h1, d1 - 0.02), k.p(f, s1, h1, d1 - 0.02), 0.03, 5);
    for (const s of [s0 + 0.3, s1 - 0.3]) k.rod(k.p(f, s, h - 0.15, d0), k.p(f, s, h1 - 0.03, d1 - 0.03), 0.02, 4);
  }
}

/** Pitched clay roof over plan span, ridge along s at dm. */
export function gable(k: Kit, f: HeroFrame, s0: number, s1: number, dFront: number, dBack: number, eave: number, ridge: number, wall: HeroSurface, tint = '#a06048', courses = true) {
  const dm = (dFront + dBack) / 2, tile = tint === CLAY_TILE.tint ? CLAY_TILE : clay(tint);
  for (const de of [dFront, dBack]) {
    k.use(tile);
    const run = Math.hypot(de - dm, ridge - eave);
    const front = de > dm, A = front ? s0 : s1, B = front ? s1 : s0;
    // eave along the first edge so tile courses follow it
    const at = (t: number, o: number, s: number) => k.p(f, s, eave + (ridge - eave) * t + o, de + (dm - de) * t);
    const n = k.near && courses ? Math.max(1, Math.round(run / 1.3)) : 1;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, o = n > 1 ? 0.06 : 0;
      k.m.quad(at(t0, o, A), at(t0, o, B), at(t1, 0, B), at(t1, 0, A), [0, t0 * run]);
      if (o) k.quad(at(t0, -0.01, A), at(t0, -0.01, B), at(t0, o, B), at(t0, o, A));
    }
  }
  k.use(P('#8a5a48', 0.4)); k.box(f, s0, ridge - 0.05, dm - 0.14, s1, ridge + 0.16, dm + 0.14);
  k.use(wall);
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) k.polyT([k.p(f, s, eave, dFront), k.p(f, s, eave, dBack), k.p(f, s, ridge, dm)], [f.t[0] * sg, 0, f.t[1] * sg]);
}

/** Raised party-wall firebreak following a gable. */
export function firebreak(k: Kit, f: HeroFrame, s: number, dFront: number, dBack: number, eave: number, ridge: number, wall: HeroSurface, lift = 0.35) {
  const dm = (dFront + dBack) / 2, w = 0.14;
  k.use(wall);
  for (const de of [dFront, dBack]) {
    const sg = Math.sign(de - dm), out: Vec3 = [f.n[0] * sg, 1, f.n[1] * sg];
    k.quadT(k.p(f, s - w, eave + lift, de), k.p(f, s + w, eave + lift, de), k.p(f, s + w, ridge + lift, dm), k.p(f, s - w, ridge + lift, dm), out);
    for (const e of [-1, 1]) k.quadT(k.p(f, s + e * w, eave - 1.5, de), k.p(f, s + e * w, eave - 1.5, dm), k.p(f, s + e * w, ridge + lift, dm), k.p(f, s + e * w, eave + lift, de), [f.t[0] * e, 0, f.t[1] * e]);
    k.quadT(k.p(f, s - w, eave - 0.3, de), k.p(f, s + w, eave - 0.3, de), k.p(f, s + w, eave + lift, de), k.p(f, s - w, eave + lift, de), [f.n[0] * sg, 0, f.n[1] * sg]);
  }
}

/** Downpipe. */
export function pipe(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, surf: HeroSurface, r = 0.06, d = 0.1) {
  k.use(surf); k.post(f, s, d, r, h0, h1, 8);
  if (k.near) for (let y = h0 + 0.8; y < h1; y += 1.8) k.post(f, s, d, r + 0.015, y, y + 0.05, 8);
}

// ---------- interiors ----------

export interface RoomOpts { wall: Hex; floor: Hex; ceil?: Hex; light?: Hex; power?: number; indoor?: number; depth?: number; lamps?: number; openLeft?: boolean }

/** Furnished-ready room shell behind an opening at depth d. Leaves the kit in indoor mode. */
export function shell(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, top: number, o: RoomOpts): number {
  const dep = o.depth ?? 7, b = d - dep, fl = WALK + 0.03;
  k.indoor = o.indoor ?? 0.7;
  k.use({ mat: 'plaster', tint: o.wall });
  k.rect(f, s0, fl, s1, top, b);
  if (o.openLeft) k.quad(k.p(f, s1, fl, b), k.p(f, s1, fl, d), k.p(f, s1, top, d), k.p(f, s1, top, b)); else k.jambs(f, s0, fl, s1, top, b, d, false);
  k.use({ mat: 'granite', tint: o.floor, scale: 1.4, rough: 0.35 }); k.flat(f, s0, b, s1, d, fl);
  k.use({ mat: 'plaster', tint: o.ceil ?? '#e4dfd6' }); k.flat(f, s0, b, s1, d, top, true);
  const col = o.light ?? '#ffd2a0', pw = o.power ?? 1.3;
  const n = Math.max(1, Math.round((s1 - s0) / 3.5));
  for (let i = 0; i < n; i++) {
    const s = s0 + ((s1 - s0) * (i + 0.5)) / n;
    for (const z of [1.6, dep - 1.8]) {
      k.light(k.p(f, s, top - 0.5, d - z), col, pw, 7);
      k.use({ mat: 'emissive', tint: '#fff4e0', glow: 2, glowColor: col, indoor: 1 });
      k.flat(f, s - 0.5, d - z - 0.15, s + 0.5, d - z + 0.15, top - 0.02, true);
      if (o.lamps !== 0) k.flat(f, s - 0.5, d - z - 1.9, s + 0.5, d - z - 1.6, top - 0.02, true);
    }
  }
  return b;
}

/** Shelving against a side wall (dir 1 faces +s) stocked with goods. */
export function shelves(k: Kit, g: HeroFrame, s0: number, s1: number, h0: number, rows: number, wood: HeroSurface, goods: Hex[], step = 0.42) {
  const dep = 0.35, r = k.rng;
  k.use(wood); k.box(g, s0, h0, 0, s1, h0 + 0.08, dep);
  k.box(g, s0, h0, 0, s0 + 0.05, h0 + rows * step, dep); k.box(g, s1 - 0.05, h0, 0, s1, h0 + rows * step, dep);
  for (let i = 0; i < rows; i++) {
    const y = h0 + 0.08 + i * step;
    k.use(wood); k.box(g, s0, y + step - 0.04, 0, s1, y + step, dep, OUTB);
    for (let s = s0 + 0.08; s < s1 - 0.25;) {
      const w = r.range(0.14, 0.4), hh = r.range(0.4, 0.85) * (step - 0.06);
      if (s + w > s1 - 0.06) break;
      k.use(C(r.pick(goods), { rough: 0.6 })); k.box(g, s, y, 0.05, s + w, y + hh, dep - r.range(0.03, 0.1), 13);
      s += w + r.range(0.01, 0.08);
    }
  }
}

export function table(k: Kit, f: HeroFrame, s: number, d: number, top: Hex = '#8a5a38', seat: Hex = '#5a2a22') {
  const mod = k.mod(`table${top}${seat}${k.indoor}`, (q) => {
    q.use(T(top)); q.box(LOCAL, -0.45, 0.72, -0.45, 0.45, 0.77, 0.45, ALL);
    q.use(M.iron); q.box(LOCAL, -0.05, 0, -0.05, 0.05, 0.72, 0.05, 15);
    q.use(C('#c8c8c8')); q.cyl(0, 0, 0.16, 0.77, 0.86, 8);
    for (const e of [-1, 1]) for (const x of [-0.22, 0.22]) {
      q.use(Fab(seat)); q.box(LOCAL, x - 0.18, 0.4, e * 0.68 - 0.18, x + 0.18, 0.47, e * 0.68 + 0.18, ALL);
      q.box(LOCAL, x - 0.18, 0.47, e * 0.86 - 0.03, x + 0.18, 0.9, e * 0.86 + 0.03, ALL);
      q.use(M.iron); q.box(LOCAL, x - 0.03, 0, e * 0.68 - 0.03, x + 0.03, 0.4, e * 0.68 + 0.03, 15);
    }
  });
  k.place(mod, f, s, WALK + 0.03, d);
}

export function counter(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, body: HeroSurface, top: HeroSurface, h = 1.0) {
  const y = WALK + 0.03;
  k.use(body); k.box(f, s0, y, d0, s1, y + h, d1, 15);
  k.use(top); k.box(f, s0 - 0.03, y + h, d0 - 0.03, s1 + 0.03, y + h + 0.05, d1 + 0.03, OUTB);
}

/** Framed picture on a wall: frame, mount and a small painted scene. */
export function picture(k: Kit, g: HeroFrame, s: number, h: number, w: number, hh: number, frame: Hex, art: Hex, d = 0) {
  k.use(C(frame)); k.box(g, s - w / 2, h - hh / 2, d, s + w / 2, h + hh / 2, d + 0.04, OUTB);
  const a = s - w / 2 + 0.05, b = s + w / 2 - 0.05, y0 = h - hh / 2 + 0.05, y1 = h + hh / 2 - 0.05, z = d + 0.048;
  k.use(C('#e6e0d2')); k.rect(g, a, y0, b, y1, z);
  const m = Math.min(w, hh) * 0.1, A = a + m, B = b - m, Y0 = y0 + m, Y1 = y1 - m, W = B - A, H = Y1 - Y0, kind = Math.floor(Math.abs(s * 7.3 + h * 3.1)) % 3;
  k.use(C(art)); k.rect(g, A, Y0, B, Y1, z + 0.006);
  if (kind === 0) { // landscape
    k.use(C('#4e5a44')); k.shape(g, [[A, Y0], [B, Y0], [B, Y0 + H * 0.3], [A + W * 0.6, Y0 + H * 0.55], [A, Y0 + H * 0.35]], z + 0.012);
    k.use(C('#e8d8b0')); k.shape(g, k.oval(A + W * 0.25, Y0 + H * 0.75, H * 0.1, H * 0.1, 6), z + 0.012);
  } else if (kind === 1) { // portrait
    k.use(C('#3a3030')); k.shape(g, [[A + W * 0.2, Y0], [A + W * 0.8, Y0], [A + W * 0.65, Y0 + H * 0.4], [A + W * 0.35, Y0 + H * 0.4]], z + 0.012);
    k.use(C('#c8a080')); k.shape(g, k.oval(A + W / 2, Y0 + H * 0.58, Math.min(W, H) * 0.17, H * 0.2, 8), z + 0.012);
  } else { // calligraphy or abstract
    k.use(C('#2e2a28')); for (let i = 0; i < 3; i++) k.rect(g, A + W * (0.2 + i * 0.25), Y0 + H * (0.15 + i * 0.1), A + W * (0.3 + i * 0.25), Y1 - H * 0.15, z + 0.012);
  }
}

/** Shopfront framing, glazed only where asked. */
export function glazing(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, frame: HeroSurface, bays: number, transom = 0, glass = false) {
  if (glass) { k.use(M.glass); k.rect(f, s0, h0, s1, h1, d); }
  k.use(frame);
  for (let i = 0; i <= bays; i++) { const s = s0 + ((s1 - s0) * i) / bays; k.box(f, s - 0.035, h0, d - 0.03, s + 0.035, h1, d + 0.04, 13); }
  k.box(f, s0, h0, d - 0.03, s1, h0 + 0.08, d + 0.04, 17); k.box(f, s0, h1 - 0.07, d - 0.03, s1, h1, d + 0.04, 33);
  if (transom) k.box(f, s0, transom, d - 0.03, s1, transom + 0.07, d + 0.04, 49);
}

/** Five-foot way floor and ceiling. */
export function walkway(k: Kit, f: HeroFrame, s0: number, s1: number, depth: number, top: number, floor: HeroSurface = M.walk, ceil: HeroSurface = M.soffit) {
  k.use(floor); k.flat(f, s0, -depth, s1, 0.05, WALK);
  k.use(M.kerb); k.rect(f, s0, -0.4, s1, WALK, 0.05);
  if (k.near) { k.use(ceil); for (let s = s0 + 1.5; s < s1 - 1; s += 1.5) k.box(f, s, top - 0.18, -depth, s + 0.2, top, -0.3, 44); }
  k.use(ceil); k.flat(f, s0, -depth, s1, 0, top, true);
}

