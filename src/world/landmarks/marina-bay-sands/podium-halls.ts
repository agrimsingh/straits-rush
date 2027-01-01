import { rng, type MeshBuilder } from '../_kit/kit';
import { coreOf } from './podium-front';
import { dir3, dist2, face, faceUV, mix2, mix3, neg, off2, patch, range, UP, up3, type P2, type P3 } from './podium-geo';
import type { Mats } from './podium-mats';
import { APRON_Y, apronAt, BASE, crownY, stationH, waveY, type Hall } from './podium-plan';

/** Wave roofs, clerestories and the concave apron of one hall. */
export function hall(b: MeshBuilder, M: Mats, H: Hall, idx: number) {
  const { ribs, apron, h } = H, n = h.length;
  const skip = b.lod === 2 ? 3 : 1, east = b.lod < 2 ? H.top - 0.5 : BASE;
  b.shade({ ao: 0.85 }, () => b.extrude(M.wall, b.lod < 2 ? coreOf(H, idx) : H.body, -3, BASE, { top: M.deck, smooth: 20 }));
  const R = rng(idx + 5);
  const V = range(0, 1, b.pick(14, 6, 3));
  const west0 = dir3(ribs[4][1], ribs[4][0]);

  for (let i = 0; i < n; i += skip) {
    const j = Math.min(n, i + skip), hh = h[i];
    const [a0, a1] = ribs[i], [c0, c1] = ribs[j];
    const at = (u: number, t: number) => mix2(mix2(a0, a1, t), mix2(c0, c1, t), u);
    const dir = h[Math.min(n - 1, i + 1)] >= hh ? 1 : -1;
    const Y = (u: number, t: number) => waveY(hh, t) + dir * (u - 0.5) * 3.4;
    const span = dist2(a0, a1), wid = (dist2(a0, c0) + dist2(a1, c1)) / 2;
    const west = dir3(a1, a0), along = dir3(at(0, 0.5), at(1, 0.5));
    const g = (i % 3 === 1 ? 0.45 : 1.0) + R() * 0.4;
    const P = (u: number, t: number, dy = 0) => up3(at(u, t), Y(u, t) + dy);

    // Fixtures line the low edge of each wave.
    // At LOD2 the broken wash is carried per vertex.
    const broken = (x: number, _y: number, z: number) => (Math.sin(x * 0.11 + z * 0.07 + i) > -0.2 ? 1.3 : 0.15);
    b.shade({ glow: b.lod === 2 ? (x, y, z) => g * broken(x, y, z) : g }, () => patch(b, M.roof, b.near || b.lod === 2 ? [0, 0.5, 1] : [0, 1], b.lod === 2 ? range(0, 1, 6) : V, (u, t) => P(u, t), (u, t) => [t * span + i * 21, (dir > 0 ? u : 1 - u) * wid], UP));

    const A = P(0, 0), C = P(1, 0), Ab = up3(a0, crownY(H, i)), Cb = up3(c0, crownY(H, j));
    const tw = Math.max(1, Math.round(dist2(a0, c0) / 6)) * 6;
    b.shade({ glow: g }, () => {
      faceUV(b, M.truss, [Ab, Cb, C, A], [[i * 12, 0], [i * 12 + tw, 0], [i * 12 + tw, 1], [i * 12, 1]], west);
      const ew = Math.max(1, Math.round(dist2(a1, c1) / 8)) * 8;
      b.shade({ glow: 0.45 * g }, () => faceUV(b, M.trussLow, [up3(a1, east), up3(c1, east), P(1, 1), P(0, 1)], [[0, 0], [ew, 0], [ew, 1], [0, 1]], neg(west)));
    });
    if (b.lod < 2) {
      const o = (p: P3, k: number, dy = 0): P3 => [p[0] + west[0] * k, p[1] + dy, p[2] + west[2] * k];
      b.beam(M.lip, o(A, 0.5, -0.2), o(C, 0.5, -0.2), 1.4, 0.7);
      if (b.near) {
        b.beam(M.lip, P(0, 1), P(1, 1), 0.8, 0.7);
        b.shade({ glow: 0.8 }, () => b.beam(M.ledBlue, o(mix3(Ab, Cb, 0.1), 0.6, 0.3), o(mix3(Ab, Cb, 0.9), 0.6, 0.3), 0.3, 0.25));
      }
    }
    for (const [u, k, sg] of [[0, i, -1], [1, j, 1]]) {
      const end = k === 0 || k === n, f: P3 = [along[0] * sg, 0, along[2] * sg];
      const top = (t: number) => P(u, t);
      if (end && idx === 0 && k === 0) {
        // The expo's south gable is a real panelled arch with slot windows.
        patch(b, M.gable, V, [0, 1], (t, v) => (v ? top(t) : up3(at(u, t), BASE)), (t, v) => [t * span, v ? Y(u, t) : BASE], f);
        if (b.lod < 2) for (const [t0, t1, y] of [[0.22, 0.4, 25], [0.5, 0.64, 26.5], [0.7, 0.84, 23]]) {
          const q = (t: number, yy: number) => up3(off2(at(u, t), f, 0.12), yy);
          faceUV(b, M.foyer, [q(t0, y), q(t1, y), q(t1, y + 2.4), q(t0, y + 2.4)], [[0, 1], [11, 1], [11, 3.4], [0, 3.4]], f);
        }
      } else if (end) {
        // Skirt the roof down to the deck so no box end shows.
        const drop = (t: number): P3 => up3(off2(at(u, t), f, 7 * (0.5 + 0.5 * Math.sin(Math.PI * t))), BASE);
        b.shade({ glow: 0.45 }, () => patch(b, M.roof, V, [0, 0.5, 1], (t, v) => { const p = mix3(top(t), drop(t), v); return [p[0], p[1] + (v === 0.5 ? 1.2 : 0), p[2]]; },
          (t, v) => [t * span, (1 - v) * 14], [f[0], 1, f[2]]));
      } else {
        const lo = (t: number) => Math.min(Y(u, t), Math.max(t > 0.6 ? east : BASE, waveY(stationH(H, k), t) - 6));
        b.shade({ glow: 0.6 * g }, () => patch(b, M.trussLow, V, [0, 1], (t, v) => (v ? top(t) : up3(at(u, t), lo(t))), (t, v) => [t * span, v ? 1 : 0.3], f));
      }
      if (b.near && (end || (dir > 0) === (u === 1))) b.tube(M.lip, V.map(top), 0.3, { radial: 3, caps: false });
    }
  }

  // Apron, washed from fixtures along its foot.
  const I = b.lod === 2 ? range(0, n, Math.ceil(n / 2)).map(Math.round) : range(0, n, n);
  const ap = (i: number, t: number) => apronAt(H, i, t);
  const depth = (i: number) => Math.min(40, dist2(apron[i], ribs[i][0]));
  b.shade({ glow: b.lod === 2 ? (x, _y, z) => (Math.sin(x * 0.09 - z * 0.12) > 0 ? 1.3 : 0.15) : 1 }, () =>
    patch(b, M.apron, I, range(0, 1, b.pick(8, 4, 2)), ap, (i, t) => [i * 11, t * depth(i)], UP));
  const spine = dir3(ribs[0][0], ribs[n][0]);
  for (const [k, sg] of [[0, -1], [n, 1]]) {
    const f: P3 = [spine[0] * sg, 0, spine[2] * sg];
    b.shade({ glow: 0.4 }, () => patch(b, M.apron, range(0, 1, 3), [0, 1], (t, v) => { const p = ap(k, t); return v ? up3(off2([p[0], p[2]], f, 3), BASE) : p; }, (t, v) => [t * 25, 8 + v * 8], [f[0], 1, f[2]]));
  }
  patch(b, M.wall, I, [BASE, APRON_Y + 0.6], (i, y) => up3(apron[i], y), (i, y) => [i * 12, y - BASE], west0);
  if (b.lod === 2) return;

  if (idx === 0) {
    // Railed trellis over the planted garden on the expo apron.
    const J = range(1, n - 2, n - 3);
    const lift = (i: number, t: number, dy: number): P3 => { const p = ap(i, t); return [p[0], p[1] + dy, p[2]]; };
    patch(b, M.lawn, J, [0.02, 0.3, 0.6], (i, t) => lift(i, t, 0.15), (i, t) => [i * 11, t * 40], UP);
    for (const t of b.near ? [0.12, 0.24, 0.36, 0.48, 0.6, 0.72] : [0.2, 0.45, 0.7]) b.tube(M.steel, J.map((i) => lift(i, t, 5)), b.pick(0.16, 0.3), { radial: 3, caps: false });
    for (const i of J) {
      if (b.near) b.tube(M.steel, [0.05, 0.4, 0.75].map((t) => lift(i, t, 5)), 0.18, { radial: 3, caps: false });
      if (b.near || i % 2) for (const t of b.near ? [0.12, 0.6] : [0.2]) b.strut(M.steel, lift(i, t, 0), lift(i, t, 5), 0.2, 4);
    }
  } else if (idx === 1) {
    // Lit vertical fins along the casino apron.
    for (let i = 1.5; i < n - 1; i += 1) {
      const p = ap(i, 0.12), q: P2 = [p[0], p[2]];
      b.strut(M.mast, up3(q, p[1]), up3(q, p[1] + 13), b.pick(0.4, 0.6), 4);
    }
  }
}
