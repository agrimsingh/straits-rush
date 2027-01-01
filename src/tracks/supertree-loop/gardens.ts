// Structures after the Gardens' own: the pebble zigzags, rockery, bamboo and moon gate of the Chinese Garden.
import { groundLight } from './clutter';
import { add, cross, lift, mix, mul, norm, rng, sub, UP, type Mesh3, type V } from './mesh';
import { MAT } from './shading';
import type { Site } from './site';

type Rnd = () => number;
const xz = (p: V): [number, number] => [p[0], p[2]];
const onGround = (S: Site, p: V, h = 0): V => [p[0], S.ground(p[0], p[2]) + h, p[2]];
const jitter = (r: Rnd, k: number): V => [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];

/** A spray of leaves growing from `o` toward `dir`. */
function spray(S: Site, r: Rnd, o: V, dir: V, size: number, color: number, slim: number, n: V) {
  const d = norm(dir), side = norm(cross(d, add([0.3, 0.9, 0.2], jitter(r, 2.4))));
  S.leaves.use(0, color, slim, r()).card(add(o, d, -size * 0.15), d, side, size, size * (slim ? 0.9 : 1.1), norm(add(n, UP, 0.6)));
}

const VINE = [0x34461f, 0x3d4d22, 0x2c3c1c, 0x46522a];

/** Pale pebble bands zigzagging along the heritage paving. */
function zigzags(S: Site, from: number, to: number) {
  const H = 0.045, W = 0.55, LEG = 6, AMP = 2.6;
  for (const [lane, phase] of [[-0.52, 0], [0.05, 0.5], [0.6, 0.25]]) {
    const legs = Math.floor((to - from) / LEG);
    // Corners in (s, d).
    const C: [number, number][] = [];
    for (let i = 0; i <= legs; i++) {
      const s = from + i * LEG + phase * 4, fr = S.t.frameAt(0, s);
      C.push([s, lane * (lane > 0 ? fr.L : fr.R) + (i % 2 ? AMP : -AMP) / 2]);
    }
    const edge = (i: number, sg: number): [number, number] => {
      const a = C[Math.max(0, i - 1)], b = C[i], c = C[Math.min(legs, i + 1)];
      const u = (p: number[], q: number[]) => { const x = q[0] - p[0], z = q[1] - p[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
      const d0 = i ? u(a, b) : u(b, c), d1 = i < legs ? u(b, c) : d0;
      const m = u([0, 0], [-(d0[1] + d1[1]), d0[0] + d1[0]]), k = (W / 2) / Math.max(0.5, -m[0] * d0[1] + m[1] * d0[0]);
      return [b[0] + m[0] * k * sg, b[1] + m[1] * k * sg];
    };
    for (let i = 0; i < legs; i++) {
      const g = S.g(S.at(0, C[i][0], C[i][1])); g.use(MAT.pebble, 0x9c9a94, 0, 0.3);
      const A = [edge(i, -1), edge(i, 1)], B = [edge(i + 1, -1), edge(i + 1, 1)], N = 4;
      const P = (j: number, e: number) => S.at(0, A[e][0] + ((B[e][0] - A[e][0]) * j) / N, A[e][1] + ((B[e][1] - A[e][1]) * j) / N, H);
      for (let j = 0; j < N; j++) g.face(P(j, 0), P(j + 1, 0), P(j + 1, 1), P(j, 1), UP);
    }
  }
}

/** Tall, craggy limestone pinnacle built from stacked, flat-shaded lumps. */
function rock(g: Mesh3, r: Rnd, o: V, H: number, R: number, rich: boolean) {
  const lumps = Math.max(2, Math.round(H / 1.1)), sides = rich ? 9 : 7, rows = rich ? 5 : 4;
  let c = o;
  for (let m = 0; m < lumps; m++) {
    const h = (H / lumps) * 1.45, rad = R * (1 - (0.35 * m) / lumps) * (0.85 + r() * 0.3), ph = r() * 6;
    const col = Array.from({ length: sides }, () => 0.7 + r() * 0.55);
    const ring: V[][] = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, prof = [0.55, 0.95, 1.05, 0.9, 0.7, 0.3][Math.round((t * 5))];
      ring.push(col.map((k, i): V => { const a = ph + (i / sides) * 6.283, rr = rad * prof * k * (0.8 + r() * 0.4); return [c[0] + Math.cos(a) * rr, c[1] + t * h + (r() - 0.5) * 0.15, c[2] + Math.sin(a) * rr * 0.8]; }));
    }
    g.use(MAT.rock, 0x5a5b59, 0, r());
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) {
      const A = ring[j][i], B = ring[j][(i + 1) % sides], C = ring[j + 1][(i + 1) % sides], D = ring[j + 1][i];
      const mid = mix(A, C, 0.5), n: V = [mid[0] - c[0], (mid[1] - c[1] - h / 2) * 0.8, mid[2] - c[2]];
      const i0 = g.count;
      g.face(A, B, C, D, n);
      for (let v = i0; v < i0 + 4; v++) { g.uv[v * 2] = g.pos[v * 3] * 0.8 + g.pos[v * 3 + 2] * 0.6 - Math.floor(o[0]); g.uv[v * 2 + 1] = g.pos[v * 3 + 1]; }
    }
    const top = ring[rows], apex = lift(c, h * 1.08);
    for (let i = 0; i < sides; i++) g.face(top[i], top[(i + 1) % sides], apex, mix(apex, top[i], 0.01), UP);
    c = add(lift(c, H / lumps), [r() - 0.5, 0, r() - 0.5], 0.35);
  }
}

