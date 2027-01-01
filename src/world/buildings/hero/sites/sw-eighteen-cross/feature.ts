// The entrance pier on Cross Street and the two chamfered corners.
import type { HeroFrame, HeroSurface } from '../../api';
import { pier, spike } from './clad';
import { profN, roll } from './kit';
import type { Kit, Prof } from './kit';
import { LAY } from './layout';
import * as L from './look';
import { CORNER_E, CORNER_W, SOF_HI, TOP } from './plan';
import { lit, mapOf, sweep, trect } from './skin';
import { Sheet, arcV, clamp01, even, evenWall, face4, steps, tapered } from './stripes';
import type { Stripes } from './stripes';
import { TUNE } from './tune';

const finsOf = (tint: string, glow: number, o: Partial<HeroSurface> = {}, k = 0.6): Stripes =>
  ({ base: { mat: 'paint', tint, rough: 0.5, detail: 0.1, weather: 0.3, glow, glowColor: TUNE.wash, ...o }, k });

/** Screen of upright fins. */
export function fins(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch: number, S: Stripes, fill = 0.8) {
  if (k.far) { k.use(S.base).rect(f, s0, h0, s1, h1, d); return; }
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  evenWall(k, f, S, fill, s0, h0, s1, h1, (s1 - s0) / n, d);
}

const E = LAY.ENTRY;
const entryW = (h: number) => E.stem + (E.hw + 0.05 - E.stem) * clamp01((h - E.h0) / (E.h1 - E.h0)) ** 1.7;

