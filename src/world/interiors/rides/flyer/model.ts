// Procedural capsule: shell, frames, doors, fittings and the four side benches.
import { Batch } from '../../kit/batch';
import { along, bar, face, grid, mix, P, rect, rrect, S, sheet, slab, sweep, tube, type P2, type Station, type V3 } from './geo';
import { AXIS, BAG, BENCH, BODY, CEIL, CEIL_W, DOOR_H, DOOR_W, END, END_R, EXIT_SIDE, GLASS_HI, GLASS_LO, halfWidth, R, radiusAt, RAIL2_Y, RAIL2_Z, RAIL_Y, RAIL_Z, RING_W, RING_X, SOCKET, WAIST, WAIST_H } from './layout';
import { signUv, type Sign } from './signs';

const C = {
  lining: S(0xc9cdc2, 0.55),
  ceiling: S(0xc6c9bb, 0.7, P.panel),
  perf: S(0x9c9a86, 0.65, P.perf),
  seam: S(0x1c1d1f, 0.7, P.plain),
  blue: S(0x21575c, 0.48),
  blueDark: S(0x1a4550, 0.52),
  infill: S(0xa9aca8, 0.5, P.paint, 0.3),
  steel: S(0xb8babb, 0.32, P.metal, 1),
  satin: S(0x9fa2a4, 0.48, P.metal, 1),
  alu: S(0x95989a, 0.48, P.metal, 0.8),
  floor: S(0x77786f, 0.5, P.floor),
  stone: S(0x1c2026, 0.2, P.stone),
  gasket: S(0x141516, 0.75, P.plain),
  black: S(0x18191b, 0.5),
  bag: S(0x232528, 0.9, P.cloth),
  bag2: S(0x33363a, 0.9, P.cloth),
  bottle: S(0x7f97a3, 0.35, P.plain),
  cap: S(0x2f5f9a, 0.5, P.plain),
  strip: S(0xc8d4ff, 0.4, P.strip, 0, 2.2),
  grille: S(0x2a2b2d, 0.5, P.grille, 0.3),
  lamp: S(0x8fa8ff, 0.4, P.lamp, 0, 2.4),
  sign: S(0xffffff, 0.45, P.sign),
  screen: S(0xffffff, 0.2, P.screen, 0, 1),
  // exterior
  skin: S(0xa9abac, 0.35, P.ext, 0.6),
  ring: S(0xb8bab8, 0.3, P.ext, 0.8),
  rim: S(0x25324a, 0.35, P.ext, 0.3),
  teal: S(0x168ea4, 0.35, P.ext),
  led: S(0x90b4ff, 0.4, P.extLed, 0, 3),
};

/** Plain section for strips too thin to show a chamfer. */
const thin = (w: number, b0: number, b1: number): P2[] => [[-w / 2, b0], [w / 2, b0], [w / 2, b1], [-w / 2, b1]];

const WAIST_A = Math.asin((WAIST - AXIS) / R);
/** Bays between the rings. */
export const BAYS: [number, number][] = [[-END, -RING_X - RING_W], [-RING_X + RING_W, RING_X - RING_W], [RING_X + RING_W, END]];

/** Point on the barrel. `a` is elevation on side `s` (±1 in z); `inset` moves inward. */
function on(x: number, a: number, s: number, inset = 0): V3 {
  const r = radiusAt(Math.abs(x)) - inset;
  return [x, AXIS + Math.sin(a) * r, s * Math.cos(a) * r];
}
const radial = (a: number, s: number, k = 1): V3 => [0, Math.sin(a) * k, s * Math.cos(a) * k];

function arcStations(x: number, a0: number, a1: number, s: number, n: number, inset = 0): Station[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = mix(a0, a1, i / n); return { p: on(x, a, s, inset), a: [1, 0, 0] as V3, b: radial(a, s, -1) }; });
}
/** Stations along the barrel at a fixed elevation, following the taper. */
function runStations(x0: number, x1: number, a: number, s: number, inset = 0): Station[] {
  const xs = [x0];
  for (let i = 0; i <= 6; i++) for (const k of [-1, 1]) { const x = k * mix(BODY, END, i / 6); if (x > x0 + 1e-3 && x < x1 - 1e-3) xs.push(x); }
  xs.push(x1); xs.sort((p, q) => p - q);
  const t: V3 = [0, Math.cos(a), -s * Math.sin(a)];
  return xs.map((x) => ({ p: on(x, a, s, inset), a: t, b: radial(a, s, -1) }));
}
const xSplit = (x0: number, x1: number) => (Math.max(Math.abs(x0), Math.abs(x1)) > BODY ? 14 : 1);

