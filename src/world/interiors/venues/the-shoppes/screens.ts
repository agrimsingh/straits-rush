import { Rng } from '../../../../core/rng';
import { decal, face, type Kit, type Light, P, S } from './geo';
import * as L from './layout';
import type { P2 } from './layout';
import * as props from './props';
import type { Signs } from './signs';

const FRONTS: [string, number, number, number][] = [
  ['MONTBLANC', 0x1c1c1e, 0xb8b4ac, 0x2a3a5a], ['PANERAI', 0x3a2e26, 0xa89880, 0x6a4a30], ['MARNI', 0xa04a30, 0xc4b4a0, 0x2a6a5a],
  ['GENTLE MONSTER', 0x5a5a5a, 0xa0a09c, 0x303030], ['ALEXANDER McQUEEN', 0x2c2c30, 0xb0aca8, 0x7a1a24],
];

/**
 * Closed shopfronts beside the galleria, behind the wider entrance front of the landmark, which
 * hides its own stand-in frontage while the venue is loaded.
 */
export function* screens(k: Kit, signs: Signs) {
  const b = k.a, knee = L.footprint()[1], r = new Rng('shoppes-screens');
  let n0 = 0;
  function* run(a: P2, c: P2, out: P2, shops: boolean) {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    let rot = Math.atan2(-(c[1] - a[1]), c[0] - a[0]), o = a;
    if (Math.sin(rot) * out[0] + Math.cos(rot) * out[1] < 0) { rot += Math.PI; o = c; }
    const n = Math.max(1, Math.round(len / (shops ? 6 : 3.2))), w = len / n;
    yield* k.steps(o[0], 0, o[1], rot, (function* () {
      const back = shops ? -1.3 : 0;
      b.use(S(0x9d9486, 0.5, P.stone)); face(b, [0, L.F0, back - 0.05], [len, L.F0, back - 0.05], [len, 12.8, back - 0.05], [0, 12.8, back - 0.05], [0, 0, 1]);
      if (shops) face(b, [0, L.F1, 0], [len, L.F1, 0], [len, 12.8, 0], [0, 12.8, 0], [0, 0, 1]);
      for (let i = 0; i < n; i++) {
        const x0 = i * w, x1 = x0 + w;
        yield;
        // upper storey: framed windows between fins
        const m = Math.max(1, Math.round(w / 3));
        for (let j = 0; j < m; j++) {
          const p0 = x0 + (j * w) / m + 0.25, p1 = x0 + ((j + 1) * w) / m - 0.25, pm = (p0 + p1) / 2;
          for (const [u0, u1] of [[L.F1 + 1.9, L.F1 + 4.7], [L.F1 + 5.2, L.F1 + 7.6]]) {
            b.use(S(0x3a322a, 0.4, P.metal, 0.5)).box(p0 - 0.08, u0 - 0.08, 0, p1 + 0.08, u1 + 0.08, 0.06, 'z');
            b.box(pm - 0.03, u0, 0, pm + 0.03, u1, 0.14, 'zyY');
            b.use(S([0xc8a078, 0xb8a898, 0xc09070, 0xa8a8a0][(i + j) % 4], 0.2, P.window));
            face(b, [p0, u0, 0.08], [p1, u0, 0.08], [p1, u1, 0.08], [p0, u1, 0.08], [0, 0, 1], [0, 0, 2.6, 2.8]);
          }
          b.use(S(0xb0aca4, 0.5, P.grain)).box(p0 - 0.3, L.F1, 0, p0 - 0.2, 12.6, 0.4, 'z');
        }
        if (!shops) {
          b.use(S(0xc0a080, 0.2, P.window)); face(b, [x0 + 0.3, L.F0 + 0.3, 0.06], [x1 - 0.3, L.F0 + 0.3, 0.06], [x1 - 0.3, L.F0 + 3.2, 0.06], [x0 + 0.3, L.F0 + 3.2, 0.06], [0, 0, 1], [0, 0, 2.6, 2.8]);
          continue;
        }
        const [name, fas, wall, acc] = FRONTS[n0++ % FRONTS.length], y = L.F0, H = 3.0, q0 = x0 + 0.35, q1 = x1 - 0.35, xm = (x0 + x1) / 2;
        b.use(S(fas, 0.4, P.stone));
        b.box(x0, y, back, q0, y + H, 0.1, 'yY'); b.box(q1, y, back, x1, y + H, 0.1, 'yY'); b.box(x0, y + H, back, x1, L.F1 - L.SLAB, 0.1, 'Y');
        b.box(q0, y, -0.1, q1, y + 0.25, 0.1, 'y');
        const lab = signs.text(name, 'grotesk', 600, 0.08), sh = Math.min(0.42, (w - 1.2) / lab.aspect);
        k.t.light = [0, 1, 1.6, 0.3]; k.t.use(S(0xf0e2c8, 0.4, 31, 0, 1.3)); decal(k.t, lab.rect, xm, y + H + 0.18, 0.12, sh * lab.aspect, sh); k.t.light = null;
        const lit: Light = [0, 1, 2.0, 0.3];
        b.light = lit;
        b.use(S(wall, 0.7, P.plaster, 0, 0.25)); face(b, [q0, y, back], [q1, y, back], [q1, y + H, back], [q0, y + H, back], [0, 0, 1]);
        b.use(S(0x8a8074, 0.3, P.marble)); face(b, [q0, y + 0.25, 0], [q1, y + 0.25, 0], [q1, y + 0.25, back], [q0, y + 0.25, back], [0, 1, 0]);
        b.use(S(acc, 0.5, P.wood)).tint(acc, 0.6); for (let q = -1.2; q <= 1.21; q += 0.2) b.box(xm + q - 0.05, y + 0.25, back, xm + q + 0.05, y + H, back + 0.06, 'zyY');
        b.use(S(0xffe0b8, 0.5, 0, 0, 2)); face(b, [q0 + 0.2, y + H - 0.01, -0.5], [q1 - 0.2, y + H - 0.01, -0.5], [q1 - 0.2, y + H - 0.01, -0.4], [q0 + 0.2, y + H - 0.01, -0.4], [0, -1, 0]);
        props.lod.hi = false;
        const cnt = Math.max(1, Math.floor((q1 - q0) / 1.4));
        for (let j = 0; j < cnt; j++) {
          const px = q0 + ((j + 0.5) * (q1 - q0)) / cnt, col = [acc, 0x1e1e20, 0xc8b8a0][j % 3];
          if (j % 2 === 0) props.mannequin(b, px, y + 0.25, -0.7, r.range(-0.4, 0.4), col, acc, j % 4 === 0, j + i);
          else { b.use(S(0xcfc7ba, 0.4, P.marble)).cube(px, y + 0.25, -0.7, 0.5, 0.8, 0.5, 'y'); props.handbag(b, px, y + 1.05, -0.7, acc, 1.3, (i + j) % 6); }
        }
        props.lod.hi = true;
        b.light = null;
        k.g.use(S(0x9fb0b0)); k.g.light = [0.1, 0.05, 0.5, 0.3]; k.g.quad([q0, y + 0.25, 0], [q1, y + 0.25, 0], [q1, y + H, 0], [q0, y + H, 0]); k.g.light = null;
      }
      b.use(S(0xb0aca4, 0.5, P.grain)).box(0, L.F1 - L.SLAB, back, len, L.F1, 0.15, 'z');
      if (shops) { b.use(S(0x9d9486, 0.5, P.stone)); for (const x of [0, len]) b.box(x - 0.1, L.F0, back - 0.1, x + 0.1, 12.8, 0.1, 'y'); }
    })());
  }
  // Point on the landmark's front line, `o` metres behind it.
  const G = (t: number, o: number): P2 => { const [A, B] = L.GLASS, l = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l; return [A[0] + ux * t - uz * o, A[1] + uz * t + ux * o]; };
  const out: P2 = [-0.52, -0.86];
  yield* run(G(0.8, 1.4), G(18.6, 1.4), out, true);
  yield* run(G(18.6, 1.4), [L.FC - 0.05, L.frontZ(L.FC) + 0.3], [0.86, 0.52], false);
  yield* run([knee[0] + 0.1, knee[1] + 0.25], [L.XE, L.frontZ(L.XE) + 0.25], [0.9, -0.44], false);
  yield* run(G(0.8, 1.4), [-17.5, 41.5], [-0.8, 0.6], false);
}