/** Clump of golden bamboo with leafy tops. */
function bamboo(S: Site, g: Mesh3, r: Rnd, o: V, H: number) {
  const n = [8, 14, 22, 28, 32][S.level], leaves = [6, 10, 14, 16, 18][S.level];
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.9, out: V = [Math.cos(a), 0, Math.sin(a)];
    const h = H * (0.7 + r() * 0.35), base = add(lift(o, -0.2), out, d), spread = 0.4 + d * 1.6 + r() * 0.6;
    const at = (t: number) => add(lift(base, h * t), out, spread * t * t);
    g.use(MAT.culm, r() < 0.7 ? 0xb59a3c : 0x8f8a3a, 0, r()).tube([at(0), at(0.35), at(0.7), at(1)], (k) => 0.05 - k * 0.011, S.rich ? 5 : 4);
    for (let j = 0; j < leaves; j++) {
      const t = 0.45 + (0.55 * (j + r())) / leaves, dir = add(add(out, jitter(r, 1.6)), UP, -0.3);
      spray(S, r, at(t), dir, 1.1 + r() * 0.6, [0x4a5e2a, 0x56682e, 0x3e5026][j % 3], 1, out);
    }
  }
}

/** White wall pierced by a round gate and two small round windows, edged in deep red. */
function moonGate(g: Mesh3, o: V, along: V, face: V, rich: boolean) {
  const T = 0.45, R = 2.7, CY = 2.15, WHITE = 0xbdbab2, RED = 0x6e2a2c;
  const P = (x: number, y: number, z: number): V => add(add(lift(o, y), along, x), face, z);
  // Outer outline: a dome over the gate sweeping down into low wings.
  const outer = (a: number): [number, number] => {
    const dx = Math.cos(a), dy = Math.sin(a);
    const top = (x: number) => { const ax = Math.abs(x); return Math.max(2.9, 5.9 - (ax * ax) / 5); };
    let t = 0;
    for (t = R; t < 12; t += 0.05) { const x = dx * t, y = CY + dy * t; if (y < -1.5 || y > top(x) || Math.abs(x) > 5.6) break; }
    return [dx * t, CY + dy * t];
  };
  const N = rich ? 64 : 36;
  const inner = (a: number): [number, number] => [Math.cos(a) * R, Math.max(0.05, CY + Math.sin(a) * R)];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const i_0 = inner(a0), i_1 = inner(a1), o0 = outer(a0), o1 = outer(a1);
    const q = (p: [number, number], z: number) => P(p[0], p[1], z);
    for (const z of [-1, 1]) {
      g.use(MAT.stone, WHITE, 0, 0.4).face(q(i_0, (z * T) / 2), q(i_1, (z * T) / 2), q(o1, (z * T) / 2), q(o0, (z * T) / 2), mul(face, z));
      // Red trim around the opening.
      const e = (a: number): [number, number] => [Math.cos(a) * (R + 0.14), Math.max(0.05, CY + Math.sin(a) * (R + 0.14))];
      if (i_0[1] > 0.06 || i_1[1] > 0.06) g.use(MAT.metal, RED, 0, 0.5).face(q(i_0, z * (T / 2 + 0.02)), q(i_1, z * (T / 2 + 0.02)), q(e(a1), z * (T / 2 + 0.02)), q(e(a0), z * (T / 2 + 0.02)), mul(face, z));
    }
    const am = (a0 + a1) / 2, radial = add(mul(along, Math.cos(am)), UP, Math.sin(am));
    if (i_0[1] > 0.06 || i_1[1] > 0.06) g.use(MAT.metal, RED, 0, 0.5).face(q(i_0, -T / 2), q(i_1, -T / 2), q(i_1, T / 2), q(i_0, T / 2), mul(radial, -1));
    g.use(MAT.metal, RED, 0, 0.5).face(q(o0, -T / 2), q(o1, -T / 2), q(o1, T / 2), q(o0, T / 2), radial);
  }
  // Coping along the skyline.
  const cap: V[] = [];
  for (let x = -5.6; x <= 5.61; x += 0.4) cap.push(P(x, Math.max(2.9, 5.9 - (x * x) / 5), 0));
  g.use(MAT.metal, RED, 0, 0.5).tube(cap, 0.1, 5);
  // Round windows in the wings, shown as dark recesses with red rims.
  for (const sx of [-4.3, 4.3]) for (const z of [-1, 1]) {
    const M = 16, c = (k: number, rr: number, dz: number) => P(sx + Math.cos((k / M) * 6.2832) * rr, 1.5 + Math.sin((k / M) * 6.2832) * rr, z * (T / 2 + dz));
    for (let k = 0; k < M; k++) {
      g.use(MAT.rubber, 0x2a3024, 0, 0.5).face(P(sx, 1.5, z * (T / 2 + 0.015)), c(k, 0.62, 0.015), c(k + 0.5, 0.62, 0.015), c(k + 1, 0.62, 0.015), mul(face, z));
      g.use(MAT.metal, RED, 0, 0.5).face(c(k, 0.6, 0.03), c(k + 1, 0.6, 0.03), c(k + 1, 0.74, 0.03), c(k, 0.74, 0.03), mul(face, z));
    }
  }
  // Paved terrace the gate stands on. Its height above the ground keeps onlookers off it.
  for (let z = -1.5; z < 3.5; z += 1) g.use(MAT.stone, 0x6e6e6c, 0, 0.3 + z * 0.1).block(P(-5.8, -1.5, z + 0.5), P(5.8, -1.5, z + 0.5), 1.0, 1.56, 0);
}