function barrel(b: Batch, x0: number, x1: number, a0: number, a1: number, s: number, n: number, inset: number, inward: boolean, nx = xSplit(x0, x1)) {
  grid(b, nx, n, (u, v) => on(mix(x0, x1, u), mix(a0, a1, v), s, inset), (_u, v) => radial(mix(a0, a1, v), s, inward ? -1 : 1),
    (u, v) => [mix(x0, x1, u), mix(a0, a1, v) * R], Math.max(Math.abs(x0), Math.abs(x1)) <= BODY);
}

export interface Model { solid: Batch; glass: Batch }

function decal(b: Batch, s: Sign, w: number, h: number, z = 0.002, lit = false, base = C.sign) {
  b.use(lit ? C.screen : base).quad([-w / 2, -h / 2, z], [w / 2, -h / 2, z], [w / 2, h / 2, z], [-w / 2, h / 2, z], signUv(s));
}

/** Glass batch: uv in metres from the pane centre-free corner; colour carries the pane size for edge dirt. */
function pane(g: Batch, x0: number, x1: number, a0: number, a1: number, s: number, n: number) {
  const w = x1 - x0, h = (a1 - a0) * R;
  g.s = { r: w / 4, g: h / 4, b: 0, rough: 0, metal: 0, emit: 0, pat: 0 };
  grid(g, xSplit(x0, x1), n, (u, v) => on(mix(x0, x1, u), mix(a0, a1, v), s, 0.01), (_u, v) => radial(mix(a0, a1, v), s, -1), (u, v) => [u * w, v * h]);
}

function floor(b: Batch, q: number) {
  b.use(C.floor);
  const nx = Math.round(24 * q), nz = 2;
  grid(b, nx, nz, (u, v) => { const x = mix(-END, END, u); return [x, 0, mix(-1, 1, v) * (halfWidth(0, x) + 0.04)]; }, () => [0, 1, 0], (_u, _v, p) => [p[0], p[2]], true);
  // Perimeter vent channel.
  for (const s of [-1, 1]) for (const [x0, x1] of BAYS) {
    const st: Station[] = [];
    for (let i = 0; i <= 12; i++) { const x = mix(x0, x1, i / 12); st.push({ p: [x, 0, s * (halfWidth(0, x) - 0.01)], a: [0, 0, -s], b: [0, 1, 0] }); }
    b.use(C.alu); sweep(b, st, [[-0.02, 0], [0.13, 0], [0.12, 0.012], [0.0, 0.03], [-0.02, 0.03]]);
    b.use(C.grille); sweep(b, st, [[0.03, 0.0], [0.1, 0.0], [0.1, 0.02], [0.03, 0.028]]);
  }
}

