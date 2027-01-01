import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { LOCAL, OUTB } from './kit';
import type { Kit } from './kit';
import { C, CLAY_TILE, Fab, G, M, P, T, clay, shade } from './look';

export const WALK = 0.12;

/** One shutter leaf, hinged at s=0 and spanning +s. French leaves have a solid base, louvres and a glazed head. */
function leafMod(k: Kit, w: number, h: number, surf: HeroSurface, french: boolean) {
  const key = `leaf${w.toFixed(2)}_${h.toFixed(2)}_${surf.tint}_${french}`;
  return k.mod(key, (q) => {
    const f = LOCAL, st = 0.055, top = french ? h - 0.45 : h, base = french ? h * 0.42 : 0.09;
    q.use(surf);
    q.box(f, 0, 0, -0.02, st, h, 0.02, 15); q.box(f, w - st, 0, -0.02, w, h, 0.02, 15);
    q.box(f, st, 0, -0.02, w - st, 0.09, 0.02, 51); q.box(f, st, h - 0.06, -0.02, w - st, h, 0.02, 51);
    const rail = french ? base - 0.07 : top * 0.5;
    q.box(f, st, rail, -0.02, w - st, rail + 0.07, 0.02, 51);
    if (french) {
      q.box(f, st, top, -0.02, w - st, top + 0.06, 0.02, 51);
      q.box(f, w / 2 - 0.015, top, -0.015, w / 2 + 0.015, h, 0.015, 3); q.box(f, st, top + 0.22, -0.015, w - st, top + 0.25, 0.015, 3);
      q.box(f, st + 0.05, 0.16, -0.012, w - st - 0.05, rail - 0.07, 0.012, 63);
    }
    // closed core; slats stand clear of it so the two never fight at distance
    q.box(f, st, 0.09, -0.008, w - st, top, -0.004, 3);
    const n = Math.round((top - base - 0.05) / 0.1), dh = (top - base - 0.04) / n;
    for (let i = 0; i < n; i++) {
      const y = base + i * dh, y1 = y + dh;
      for (const e of [1, -1]) {
        const A = q.p(f, st, y + dh * 0.25, e * 0.018), B = q.p(f, w - st, y + dh * 0.25, e * 0.018);
        q.quadT(A, B, q.p(f, w - st, y1, e * 0.006), q.p(f, st, y1, e * 0.006), [0, 0, e]);
        q.quadT(q.p(f, st, y, e * 0.006), q.p(f, w - st, y, e * 0.006), B, A, [0, -1, e]);
      }
    }
  });
}

/** Frame rotated about a hinge so that its +s runs along (ds, dd) in f. */
export function hinge(f: HeroFrame, s: number, d: number, ds: number, dd: number): HeroFrame {
  const l = Math.hypot(ds, dd), tx = (f.t[0] * ds + f.n[0] * dd) / l, tz = (f.t[1] * ds + f.n[1] * dd) / l;
  return { o: [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d], t: [tx, tz], n: [-tz, tx], len: 1 };
}

/** Pair of shutters in an opening. open is 0 (closed) to 1 (swung wide), per leaf. */
export function shutters(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, openL = 0, openR = 0, french = false) {
  const w = (s1 - s0) / 2, mod = leafMod(k, w, h1 - h0, surf, french);
  const a = openL * 1.9, b = openR * 1.9;
  k.place(mod, hinge(f, s0, d, Math.cos(a), Math.sin(a)), 0, h0);
  // right leaf runs from its free edge back to the hinge
  const dx = -Math.cos(b), dd = Math.sin(b);
  k.place(mod, hinge(f, s1 + dx * w, d + dd * w, -dx, -dd), 0, h0);
}

/** Steel or timber casement with glazing bars. */
export function casement(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, surf: HeroSurface, win: HeroWindow, across = 2, up = 3) {
  k.pane(f, s0, h0, s1, h1, d, win);
  k.use(surf);
  const t = 0.07, e = d + 0.07;
  k.box(f, s0, h0, d, s0 + t, h1, e, 9); k.box(f, s1 - t, h0, d, s1, h1, e, 5);
  k.box(f, s0 + t, h0, d, s1 - t, h0 + t, e, 17); k.box(f, s0 + t, h1 - t, d, s1 - t, h1, e, 33);
  for (let i = 1; i < across; i++) { const s = s0 + ((s1 - s0) * i) / across; k.bar(f, s, h0 + t, s, h1 - t, 0.05, d, e); }
  for (let i = 1; i < up; i++) { const h = h0 + ((h1 - h0) * i) / up; k.bar(f, s0 + t, h, s1 - t, h, 0.04, d, e - 0.015); }
}