function clearAround(S: Site, c: V, rad: number) {
  const polygon = Array.from({ length: 8 }, (_, i): [number, number] => [c[0] + Math.cos(i * 0.785) * rad, c[2] + Math.sin(i * 0.785) * rad]);
  S.clear.push({ polygon, affects: 'trees', margin: 0 });
}

/** Dress the heritage stretch after the Chinese Garden. */
export function chineseGarden(S: Site) {
  const r = rng(1485), main = S.t.data.paths[0], run = main.samples.filter((q) => q.style === 'heritage');
  if (!run.length) return;
  zigzags(S, run[0].s + 6, run[run.length - 1].s - 14);
  const B = main.anchors.bulge;
  const spot = (s: number, sg: number, out: number) => onGround(S, S.beside(0, s, sg, out));
  const ok = (p: V, gap: number) => S.free(p[0], p[2], gap, p[1] + 1);

  // Moon gate on the inside of the bend, turned toward oncoming karts.
  for (const [ds, out] of [[48, 7], [42, 7], [56, 8], [36, 8]]) {
    const s = B + ds, c = spot(s, 1, out), f = S.fwd(0, s), l = S.left(0, s);
    const face = norm(add(mul(f, -0.75), l, -0.66)), along: V = [face[2], 0, -face[0]];
    if (![-5.6, 0, 5.6].every((x) => ok(add(c, along, x), 2))) continue;
    const road = S.beside(0, s, 1, 0)[1], o: V = [c[0], Math.max(c[1] + 0.35, road - 0.15), c[2]];
    const g = S.g(o); g.base = o[1];
    moonGate(g, o, along, face, S.rich);
    // Keep the approach to the gate open, with low planting at its feet.
    for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [0, 3, 6]) S.take(...xz(add(add(o, along, x), face, z)), 2.2);
    clearAround(S, o, 9);
        for (const x of [-5, -3.6, 3.6, 5]) S.plant('ornamental-grass', onGround(S, add(add(o, along, x), face, 4)), 0.9);
    for (const x of [-3.4, 3.4]) {
      const u = lift(add(add(o, along, x), face, 2.4), 0.06);
      groundLight(S, u, x > 0);
      S.glow(lift(add(u, face, 2.5), 3), 0xffe6cc, 5, 12);
    }
    for (const x of [-7, 7]) {
      const bm = onGround(S, add(add(o, along, x), face, -0.3));
      if (ok(bm, 1.8)) { bamboo(S, g, r, bm, 8.5); S.take(...xz(bm), 1.6); }
    }
    break;
  }

  // Groups of standing stones and bamboo along both verges.
  const groups: [number, number, 'rock' | 'bamboo'][] = [
    [-62, -1, 'rock'], [-48, -1, 'bamboo'], [-40, 1, 'rock'], [-30, -1, 'rock'], [-18, 1, 'bamboo'], [-4, 1, 'rock'],
    [12, 1, 'bamboo'], [28, -1, 'rock'], [28, 1, 'rock'], [36, 1, 'rock'], [32, 1, 'bamboo'], [33, -1, 'bamboo'], [38, -1, 'rock'], [44, -1, 'bamboo'], [50, -1, 'rock'], [62, 1, 'rock'], [66, -1, 'rock'], [78, -1, 'bamboo'],
  ];
  groups.forEach(([ds, sg, kind], gi) => {
    const s = B + ds, f = S.fwd(0, s), out = mul(S.left(0, s), sg), c = spot(s, sg, 2.6);
    if (!ok(c, 1.8) || S.isTaken(c[0], c[2], 0.5)) return;
    const drop = Math.max(0, S.beside(0, s, sg, 0)[1] - c[1]);
    const g = S.g(c); g.base = c[1];
    if (kind === 'rock') {
      const tall = (sg < 0 ? 4.2 : 3.4) + drop + r() * 1.2;
      rock(g, r, lift(c, -0.4), tall + 0.4, 0.8, S.rich);
      rock(g, r, lift(onGround(S, add(add(c, f, 1.6), out, 0.6)), -0.4), tall * 0.7, 0.7, S.rich);
      if (S.level > 0) rock(g, r, lift(onGround(S, add(add(c, f, -1.3), out, -0.4)), -0.3), 1.5 + drop, 0.6, S.rich);
      S.plant('ornamental-grass', onGround(S, add(add(c, f, 0.5), out, -1.1)), 0.9);
      S.shade(c, 1.8);
      S.take(...xz(c), 2.2);
    } else {
      bamboo(S, g, r, c, 7.5 + drop);
      S.shade(c, 1.6);
      S.take(...xz(c), 1.6);
    }
    if (gi % 2 === 0 || S.rich) {
      const u = onGround(S, add(c, out, -1.4));
      groundLight(S, u, false);
      if (gi % 3 === 0) S.lights.push({ position: { x: u[0] - out[0] * 2, y: u[1] + 4, z: u[2] - out[2] * 2 }, color: 0xffe0c0, intensity: 14, range: 12, preset: 'window' });
      S.glow(lift(add(u, out, -1.5), 2.6), 0xffe4c8, 3, 10);
    }
  });
}
