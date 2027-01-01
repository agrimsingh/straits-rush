// The rounded glazed drum at the north corner, with its sign parapet and rooftop aerials.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { letters } from './letters';
import { C, M, paint, sunk, tex, weathered } from './look';
import { ac, Path, rnd, skin, strip, sweep, blue } from './parts';
import { arcA, E, FASCIA, floorAt, GLASS, KA, LEDGE, PYLON, SET, SLAB0, SOFFIT, TOP, W } from './plan';
import { REGIONS } from './regions';

export const drumPath = (n: number) => new Path([E(SLAB0), ...arcA(n), W(PYLON)]);
const NB = 11;
/** Transom heights, as shares of the opening, for alternate columns. */
const TR = [[0.22, 0.58, 0.9], [0.4, 0.74]];
/** Centre of the lettering, a little east of the middle of the arc. */
export const signAt = (P: Path) => SLAB0 - KA.tl + (P.len - (SLAB0 - KA.tl) - (PYLON - KA.tl)) / 2 - 0.2;
export const BAND: [number, number] = [LEDGE + 0.08, TOP - 0.05];

function bay(k: Kit, w: number, v: number) {
  return k.mod(`bay${v}`, (q) => {
    const L = LOCAL, g = -0.18, a = 0.11, b = w - 0.11, cw = (b - a) / 5, y0 = 0.08, y1 = GLASS;
    q.use(M.trim);
    q.box(L, 0, 0, g, a, y1, 0.04, 9); q.box(L, b, 0, g, w, y1, 0.04, 5);
    q.quad(q.p(L, a, y1, g), q.p(L, b, y1, g), q.p(L, b, y1, 0), q.p(L, a, y1, 0));
    q.use(M.frame);
    q.box(L, a, y0, g, b, y0 + 0.07, g + 0.07, 17); q.box(L, a, y1 - 0.07, g, b, y1, g + 0.07, 33);
    q.box(L, a, y0, g, a + 0.05, y1, g + 0.07, 9); q.box(L, b - 0.05, y0, g, b, y1, g + 0.07, 5);
    for (let i = 0; i < 5; i++) {
      const s0 = a + i * cw, s1 = s0 + cw, tr = TR[(i + v) % 2];
      if (i) q.box(L, s0 - 0.035, y0, g, s0 + 0.035, y1, g + 0.08, 13);
      const ys = [0, ...tr, 1].map((t) => y0 + (y1 - y0) * t);
      for (let j = 1; j < ys.length - 1; j++) q.box(L, s0, ys[j] - 0.028, g, s1, ys[j] + 0.028, g + 0.05, 49);
      // Each light is its own pane, so reflections shift slightly from one to the next.
      for (let j = 0; j + 1 < ys.length; j++) {
        const c0 = i / 5, c1 = (i + 1) / 5, r0 = (ys[j] - y0) / (y1 - y0), r1 = (ys[j + 1] - y0) / (y1 - y0);
        q.pane(L, s0, ys[j], s1, ys[j + 1], g, { room: 'office', tint: C.glass, lit: 0, kelvin: 4200, blind: 0, reflect: 0.9, depth: 6, crop: [c0, r0, c1, r1] });
      }
    }
  });
}

/** Top-hung light propped open. */
function openLight(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, g: number, w: HeroWindow) {
  const o = 0.3;
  k.m.window(k.p(f, s0, h0 + 0.08, g + o), k.p(f, s1, h0 + 0.08, g + o), k.p(f, s1, h1, g + 0.09), k.p(f, s0, h1, g + 0.09), w);
  k.use(M.frame);
  k.box(f, s0, h0 + 0.05, g + o - 0.03, s1, h0 + 0.1, g + o + 0.03, 61);
  for (const s of [s0, s1]) k.stick(f, [s, h0 + 0.08, g + o], [s, h1, g + 0.09], 0.025, 4);
}