/** Tapered wheelie bin with a hinged lid and handle. */
export function bin(k: Kit, f: HeroFrame, s: number, d: number, col = '#4a5e4e', h = WALK) {
  const mod = k.mod(`bin${col}`, (q) => {
    const ring = (w: number, l: number, y: number, c = 0.06): Vec3[] => [[-w + c, l], [w - c, l], [w, l - c], [w, -l + c], [w - c, -l], [-w + c, -l], [-w, -l + c], [-w, l - c]].map(([x, z]) => [x, y, z]);
    const loft = (A: Vec3[], B: Vec3[]) => A.forEach((a, i) => { const j = (i + 1) % A.length; q.quadT(a, A[j], B[j], B[i], [(a[0] + A[j][0]) / 2, 0, (a[2] + A[j][2]) / 2]); });
    q.use(C(col, { rough: 0.7, wear: 0.35 }));
    loft(ring(0.22, 0.26, 0.0), ring(0.28, 0.33, 0.9)); loft(ring(0.255, 0.3, 0.5), ring(0.265, 0.31, 0.56)); loft(ring(0.3, 0.35, 0.9), ring(0.3, 0.35, 0.97));
    q.polyT(ring(0.3, 0.35, 0.9), [0, -1, 0]);
    q.use(C(shade(col, 0.88), { rough: 0.65, wear: 0.3 }));
    loft(ring(0.31, 0.36, 0.97), ring(0.31, 0.36, 1.01)); loft(ring(0.31, 0.36, 1.01), ring(0.2, 0.24, 1.07)); q.polyT(ring(0.2, 0.24, 1.07), [0, 1, 0]);
    q.rod([-0.2, 0.98, -0.42], [0.2, 0.98, -0.42], 0.025, 5);
    for (const x of [-0.18, 0.18]) q.rod([x, 0.98, -0.33], [x, 0.98, -0.42], 0.02, 4);
    q.use(M.iron); for (const x of [-0.27, 0.21]) { q.rod([x, 0.11, -0.22], [x + 0.06, 0.11, -0.22], 0.11, 8); q.polyT(Array.from({ length: 8 }, (_, i): Vec3 => [x < 0 ? x : x + 0.06, 0.11 + Math.cos(i * 0.785) * 0.11, -0.22 + Math.sin(i * 0.785) * 0.11]), [x, 0, 0]); }
    q.use({ mat: 'paint', sculpt: 'label' }); q.quad([-0.1, 0.62, 0.312], [0.1, 0.62, 0.312], [0.1, 0.78, 0.326], [-0.1, 0.78, 0.326]);
  });
  k.place(mod, f, s, h, d); contact(k, f, s, d, 0.5, h);
}

/** Soft shadow grounding a prop. */
export function contact(k: Kit, f: HeroFrame, s: number, d: number, r: number, h = WALK) {
  k.use({ mat: 'glass-clear', contact: [0.55, 0.4], indoor: 0 }); k.flat(f, s - r, d - r, s + r, d + r, h + 0.012);
}