function flanks(m: Model, s: number, q: number) {
  const b = m.solid, n = Math.round(20 * q), wa = WAIST_H / 2 / R;
  for (const [x0, x1] of BAYS) {
    pane(m.glass, x0, x1, GLASS_LO, WAIST_A - wa, s, Math.round(n * 0.45));
    pane(m.glass, x0, x1, WAIST_A + wa, GLASS_HI, s, Math.round(n * 0.6));
    b.use(C.blue); sweep(b, runStations(x0, x1, WAIST_A, s, -0.005), rect(WAIST_H, 0, 0.09, 0.012));
    b.use(C.teal); barrel(b, x0, x1, WAIST_A - wa, WAIST_A + wa, s, 1, -0.008, false);
    // Head and sill frames with gaskets.
    b.use(C.alu); sweep(b, runStations(x0, x1, GLASS_HI, s, -0.005), rect(0.07, 0, 0.08, 0.012));
    // LED strips along the head and sill of each bay.
    b.use(C.strip);
    for (const a of [GLASS_HI - 0.045 / R, GLASS_LO + 0.075]) sweep(b, runStations(x0, x1, a, s, 0.02), [[-0.007, 0.03], [0.007, 0.03], [0, 0.02]]);
    b.use(C.gasket);
    for (const a of [GLASS_HI - 0.05 / R, WAIST_A + wa + 0.004, WAIST_A - wa - 0.004]) sweep(b, runStations(x0, x1, a, s, 0.005), thin(0.016, 0, 0.025));
    b.use(C.alu); sweep(b, runStations(x0, x1, GLASS_LO + 0.03, s, 0), rect(0.07, 0, 0.06, 0.01));
    // Handrails.
    // Two rails between the jambs, following the taper toward the end walls.
    for (const [y, z, r] of [[RAIL_Y, RAIL_Z, 0.021], [RAIL2_Y, RAIL2_Z, 0.017]]) {
      const a = Math.max(x0, -END + 0.12) + 0.04, c = Math.min(x1, END - 0.12) - 0.04;
      const zat = (x: number) => s * (halfWidth(y, x) - (halfWidth(y) - z));
      const pts: V3[] = [];
      const xs = [a];
      for (let i = 0; i <= 4; i++) for (const k of [-1, 1]) { const x = k * mix(BODY, END, i / 6); if (x > a + 0.01 && x < c - 0.01) xs.push(x); }
      xs.push(c); xs.sort((u, v) => u - v);
      for (const x of xs) pts.push([x, y, zat(x)]);
      b.use(C.steel); tube(b, pts, r, Math.round(10 * q), false);
      for (const [x, d] of [[a, 1], [c, -1]]) {
        // Bracket back into the jamb.
        b.use(C.satin); bar(b, [x, y, zat(x)], [x - d * 0.03, y, s * (halfWidth(y, x) - 0.04)], 0.05, 0.03);
        b.use(C.steel); along(b, [x - d * 0.02, y, zat(x)], [d, 0, 0], () => b.lathe(0, 0, 0, [[0, 0], [r + 0.006, 0], [r + 0.006, 0.06], [r, 0.07]], 10));
      }
    }
  }
}

function rings(m: Model, q: number) {
  const b = m.solid, n = Math.round(20 * q);
  for (const k of [-1, 1]) for (const s of [-1, 1]) {
    const x = k * RING_X, a0 = GLASS_LO - 0.03, a1 = GLASS_HI + 0.2;
    const w = RING_W, d = 0.17;
    b.use(C.lining);
    for (const h of [-1, 1]) {
      const e = w / 2 - 0.002;
      const prof: P2[] = [[-e, -0.02], [e, -0.02], [e, d - 0.04], [e - 0.012, d - 0.012], [e - 0.04, d], [-e + 0.04, d], [-e + 0.012, d - 0.012], [-e, d - 0.04]];
      sweep(b, arcStations(x + (h * w) / 2, a0, a1, s, n), prof, { round: false });
      // Slim jamb beside the lining, carrying an LED strip.
      b.use(C.blueDark); sweep(b, arcStations(x + h * (w + 0.02), a0, GLASS_HI, s, n), rect(0.05, -0.01, 0.07, 0.01));
      b.use(C.strip); sweep(b, arcStations(x + h * (w + 0.025), a0 + 0.08, GLASS_HI - 0.03, s, n), [[-0.008, 0.073], [0.008, 0.073], [0, 0.065]]);
      b.use(C.lining);
    }
    b.use(C.seam); sweep(b, arcStations(x, a0, a1, s, n), thin(0.06, 0.01, d - 0.01));
    // Skirting.
    b.use(C.alu); sweep(b, arcStations(x, a0, GLASS_LO + 0.05, s, 3), rect(w * 2 + 0.01, 0, d + 0.006, 0.004));
  }
  // Exterior turning rings.
  for (const k of [-1, 1]) {
    const x = k * RING_X, st: Station[] = [];
    const N = Math.round(40 * q);
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; st.push({ p: [x, AXIS + Math.sin(a) * R, Math.cos(a) * R], a: [1, 0, 0], b: [0, Math.sin(a), Math.cos(a)] }); }
    b.use(C.ring); sweep(b, st, [[-RING_W, -0.04], [RING_W, -0.04], [RING_W - 0.05, 0.14], [-RING_W + 0.05, 0.14]]);
  }
}

