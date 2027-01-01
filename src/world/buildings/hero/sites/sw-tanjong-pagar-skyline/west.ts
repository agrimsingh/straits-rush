// Tanjong Pagar Plaza and Keppel South Central, on the west side of the cluster.
import { orient, simplify } from '../../../core/geom';
import type { Building, Vec2, Vec3 } from '../../../core/types';
import { boxFrames, clad, frames, insetFrame, lamp, part, podium, ringOf, seen, washed } from './kit';
import type { Kit } from './kit';
import type { RegionName } from './regions';
import { lettering, textWidth } from './sign';

// ---------- Tanjong Pagar Plaza ----------
const TB = 20, TROOF = 81.6, TTOP = 83.2;
const TWHITE = clad('#c4c6c4', 1.4), OLIVE = clad('#7e8a6c', 2.4), TRELLIS = clad('#c4c4c0', 2.2, 'paint', { detail: 0 });

export function plaza(k: Kit, b: Building) {
  podium(k, simplify(part(b, 'w172814599.base').poly, 1), 0, TB, '#c0beb6', { room: 'home', cell: [3.6, 3], litShare: 0.35, kelvin: 4200, frame: [0.2, 0.5] });
  (['w171979324', 'w171979328'] as const).forEach((id, n) => {
    const o = part(b, id).obb, D = o.hv * 2, F = boxFrames(o.c, o.u, 12.5, o.hv);
    F.forEach((f, i) => {
      k.use(TWHITE); k.rect(f, 0, 0, f.len, TB);
      const long = i % 2 === 0, tex: RegionName = !long ? 'tpS' : (i + n) % 4 < 2 ? 'tpA' : 'tpB';
      if (k.far || !seen(f)) k.tr(tex, f, 0, TB, f.len, TTOP);
      else {
        // Recessed stair slot down the middle.
        const W = long ? 25 : 18, a = ((long ? 11 : 7.9) / W) * f.len, c = ((long ? 14 : 10.1) / W) * f.len, r = -2;
        k.tr(tex, f, 0, TB, a, TROOF); k.tr(tex, f, c, TB, f.len, TROOF); k.tr(tex, f, a, TB, c, TROOF, r);
        k.use(clad('#6a6e72', 1.5)); k.side(f, a, r, 0, TB, TROOF, 1); k.side(f, c, r, 0, TB, TROOF, -1);
        k.use(TWHITE); k.box(f, 0, TB, 0, 1, TROOF, 0.3, 13); k.box(f, f.len - 1, TB, 0, f.len, TROOF, 0.3, 13);
      }
      // Overhanging olive parapet.
      k.use(OLIVE); k.box(f, -0.5, TROOF - 0.8, -2, f.len + 0.5, TTOP + 0.3, 0.6, 49);
    });
    k.use(clad('#7d7b76', 0.8, 'roof')); k.cap(ringOf(F), TTOP);
    const f = F[0];
    k.use(TWHITE); k.box(f, 7, TTOP, -D / 2 - 4.5, 18, TTOP + 4.5, -D / 2 + 4.5, 31); k.box(f, 9.5, TTOP + 4.5, -D / 2 - 3, 15.5, TTOP + 7, -D / 2 + 3, 31);
    // Open trellis over the roof.
    const G = F.map((q) => insetFrame(q, 2.2)), y1 = TTOP + 5.5, w = k.far ? 0.7 : 0.45;
    k.use(TRELLIS);
    for (const g of G) {
      const m = Math.max(2, Math.round(g.len / (k.far ? 6 : 3.3)));
      for (let j = 0; j < m; j++) { const s = (j / m) * g.len; k.rect(g, s, TTOP, s + w, y1); }
      for (const y of k.far ? [y1] : [y1, y1 - 1.8, y1 - 3.5]) k.box(g, 0, y - w, -w, g.len, y, 0, k.far ? 1 : 3);
    }
    if (!k.far) for (let s = 3.3; s < G[0].len - 1; s += 3.3) k.beam(k.p(G[0], s, y1 - 0.2), k.p(G[0], s, y1 - 0.2, -G[1].len), 0.4);
  });
}

// ---------- Keppel South Central ----------
const K0 = 36, KT0 = 103.5, KT1 = 115.5, KROOF = 178.5, KTOP = 206;
const SILVER = clad('#a8b2be', 2, 'paint', { detail: 0, rough: 0.45 });