/** Wall-mounted condenser with fan grille, brackets and lagged pipe. */
export function ac(k: Kit, f: HeroFrame, s: number, h: number, d = 0) {
  const mod = k.mod('ac', (q) => {
    const L = LOCAL;
    q.use(M.ac); q.box(L, -0.42, 0, 0.08, 0.42, 0.6, 0.38, 62);
    q.wall(L, -0.42, 0, 0.42, 0.6, 0.4, [[-0.36, 0.06, 0.12, 0.54]]); q.reveal(L, -0.36, 0.06, 0.12, 0.54, 0.36, 0.4);
    for (let i = 0; i < 5; i++) q.rect(L, -0.35, 0.12 + i * 0.09, 0.11, 0.135 + i * 0.09, 0.405);
    q.rect(L, -0.13, 0.06, -0.11, 0.54, 0.406);
    q.use(M.void); q.rect(L, -0.36, 0.06, 0.12, 0.54, 0.385); q.rect(L, 0.2, 0.4, 0.36, 0.5, 0.405);
    q.use(M.iron);
    for (const x of [-0.32, 0.32]) { q.box(L, x - 0.02, -0.04, 0, x + 0.02, 0, 0.44, 60); q.rod([x, -0.4, 0.01], [x, -0.03, 0.38], 0.015, 3); q.rect(L, x - 0.02, -0.45, x + 0.02, 0, 0.01); }
    q.use(C('#d8d6d0', { wear: 0.3 })); q.rod([0.42, 0.15, 0.2], [0.6, 0.15, 0.06], 0.03, 4); q.rod([0.6, 0.15, 0.06], [0.6, 1.3, 0.06], 0.03, 4);
  });
  k.place(mod, f, s, h, d);
}

/** Double-sided projecting sign. draw(g, w) paints each face in a frame of width w. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, w: number, tile: string, glow: number, edge: HeroSurface, gap = 0.15) {
  const t = 0.07, d0 = gap, d1 = gap + w;
  k.use(edge); k.box(f, s - t, h0, d0, s + t, h1, d1, 63 & ~12);
  if (k.near) for (const y of [h0 + 0.25, h1 - 0.25]) k.box(f, s - 0.02, y, -0.05, s + 0.02, y + 0.05, d0, 60);
  for (const dir of [-1, 1] as const) {
    const g = k.side(f, s + dir * t, d0, d1, dir);
    k.art(g, tile, 0.03, h0 + 0.03, w - 0.03, h1 - 0.03, 0.005, glow);
    k.use(edge); k.wall(g, 0, h0, w, h1, 0.012, [[0.03, h0 + 0.03, w - 0.03, h1 - 0.03]]);
  }
}

/** Fascia signboard with artwork. */
export function board(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d0: number, d1: number, tile: string, glow = 0, edge: HeroSurface = M.steel, col?: Hex) {
  k.use(edge); k.box(f, s0, h0, d0, s1, h1, d1, 60);
  k.art(f, tile, s0, h0, s1, h1, d1, glow, col);
}

