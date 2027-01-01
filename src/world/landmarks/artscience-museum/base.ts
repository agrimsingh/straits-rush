import type { BakeLight, MeshBuilder } from '../_kit/kit';
import { Geo, UP, WARM } from './geo';
import { buildGround } from './ground';
import { buildLobby } from './lobby';
import { BELLY_Y, PETALS, shell } from './lotus';
import { COL_FOOT_R, COL_TOP_R, CORE_GLASS, CORE_R, DECK_Y, frame, STAIR_C, STAIRS } from './site';
import { DIAGRID, M } from './surfaces';
import { add, cross, lerp, lerp3, madd, mul, norm, polar, polar2, sub, TAU, type P2, type V3 } from './vec';

export function buildBase(b: MeshBuilder): BakeLight[] {
  const g = new Geo(b);
  buildGround(g);
  columns(g);
  core(g);
  buildLobby(g, bellyTop);
  if (b.lod < 2) for (const [deg, r] of STAIRS) stair(g, deg, r);
  return g.lights;
}

/** Lowest belly height over a point. */
function soffit(x: number, z: number) {
  const a = Math.atan2(x, -z);
  let best = PETALS[0], bd = 9;
  for (const p of PETALS) { const d = Math.abs(Math.atan2(Math.sin(a - p.B), Math.cos(a - p.B))); if (d < bd) { bd = d; best = p; } }
  return best.yAt(false, x, z);
}