const ceilW = (x: number) => Math.min(CEIL_W, halfWidth(CEIL, x) - 0.08);

function roof(m: Model, q: number) {
  const b = m.solid, L = END - 0.02;
  // Flat ceiling either side of the central channel.
  b.use(C.ceiling);
  for (const s of [-1, 1]) grid(b, 12, 1, (u, v) => { const x = mix(-L, L, u); return [x, CEIL, s * mix(0.2, ceilW(x), v)]; }, () => [0, -1, 0], (_u, _v, p) => [p[0], p[2]], true);
  b.use(C.grille); face(b, [-L, CEIL + 0.03, -0.2], [L, CEIL + 0.03, -0.2], [L, CEIL + 0.03, 0.2], [-L, CEIL + 0.03, 0.2], [0, -1, 0], [-L, 0, L, 0.4], 20, 1);
  b.use(C.grille);
  for (const s of [-1, 1]) face(b, [-L, CEIL, s * 0.2], [L, CEIL, s * 0.2], [L, CEIL + 0.03, s * 0.2], [-L, CEIL + 0.03, s * 0.2], [0, 0, -s]);
  for (const x of DOWNLIGHTS) {
    b.use(C.satin); b.lathe(x, CEIL + 0.03, 0, [[0.045, -0.012], [0.062, -0.012], [0.066, 0]], 16);
    b.use(C.lamp); b.lathe(x, CEIL + 0.03, 0, [[0, -0.008], [0.046, -0.008]], 16);
  }
  // One fire detector and one smoke detector.
  for (const [x, z] of [[-2.5, -0.5], [2.5, 0.5]]) {
    b.use(C.lining); b.lathe(x, CEIL, z, [[0.05, -0.012], [0.06, -0.008], [0.062, 0]], 14);
    b.use(C.perf); b.lathe(x, CEIL, z, [[0, -0.012], [0.05, -0.012]], 14);
  }
  // Two security cameras near the ends.
  for (const x of [-2.8, 2.8]) {
    b.use(C.lining); b.lathe(x, CEIL + 0.03, 0, [[0.07, -0.05], [0.085, -0.035], [0.085, 0]], 16);
    b.use(C.black); b.lathe(x, CEIL - 0.02, 0, [[0, -0.06], [0.03, -0.053], [0.052, -0.034], [0.062, 0]], 16, true);
  }
  // Compass on the ceiling, on the -Z side. North lies 52° from -Z toward -X.
  b.push(0, CEIL - 0.003, -0.51, Math.PI + (52 * Math.PI) / 180, Math.PI / 2); decal(b, 'compass', 0.5, 0.5, 0, false, S(0xc6c9bb, 0.7, P.sign)); b.pop();
  // Shoulders: perforated lining from the head frame up to the ceiling.
  for (const s of [-1, 1]) {
    const sh = (x: number, v: number, lift = 0): V3 => {
      const p = on(x, GLASS_HI + 0.02, s, 0.05), bulge = Math.sin(v * Math.PI) * 0.07 + lift;
      return [x, mix(p[1], CEIL, v) + bulge * 0.8, mix(p[2], s * ceilW(x), v) + s * bulge * 0.5];
    };
    for (const [x0, x1] of BAYS) {
      const segs = Math.round(10 * q);
      b.use(C.perf);
      grid(b, segs, 6, (u, v) => sh(mix(x0, x1, u), mix(0.06, 0.97, v)), () => [0, -1, -s], (u, v) => [mix(x0, x1, u), v * 0.8]);
      b.use(C.alu);
      for (const [v0, v1] of [[-0.05, 0.08], [0.96, 1.02]]) grid(b, segs, 1, (u, v) => sh(mix(x0, x1, u), mix(v0, v1, v), -0.012), () => [0, -1, -s], (u, v) => [mix(x0, x1, u), v]);
    }
    for (const k of [-1, 1]) {
      b.use(C.lining);
      grid(b, 2, 5, (u, v) => sh(k * RING_X + mix(-RING_W, RING_W, u), mix(-0.05, 1.02, v), -0.03), () => [0, -1, -s], (u, v) => [u * 0.5, v * 0.5]);
      for (const e of [-1, 1]) {
        const x = k * RING_X + e * RING_W;
        grid(b, 5, 1, (u, v) => sh(x, mix(-0.05, 1.02, u), mix(-0.03, 0.02, v)), () => [e, 0, 0], (u, v) => [u, v]);
      }
    }
  }
  // Outer skin.
  const n = Math.round(10 * q);
  for (const s of [-1, 1]) {
    b.use(C.skin);
    barrel(b, -END, END, GLASS_HI, Math.PI / 2, s, n, 0, false, 14);
    barrel(b, -END, END, -Math.PI / 2, GLASS_LO - 0.04, s, n, 0, false, 14);
    b.use(C.led);
    for (const a of [GLASS_HI + 0.04, GLASS_LO - 0.07]) barrel(b, -BODY, BODY, a - 0.01, a + 0.01, s, 1, -0.01, false);
  }
}
export const DOWNLIGHTS = [-2.1, -0.7, 0.7, 2.1];