/** Sloped canvas awning that sags between its arms, with a rolled front bar and a valance. Returns [front height, front depth]. */
export function awning(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, proj: number, drop: number, surf: HeroSurface, val = 0.22, d0 = 0, scallop = false, roll: HeroSurface = C('#d8d8d4'), art?: [string, string, number]): [number, number] {
  const d1 = d0 + proj, h1 = h - drop, n = k.near ? Math.max(6, Math.round((s1 - s0) / 0.35)) : 1, m = k.near ? 4 : 1;
  const at = (i: number, j: number) => {
    const u = i / n, v = j / m, sag = k.near ? Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.07 + Math.sin(v * Math.PI) * (0.02 + (i % 2) * 0.025) : 0;
    return k.p(f, s0 + (s1 - s0) * u, h - drop * v - sag, d0 + proj * v);
  };
  k.use(surf);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) for (const y of art?.[0] ? [-1] : [1, -1]) k.quadT(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), [0, y, 0]);
  if (art?.[0]) {
    k.use({ mat: 'fabric', sculpt: art[0], wear: 0, glow: art[2], glowColor: '#fff0dc' });
    const pos: Vec3[] = [], uv: [number, number][] = [], idx: number[] = [], l = Math.hypot(proj, drop), nn: Vec3 = [f.n[0] * drop / l, proj / l, f.n[1] * drop / l];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { pos.push(at(i, j)); uv.push([i / n, 1 - j / m]); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q + n + 1, q + n + 2, q + 1, q + n + 1, q + 1, q); }
    k.m.raw(pos, pos.map(() => nn), uv, idx); k.use(surf);
  }
  const back = (a: number, y0: number, b: number, y1: number) => k.quad(k.p(f, b, y0, d1 - 0.005), k.p(f, a, y0, d1 - 0.005), k.p(f, a, y1, d1 - 0.005), k.p(f, b, y1, d1 - 0.005));
  const cut = scallop && k.near ? 0.07 : 0;
  if (art) { k.art(f, art[1], s0, h1 - val + cut, s1, h1, d1, art[2]); k.use(surf); } else k.rect(f, s0, h1 - val + cut, s1, h1, d1);
  back(s0, h1 - val + cut, s1, h1);
  if (cut) {
    const c = Math.round((s1 - s0) / 0.24), w = (s1 - s0) / c;
    for (let i = 0; i < c; i++) {
      const pts = k.oval(s0 + (i + 0.5) * w, h1 - val + cut, w / 2, cut, 5, Math.PI, Math.PI * 2).map(([x, y]) => k.p(f, x, y, d1));
      for (const e of [1, -1]) k.polyT(pts, [f.n[0] * e, 0, f.n[1] * e]);
    }
  }
  if (k.near) {
    if (!cut) { k.use({ ...surf, tint: shade(surf.tint ?? '#808080', 0.8) }); k.box(f, s0, h1 - val - 0.02, d1 - 0.01, s1, h1 - val + 0.01, d1 + 0.01, 49); }
    k.use(roll); k.rod(k.p(f, s0, h1, d1 + 0.01), k.p(f, s1, h1, d1 + 0.01), 0.045, 6);
    k.use(M.alu); k.rod(k.p(f, s0, h, d0 + 0.05), k.p(f, s1, h, d0 + 0.05), 0.05, 6);
    for (const s of [s0 + 0.25, s1 - 0.25]) k.rod(k.p(f, s, h - 0.2, d0), k.p(f, s, h1 - 0.04, d1 - 0.03), 0.022, 4);
  }
  return [h1, d1];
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
  k.use(P('#80685c', 0.45)); k.box(f, s0, ridge - 0.05, dm - 0.14, s1, ridge + 0.16, dm + 0.14);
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

export interface RoomOpts { wall: Hex; floor: Hex; ceil?: Hex; light?: Hex; power?: number; indoor?: number; depth?: number; amb?: number; right?: HeroSurface; left?: HeroSurface; lamps?: 'panel' | 'spot' | 'none' }

/** Room shell behind an opening at depth d, lit in pools that fade with depth. Leaves the kit in indoor mode. */
export function shell(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, top: number, o: RoomOpts): number {
  const dep = o.depth ?? 7, b = d - dep, fl = WALK + 0.03, col = o.light ?? '#ffd2a0', pw = o.power ?? 1.3, amb = +((o.amb ?? 0.3) * 0.6).toFixed(3);
  k.indoor = o.indoor ?? 0.7; k.ambCol = col; k.amb = amb;
  const W: HeroSurface = { mat: 'plaster', tint: o.wall }, n = 3, seg = dep / n;
  for (let i = 0; i < n; i++) {
    const z1 = d - i * seg, z0 = z1 - seg;
    k.use(o.left ?? W); k.quad(k.p(f, s0, fl, z1), k.p(f, s0, fl, z0), k.p(f, s0, top, z0), k.p(f, s0, top, z1));
    k.use(o.right ?? W); k.quad(k.p(f, s1, fl, z0), k.p(f, s1, fl, z1), k.p(f, s1, top, z1), k.p(f, s1, top, z0));
    k.use({ mat: 'granite', tint: o.floor, scale: 1.4, rough: 0.4 }); k.flat(f, s0, z0, s1, z1, fl);
    k.use({ mat: 'plaster', tint: o.ceil ?? '#e4dfd6' }); k.flat(f, s0, z0, s1, z1, top, true);
    if (i) { k.use({ mat: 'plaster', tint: shade(o.ceil ?? '#e4dfd6', 0.92) }); k.box(f, s0, top - 0.2, z1 - 0.12, s1, top, z1 + 0.12, 35); }
    const s = (s0 + s1) / 2, z = z1 - seg * 0.5;
    k.light(k.p(f, s + (i % 2 ? 0.4 : -0.4), top - 0.7, z), col, pw * (1.2 - i * 0.35), 4);
    const kind = o.lamps ?? 'panel';
    if (kind === 'none') continue;
    for (const e of [-0.22, 0.22]) {
      const x = s + e * (s1 - s0), w = kind === 'panel' ? 0.3 : 0.07;
      k.use(C('#c8c4bc')); k.flat(f, x - w - 0.04, z - w - 0.04, x + w + 0.04, z + w + 0.04, top - 0.01, true);
      k.use({ mat: 'emissive', tint: '#fff4e0', glow: 2.4, glowColor: col, indoor: 1 }); k.flat(f, x - w, z - w, x + w, z + w, top - 0.02, true);
    }
  }
  k.amb = +(amb * 0.6).toFixed(3); k.use(W); k.rect(f, s0, fl, s1, top, b);
  // skirting
  k.use(C(shade(o.wall, 0.6))); k.rect(f, s0, fl, s1, fl + 0.1, b + 0.01);
  k.amb = amb;
  return b;
}