let belly: V3[][][] | undefined;
/** Highest point of the built belly over (x, z), for members that must run into it. */
function bellyTop(x: number, z: number) {
  belly ??= PETALS.map((p) => shell(p, 18, 22, 14).bot);
  let y = -1;
  for (const G of belly) for (let i = 0; i + 1 < G.length; i++) for (let j = 0; j + 1 < G[0].length; j++) {
    const A = G[i][j], B = G[i + 1][j], C = G[i + 1][j + 1], D = G[i][j + 1];
    for (const [p, q, r] of [[A, B, C], [A, C, D]]) {
      const d = (q[2] - r[2]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[2] - r[2]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((q[2] - r[2]) * (x - r[0]) + (r[0] - q[0]) * (z - r[2])) / d, v = ((r[2] - p[2]) * (x - r[0]) + (p[0] - r[0]) * (z - r[2])) / d, w = 1 - u - v;
      if (u >= 0 && v >= 0 && w >= 0) y = Math.max(y, u * p[1] + v * q[1] + w * r[1]);
    }
  }
  return y < 0 ? soffit(x, z) : y;
}

const circle = (r: number, n: number): P2[] => Array.from({ length: n }, (_, i) => polar2((i / n) * TAU, r));
/** Band around the core. Profile [r, y]; rising faces look outward and inward-running faces look up. */
function band(g: Geo, s: typeof M.diagrid, prof: P2[], n: number) {
  for (let i = 0; i + 1 < prof.length; i++) g.lathe(s, 0, 0, [prof[i], prof[i + 1]], n);
}

/** Member with chamfered corners between two sections. */
function blade(g: Geo, s: typeof M.column, a: V3, b: V3, X: V3, Z: V3, wa: number, da: number, wb: number, db: number) {
  const ch = g.near ? 0.06 : 0;
  const sec = (w: number, d: number): P2[] => ch ? [[-w + ch, -d], [w - ch, -d], [w, -d + ch], [w, d - ch], [w - ch, d], [-w + ch, d], [-w, d - ch], [-w, -d + ch]] : [[-w, -d], [w, -d], [w, d], [-w, d]];
  const A = sec(wa, da), B = sec(wb, db), len = Math.hypot(...sub(b, a));
  let u = 0;
  A.forEach((p, i) => {
    const j = (i + 1) % A.length, q = A[j], w = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const P = (c: V3, v: P2) => madd(madd(c, X, v[0]), Z, v[1]);
    g.quad(s, P(a, p), P(a, q), P(b, B[j]), P(b, B[i]), add(mul(X, p[0] + q[0]), mul(Z, p[1] + q[1])), [[u, a[1]], [u + w, a[1]], [u + w, a[1] + len], [u, a[1] + len]]);
    u += w;
  });
}

function columns(g: Geo) {
  for (const p of PETALS) {
    const lo = polar(p.B, COL_FOOT_R, DECK_Y - 0.2), h = polar(p.B, COL_TOP_R);
    const hi: V3 = [h[0], Math.max(soffit(h[0], h[2]), bellyTop(h[0], h[2])) + 1.6, h[2]];
    g.with({ ao: 0.9 }, () => blade(g, M.column, lo, hi, p.side(), p.axis(), 0.32, 0.62, 0.36, 0.8));
    if (g.lod === 2) continue;
    // flush shoe and in-ground grazer, kept low so the drive line stays clear
    g.obox(M.kerb, polar(p.B, COL_FOOT_R + 0.05, DECK_Y + 0.03), p.side(0.42), [0, 0.04, 0], p.axis(0.74));
    const f = polar(p.B, COL_FOOT_R - 1.05, DECK_Y);
    g.obox(M.kerb, add(f, [0, 0.01, 0]), p.side(0.3), [0, 0.015, 0], p.axis(0.16));
    g.obox(M.lamp, add(f, [0, 0.02, 0]), p.side(0.22), [0, 0.012, 0], p.axis(0.09));
    g.light({ type: 'uplight', pos: add(f, [0, 0.15, 0]), target: lerp3(lo, hi, 0.6), cone: 22, feather: 0.8, color: 0xffd6a8, intensity: 1.6, reach: 5, range: 16, soften: 0.7, wrap: 0.35 });
    g.light({ type: 'point', pos: add(f, [0, 0.5, 0]), color: WARM, intensity: 0.8, reach: 1.2, range: 5 });
  }
}

function core(g: Geo) {
  const seg = g.pick(60, 30, 10), y0 = DECK_Y + 0.3, y1 = BELLY_Y - 0.4;
  if (g.lod === 2) { g.with({ glow: 0.5 }, () => g.walls(M.coreFar, circle(CORE_R, seg), 0, BELLY_Y + 0.1)); return; }
  // collar carrying the diagrid heads
  band(g, M.collar, [[CORE_R + 0.5, y1 - 0.1], [CORE_GLASS, y1 - 0.1]], seg);
  band(g, M.collar, [[CORE_R + 0.5, y1 - 0.1], [CORE_R + 0.6, y1], [CORE_R + 0.6, BELLY_Y + 3.5]], seg);
  band(g, M.coping, [[CORE_R + 0.45, DECK_Y - 0.1], [CORE_R + 0.45, y0 - 0.04], [CORE_R + 0.41, y0], [CORE_GLASS, y0]], seg);

  // white diagrid: two crossing families of members
  for (let i = 0; i < DIAGRID; i++) for (const d of [-1, 1]) {
    const a0 = (i / DIAGRID) * TAU, a1 = ((i + d) / DIAGRID) * TAU, r = CORE_R - (d > 0 ? 0 : 0.42);
    const A = polar(a0, r, y0 - 0.1), B = polar(a1, r, y1 + 0.1), t = norm(sub(B, A));
    const rad = polar((a0 + a1) / 2, 1), X = norm(cross(t, rad)), Z = cross(X, t);
    blade(g, M.diagrid, A, B, X, Z, 0.36, 0.2, 0.36, 0.2);
  }
  for (let i = 0; i < DIAGRID; i++) {
    const a = ((i + 0.5) / DIAGRID) * TAU, f = polar(a, CORE_R + 1.6, DECK_Y);
    g.disc(M.kerb, add(f, [0, 0.012, 0]), 0.22, 8); g.disc(M.lamp, add(f, [0, 0.02, 0]), 0.14, 8);
    g.light({ type: 'uplight', pos: add(f, [0, 0.15, 0]), target: polar(a + 0.12, CORE_R, 7), cone: 32, feather: 0.8, color: 0xffe0c0, intensity: 2.4, reach: 5, range: 15, soften: 0.6, wrap: 0.4 });
  }

  // glazing
  const n = g.pick(30, 20), rows = [y0, 3.2, 5.9, 8.7, y1];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, out = polar((a0 + a1) / 2, 1);
    for (let j = 0; j < 4; j++) g.with({ phase: ((i * 4 + j) * 0.618) % 1 }, () => g.quad(M.clearCore, polar(a0, CORE_GLASS, rows[j]), polar(a1, CORE_GLASS, rows[j]), polar(a1, CORE_GLASS, rows[j + 1]), polar(a0, CORE_GLASS, rows[j + 1]), out));
    if (g.near || i % 2 === 0) g.bar(M.mullion, polar(a0, CORE_GLASS, y0), polar(a0, CORE_GLASS, y1), 0.07, 0.12, out);
  }
  for (const y of rows.slice(1, 4)) band(g, M.mullion, [[CORE_GLASS + 0.04, y - 0.05], [CORE_GLASS + 0.04, y + 0.05]], n);

  // Open atrium behind the glass: the far side of the diagrid shows through, around the pool under the oculus.
  const pool = 5.2;
  g.with({ glow: 0.6 }, () => g.cap(M.inFloor, circle(CORE_GLASS, n), y0, false, [circle(pool, n)]));
  band(g, M.inWall, [[pool + 0.3, y0], [pool + 0.3, y0 + 0.5]], n);
  g.cap(M.inWall, circle(pool + 0.3, n), y0 + 0.5, false, [circle(pool, n)]);
  g.cap(M.inDark, circle(pool, n), y0 + 0.4);
  g.with({ glow: 0.5 }, () => g.cap(M.inWarm, circle(pool - 0.1, n), y0 + 0.41, false, [circle(pool - 0.22, n)]));
  // lit ring under the soffit
  g.with({ glow: 0.5 }, () => g.cap(M.inWarm, circle(7.4, n), BELLY_Y - 0.08, true, [circle(7.25, n)]));
  band(g, M.inCore, [[7.6, y1 - 0.5], [7.6, BELLY_Y]], n);
  g.with({ glow: 0.8 }, () => g.lathe(M.inCore, 0, 0, [[7.5, BELLY_Y], [7.5, y1 - 0.5]], n));
  g.cap(M.inCore, circle(7.6, n), y1 - 0.5, true, [circle(7.5, n)]);
  // spill from the glazing onto the paving
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    g.light({ type: 'point', pos: polar(a, CORE_R + 0.8, 2.5), color: WARM, intensity: 0.45, reach: 3, range: 10, shadows: false });
  }
}