/** Outline of the end glazing in (z, y). */
function endArc(a0: number, a1: number, r: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = mix(a0, a1, i / n); return [Math.cos(a) * r, AXIS + Math.sin(a) * r]; });
}
export const END_GLASS = END_R - 0.06;

function endWall(m: Model, k: number, q: number) {
  const b = m.solid, g = m.glass;
  // Work in a frame where local +Z points into the cabin and local X runs across.
  const ry = k > 0 ? -Math.PI / 2 : Math.PI / 2;
  for (const t of [b, g]) t.push(k * END, 0, 0, ry);
  const n = Math.round(32 * q), rg = END_GLASS;
  const flat = (z: number) => (u: number, v: number): V3 => [u, v, z];
  const aF = Math.asin(-AXIS / rg), aC = Math.asin((CEIL + 0.02 - AXIS) / rg);
  // Curved frame around the glazing.
  const st: Station[] = [];
  for (let i = 0; i <= n; i++) { const a = mix(aF - 0.05, Math.PI - aF + 0.05, i / n); st.push({ p: [Math.cos(a) * rg, AXIS + Math.sin(a) * rg, 0], a: [0, 0, 1], b: [Math.cos(a), Math.sin(a), 0] }); }
  b.use(C.blue); sweep(b, st, rect(0.14, -0.03, 0.1, 0.015));
  b.use(C.gasket); sweep(b, st, thin(0.05, -0.035, -0.015));
  // Outer rim.
  const ring: Station[] = [];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; ring.push({ p: [Math.cos(a) * END_R, AXIS + Math.sin(a) * END_R, -0.1], a: [0, 0, 1], b: [Math.cos(a), Math.sin(a), 0] }); }
  b.use(C.rim); sweep(b, ring, rect(0.05, -0.1, 0.0, 0.015));
  // Infill below the floor and above the ceiling, both faces.
  const low = endArc(Math.PI - aF, Math.PI * 2 + aF, rg + 0.02, 12), high = endArc(aC, Math.PI - aC, rg + 0.02, 10);
  for (const poly of [low, high]) { b.use(C.skin); sheet(b, poly, [0, 0, -1], flat(-0.03)); }
  // Close the gap between the lining and the curved frame.
  const e = on(END, GLASS_HI + 0.02, 1, 0.05), ea = Math.atan2(e[1] - 0.03 - AXIS, e[2] + 0.03);
  const cap2: P2[] = [[ceilW(END), CEIL - 0.005], [e[2] + 0.03, e[1] - 0.03], ...endArc(ea, Math.PI - ea, rg + 0.06, 16), [-e[2] - 0.03, e[1] - 0.03], [-ceilW(END), CEIL - 0.005]];
  b.use(C.lining); sheet(b, cap2, [0, 0, 1], flat(0.01));

  // Door portal.
  const top = (x: number) => AXIS + Math.sqrt(Math.max(0, rg * rg - x * x));
  const pw = DOOR_W + 0.08;
  b.use(C.blue);
  for (const s of [-1, 1]) bar(b, [s * (DOOR_W + 0.04), 0, 0.02], [s * (DOOR_W + 0.04), top(pw) + 0.03, 0.02], 0.08, 0.1, [0, 0, 1], 0.01);
  const head: P2[] = [[-DOOR_W - 0.02, DOOR_H], [DOOR_W + 0.02, DOOR_H], ...endArc(Math.acos((DOOR_W + 0.02) / rg), Math.PI - Math.acos((DOOR_W + 0.02) / rg), rg + 0.02, 10)];
  sheet(b, head, [0, 0, 1], flat(0.06));
  face(b, [-DOOR_W, DOOR_H, -0.03], [DOOR_W, DOOR_H, -0.03], [DOOR_W, DOOR_H, 0.06], [-DOOR_W, DOOR_H, 0.06], [0, -1, 0]);
  b.use(C.rim); sheet(b, head, [0, 0, -1], flat(-0.03));
  b.push(0, DOOR_H + 0.12, 0.06); decal(b, k === EXIT_SIDE ? 'exit' : 'noexit', 1.0, 0.125, 0.002, false, S(0x21575c, 0.48, P.sign)); b.pop();
  // Infill panels above the side lights, carrying notices.
  const yb = 2.2, xb = Math.sqrt(rg * rg - (yb - AXIS) ** 2), ab = Math.asin((yb - AXIS) / rg), at = Math.acos(pw / rg);
  for (const s of [-1, 1]) {
    const poly: P2[] = [[pw - 0.02, yb], ...endArc(ab, at, rg + 0.03, 8), [pw - 0.02, top(pw) + 0.03]];
    const q2 = poly.map(([x, y]): P2 => [s * x, y]);
    b.use(C.infill); sheet(b, q2, [0, 0, 1], flat(0.03));
    b.use(C.rim); sheet(b, q2, [0, 0, -1], flat(-0.02));
    b.use(C.alu); bar(b, [s * pw, yb, 0.01], [s * xb, yb, 0.01], 0.07, 0.03, [0, 1, 0], 0.006);
  }
  const over = S(0xa9aca8, 0.5, P.sign, 0.3);
  if (k === EXIT_SIDE) { b.push(-0.88, 2.32, 0.03); decal(b, 'nosmoke', 0.09, 0.124, 0.003); b.pop(); }
  if (k === EXIT_SIDE) { b.push(0.92, 2.38, 0.03); decal(b, 'number', 0.24, 0.24, 0.003, false, over); b.pop(); }
  b.push(1.08, 2.26, 0.03); decal(b, 'maker', 0.14, 0.035, 0.003); b.pop();
  // Threshold.
  b.use(C.alu); slab(b, 0, -0.01, 0.04, DOOR_W * 2 + 0.16, 0.025, 0.2, 0.01, 0.006, 1);

  // Two glazed leaves.
  b.use(C.gasket); b.box(-0.01, 0.02, -0.01, 0.01, DOOR_H, 0.02);
  for (const s of [-1, 1]) {
    const cx = s * DOOR_W / 2, lw = DOOR_W / 2 - 0.004, y0 = 0.02, y1 = DOOR_H - 0.005, cy = (y0 + y1) / 2, lh = (y1 - y0) / 2;
    const outer = rrect(lw, lh, 0.02, 3).map(([x, y]): P2 => [cx + x, cy + y]);
    const inner = rrect(lw - 0.065, lh - 0.09, 0.05, 4).map(([x, y]): P2 => [cx + x, cy + 0.015 + y]);
    b.use(C.blue);
    sheet(b, outer, [0, 0, 1], flat(0.03), [inner]); sheet(b, outer, [0, 0, -1], flat(-0.02), [inner]);
    const edge = (r: P2[], z0: number, z1: number, sg: number) => {
      for (let i = 0; i < r.length; i++) {
        const p = r[i], o = r[(i + 1) % r.length];
        face(b, [p[0], p[1], z0], [o[0], o[1], z0], [o[0], o[1], z1], [p[0], p[1], z1], [(o[1] - p[1]) * sg, -(o[0] - p[0]) * sg, 0]);
      }
    };
    edge(outer, -0.02, 0.03, 1); b.use(C.gasket); edge(inner, -0.02, 0.03, -1);
    const gw = (lw - 0.065) * 2, gh = (lh - 0.09) * 2;
    g.s = { r: gw / 4, g: gh / 4, b: 0.5, rough: 0, metal: 0, emit: 0, pat: 0 };
    sheet(g, inner, [0, 0, 1], flat(0), [], (u, v) => [u - cx + gw / 2, v - cy - 0.015 + gh / 2]);
    b.push(cx - s * 0.17, 1.14, 0); decal(b, 'warn', 0.065, 0.09, 0.004); b.pop();
    // Lock and hinges.
    b.use(C.steel); along(b, [s * 0.033, 1.5, 0.03], [0, 0, 1], () => b.lathe(0, 0, 0, [[0.018, 0], [0.018, 0.012], [0.012, 0.016], [0, 0.016]], 12));
  }
  // Side lights.
  for (const s of [-1, 1]) {
    const x0 = pw - 0.04, a0 = Math.asin(-AXIS / rg), a1 = Math.acos(x0 / (rg + 0.03));
    const poly = endArc(a0, a1, rg + 0.03, 16).map(([x, y]): P2 => [s * x, y]);
    g.s = { r: 1, g: 1, b: 1, rough: 0, metal: 0, emit: 0, pat: 0 };
    sheet(g, poly, [0, 0, 1], flat(0));
    // Flat guard bar across the side light.
    const xe = Math.sqrt(rg * rg - (RAIL_Y - AXIS) ** 2);
    b.use(C.satin); bar(b, [s * (pw - 0.02), RAIL_Y, 0.07], [s * xe, RAIL_Y, 0.07], 0.06, 0.02, [0, 0, 1], 0.005);
  }
  for (const t of [b, g]) t.pop();
}