/** Raised outline of one framed panel on the curved fascia. */
function panel(k: Kit, Q: Path, y0: number, y1: number) {
  const t = 0.06, o = 0.06;
  k.use(M.trim);
  sweep(k, Q, [[0, y0], [o, y0 + 0.015], [o, y0 + t], [0, y0 + t + 0.015]]);
  sweep(k, Q, [[0, y1 - t - 0.015], [o, y1 - t], [o, y1 - 0.015], [0, y1]]);
  for (const s of [t / 2, Q.len - t / 2]) k.box(Q.tan(s, 0, 1), 0.5 - t / 2, y0 + 0.01, 0, 0.5 + t / 2, y1 - 0.01, o - 0.004, 13);
}

export function drum(k: Kit) {
  const n = [32, 16, 7][k.lod], P = drumPath(n), G = new Path(P.off(-SET)), bw = G.len / NB;
  const mid = signAt(P), centre = mid + 0.2;

  // Ground-floor fascia with three framed panels.
  k.use(tex()); k.mapped(REGIONS.fascia, [0, SOFFIT, P.len, FASCIA], () => skin(k, P, SOFFIT + 0.04, FASCIA - 0.04));
  k.use(M.trim);
  if (k.near) {
    sweep(k, P, [[-0.04, SOFFIT], [0, SOFFIT + 0.04]], false);
    sweep(k, P, [[0, FASCIA - 0.04], [-0.04, FASCIA], [-SET - 0.2, FASCIA]]);
    for (let i = -1; i <= 1; i++) panel(k, P.cut(centre + i * 4.3 - 2.08, centre + i * 4.3 + 2.08), SOFFIT + 0.12, FASCIA - 0.12);
  } else if (!k.far) {
    skin(k, P, SOFFIT, SOFFIT + 0.04); sweep(k, P, [[0, FASCIA - 0.04], [0, FASCIA], [-SET - 0.2, FASCIA]], false);
  }

  // Three storeys of glazing.
  for (let fl = 0; fl < 3; fl++) {
    const y = floorAt(fl), top = fl < 2 ? floorAt(fl + 1) - 0.08 : LEDGE - 0.08;
    for (let i = 0; i < NB; i++) {
      const f = G.chord(i * bw, (i + 1) * bw), r = rnd(), w = blue();
      if (k.near) {
        const bl = r.chance(0.15) ? r.int(0, 16) : -1;
        k.put(bay(k, 2.3, (i + fl) % 2), f, 0, y, 0, { scale: [f.len / 2.3, 1, 1], win: (_, j) => ({ seed: w.seed, blind: j === bl ? 0.7 : 0 }) });
        if ((fl === 2 && i === 3) || (fl === 0 && i === 1) || (fl === 1 && i === 8)) {
          const sc = f.len / 2.3, cw = ((2.3 - 0.22) / 5) * sc, c = (i + fl) % 2 ? 2 : 1, s0 = 0.11 * sc + c * cw;
          openLight(k, f, s0 + 0.035, s0 + cw - 0.035, y + 0.08 + (GLASS - 0.08) * 0.4, y + 0.08 + (GLASS - 0.08) * 0.74, -0.18, w);
        }
        // Close the wedge between neighbouring piers.
        k.use(M.trim); k.rect(G.tan(i * bw, 0.05, 0.26), 0, y, 0.26, y + GLASS, 0);
      } else if (!k.far) {
        k.use(M.trim); k.box(f, -0.11, y, -0.2, 0.11, y + GLASS, 0.04, 13);
        k.pane(f, 0, y, f.len, y + GLASS, -0.14, { ...w, bars: [5, 3], frameColor: '#a8a69e' });
      } else if (i % 2 === 0) {
        const q = G.chord(i * bw, Math.min(NB, i + 2) * bw);
        k.pane(q, 0, y, q.len, y + GLASS, 0.05, { ...w, cell: [bw, GLASS], litShare: 0, bars: [5, 3], frame: [0.12, 0.05], frameColor: '#b8b4aa' });
      }
    }
    const sp = -SET + (k.far ? 0.05 : 0);
    if (fl === 2) { k.use(tex()); k.mapped(REGIONS.spandrel, [0, y + GLASS, P.len, top], () => skin(k, P, y + GLASS, top, sp)); }
    else { k.use(sunk(M.cream, 0.8)); skin(k, P, y + GLASS, top, sp); }
    // Thin projecting ledge with a yellow edge over a duller soffit.
    const L = fl < 2 ? floorAt(fl + 1) : LEDGE;
    k.use(M.under); sweep(k, P, [[-SET, L - 0.1], [-0.02, L - 0.05]], false);
    k.use(M.yellow);
    if (k.near) sweep(k, P, [[-0.02, L - 0.05], [0.02, L - 0.03], [0.02, L + 0.06], [0, L + 0.08]], false);
    else sweep(k, P, [[0.0, L - 0.05], [0.0, L + 0.08]], false);
    if (!k.far) { k.use(weathered(M.cream, 0.4)); strip(k, P, -SET - 0.2, 0, L + 0.08); }
  }
  if (k.near) {
    for (const [i, fl, o] of [[0, 0, 0.7], [0, 0, 1.7], [9, 1, 1.2], [10, 2, 1.0], [10, 0, 0.8], [8, 2, 1.3]]) ac(k, G.chord(i * bw, (i + 1) * bw), o, floorAt(fl) + (fl ? 0.08 : 0), 0.12);
  }

  // Sign parapet.
  const pd = -0.12;
  k.use(tex()); k.mapped(REGIONS.band, [0, BAND[0], P.len, BAND[1]], () => skin(k, P, BAND[0], BAND[1], pd, 0.6));
  k.use(M.cream);
  sweep(k, P, k.far ? [[pd, BAND[1]], [pd - 0.3, BAND[1]]] : [[pd, BAND[1]], [pd - 0.05, TOP], [pd - 0.3, TOP], [pd - 0.3, LEDGE + 0.6]], true);
  k.use(M.deck); k.cap([...P.off(-0.4), W(PYLON, 11.5), E(SLAB0, 5.5)], LEDGE + 0.6);
  const on = (s: number): [HeroFrame, number] => [P.tan(s, pd, 2), 1];
  letters(k, on, mid, 18.85, 0.07, 'FAIRFIELD METHODIST CHURCH', { size: 0.7, width: 13.0, color: C.blue, face: 'bold', stretch: 0.92, depth: 0.07 });
  letters(k, on, mid, 18.0, 0.05, '衛理公會花菲教堂', { size: 0.64, width: 7.8, color: C.red, face: 'han' });
  if (k.near) {
    // Floodlights wash the middle of the sign band and leave its ends dim.
    for (const o of [-4.2, -1.4, 1.4, 4.2]) {
      const f = P.tan(mid + o, 0, 1);
      k.light(k.p(f, 0.5, LEDGE + 0.7, 2.6), '#c4d4ff', 1.7, 8, [-f.n[0], 0.4, -f.n[1]], 0.65);
    }
  }

  // Rooftop aerials.
  if (!k.far) {
    const r = rnd();
    for (let i = 0; i < 16; i++) {
      const s = 1.5 + ((P.len - 3) * i) / 15 + r.range(-0.4, 0.4), f = P.tan(s, -0.9 - r.range(0, 1.2), 1), h = TOP + r.range(1.2, 2.8);
      k.use(M.alu); k.post(f, 0.5, 0, 0.05, LEDGE + 0.6, h + 0.3, k.near ? 6 : 3, 0.05, false);
      if (i % 3 !== 1) {
        k.use(paint('#c9c9c4', { rough: 0.5, wear: 0.3 }));
        const tall = i % 4 === 0 ? 1.9 : 1.2;
        k.box(f, 0.3, h - tall, 0.08, 0.7, h, 0.24, k.near ? 63 : 1);
        if (k.near && i % 2) k.box(f, -0.25, h - tall - 0.5, 0.0, 0.1, h - 0.6, 0.14, 63);
      }
      if (k.near && i % 5 === 2) k.stick(f, [0.5, h - 0.4, 0], [0.5, h + 0.1, 1.6], 0.035, 4);
    }
  }
}
