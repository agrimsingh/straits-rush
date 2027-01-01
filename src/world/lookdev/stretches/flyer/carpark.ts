// The Singapore Flyer Car Park on its surveyed footprint: open concrete decks behind white parapets,
// a stair core and a louvred round ramp block.
import { G, Rng, Xf, add, norm, sub, type Rect, type V } from '../../stretch/dress/geo';
import { T, aim, fixture, type Fixture } from './light';

export interface Part { footprint: [number, number][]; minY: number; maxY: number }
const WHITE = 0x8e8c86, TUBE = 0xe8f0ff;

/** Outward normal of edge a→b for a ring. */
function outward(ring: [number, number][]) {
  let area = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; });
  return (a: [number, number], b: [number, number]): [number, number] => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return area > 0 ? [dz / l, -dx / l] : [-dz / l, dx / l]; };
}

export function carpark(g: G, parts: Part[], deck: Rect, lights: Fixture[], hi: boolean, near: (x: number, z: number) => number) {
  const r = new Rng(5);
  for (const part of parts) {
    const ring = part.footprint, out = outward(ring), H = part.maxY - part.minY, y0 = part.minY;
    const cx = ring.reduce((s, q) => s + q[0], 0) / ring.length, cz = ring.reduce((s, q) => s + q[1], 0) / ring.length;
    const edges = ring.map((a, i) => ({ a, b: ring[(i + 1) % ring.length] })).map((e) => ({ ...e, L: Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) })).filter((e) => e.L > 0.8);
    const round = Math.max(...edges.map((e) => e.L)) < 10;
    // Roof.
    g.m(T.concrete, 0x77756f, 0, 0.9);
    for (const e of edges) {
      const A: V = [e.a[0], part.maxY, e.a[1]], B: V = [e.b[0], part.maxY, e.b[1]], C: V = [cx, part.maxY, cz];
      if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0) g.triW(A, B, C); else g.triW(B, A, C);
    }
    for (const e of edges) {
      const [nx, nz] = out(e.a, e.b), mid: V = [(e.a[0] + e.b[0]) / 2, y0, (e.a[1] + e.b[1]) / 2], f = Xf.facing(mid, nx, nz), h = e.L / 2;
      const seen = near(mid[0], mid[2]) < 70;
      g.in(f, () => {
        if (round) {
          // Louvred screen over the ramp, with light leaking through.
          g.m(T.glow, 0xc8d4e0, 0.05).panel(-h, 0, h, H, -0.6);
          g.m(T.concrete, WHITE, 0, 0.85).bx(-h, H - 0.6, -0.6, h, H + 0.4, 0.1);
          g.bx(-h, -0.5, -0.6, h, 0.8, 0.1);
          g.m(T.paint, 0x8a8780, 0, 0.8).bx(-h, 0.8, -0.2, -h + 0.3, H - 0.6, 0.15, 8);
          g.m(T.paint, 0x5a5854, 0, 0.8);
          for (let y = 1.0; y < H - 0.7; y += hi ? 0.35 : 0.7) g.bx(-h + 0.3, y, -0.15, h, y + (hi ? 0.2 : 0.4), 0, 3 | 32);
          return;
        }
        if (!seen || e.L < 20) { g.m(T.formwork, 0x7c7a74, 0, 0.9).panel(-h, -0.5, h, H + 1, 0); return; }
        const floors = 3, F = H / floors, bays = Math.round(e.L / 8), B = e.L / bays, D = 5;
        const core = Math.floor(bays * 0.62);
        for (let i = 0; i < bays; i++) {
          const x0 = -h + i * B, x1 = x0 + B;
          if (i === core && e.L > 100) {
            g.m(T.concrete, WHITE, 0, 0.9).bx(x0 + 1, -0.5, -D, x1 - 1, H + 3, 0.6, 8, 0.8);
            g.m(T.paint, 0x3a3c3e, 0, 0.8);
            for (let y = 1.5; y < H + 2; y += 0.5) g.panel(x0 + 1.6, y, x0 + 2.6, y + 0.25, 0.61);
            g.m(T.concrete, WHITE, 0, 0.9).bx(x0, -0.5, -D, x1, H, -0.4, 8);
            continue;
          }
          for (let k = 0; k < floors; k++) {
            const y = k * F, lit = r.p(0.75) ? r.r(0.6, 1.1) : 0.2;
            // Recessed deck behind the parapet.
            const u0 = deck[0] + (deck[2] - deck[0]) * r.r(0, 0.4), u1 = u0 + (deck[2] - deck[0]) * 0.6;
            g.img(r.p(0.5) ? [u0, deck[1], u1, deck[3]] : [u1, deck[1], u0, deck[3]], 1.7 * lit, T.room).panel(x0, y, x1, y + F, -D);
            g.m(T.concrete, 0x6e6e6c, 0, 0.9); g.fill = [0.7 * lit, 0.74 * lit, 0.8 * lit]; g.recv = 0;
            g.top(x0, -D, x1, 0, y + 0.02); g.under(x0, -D, x1, 0, y + F - 0.3, 0.8);
            if (i === 0 || i === core + 1) g.quad([x0, y, 0], [x0, y, -D], [x0, y + F, -D], [x0, y + F, 0]);
            if (i === bays - 1) g.quad([x1, y, -D], [x1, y, 0], [x1, y + F, 0], [x1, y + F, -D]);
            g.fill = [0, 0, 0]; g.recv = 1;
            g.m(T.glow, TUBE, 3 * lit).under(x0 + 2, -2.6, x1 - 2, -2.4, y + F - 0.37);
            g.m(T.concrete, WHITE, 0, 0.9).bx(x0, y - (k ? 0.3 : 0.5), -0.3, x1, y + 0.8, 0.05, 0, 0.8);
            g.m(T.concrete, 0x7c7a74, 0, 0.9).bx(x0, y + 0.8, -0.35, x1, y + 0.9, 0.12);
            g.m(T.concrete, WHITE, 0, 0.9).bx(x0 - 0.3, y, -0.6, x0 + 0.3, y + F, 0.2, 12);
          }
          g.m(T.concrete, WHITE, 0, 0.9).bx(x0, H - 0.4, -0.3, x1, H + 1.1, 0.05);
        }
      });
      if (!round && seen && e.L >= 20) for (let x = -h + 12; x < h - 6; x += hi ? 26 : 40) {
        const p = f.p(x, 6, 9), to = f.p(x, 4, 0);
        lights.push(fixture(add(p, norm(sub(to, p)), 0.5), 0xf2f4ff, 30, 24, { dir: aim(p, to), cone: 1.3, inner: 0.7, size: 1, leak: 0.1 }));
      }
    }
  }
}