function fittings(b: Batch) {
  // One screen at each end, left of the door and facing down the cabin.
  for (const k of [-1, 1]) {
    const x = k * (END - 0.3), z = -k * 1.02, y = 2.24;
    b.push(x, y, z, k > 0 ? -Math.PI / 2 : Math.PI / 2, 0.06);
    b.use(C.black); b.push(0, 0, -0.02, 0, Math.PI / 2); slab(b, 0, -0.02, 0, 0.5, 0.04, 0.3, 0.012, 0.006, 2); b.pop();
    decal(b, 'screen', 0.47, 0.264, 0.003, true);
    b.pop();
    b.use(C.black); tube(b, [[x + k * 0.03, y + 0.1, z + k * 0.2], [x + k * 0.03, CEIL + 0.02, z + k * 0.24]], 0.015, 8, false);
  }
  // The intercom, flush in the lining on the right when facing the exit.
  {
    const y = 1.45, a = Math.asin((y - AXIS) / (R - 0.17)), p = on(RING_X + RING_W / 2, a, 1, 0.17);
    b.push(p[0], p[1], p[2], Math.PI, a);
    b.use(C.lining); b.push(0, 0, 0, 0, Math.PI / 2); slab(b, 0, -0.02, 0, 0.13, 0.03, 0.19, 0.01, 0.004, 2); b.pop();
    decal(b, 'intercom', 0.11, 0.16, 0.012); b.pop();
  }
  // Tall perforated air grille on the lining at the other end.
  {
    const x = -RING_X + RING_W / 2, a0 = Math.asin((0.75 - AXIS) / R), a1 = Math.asin((1.5 - AXIS) / R);
    b.use(C.alu); sweep(b, arcStations(x, a0, a1, -1, 10, 0.16), [[-0.1, 0], [0.1, 0], [0.1, 0.07], [0.085, 0.09], [-0.085, 0.09], [-0.1, 0.07]], { caps: true });
    b.use(C.grille); sweep(b, arcStations(x, a0 + 0.05, a1 - 0.07, -1, 8, 0.16), [[-0.075, 0.085], [0.075, 0.085], [0.075, 0.093], [-0.075, 0.093]]);
  }
}