/** Pendant lamp hanging from the ceiling. */
export function pendant(k: Kit, f: HeroFrame, s: number, d: number, top: number, drop = 0.7, col: Hex = '#ffc880', r = 0.18, pw = 0) {
  const y = top - drop;
  k.use(M.iron); k.post(f, s, d, 0.008, y, top, 3);
  k.use({ mat: 'bronze', tint: '#b08a50', rough: 0.3 }); k.turn(f, s, d, [[r, y - 0.12], [r * 0.8, y - 0.03], [0.03, y + 0.03]], 10);
  k.use({ mat: 'emissive', tint: '#fff0d0', glow: 3, glowColor: col, indoor: 1 }); k.blob(k.p(f, s, y - 0.13, d), r * 0.6, 0.05, r * 0.6, 6);
  if (pw) k.light(k.p(f, s, y - 0.4, d), col, pw, 3.5);
}

/** Painted shelving or artwork in a shallow frame on a wall. */
export function framed(k: Kit, g: HeroFrame, tile: string, s0: number, h0: number, s1: number, h1: number, glow?: number, frame: HeroSurface = T('#4a3428'), dep = 0.06, col?: Hex) {
  k.use(frame); k.box(g, s0 - 0.04, h0 - 0.04, 0, s1 + 0.04, h1 + 0.04, dep, OUTB);
  k.art(g, tile, s0, h0, s1, h1, dep + 0.008, glow === undefined ? undefined : +(glow * 0.7).toFixed(2), col ?? k.ambCol);
}

/** Shelving against a wall stocked with goods. */
export function shelves(k: Kit, g: HeroFrame, s0: number, s1: number, h0: number, rows: number, wood: HeroSurface, goods: Hex[], step = 0.42) {
  const dep = 0.35, r = k.rng;
  k.use(wood); k.box(g, s0, h0, 0, s1, h0 + 0.06, dep);
  k.box(g, s0, h0, 0, s0 + 0.05, h0 + rows * step, dep); k.box(g, s1 - 0.05, h0, 0, s1, h0 + rows * step, dep);
  for (let i = 0; i < rows; i++) {
    const y = h0 + 0.06 + i * step;
    k.use(wood); k.box(g, s0, y + step - 0.04, 0, s1, y + step, dep, OUTB);
    for (let s = s0 + 0.07; s < s1 - 0.2;) {
      const col = r.pick(goods), w = r.range(0.1, 0.2), hh = r.range(0.45, 0.8) * (step - 0.06), n = 2 + Math.floor(r.next() * 3), z = dep - r.range(0.03, 0.1);
      for (let j = 0; j < n && s + w < s1 - 0.06; j++) {
        k.use(C(col, { rough: 0.7 })); k.box(g, s, y, 0.08, s + w, y + hh, z, 29);
        k.use(C('#e4d8c0')); k.rect(g, s + w * 0.2, y + hh * 0.35, s + w * 0.8, y + hh * 0.65, z + 0.005);
        s += w + 0.01;
      }
      s += r.range(0.01, 0.08);
    }
  }
}