/** Tall finned pier whose two green blades close to a central stem over the car park ramp. */
export function entrancePier(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const c = (s0 + s1) / 2, { top, foot, h0, h1 } = E, d = TUNE.pier - 0.06, rec = 0.12;
  const fin = finsOf('#a89580', TUNE.entry * 0.25, { wash: [L.GY + 20, 8], glowColor: TUNE.wash }, 0.7);
  if (k.far) {
    k.use(L.WOOD_FAR).rect(f, s0, foot, s1, top, d);
    k.use(L.GREEN_FAR);
    k.shape(f, [[s0, foot], [c - E.stem, foot], [c - E.stem, h0], [s0, h1]], d + 0.05); k.shape(f, [[c + E.stem, foot], [s1, foot], [s1, h1], [c + E.stem, h0]], d + 0.05);
  } else {
    const M = mapOf('entry', s0, s1 - s0), surf = lit('entry', TUNE.entry, TUNE.wash, { tint: L.GREENC });
    // the foot rolls under like the bays either side
    const bend = roll(foot, E.r, -E.r, foot + E.r + 0.01, k.near ? 5 : 2).slice(0, -1), V = arcV([...bend, [0, top]]);
    const at = (q: number): Prof => [...bend.map(([b, h]): [number, number] => [b + q, h]), [q, top]];
    k.use(surf); sweep(k, f, at(d - rec), s0, s1, M, V);
    if (k.near) {
      // the blades stand proud of the fins
      const hs = steps(h0, h1, 20);
      for (const sd of [-1, 1] as const) {
        const edge = sd < 0 ? s0 : s1, inner = (h: number) => Math.min(s1, Math.max(s0, c + sd * (entryW(h) + 0.12)));
        const P: Prof = [...bend.map(([b, h]): [number, number] => [b + d, h]), ...hs.map((h): [number, number] => [d, h])];
        const W = [...V.slice(0, bend.length), ...hs];
        const sh = new Sheet();
        sh.patch(P.length, 2, (i, j) => {
          const [q, h] = P[i], x = (j === 0) === (sd < 0) ? edge : inner(h), [nd, nh] = profN(P, i);
          return [k.p(f, x, h, q), [f.n[0] * nd, nh, f.n[1] * nd], [M.u(x), M.v(W[i])]];
        });
        k.use(surf); sh.emit(k);
        const Q2 = P.slice(bend.length - 1);
        k.use({ ...L.LED, glow: TUNE.led * 0.7 }).rib(f, Q2, (i) => { const x = inner(Q2[i][1]); return sd < 0 ? [x - 0.08, x + 0.02] : [x - 0.02, x + 0.08]; }, 0.03, true, 0, undefined, -rec);
      }
    }
  }
  for (const sd of [-1, 1] as const) {
    const edge = sd < 0 ? s0 : s1;
    k.use(L.GREEN_J).jamb(f, edge, foot, h1, -4, d - E.r, sd); k.jamb(f, edge, foot + E.r, h1, -4, d, sd);
    // the flanks above the roof carry the same fins
    const g = k.side(f, edge, -4, d - rec, sd);
    fins(k, g, 0, g.len, h1 - 0.2, top, 0, E.pitch, fin, 0.72);
    pier(k, f, edge, foot, 3.6, { flare: [3.0, 6.4] });
  }
  k.use(L.ROOF).flat(f, s0, s1, -4, d - rec, top);
  k.use(L.PLANT).quad(k.p(f, s1, 22, -4), k.p(f, s0, 22, -4), k.p(f, s0, top, -4), k.p(f, s1, top, -4));
  k.use(L.CEIL).flat(f, s0, s1, -14, d - E.r, foot, true);
  // ramp into the basement
  if (k.far) { k.use(L.SHADE).rect(f, s0, 0, s1, foot); return; }
  k.use(L.ASPHALT).quadT(k.p(f, s0, 0.08, 0.3), k.p(f, s1, 0.08, 0.3), k.p(f, s1, -1.5, -14), k.p(f, s0, -1.5, -14), [0, 1, 0]);
  k.use(L.SHADE).rect(f, s0, -1.5, s1, foot, -14);
  k.use(L.STONE_B).jamb(f, s1, -1.5, foot, -14, 0, -1);
  if (k.near) {
    // a recessed, dimly washed panel wall with a dark doorway, as photographed
    const wallS = lit('drivewall', 0.22, TUNE.wash, { mat: 'timber', tint: '#6a5848' }), WM = { u: (s: number) => s, v: (h: number) => h / foot };
    const g = k.side(f, s0, -14, 0, 1);
    k.use(L.SHADE).rect(g, 0, -1.5, g.len, 0);
    k.use(L.GREEN_SIDE).rect(g, 0, 0, 1.2, foot);
    k.use(wallS); trect(k, g, 1.2, 0, 4.4, foot, 0, WM); trect(k, g, 6.0, 0, 9, foot, 0, WM);
    k.use(L.SHADE).rect(g, 4.4, 0, 6.0, foot, -0.4); k.rect(g, 9, 0, g.len, foot);
    k.use(L.FRAME).reveal(g, 4.4, 0, 6.0, foot, -0.4, 0);
    k.use(wallS); trect(k, f, s0, 0, c, foot, -9, WM);
    k.use(L.SHADE).jamb(f, c, -1.5, foot, -14, -9, 1);
    k.use(L.LAMP); for (const z of [-1.8, -5, -8, -11]) k.flat(f, c - 2.5, c + 2.5, z - 0.08, z + 0.08, foot - 0.03, true);
    k.use(L.LOUVRE).rect(f, c, 0, s1, foot, -13.9);
    k.light(k.p(f, c + 1.5, foot - 0.6, -10), L.LAMPW, 0.8, 8);
  } else k.use(L.STONE_B).jamb(f, s0, -1.5, foot, -14, 0, 1);
  // side screens stepping back behind the pier
  const screen = (a: number, b: number, hi: number, q: number, pitch: number, S: Stripes, fill: number) => {
    fins(k, f, a, b, 22.5, hi, q, pitch, S, fill);
    for (const [x, dir] of [[a, -1], [b, 1]] as const) { const g = k.side(f, x, -8.5, q, dir); fins(k, g, 0, g.len, 22.5, hi, 0, pitch, S, fill * 0.9); }
    k.use(L.ROOF).flat(f, a, b, -8.5, q, hi);
    k.use(L.PLANT).quad(k.p(f, b, 22.5, -8.5), k.p(f, a, 22.5, -8.5), k.p(f, a, hi, -8.5), k.p(f, b, hi, -8.5));
  };
  screen(s0 - 5.5, s0, 30.5, -1.6, E.pitch, fin, 0.8);
  screen(s1, s1 + 9, 31, -1.8, 0.4, finsOf('#a4a4a2', TUNE.entry * 0.8, { glowColor: TUNE.wash }, 0.55), 0.65);
  // small timber canopy on the roof terrace
  k.use(L.WOOD).box(f, s0 - 12.5, 24.6, -7, s0 - 6.5, 25.0, -3.5, 61);
  k.use(L.WOOD_IN).box(f, s0 - 12, 22.8, -7, s0 - 7, 24.6, -5, 13);
}