/** A daypack lying on its back on a bench, as in the photos. */
function belongings(b: Batch) {
  b.push(BAG.x - 0.2, BENCH.h + 0.088, BAG.z, -Math.PI / 2 + 0.2, -Math.PI / 2);
  // Soft rounded-box body: [height, width scale, depth scale, forward shift].
  const soft = (z: number, hw: number, hd: number, lv: [number, number, number, number][]) =>
    sweep(b, lv.map(([y, w, d, o]) => ({ p: [0, y, z + o] as V3, a: [w, 0, 0] as V3, b: [0, 0, d] as V3 })), rrect(hw, hd, Math.min(hw, hd) * 0.7, 4), { round: true, caps: true });
  b.use(C.bag2); soft(0, 0.15, 0.09, [[0, 0.85, 0.8, 0], [0.015, 0.98, 0.98, 0], [0.07, 1.01, 1.01, 0]]);
  b.use(C.bag); soft(0, 0.15, 0.09, [[0.06, 1, 1, 0], [0.2, 1, 1, 0], [0.29, 0.95, 0.95, -0.005], [0.35, 0.82, 0.85, -0.012], [0.39, 0.6, 0.68, -0.018], [0.405, 0.35, 0.45, -0.02]]);
  b.use(C.bag2); soft(0.085, 0.11, 0.04, [[0.05, 0.85, 0.6, -0.01], [0.065, 1, 1, 0], [0.17, 1, 1, 0], [0.2, 0.9, 0.8, -0.005], [0.215, 0.7, 0.4, -0.02]]);
  b.use(C.black);
  tube(b, [[-0.09, 0.165, 0.124], [0, 0.165, 0.126], [0.09, 0.165, 0.124]], 0.004, 4, false);
  tube(b, [[-0.151, 0.2, 0.03], [-0.143, 0.29, 0.025], [-0.122, 0.35, 0.015], [-0.09, 0.39, 0.005], [-0.05, 0.404, 0], [0.05, 0.404, 0], [0.09, 0.39, 0.005], [0.122, 0.35, 0.015], [0.143, 0.29, 0.025], [0.151, 0.2, 0.03]], 0.004, 4, false);
  b.use(C.steel); b.box(0.056, 0.14, 0.126, 0.064, 0.165, 0.13);
  b.use(C.bag); tube(b, [[-0.045, 0.4, -0.03], [-0.02, 0.435, -0.03], [0.02, 0.435, -0.03], [0.045, 0.4, -0.03]], 0.007, 5, false);
  b.use(C.bottle); b.lathe(0.172, 0.06, 0, [[0, 0], [0.03, 0], [0.032, 0.01], [0.032, 0.15], [0.014, 0.19]], 10, true);
  b.use(C.cap); b.cyl(0.172, 0.25, 0, 0.015, 0.02, 8);
  b.use(C.bag2); b.lathe(0.168, 0.04, 0, [[0, 0], [0.036, 0.005], [0.037, 0.1], [0.03, 0.1]], 10, true);
  b.pop();
}