/** Lit glass display case on a counter. */
export function showcase(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, body: HeroSurface, h = 0.8, up = 0.4, tile?: string, frame: HeroSurface = M.alu) {
  const y = WALK + 0.03 + h + 0.05;
  counter(k, f, s0, s1, d0, d1, body, C('#d8d4cc'), h);
  if (tile) { k.use({ mat: 'paint', sculpt: tile, glow: 1.2, glowColor: '#fff0d8' }); if (s1 - s0 >= d1 - d0) k.flat(f, s0, d0, s1, d1, y + 0.01); else k.quad(k.p(f, s1, y + 0.01, d1), k.p(f, s1, y + 0.01, d0), k.p(f, s0, y + 0.01, d0), k.p(f, s0, y + 0.01, d1)); }
  else { k.use(G('#e8dcc8', 0.4, { indoor: 1 })); k.flat(f, s0, d0, s1, d1, y + 0.01); }
  k.use(frame);
  for (const x of [s0, s1 - 0.025]) for (const z of [d0, d1 - 0.025]) k.box(f, x, y, z, x + 0.025, y + up, z + 0.025, 15);
  k.box(f, s0, y + up, d1 - 0.025, s1, y + up + 0.025, d1, 51); k.box(f, s0, y + up, d0, s1, y + up + 0.025, d0 + 0.025, 51);
  k.box(f, s0, y + up, d0, s0 + 0.025, y + up + 0.025, d1, 28); k.box(f, s1 - 0.025, y + up, d0, s1, y + up + 0.025, d1, 28);
  k.use(M.glass); k.box(f, s0, y, d0, s1, y + up, d1, 31);
  return y;
}

/** Stool. */
export function stool(k: Kit, f: HeroFrame, s: number, d: number, col: Hex = '#6a4a34', h = 0.65) {
  const mod = k.mod(`stool${col}${h}${k.amb}`, (q) => {
    q.use(C(col)); q.cyl(0, 0, 0.17, h, h + 0.05, 8);
    q.use(M.iron); for (let i = 0; i < 3; i++) { const a = i * 2.09; q.rod([Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.1, h, Math.sin(a) * 0.1], 0.015, 3); }
  });
  k.place(mod, f, s, WALK + 0.03, d);
}

/** Rattan bistro chair facing +d. */
function chairMod(k: Kit) {
  return k.mod(`chair${k.indoor}${k.amb}`, (q) => {
    const cane = T('#a08060'), weave = Fab('#c4b49c', { wear: 0.2 });
    q.use(weave); q.cyl(0, 0, 0.22, 0.43, 0.47, 10); q.cap(Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.6283) * 0.22, Math.sin(i * 0.6283) * 0.22]), 0.43, true);
    const arc = (i: number, y: number, r: number): Vec3 => { const a = Math.PI * (1.05 + (0.9 * i) / 6); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
    for (let i = 0; i < 6; i++) {
      const A = arc(i, 0.6, 0.22), B = arc(i + 1, 0.6, 0.22), Cc = arc(i + 1, 0.86 - Math.abs(i - 2) * 0.03, 0.27), D = arc(i, 0.86 - Math.abs(i - 3) * 0.03, 0.27);
      q.use(weave); for (const e of [1, -1]) q.quadT(A, B, Cc, D, [A[0] * e, 0, A[2] * e]);
      q.use(cane); q.rod(D, Cc, 0.018, 4);
    }
    q.use(cane);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) q.rod([x * 0.22, 0, z * 0.22], [x * 0.14, 0.45, z * 0.14], 0.02, 4);
    for (const i of [0, 6]) q.rod(arc(i, 0.45, 0.21), arc(i, 0.78, 0.27), 0.018, 4);
    for (const x of [-1, 1]) q.rod([x * 0.26, 0.77, -0.04], [x * 0.2, 0.45, 0.12], 0.018, 4);
  });
}
/** Round bistro table with two rattan chairs. */
export function bistro(k: Kit, f: HeroFrame, s: number, d: number, turn = 0) {
  const mod = k.mod(`bistro${k.indoor}${k.amb}`, (q) => {
    // cups and a plate left on the table
    q.use(C('#ece8e0', { rough: 0.3 })); q.cyl(0.12, 0.08, 0.035, 0.76, 0.85, 6, 0.045); q.cyl(-0.1, -0.12, 0.11, 0.76, 0.775, 8);
    q.use(C('#b88a58')); q.cyl(-0.1, -0.12, 0.05, 0.775, 0.82, 6);
    q.use({ mat: 'marble', tint: '#d8d4cc', rough: 0.5 }); q.cyl(0, 0, 0.34, 0.72, 0.76, 14);
    q.use(M.iron); q.cyl(0, 0, 0.34, 0.7, 0.72, 14, 0.34, false); q.cyl(0, 0, 0.03, 0, 0.7, 6, 0.03, false); q.cyl(0, 0, 0.24, 0, 0.03, 10);
  });
  k.place(mod, f, s, WALK + 0.02, d); if (!k.indoor) contact(k, f, s, d, 0.9);
  for (const e of [0, 2.6]) {
    const a = turn + e, c = Math.cos(a), n = Math.sin(a);
    // chair at offset (c, n), facing back toward the table
    k.place(chairMod(k), hinge(f, s + c * 0.58, d + n * 0.58, -n, c), 0, WALK + 0.02);
  }
}