/** Southeast chamfer: a bundle of timber ribs flaring into the rolled soffit, lit in two wings at night. */
export function cornerEast(k: Kit) {
  const f = CORNER_E, w = f.len, c = w / 2, n = 20, p = w / n, r = 1.6, back = 5;
  if (k.far) {
    k.use(L.MIX_FAR).rect(f, 0, SOF_HI, w, 13.5); k.use(L.GREEN_FAR).rect(f, 0, 13.5, w, TOP);
    k.use({ ...L.WOOD_FAR, glow: 0.6, glowColor: TUNE.amber }); k.rect(f, 2 * p, 13.5, 8 * p, TOP, 0.1); k.rect(f, 12 * p, 13.5, 18 * p, TOP, 0.1);
    k.use(L.STONE_B).rect(f, 0, 4.6, w, SOF_HI, -0.5); k.pane(f, 0, 0, w, 4.6, -0.5, L.shopGlass(61, 0.45, { room: 'lobby' }));
    return;
  }
  const S = L.clad(SOF_HI, 3, TUNE.clad * 0.7);
  const prof = roll(SOF_HI, r, -back, 11.8, k.near ? 7 : 2), V = arcV(prof);
  even(k, f, S, 0.7, prof, 0, 0, w, p, 0.05, V);
  // foot of the light at each cell
  const foot = (i: number) => 12.2 + 3.0 * Math.exp(-Math.max(Math.abs((i + 0.5) * p - c) - 0.9, 0) / 1.3);
  // the dark core between the wings carries timber to the parapet
  even(k, f, S, 0.6, [[0, 11.8], [0, TOP]], 0, 8 * p, 12 * p, p, 0.05, [11.8, TOP]);
  for (let i = 0; i < n; i++) {
    if (i >= 8 && i < 12) continue;
    const t = foot(i), x0 = i * p, x1 = x0 + p;
    if (t > 11.81) even(k, f, S, 0.7, [[0, 11.8], [0, t]], 0, x0, x1, p, 0.05, [11.8, t]);
    tapered(k, f, S, 0, x0, x1, t, t + 2.2, p, (h) => spike(h, t, t + 2.2, 0.7, 0.05), k.near ? 6 : 2, 0.05, L.fade);
    k.use({ ...L.GREEN, joints: [p, 2.4, 0.03, 0.4] }); face4(k, f, x0, t + 2.2, x1, TOP, 0.05, 0, 17);
  }
  // two wings of raised light lines whose feet sweep outward
  k.use({ ...L.LED, glow: TUNE.led * TUNE.corner });
  for (let i = 2; i < 18; i++) {
    if (i >= 8 && i < 12) continue;
    const x = (i + 0.5) * p, sg = x < c ? -1 : 1, t = foot(i) - 0.3;
    const hs = k.near ? [0, 0.4, 0.9, 1.5, 2.3, TOP - t] : [0, 1.2, TOP - t];
    const off = k.near ? [0.26, 0.16, 0.09, 0.03, 0, 0] : [0.2, 0.05, 0], wd = k.near ? [0.03, 0.05, 0.06, 0.06, 0.06, 0.06] : [0.05, 0.07, 0.07];
    const q: Prof = hs.map((h) => [0, t + h]);
    k.rib(f, q, (m) => [x + sg * off[m] - wd[m], x + sg * off[m] + wd[m]], 0.13, k.near, 0, undefined, 0.05);
  }
  // plain posts close the joints with the neighbouring faces
  k.use(L.GREEN).box(f, w - 0.12, SOF_HI + r, -0.4, w + 0.04, TOP, 0.1, 13);
  if (k.near) {
    k.use(L.GREEN_IN).flat(f, 0, w, -0.5, 0.08, TOP);
    k.use(L.LAMP); for (let i = 2; i < n; i += 4) k.flat(f, i * p - 0.06, i * p + 0.06, -2.8, -2.2, SOF_HI - 0.08, true);
  }
}

