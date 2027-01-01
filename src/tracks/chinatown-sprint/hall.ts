import type { LocalLightDesc } from '../../render/lighting/shared';
import type { Track } from '../../sim/track';
import { SIGN, add, at, child, frame, mix, norm, P, sub, up, v3, type F, type Mesh, type V } from './kit';

export interface HallMeta { landmark: string; path: string; x: number; z: number; rotationY: number; replaces: string[] }

const IRON = 0x2c4f3a, IRON2 = 0x24402f, CREAM = 0xd9ccaa, TILE = 0x9a5a44, WHITE = 0xd8d4c8, WOOD = 0x6b452a, BRASS = 0xa8803a;
const A = 34.6, EAVE = 6.6, RIDGE = 12.2, W = 7.4, DRUM = 10, T8 = Math.tan(Math.PI / 8);
const pos = (p: V) => ({ x: p[0], y: p[1], z: p[2] });

export function buildHall(g: Mesh, track: Track, h: HallMeta, lights: LocalLightDesc[]) {
  const samples = track.data.paths[0].samples.filter((q) => Math.hypot(q.pos.x - h.x, q.pos.z - h.z) < 75);
  const y0 = samples.reduce((a, b) => (Math.hypot(a.pos.x - h.x, a.pos.z - h.z) < Math.hypot(b.pos.x - h.x, b.pos.z - h.z) ? a : b)).pos.y;
  const f0 = frame([h.x, y0, h.z], h.rotationY);
  /** Metres from the edge of the driving corridor. */
  const clear = (p: V) => { let d = 99; for (const q of samples) d = Math.min(d, Math.hypot(q.pos.x - p[0], q.pos.z - p[2]) - q.halfWidth); return d; };
  let rnd = 7; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);

  g.fillAt = (p) => 0.75 + 0.35 * (1 - Math.min(1, Math.max(0, p[1] - y0) / 14));
  g.cover = 0.85;

  // Floor.
  g.m(0x84705c, P.tile);
  const corner = (k: number, ap: number, y: number, f = f0): V => { const t = Math.PI / 8 + (k * Math.PI) / 4, r = ap / Math.cos(Math.PI / 8); return at(f, Math.sin(t) * r, y, Math.cos(t) * r); };
  const floorF = (k: number) => child(f0, 0, 0, 0, (k * Math.PI) / 4);
  for (let k = 0; k < 8; k++) {
    const f = floorF(k), o = at(f, 0, -5, 10);
    for (const [r0, r1] of [[0.01, 18], [18, A + 0.6]]) g.quad(at(f, -r0 * T8, 0.03, r0), at(f, r0 * T8, 0.03, r0), at(f, r1 * T8, 0.03, r1), at(f, -r1 * T8, 0.03, r1), o, 0.9, 1);
    g.quad(at(f, -(A + 0.6) * T8, -0.6, A + 0.6), at(f, (A + 0.6) * T8, -0.6, A + 0.6), at(f, (A + 0.6) * T8, 0.03, A + 0.6), at(f, -(A + 0.6) * T8, 0.03, A + 0.6), at(f, 0, 0, 0));
  }

  const column = (p: V, top: number) => {
    g.m(IRON2, P.iron).lathe(up(p, -0.2), [[0.42, 0], [0.42, 0.7], [0.3, 0.85], [0.26, 1.6], [0.2, 1.75], [0.16, top - 0.7], [0.24, top - 0.6], [0.22, top - 0.45], [0.42, top + 0.1], [0.42, top + 0.25]], 8);
  };
  /** Cast-iron gable truss spanning a→b (at eave height) with apex `ap`. */
  const truss = (a: V, b: V, rise: number, tie: number, detail = 1) => {
    const ap = up(mix(a, b, 0.5), rise);
    const on = (t: number): V => (t < 0.5 ? mix(a, ap, t * 2) : mix(ap, b, t * 2 - 1));
    // Curved lower chord.
    const lo = (t: number): V => up(mix(a, b, t), -1.1 + (1.1 + tie) * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
    g.m(IRON, P.iron);
    const N = 10;
    for (let i = 0; i < N; i++) g.beam(lo(i / N), lo((i + 1) / N), 0.16, 0.2);
    for (let i = 1; i < N; i++) { if (!detail && i % 2) continue; g.beam(lo(i / N), on(i / N), 0.08, 0.08, 3); g.beam(lo(i / N), on((i + (i < N / 2 ? 1 : -1)) / N), 0.07, 0.07, 3); }
    // Apex medallion.
    const c = mix(lo(0.5), ap, 0.55), d = norm(sub(b, a)), r = Math.min(0.75, len3(lo(0.5), ap) * 0.35);
    for (let i = 0; i < 8; i++) { const q = (j: number) => add(up(c, Math.sin((j / 8) * 6.283) * r), d, Math.cos((j / 8) * 6.283) * r); g.beam(q(i), q(i + 1), 0.08, 0.08, 3); }
    g.beam(up(a, -0.1), up(ap, -0.15), 0.2, 0.3); g.beam(up(b, -0.1), up(ap, -0.15), 0.2, 0.3);
  };
  const len3 = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const pendant = (p: V, drop = 1.5) => {
    g.m(0x222222).beam(p, up(p, -drop), 0.03, 0.03, 3);
    g.m(IRON, P.iron).lathe(up(p, -drop - 0.25), [[0.45, 0], [0.12, 0.3]], 6);
    g.m(0xffd9a0, P.glow, 4).lathe(up(p, -drop - 0.4), [[0.12, 0], [0.2, 0.16], [0.12, 0.2]], 6);
  };
  /** Roof slab: tiles above, boards below. Both windings of a quad. */
  const roof = (a: V, b: V, c: V, d: V, glass = false) => {
    const mid = mix(a, c, 0.5);
    g.cover = 0; g.fill = 0.12; const keep = g.fillAt; g.fillAt = null;
    if (glass) g.m(0x4a5866, P.grate, 0.25); else g.m(TILE, P.roof);
    g.quad(a, b, c, d, up(mid, -20));
    g.fillAt = keep; g.cover = 0.85;
    if (glass) g.m(0x8a98a8, P.grate, 0.5); else g.m(CREAM, P.boards);
    const u = (p: V) => up(p, -0.12);
    g.quad(u(a), u(b), u(c), u(d), up(mid, 20), 0.85, 1);
  };

  let ns = 0;
  const stalls: V[] = [];
  const taken = (p: V) => stalls.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 4);
  for (let k = 0; k < 8; k++) {
    const f = floorF(k), main = k === 0 || k === 4;
    // Arm slopes, clipped to the sector wedge.
    const zIn = W / T8; // where the arm eave meets the wedge edge
    for (const s of [-1, 1]) {
      const e0 = at(f, s * W, EAVE, zIn), e1 = at(f, s * W, EAVE, A), r1 = at(f, 0, RIDGE, A), r0 = at(f, 0, RIDGE, DRUM);
      const wi = DRUM * T8, i0 = at(f, s * wi, RIDGE - ((RIDGE - EAVE) * wi) / W, DRUM);
      roof(r0, r1, e1, e0); roof(i0, e0, r0, r0);
      // Outer ring roof over the corner bay, and a glazed well inboard.
      const zr = 27, zA = A, cx = (z: number) => s * z * T8, rin = RIDGE - 2.2;
      const c0 = at(f, s * W, EAVE, zr), c1 = at(f, cx(zr), EAVE, zr), m0 = at(f, s * W, rin, 30.8), m1 = at(f, cx(30.8), rin, 30.8), o0 = e1, o1 = at(f, cx(zA), EAVE, zA);
      roof(c0, c1, m1, m0); roof(o0, o1, m1, m0);
      const g0 = at(f, cx(zIn), EAVE, zIn);
      roof(g0, at(f, cx(zIn) , EAVE, zIn + 0.01), c1, c0, true);
      // Gable infill where slopes step.
      g.m(IRON2, P.iron).beam(c0, c1, 0.22, 0.3);
      g.beam(e0, up(e1, 0), 0.25, 0.4);
      g.beam(o0, o1, 0.25, 0.45);
      g.beam(up(c0, -0.2), up(m0, -0.2), 0.18, 0.25); g.beam(up(m0, -0.2), up(o0, -0.2), 0.18, 0.25);
      // Columns along the arm.
      for (const z of [zIn, 26, A - 0.8]) {
        const p = at(f, s * W, 0, z);
        if (clear(p) > 0.6) { column(p, EAVE); for (const dz of [-1, 1]) if (z + dz < A) g.m(IRON, P.iron).beam(up(p, EAVE - 1.5), at(f, s * W, EAVE - 0.15, z + dz * 1.4), 0.1, 0.1, 3); }
      }
      const pc = at(f, cx(A - 0.8), 0, A - 0.8);
      if (s > 0 && clear(pc) > 0.6) column(pc, EAVE);
      // Purlins.
      g.m(IRON, P.iron);
      for (const t of [0.33, 0.66]) g.beam(up(at(f, (s * W * t), RIDGE + (EAVE - RIDGE) * t, Math.max(DRUM, (W * t) / T8)), -0.28), at(f, s * W * t, RIDGE + (EAVE - RIDGE) * t - 0.28, A - 0.3), 0.12, 0.2, 3);
      // Exterior trim: bargeboard and transom band.
      g.cover = 0.2;
      g.m(WHITE, P.wood).beam(at(f, s * (W + 0.3), EAVE - 0.25, A + 0.05), at(f, 0, RIDGE - 0.05, A + 0.05), 0.2, 0.45);
      g.box(f, s * ((W + A * T8) / 2), EAVE - 0.45, A - 0.05, A * T8 - W, 0.45, 0.15);
      g.m(0xc8a878, P.grate, 0.5).box(f, s * ((W + A * T8) / 2), EAVE - 1.5, A - 0.7, A * T8 - W - 0.4, 1.3, 0.06, 1, 0);
      g.m(0xe8e2d2, P.iron).beam(at(f, s * 0.5, RIDGE + 0.5, zIn - 6), at(f, s * 0.5, RIDGE + 0.5, A), 0.5, 0.5, 3);
      g.cover = 0.85;
    }
    g.m(IRON, P.iron).beam(at(f, 0, RIDGE - 0.3, DRUM), at(f, 0, RIDGE - 0.3, A), 0.2, 0.3, 3);

    for (const z of [zIn, 26, A - 0.8]) if (!main || z > 30) truss(at(f, -W, EAVE, z), at(f, W, EAVE, z), RIDGE - EAVE, main ? 2.2 : 1.4, 1);
    for (const z of [22, 30]) { pendant(at(f, 0, RIDGE - 0.3, z), 3.2); }

    // Gable fanlight. On the route gates it is lifted clear of the camera.
    {
      const z = A - 0.75, base = main ? EAVE + 1.6 : EAVE - 0.2, rr = main ? 3.2 : 4.6;
      g.cover = 0.6;
      g.m(0xf6dca8, P.glow, 1.6); g.disc(f, 0, base, z, rr, 14, 1, 0, Math.PI); g.disc(f, 0, base, z - 0.02, rr, 14, -1, 0, Math.PI);
      g.m(IRON, P.iron);
      g.beam(at(f, -rr, base, z), at(f, rr, base, z), 0.2, 0.2);
      for (let i = 0; i < 12; i++) {
        const q = (j: number, r: number) => at(f, Math.cos((j / 12) * Math.PI) * r, base + Math.sin((j / 12) * Math.PI) * r, z);
        g.beam(q(i, rr), q(i + 1, rr), 0.18, 0.16, 3);
        if (i) g.beam(q(i, rr * 0.35), q(i, rr), 0.12, 0.09, 3);
        g.beam(q(i, rr * 0.35), q(i + 1, rr * 0.35), 0.12, 0.1, 3);
      }
      g.cover = 0.85;
    }
    lights.push({ position: pos(at(f, 0, 7.5, 26)), preset: 'interior', mode: 'always', color: 0xffdcb0, intensity: 14, range: 20 });

    // Hawker stalls backing the outer bays, either side of each arm.
    if (!main && k !== 1 && k !== 3 && k !== 7) {
      for (const s of [-1, 1]) for (let n = 0; n < 3; n++) {
        const sf = child(f, s * (W + 0.5), 0, 21.5 + n * 4.1, s > 0 ? -Math.PI / 2 : Math.PI / 2);
        stall(sf, 4);
      }
    }
    // Seating in the open aisles.
    if (!main) for (let n = 0; n < 7; n++) table(at(f, (n % 2 ? 1 : -1) * (2.2 + R() * 2), 0, 13 + n * 3));
  }

  function stall(f: F, w: number) {
    for (const [x, z] of [[-w / 2, -4], [w / 2, -4], [-w / 2, 0.6], [w / 2, 0.6]]) if (clear(at(f, x, 0, z)) < 0.8) return;
    stalls.push(at(f, 0, 0, -2));
    g.m([0x6e6a60, 0x5d6a60, 0x7a6c5c][ns % 3], P.boards).box(f, 0, 0, -2, w, 4.4, 4, 0.6, 0);
    g.m(0x6a645a, P.plain).box(f, 0, 4.4, -2, w + 0.05, 0.15, 4.1, 1, 1);
    g.m(0xfff0d8, P.shop, 1.5).panel(f, 0, 1.1, 0.03, w - 0.4, 1.6);
    g.m(0x9aa0a2, P.iron).box(f, 0, 0, 0.25, w - 0.3, 1.05, 0.6, 0.55, 1);
    g.m(0xffffff, P.menu, 1.3).panel(f, 0, 2.7, 0.05, w - 0.4, 0.6);
    g.sign((ns++ * 3) % 8, 1.8).panel(f, 0, 3.35, 0.06, w - 0.2, 1.0);
    g.m(IRON2, P.iron).box(f, -w / 2 + 0.08, 0, 0.1, 0.16, 4.4, 0.2, 0.7, 0);
    // Dress the sides and back that face the route.
    for (const [x, z, yaw] of [[w / 2, -2, Math.PI / 2], [-w / 2, -2, -Math.PI / 2], [0, -4, Math.PI]]) {
      const c = child(f, x, 0, z, yaw), fw = yaw === Math.PI ? w : 4;
      if (clear(at(c, 0, 0, 0)) > 9) continue;
      g.m(0x2c4f3a, P.boards).panel(c, 0, 0, 0.03, fw, 1.1);
      g.m(0xfff0d8, P.shop, 1.2).panel(c, 0, 1.2, 0.03, fw - 0.8, 1.4);
      g.m(0xffffff, P.menu, 1.1).panel(c, 0, 2.7, 0.04, fw - 0.8, 0.55);
      g.sign((ns * 5 + 1) % 8, 1.6).panel(c, 0, 3.35, 0.05, fw - 0.3, 1.0);
    }
  }
  function table(p: V) {
    if (clear(p) < 2) return;
    stalls.push(p);
    const f = frame(p, h.rotationY);
    g.m(WOOD, P.wood).box(f, 0, 0.72, 0, 1.1, 0.06, 1.1);
    g.m(0x1e1e1e, P.iron).box(f, 0, 0, 0, 0.1, 0.72, 0.1, 1, 0);
    g.m(0xd8d2c4).box(f, 0.2, 0.78, 0.1, 0.25, 0.05, 0.25, 1, 1);
    for (let i = 0; i < 4; i++) {
      const c = child(f, 0, 0, 0, (i * Math.PI) / 2);
      g.m(i % 2 ? 0x3f6e5a : 0x8a5a34, P.wood).box(c, 0, 0.42, 0.95, 0.4, 0.06, 0.4, 1, 1);
      g.box(c, 0, 0.48, 1.14, 0.38, 0.4, 0.04, 1, 0);
      g.m(0x222222).box(c, 0, 0, 0.95, 0.06, 0.42, 0.3, 1, 0);
    }
  }

  // Route-side portals and stalls that follow the driven line through the wedge.
  const inside = samples.filter((q) => q.kind === 'interior');
  if (inside.length) {
    const s0 = inside[0].s, s1 = inside[inside.length - 1].s;
    const edge = (s: number, side: number, extra: number, hgt = 0) => v3(track.pointAt(0, s, side * (track.sampleAt(0, s).halfWidth + extra), hgt));
    for (let s = s0 + 2, n = 0; s < s1 - 1; s += 4.6, n++) {
      if (n % 5 === 4) { table(edge(s, -1, 3)); table(edge(s + 1, -1, 6)); continue; }
      for (const side of [-1, 1]) {
        const p = edge(s, side, 1.6), q = v3(track.pointAt(0, s, 0));
        const lx = (p[0] - h.x) * f0.c - (p[2] - h.z) * f0.s, lz = (p[0] - h.x) * f0.s + (p[2] - h.z) * f0.c;
        if (side > 0 && Math.abs(lz) < 17) continue; // keep the view to the clock open
        const yaw = Math.atan2(q[0] - p[0], q[2] - p[2]);
        if (Math.max(Math.abs(lx), Math.abs(lz), (Math.abs(lx) + Math.abs(lz)) / Math.SQRT2) > A - 3.5) continue;
        stall(frame(p, yaw), 4.4);
      }
    }
    for (let s = s0; s < s1; s += 3.6) for (const e of [3.2, 6.5]) { const p = edge(s + R(), -1, e + 6); const r = Math.hypot(p[0] - h.x, p[2] - h.z); if (r < A - 5 && !taken(p)) table(p); }
    // Iron arches over the line.
    for (let s = s0 + 6; s <= s1 - 3; s += 12) {
      const a = edge(s, 1, 1.0), b = edge(s, -1, 0.9);
      if (Math.hypot(a[0] - h.x, a[2] - h.z) < 13) continue; // keep the clock in view
      for (const p of [a, b]) { column(p, 7.2); }
      const N = 10, arc = (t: number, o = 0) => up(mix(a, b, t), 7.0 + o + 1.5 * Math.sin(t * Math.PI));
      g.m(IRON, P.iron);
      for (let i = 0; i < N; i++) { g.beam(arc(i / N), arc((i + 1) / N), 0.2, 0.22); g.beam(arc(i / N, 0.8), arc((i + 1) / N, 0.8), 0.14, 0.14, 3); }
      g.m(IRON, P.filigree);
      for (let i = 0; i < 5; i++) { const t0 = i / 5, t1 = (i + 1) / 5; g.quad(arc(t0), arc(t1), arc(t1, 0.8), arc(t0, 0.8)); g.quad(arc(t1), arc(t0), arc(t0, 0.8), arc(t1, 0.8)); }
      for (const [p, t] of [[a, 0.1], [b, 0.9]] as [V, number][]) g.m(IRON, P.iron).beam(up(p, 5.6), arc(t), 0.1, 0.12, 3);
      pendant(arc(0.5), 0.9);
    }
    for (let s = s0 + 8; s < s1; s += 18) lights.push({ position: pos(v3(track.pointAt(0, s, 0, 7))), preset: 'interior', mode: 'always', color: 0xffe2c0, intensity: 16, range: 20 });
  }

  // Central drum.
  for (let k = 0; k < 8; k++) {
    const f = floorF(k), hw = DRUM * T8;
    const p = at(f, hw, 0, DRUM);
    if (clear(p) > 0.8) column(p, 13.2); else g.m(IRON2, P.iron).lathe(up(p, 9.5), [[0.05, 0], [0.3, 0.4], [0.3, 0.6], [0.2, 0.8], [0.2, 3.3], [0.4, 3.7]], 8);
    g.m(IRON, P.iron).beam(at(f, -hw, 13.2, DRUM), at(f, hw, 13.2, DRUM), 0.3, 0.5);
    g.m(0xa8b4c0, P.grate, 0.5).panel(f, 0, 10.6, DRUM, hw * 2, 2.6, -1);
    g.m(0xd8c8a0, P.grate, 0.7).panel(f, 0, 10.6, DRUM + 0.05, hw * 2, 2.6, 1);
    roof(at(f, -hw - 0.3, 13.4, DRUM + 0.7), at(f, hw + 0.3, 13.4, DRUM + 0.7), at(f, 2.2, 16.6, 5.3), at(f, -2.2, 16.6, 5.3));
    g.m(IRON, P.iron).beam(at(f, hw, 13, DRUM), at(f, 2.2, 16.3, 5.3), 0.2, 0.3);
    g.m(CREAM, P.boards).tri(at(f, -2.25, 16.5, 5.3), at(f, 2.25, 16.5, 5.3), at(f, 0, 16.5, 0), at(f, 0, 30, 2));
  }

  // Centre kiosk and clock.
  const o: V = [h.x, y0, h.z], rot = -h.rotationY;
  g.m(0x24503a, P.boards).lathe(o, [[4.2, 0], [4.2, 1.1]], 8, rot + Math.PI / 8, true);
  g.m(0xb8b0a0, P.plain).lathe(o, [[4.5, 1.1], [4.5, 1.2], [0, 1.2]], 8, rot + Math.PI / 8, true);
  g.m(0xb8b0a0, P.plain).lathe(o, [[4.2, 1.1], [4.2, 1.1], [4.5, 1.1]], 8, rot + Math.PI / 8, true);
  g.m(0x2e3a30, P.wood).lathe(o, [[2.2, 1.2], [2.2, 3.2]], 8, rot + Math.PI / 8, true);
  for (let k = 0; k < 8; k++) {
    const f = floorF(k);
    g.m(0xffd9a0, P.shop, 2).panel(f, 0, 1.5, 2.06, 1.5, 1.4);
    g.m(IRON, P.iron).beam(corner(k, 3.8, 1.2), corner(k, 3.8, 3.1), 0.1);
    g.sign(SIGN.kiosk, 2).panel(f, 0, 3.05, 4.25, 3.4, 0.75);
  }
  g.m(0x20382a, P.wood).lathe(up(o, 3.0), [[0, 0], [4.55, 0], [4.55, 0.85], [1.6, 1.6], [0, 1.6]], 8, rot + Math.PI / 8, true);
  g.m(0xffe0b0, P.glow, 1.2).lathe(up(o, 2.98), [[2.6, 0], [4.1, 0]], 8, rot + Math.PI / 8, true);
  g.m(BRASS, P.iron).lathe(up(o, 4.5), [[1.3, 0], [1.0, 0.3], [0.8, 0.4]], 8);
  clockTower(frame(up(o, 4.8), h.rotationY), 1.5, 2.6, 1.0);
  g.m(IRON, P.iron).lathe(up(o, 8.6), [[1.9, 0], [1.3, 0.5], [0.6, 1.3], [0.75, 1.8], [0.1, 2.8], [0.04, 3.6]], 8);
  lights.push({ position: pos(up(o, 8)), preset: 'interior', mode: 'always', color: 0xffd8a8, intensity: 12, range: 16 });

  function clockTower(f: F, hw: number, ht: number, r: number) {
    g.m(WHITE, P.plaster).box(f, 0, 0, 0, hw * 2, ht, hw * 2, 0.8);
    g.m(IRON2, P.iron).box(f, 0, ht, 0, hw * 2 + 0.4, 0.25, hw * 2 + 0.4);
    for (let i = 0; i < 4; i++) {
      const c = child(f, 0, 0, 0, (i * Math.PI) / 2);
      g.m(BRASS, P.iron).disc(c, 0, ht / 2, hw + 0.03, r * 1.15, 16);
      g.m(0xfff0cc, P.clock, 2.2).disc(c, 0, ht / 2, hw + 0.06, r, 20);
      g.m(WHITE, P.plaster).box(c, hw, 0, hw, 0.3, ht + 0.6, 0.3, 1, 1);
    }
  }
  // Exterior lantern and clock stage.
  g.fillAt = null; g.fill = 0.5; g.cover = 0;
  const lf = frame(up(o, 16), h.rotationY);
  g.m(WHITE, P.plaster).box(lf, 0, 0, 0, 7, 4.2, 7, 0.7, 1);
  for (let i = 0; i < 4; i++) {
    const c = child(lf, 0, 0, 0, (i * Math.PI) / 2);
    for (const x of [-1.6, 0, 1.6]) g.m(0xffc890, P.window, 2.0).panel(c, x, 1.4, 3.53, 1.0, 2.0);
    g.m(WHITE, P.plaster).lathe(at(c, 3.5, 0, 3.5), [[0.6, 0], [0.6, 4.6], [0.1, 5.6]], 6);
  }
  g.m(0x5e5a55, P.shutters).lathe(up(o, 20.2), [[4.9, 0], [2.4, 2.4], [0, 2.6]], 4, rot + Math.PI / 4, true);
  clockTower(frame(up(o, 22.6), h.rotationY), 1.6, 3.4, 1.25);
  g.m(0xbfb8a8, P.iron).lathe(up(o, 26.2), [[1.9, 0], [0.8, 0.8], [1.1, 1.6], [0.3, 2.6], [0.05, 4.3]], 8);
  g.fill = 0;
}