/** Potted plant built from leaf strips. kind 0 shrub, 1 tall tree, 2 strap leaves. */
export function plant(k: Kit, f: HeroFrame, s: number, d: number, kind: 0 | 1 | 2, v = 0, scale = 1, h = WALK) {
  const mod = k.mod(`plant${kind}_${v}${k.amb}`, (q) => {
    const r = q.rng, pot = ['#9a6a50', '#5a5e5c', '#8a7450', '#4a5468'][(v + kind) % 4];
    q.use(C(pot, { rough: 0.6, wear: 0.3 })); q.lathe(0, 0, [[0.13, 0], [0.2, 0.18], [0.21, 0.36], [0.23, 0.38], [0.23, 0.42], [0.19, 0.42]], 10);
    q.use({ mat: 'soil', tint: '#4a3c30' }); q.cyl(0, 0, 0.19, 0.4, 0.425, 8);
    const leaf = () => q.use(r.pick([M.leaf, M.leaf2, M.leaf3]));
    if (kind === 2) { for (let i = 0; i < 20; i++) { leaf(); q.frond([0, 0.42, 0], i * 2.4, r.range(0.2, 0.5), 0.07, r.range(0.6, 1.1), 0.35, 3); } return; }
    const tall = kind === 1, y0 = tall ? 1.2 : 0.5, y1 = tall ? 2.5 : 1.25;
    if (tall) { q.use(T('#6a5a48')); q.cyl(0, 0, 0.04, 0.4, 2.0, 5, 0.02, false); }
    const n = tall ? 150 : 100;
    for (let i = 0; i < n; i++) {
      const t = r.next(), y = y0 + (y1 - y0) * t, rad = (tall ? 0.55 : 0.4) * Math.sin(Math.PI * (0.15 + t * 0.8)), a = r.next() * 6.28, o = rad * r.range(0.0, 0.8);
      leaf(); q.frond([Math.cos(a) * o, y, Math.sin(a) * o], a + r.range(-0.6, 0.6), r.range(0.2, 0.32), r.range(0.07, 0.1), r.range(0.08, 0.32), 0.2, 2);
    }
  });
  k.place(mod, f, s, h, d, { scale: [scale, scale, scale] }); if (!k.indoor) contact(k, f, s, d, 0.4 * scale, h);
}