function bench(m: Model, q: number) {
  const b = m.solid, len = BENCH.x1 - BENCH.x0, wid = BENCH.z1 - BENCH.z0, n = Math.round(12 * q);
  for (const k of [-1, 1]) for (const s of [-1, 1]) {
    b.use(C.stone); slab(b, k * (BENCH.x0 + len / 2), BENCH.h - 0.04, s * (BENCH.z0 + wid / 2), len, 0.04, wid, 0.09, 0.016, Math.max(3, Math.round(5 * q)));
    b.use(C.steel);
    for (const x of [SOCKET.x0, SOCKET.x1]) for (const z of [BENCH.leg0, BENCH.leg1]) {
      b.lathe(k * x, 0, s * z, [[0.075, 0], [0.075, 0.012], [0.068, 0.018], [0.032, 0.022], [0.03, 0.03], [0.03, BENCH.h - 0.04]], n);
    }
  }
}

/** Generate the whole capsule in slices. `q` scales tessellation. */
export function* buildModel(q = 1): Generator<void, Model> {
  const m: Model = { solid: new Batch(), glass: new Batch() };
  floor(m.solid, q); yield;
  flanks(m, 1, q); yield;
  flanks(m, -1, q); yield;
  rings(m, q); yield;
  roof(m, q); yield;
  endWall(m, 1, q); yield;
  endWall(m, -1, q); yield;
  fittings(m.solid); yield;
  bench(m, q);
  belongings(m.solid);
  return m;
}