/** Open steel switchback stair with rounded landings, rising into the shell. */
function stair(g: Geo, deg: number, r: number) {
  const o = frame(deg, r, STAIR_C), half = 2.6, w = 1.3, lane = 0.8;
  const top = bellyTop(...frame(deg, r, STAIR_C - half - 0.4));
  const H = top - DECK_Y - 2.4, flights = 2 * Math.max(2, Math.round(H / 5.6)), rise = H / flights, y0 = DECK_Y;
  g.at(o[0], 0, o[1], (-deg * Math.PI) / 180, () => {
    const guard = (path: V3[]) => {
      for (let i = 0; i + 1 < path.length; i++) {
        const A = path[i], B = path[i + 1];
        g.bar(M.rail, add(A, [0, 1.05, 0]), add(B, [0, 1.05, 0]), 0.05);
        for (const h of g.near ? [0.3, 0.55, 0.8] : [0.55]) g.bar(M.rail, add(A, [0, h, 0]), add(B, [0, h, 0]), 0.025, g.near ? 0.025 : 0.1);
      }
      path.forEach((p, i) => { if (g.near || i % 2 === 0) g.bar(M.stair, p, add(p, [0, 1.05, 0]), 0.05); });
    };
    // slim central mast
    g.box(M.stair, -0.5, y0, -0.14, 0.5, y0 + H, 0.14);
    for (let i = 0; i < flights; i++) {
      const d = i % 2 ? -1 : 1, z = d * lane, xa = -d * half, xb = d * half, ya = y0 + i * rise, yb = ya + rise;
      const n = g.near ? Math.round(rise / 0.18) : 5, run = (2 * half) / n;
      for (let s = 0; s < n; s++) {
        const x = xa + d * s * run, y = lerp(ya, yb, (s + 1) / n);
        g.box(M.tread, x, y - 0.05, z - w / 2, x + d * (run + 0.02), y, z + w / 2, '');
      }
      for (const zo of [z + w / 2, z - w / 2]) {
        g.bar(M.stair, [xa, ya, zo], [xb, yb, zo], 0.08, 0.35, UP, true);
        guard([0, 0.25, 0.5, 0.75, 1].map((t): V3 => [lerp(xa, xb, t), lerp(ya, yb, t) + 0.1, zo]));
      }
      // half-round landing
      const R = lane + w / 2, m = g.pick(10, 5);
      const arc = Array.from({ length: m + 1 }, (_, k): P2 => { const a = -Math.PI / 2 + (k / m) * Math.PI; return [xb + d * Math.cos(a) * R, Math.sin(a) * R]; });
      g.walls(M.stair, arc, yb - 0.3, yb); g.cap(M.tread, arc, yb); g.cap(M.stair, arc, yb - 0.3, true);
      guard(arc.map((p): V3 => [p[0], yb, p[1]]));
      if (i % 2 === 0) {
        g.disc(M.lamp, [xb + d * 0.7, yb - 0.31, 0], 0.15, 6, true);
        g.light({ type: 'spot', pos: [xb + d * 0.7, yb - 0.5, 0], dir: [0, -1, 0], cone: 55, feather: 0.8, color: WARM, intensity: 1.2, reach: 3, range: 12, soften: 0.5 });
      }
    }
    for (const x of [-half, half]) for (const z of [-1.5, 1.5]) g.rod(M.stair, [x, y0, z], [x, x > 0 ? y0 + H - rise - 0.2 : y0 + H - 0.2, z], 0.11, g.pick(8, 4));
    // enclosure where the stair enters the shell
    const yt = y0 + H, x1 = -half - 0.4;
    g.box(M.stair, x1 - 1.6, yt - 0.3, -1.1, x1 + 0.4, Math.max(...[-1.1, 1.1].flatMap((dz) => [-1.6, 0.4].map((dx) => bellyTop(...frame(deg, r - dz, STAIR_C + x1 + dx))))) + 1, 1.1, 't');
    g.quad(M.kerb, [x1 + 0.41, yt, -0.5], [x1 + 0.41, yt, 0.5], [x1 + 0.41, yt + 2.1, 0.5], [x1 + 0.41, yt + 2.1, -0.5], [1, 0, 0]);
  });
}