/** Southwest chamfer: timber above and below a wraparound window, carrying the 18 CROSS mark. */
export function cornerWest(k: Kit) {
  const f = CORNER_W, w = f.len, sof = 4.6, r = 1.6;
  const lo: [number, number] = [7.8, 11.0];
  if (k.far) { k.use(L.WOOD_FAR).rect(f, 0, sof, w, TOP); k.pane(f, 0.3, lo[0], w - 0.3, lo[1], 0.05, L.glass(77)); k.pane(f, 0, 0, w, sof, -0.5, L.shopGlass(95, 0.5, { room: 'shop' })); return; }
  const prof = roll(sof, r, -3, lo[0], k.near ? 6 : 2);
  k.use(L.GREEN_IN).reveal(f, 0.2, lo[0], w - 0.2, lo[1], -0.2, 0.1);
  k.pane(f, 0.2, lo[0], w - 0.2, lo[1], -0.2, L.glass(77, 0.2, { kelvin: 3500 }));
  k.use(L.FRAME); for (let i = 1; i < 4; i++) k.box(f, (i * w) / 4 - 0.03, lo[0], -0.2, (i * w) / 4 + 0.03, lo[1], -0.14, 13);
  k.use(L.GREEN).box(f, 0, lo[0], -0.3, 0.2, lo[1], 0.1); k.box(f, w - 0.2, lo[0], -0.3, w, lo[1], 0.1);
  k.flat(f, 0, w, -0.5, 0.1, TOP);
  const S = finsOf(L.WOODC, 0.12), p = w / 14;
  even(k, f, S, 0.8, prof, 0, 0, w, p);
  evenWall(k, f, S, 0.8, 0, lo[1], w, TOP, p, 0);
  mark(k, f, w * 0.55, 12.6, 3.0, 0.12, true);
}

/** Crown screen washed from below. */
export function crownRun(k: Kit, f: HeroFrame, h0: number, h1: number) {
  if (k.far) { k.use(L.paint('#5c5a5a', { rough: 0.6 })).rect(f, 0, h0, f.len, h1); return; }
  const S: Stripes = { base: { mat: 'paint', tint: '#8a8078', rough: 0.5, detail: 0.1, glow: TUNE.crown, glowColor: TUNE.amber, wash: [L.GY + h0 + 0.7, 1.8] }, k: 0.7 };
  fins(k, f, 0, f.len, h0, h1, -0.1, 0.45, S, 0.62);
}

/** The 18 CROSS emblem: a square and a crossed rectangle in outline. */
export function emblem(k: Kit, f: HeroFrame, s: number, h: number, z: number, d: number) {
  const t = z * 0.09;
  k.use({ mat: 'paint', tint: '#f2f2ee', rough: 0.4, glow: 1.0, glowColor: '#fff4e4', bounce: 0.5 });
  const bar = (a: number, b: number, c: number, e: number) => k.box(f, s + a * z, h + b * z, d - 0.06, s + c * z, h + e * z, d, 61);
  const u = t / z;
  for (const [a, c] of [[0, 0.8], [1.0, 2.8]]) { bar(a, 0, c, u); bar(a, 1 - u, c, 1); bar(a, 0, a + u, 1); bar(c - u, 0, c, 1); }
  const diag = (a: number, b: number, c: number, e: number) => k.shape(f, [[s + a * z, h + (b - u / 2) * z], [s + c * z, h + (e - u / 2) * z], [s + c * z, h + (e + u / 2) * z], [s + a * z, h + (b + u / 2) * z]], d);
  diag(1.05, 0.08, 2.75, 0.92); diag(1.05, 0.92, 2.75, 0.08);
}

export function mark(k: Kit, f: HeroFrame, c: number, h: number, w: number, d: number, stacked = false) {
  if (k.far) return;
  if (stacked) {
    const z = w / 3.2;
    emblem(k, f, c - 1.4 * z, h + w * 0.3, z, d);
    k.sign(f, c - w / 2, h, c + w / 2, h + w * 0.24, d, '18 CROSS', '#f4f4f0', 1.0, 'condensed');
  } else {
    const z = w * 0.13;
    emblem(k, f, c - w / 2, h, z, d);
    k.sign(f, c - w / 2 + z * 3.1, h - z * 0.05, c + w / 2, h + z * 1.05, d, '18 CROSS', '#f4f4f0', 1.0, 'condensed');
  }
}
