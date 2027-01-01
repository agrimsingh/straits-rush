// Furnishings of photographed corners: tactile paving on the ramp, round concrete bollards and edged beds.
import { hash, lerp } from '../kit/geom';
import type { Planting } from '../kit/layer';
import { occupied } from '../kit/occupied';
import { SURFACE_ID } from '../kit/surfaces';
import { sampleRing } from './clip';
import type { Scene } from './gen';
import { G_BLOB } from './grime';
import { raised, type FittedCorner } from './layout';
import { stripAt } from './net';
import { F_SOFT, topAt } from './pieces';
import { block, Sculpt, stud, UP, type Map3 } from './sculpt';

/** Profile of a cast bollard: [radius, height, ao, tone]. */
const BOLLARD = [[0.135, -0.05, 0.7, 0.8], [0.13, 0.12, 1, 0.92], [0.115, 0.56, 1, 1], [0.102, 0.575, 0.8, 0.8], [0.102, 0.6, 0.8, 0.8], [0.115, 0.615, 1, 1], [0.112, 0.66, 1, 1.05], [0.085, 0.71, 1, 1.1], [0.04, 0.735, 1, 1.1], [0, 0.74, 1, 1.1]];

export function fittedCorners(sc: Scene) {
  for (const k of sc.mod.fitted) {
    const c = k.curve, r = sc.ctx.rect, pad = 40;
    if (c[0] < r.minX - pad || c[0] > r.maxX + pad || c[1] < r.minZ - pad || c[1] > r.maxZ + pad) continue;
    build(sc, k);
  }
}