export function keppel(k: Kit, b: Building) {
  for (const p of b.parts) if (p.id !== 'w1228196512' && p.top - p.base > 2) { k.use(clad('#8a9096', 0.8)); k.prism(p.poly, 0, p.top); }
  const P = part(b, 'w1228196512');
  // Drop the small notch between the two north faces.
  const ring = orient(simplify(P.poly, 2.5)), F = frames(ring);
  // The crown rakes up toward the north-west corner.
  const along = (x: number, z: number) => x * 0.8 + z * 0.6, zs = ring.map((q) => along(q[0], q[1])), zn = Math.min(...zs), zS = Math.max(...zs);
  const top = (x: number, z: number) => KTOP - 15 * ((along(x, z) - zn) / (zS - zn));
  const rec = k.far ? 0 : 4;
  F.forEach((f, i) => {
    const tex: RegionName = i % 2 ? 'ksB' : 'ksA', span = Math.min(42, f.len), x0 = (i * 9) % Math.max(1, 42 - span);
    const seg = (fr: typeof f, y0: number, y1: number) => {
      const n = Math.ceil(fr.len / 42 - 0.15), w = fr.len / n;
      for (let j = 0; j < n; j++) k.tr(tex, fr, j * w, y0, (j + 1) * w, y1, 0, { x0: n > 1 ? 0 : x0, x1: n > 1 ? Math.min(42, w) : x0 + span });
    };
    k.pane(f, 0, 0, f.len, K0, 0, { room: 'office', lit: 0.6, cell: [3, 4.5], litShare: 0.4, kelvin: 3800, tint: '#4c6686', frame: [0.12, 0.2], frameColor: '#a8b0b8' });
    seg(f, K0, KT0); seg(f, KT1, KROOF); seg(rec ? insetFrame(f, rec, 0) : f, KT0, KT1);
    const nrm3: Vec3 = [f.n[0], 0, f.n[1]], vis = seen(f, -0.25);
    k.use(SILVER);
    if (rec) {
      const n = Math.max(1, Math.round(f.len / (vis ? 3 : 6)));
      for (let j = 0; j < n; j++) { const s = (j / n) * f.len; k.rect(f, s, KT0, s + 0.6, KT1); }
      k.rect(f, 0, KT0 + 5.6, f.len, KT0 + 6.4, 0.05);
      k.box(f, 0, KT0 - 0.4, -1, f.len, KT0 + 0.8, 0.25, 17); k.box(f, 0, KT1 - 0.6, -1, f.len, KT1 + 0.4, 0.25, 33);
      k.rect(f, 0, K0, 0.8, KROOF, 0.2);
    }
    // Open raked crown of fins and hoops.
    const w = k.far ? 1.1 : 0.75, n = Math.max(1, Math.round(f.len / (k.far || !vis ? 6 : 3)));
    const T = (s: number, dy = 0): Vec3 => { const q = k.p(f, s, 0); return [q[0], k.g + top(q[0], q[2]) + dy, q[2]]; };
    for (let j = 0; j < n; j++) { const s = (j / n) * f.len + w / 2; k.ribbon(k.p(f, s, KROOF), T(s), w, nrm3); }
    k.ribbon(T(0, -0.7), T(f.len, -0.7), 1.5, nrm3);
    const a = T(0)[1] - k.g, c = T(f.len)[1] - k.g;
    for (let y = KROOF + 4.5; y < Math.max(a, c) - 1.5; y += 4.5) {
      const cut = (y + 1 - a) / (c - a || 1e-6);
      k.ribbon(k.p(f, a < y + 1 ? cut * f.len : 0, y), k.p(f, c < y + 1 ? cut * f.len : f.len, y), w * 1.3, nrm3);
    }
    k.rect(f, 0, KROOF - 0.4, f.len, KROOF + 0.6, 0.2);
    // Glazed plant floor behind the crown.
    if (vis && !k.far) k.pane(f, 0, KROOF, f.len, KROOF + 4.5, -2, { room: 'office', lit: 0.5, cell: [6, 4.5], litShare: 0.45, kelvin: 4200, tint: '#4c6686', frame: [0.1, 0.2], frameColor: '#98a4b4', seed: 90 + i });
  });
  k.use(clad('#6c7076', 0.7, 'roof')); k.cap(ring, KROOF);
  if (rec) { k.cap(ring, KT0); k.use(washed('#c8bca8', 0.12, '#ffdcb0')); k.cap(ring, KT1, true); }
  const c: Vec2 = P.obb.c;
  k.use(clad('#70767e', 2)); k.prism(ringOf(boxFrames(c, P.obb.u, 20, 12)), KROOF, KROOF + 6);
  // Sign on the north face, toward its western end.
  const north = F.filter((f) => f.n[1] < -0.8).sort((a, b) => b.len - a.len)[0];
  if (north) {
    const H = 4.4, tw = textWidth('Keppel', H), s0 = Math.max(1, north.len - tw - 3), y = KROOF + 6;
    k.use(clad('#6e747c', 1.5)); k.box(north, s0 - 1, y - 1.5, -0.4, s0 + tw + 1, y + H + 0.8, 0.5, 49);
    k.use(lamp('#f2f2f0', 0.75, '#eeeeee')); lettering(k, north, 'Keppel', s0, y, H, 0.7, 0.12);
  }
}