/** Small seated stone guardian lion on a plinth, facing +d. */
export function lion(k: Kit, f: HeroFrame, s: number, d: number, col: Hex, scale = 1, h = WALK) {
  const mod = k.mod(`lion${col}`, (q) => {
    q.use({ mat: 'limestone', tint: col, wear: 0.3 });
    q.box(LOCAL, -0.2, 0, -0.26, 0.2, 0.28, 0.26, 31); q.box(LOCAL, -0.22, 0.28, -0.28, 0.22, 0.33, 0.28, 63);
    q.use({ mat: 'limestone', tint: shade(col, 0.85), wear: 0.3 }); q.rect(LOCAL, -0.14, 0.07, 0.14, 0.22, 0.265);
    q.use({ mat: 'limestone', tint: col, wear: 0.3 });
    q.blob([0, 0.48, -0.1], 0.15, 0.16, 0.16, 8); q.blob([0, 0.64, 0.04], 0.13, 0.2, 0.13, 8);
    q.blob([0, 0.88, 0.08], 0.15, 0.14, 0.14, 10); q.blob([0, 0.84, 0.21], 0.09, 0.06, 0.06, 6);
    q.blob([0, 0.78, 0.19], 0.07, 0.03, 0.06, 6);
    // mane curls
    for (let i = 0; i < 9; i++) { const a = -0.6 + i * 0.54; q.blob([Math.cos(a) * 0.15, 0.87 + Math.sin(a) * 0.14, 0.04], 0.05, 0.05, 0.06, 5); }
    for (const x of [-0.09, 0.09]) { q.cyl(x, 0.14, 0.045, 0.33, 0.62, 6, 0.04, false); q.blob([x, 0.36, 0.17], 0.055, 0.04, 0.07, 5); q.blob([x * 1.3, 0.42, -0.08], 0.06, 0.1, 0.12, 6); }
    q.blob([0.1, 0.4, 0.24], 0.07, 0.07, 0.07, 6);
    q.use(C(shade(col, 0.75))); for (const x of [-0.06, 0.06]) q.blob([x, 0.92, 0.205], 0.022, 0.02, 0.015, 4);
    q.blob([0, 0.81, 0.25], 0.05, 0.012, 0.02, 4);
  });
  k.place(mod, f, s, h, d, { scale: [scale, scale, scale] }); contact(k, f, s, d, 0.45 * scale, h);
}

/** Turned vase. */
export function vase(k: Kit, f: HeroFrame, s: number, h: number, d: number, col: Hex, scale = 1) {
  const mod = k.mod(`vase${col}${k.amb}`, (q) => { q.use(C(col, { rough: 0.3 })); q.lathe(0, 0, [[0.07, 0], [0.13, 0.12], [0.12, 0.22], [0.05, 0.3], [0.07, 0.36]], 6); q.use(C(col > '#b' ? '#3e5a94' : shade(col, 0.7))); q.cyl(0, 0, 0.134, 0.13, 0.17, 6, 0.13, false); });
  k.place(mod, f, s, h, d, { scale: [scale, scale, scale] });
}

export function counter(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, body: HeroSurface, top: HeroSurface, h = 1.0) {
  const y = WALK + 0.03;
  k.use(body); k.box(f, s0, y + 0.1, d0, s1, y + h, d1, 15);
  k.use(C('#2a2624')); k.box(f, s0 + 0.04, y, d0 + 0.04, s1 - 0.04, y + 0.1, d1 - 0.04, 15);
  k.use(top); k.box(f, s0 - 0.03, y + h, d0 - 0.03, s1 + 0.03, y + h + 0.05, d1 + 0.03, OUTB);
}

/** Glazed shopfront with mullions. */
export function glazing(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number, frame: HeroSurface, bays: number, transom = 0) {
  k.use(M.glass); k.rect(f, s0, h0, s1, h1, d);
  k.use(frame);
  for (let i = 0; i <= bays; i++) { const s = s0 + ((s1 - s0) * i) / bays; k.box(f, s - 0.035, h0, d - 0.03, s + 0.035, h1, d + 0.04, 13); }
  k.box(f, s0, h0, d - 0.03, s1, h0 + 0.08, d + 0.04, 17); k.box(f, s0, h1 - 0.07, d - 0.03, s1, h1, d + 0.04, 33);
  if (transom) k.box(f, s0, transom, d - 0.03, s1, transom + 0.07, d + 0.04, 49);
}

/** Five-foot way floor and ceiling. */
export function walkway(k: Kit, f: HeroFrame, s0: number, s1: number, depth: number, top: number, floor: HeroSurface = M.walk, ceil: HeroSurface = M.soffit) {
  k.use(floor); k.flat(f, s0, -depth, s1, 0.05, WALK);
  k.use(M.kerb); k.rect(f, s0, -0.4, s1, WALK, 0.05);
  if (k.near) { k.use(ceil); for (let s = s0 + 1.5; s < s1 - 1; s += 1.5) k.box(f, s, top - 0.12, -depth, s + 0.16, top, -0.3, 44); }
  k.use(ceil); k.flat(f, s0, -depth, s1, 0, top, true);
}