function build(sc: Scene, k: FittedCorner) {
  const { ctx, mod } = sc, S = new Sculpt(sc.em.m), F = new Sculpt((sc.fine ?? sc.em).m), low = ctx.quality === 'low';
  const clear = (x: number, z: number, r: number) => ctx.clear.empty || !(['props', 'edges', 'cut', 'walks'] as const).some((q) => ctx.clear.blocked(q, x, z, r, k.y, k.y + 1));
  const top = (x: number, z: number) => {
    const p = topAt(sc.verges, x, z, k.y);
    if (!p || topAt(sc.roads, x, z, k.y)) return k.y;
    let b = sampleRing(p.r, x, z, 2);
    const w = 1 - sampleRing(p.r, x, z, 6) / 2;
    if (w > 0 && mod.net.varies(p.cx, p.cz)) b = lerp(b, mod.net.height(x, z, b), w);
    return b + raised(mod.lift(x, z, b));
  };

  // walk the return from the side street toward the main road
  const c = k.curve, n = c.length / 2, cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(c[2 * i] - c[2 * i - 2], c[2 * i + 1] - c[2 * i - 1]));
  const L = cum[n - 1], sideSt = mod.net.strip(k.side), mainSt = mod.net.strip(k.main);
  const s0 = stripAt(sideSt, 0), first = Math.hypot(c[0] - s0.x, c[1] - s0.z) > Math.hypot(c[2 * n - 2] - s0.x, c[2 * n - 1] - s0.z);
  /** Point `u` metres round the return from the side street and `o` metres in from the kerb. */
  const P: Map3 = (u, o, h) => {
    const t = Math.min(L - 1e-4, Math.max(0, first ? u : L - u));
    let i = 0; while (i < n - 2 && cum[i + 1] < t) i++;
    const l = cum[i + 1] - cum[i] || 1, f = (t - cum[i]) / l, ax = c[2 * i], az = c[2 * i + 1], ex = (c[2 * i + 2] - ax) / l, ez = (c[2 * i + 3] - az) / l;
    // travelling A to B the footway lies on the left
    const x = ax + ex * l * f + ez * o, z = az + ez * l * f - ex * o;
    return [x, top(x, z) + h, z];
  };

  // tactile paving behind the dropped kerb
  const t0 = L * 0.2, t1 = t0 + 1.5, tiles = 5;
  const mid = P((t0 + t1) / 2, 0.7, 0);
  if (ctx.owns(mid[0], mid[2]) && clear(mid[0], mid[2], 1)) {
    for (let i = 0; i < tiles; i++) for (let j = 0; j < 2; j++) {
      const a = lerp(t0, t1, i / tiles), b = lerp(t0, t1, (i + 1) / tiles), o = 0.38 + j * 0.3, g = 0.95 + 0.2 * hash(i, j + 40);
      S.use(SURFACE_ID.tactile, g * 0.95, g, g * 1.6).q(P(a, o, 0.012), P(b, o, 0.012), P(b, o + 0.3, 0.012), P(a, o + 0.3, 0.012), UP, [a, o, b, o, b, o + 0.3, a, o + 0.3]);
      if (sc.fine) for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) {
        const w = P(lerp(a, b, (p + 0.5) / 3), o + 0.05 + q * 0.1, 0.012);
        F.use(SURFACE_ID.tactile, g * 0.95, g, g * 1.6);
        stud(F.m, w[0], w[1], w[2], 0.024, 0, 0, 0.024, 0.01);
      }
    }
  }

  // three bollards across the opening
  [0.14, 0.46, 0.78].forEach((f, i) => {
    const [x, y, z] = P(L * f, 1.2, 0);
    if (!ctx.owns(x, z) || !clear(x, z, 0.5) || occupied(ctx.city, x, z, 0.3)) return;
    bollard(S, x, y, z, 1.5 + 0.2 * hash(i, 61), low ? 6 : 14);
    sc.grime?.patch(G_BLOB, (u, o, h) => [x + u, y + h, z + o], -0.45, 0.45, -0.45, 0.45, 0.005, 0.8);
  });

  // raised concrete edging and planting in both beds
  const plants: NonNullable<Planting['plants']> = [], lines: NonNullable<Planting['lines']> = [];
  const bed = (st: typeof sideSt, sg: number, a: number, b: number, depth: number, hedge: boolean) => {
    const Q: Map3 = (s, o, h) => { const q = stripAt(st, s), l = sg * (q.h + o), x = q.x + q.lx * l, z = q.z + q.lz * l; return [x, top(x, z) + h, z]; };
    const soft = (s: number, o: number) => { const [x, , z] = Q(s, o, 0), p = topAt(sc.verges, x, z, k.y); return !!p && !!(p.f & F_SOFT) && p.edge === st.id && !topAt(sc.roads, x, z, k.y) && clear(x, z, 0.4) && !ctx.city.buildingAt(x, z); };
    const kerb = (u0: number, u1: number, o0: number, o1: number, key: number) => {
      const g = 1.3 + 0.2 * hash(key, 62);
      S.use(SURFACE_ID.concrete, g, g, g * 0.97);
      block(S, Q, u0, u1, o0, o1, 0.14, -0.04, low ? 0 : 0.015, [0.3 + g, 0.4, 1, 0.14]);
    };
    const run: [number, number, number][] = [];
    const flush = () => { if (run.length > 1) lines.push({ species: 'hedge-low', points: run.splice(0), opts: { seed: 417 } }); run.length = 0; };
    const N = Math.max(1, Math.round(b - a));
    for (let i = 0; i < N; i++) {
      const u0 = lerp(a, b, i / N), u1 = lerp(a, b, (i + 1) / N), m = (u0 + u1) / 2, [x, y, z] = Q(m, depth / 2 + 0.1, 0);
      if (!ctx.owns(x, z) || !soft(m, depth / 2) || !soft(m, depth - 0.1)) { flush(); continue; }
      kerb(u0 + 0.005, u1 - 0.005, depth - 0.07, depth + 0.07, i + st.id);
      kerb(u0 + 0.005, u1 - 0.005, 0.2, 0.32, i + st.id + 50);
      if (i === 0) kerb(u0 - 0.02, u0 + 0.12, 0.32, depth - 0.07, 90);
      if (i === N - 1 && !hedge) kerb(u1 - 0.12, u1 + 0.02, 0.32, depth - 0.07, 91);
      if (hedge) { run.push([x, y, z]); continue; }
      for (const [f, o] of [[0.2, 0.7], [0.55, 1.1], [0.85, 0.72]]) {
        const w = Q(lerp(u0, u1, f), o, 0);
        if (!occupied(ctx.city, w[0], w[2], 0.4)) plants.push({ species: (i + Math.round(f * 5)) % 3 ? 'ornamental-grass' : 'fern-clump', variant: 1, position: [w[0], w[1], w[2]], height: 0.65 + 0.25 * hash(i, f * 20) });
      }
    }
    flush();
  };
  bed(sideSt, k.q.sideSg, k.q.sideBed[0], k.q.sideBed[1], k.q.sideDepth, false);
  bed(mainSt, k.q.mainSg, k.q.mainBed, mainSt.s[mainSt.n - 1], 1.8, true);

  const [cx, , cz] = P(L / 2, 2, 0);
  if (ctx.owns(cx, cz)) {
    // the photographed corner is open paving
    const A = P(L * 0.25, 2.4, 0), B = P(L * 0.75, 2.4, 0);
    ctx.plant({ clearances: [{ corridor: [[A[0], A[2]], [B[0], B[2]]], halfWidth: 2.6, affects: 'trees' }] });
  }
  if (plants.length || lines.length) ctx.plant({ plants, lines });
  S.m.ao = F.m.ao = 1;
}

function bollard(S: Sculpt, x: number, y: number, z: number, t: number, seg: number) {
  const m = S.m, base = m.vertexCount;
  m.sid = SURFACE_ID.concrete;
  for (let j = 0; j < BOLLARD.length; j++) {
    const [r, h, ao, g] = BOLLARD[j], p = BOLLARD[Math.max(0, j - 1)], q = BOLLARD[Math.min(BOLLARD.length - 1, j + 1)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nr = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l;
    m.r = m.g = t * g; m.b = t * g * 0.97; m.ao = ao;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      m.v(x + cx * r, y + h, z + cz * r, cx * nr, ny, cz * nr, (i / seg) * 0.8, h + 0.3);
    }
  }
  for (let j = 0; j + 1 < BOLLARD.length; j++) for (let i = 0; i < seg; i++) {
    const a = base + j * (seg + 1) + i, b = a + seg + 1;
    m.tri(a, b, b + 1); m.tri(a, b + 1, a + 1);
  }
}
