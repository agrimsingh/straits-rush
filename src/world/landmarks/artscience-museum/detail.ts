// Extra fittings for the high and ultra tiers.
import { pointInRing, rng, type MeshBuilder } from '../_kit/kit';
import { Geo, UP } from './geo';
import { inPond, scatter } from './ground';
import { BELLY_Y, PETALS } from './lotus';
import { BENCH, COL_FOOT_R, CORE_GLASS, CORE_R, DECK_Y, frame, HALL, HALL_RING, KERB_Y, PAV_AXIS, PLANTERS, PONDS, shore, SITE, STAIR_C, STAIRS, WING } from './site';
import { DIAGRID, M } from './surfaces';
import { add, D2R, lerp, lerp3, madd, mul, polar, TAU, type P2, type V3 } from './vec';

const F = DECK_Y + 0.03;
const L = (a: number, c: number, y: number): V3 => [c, y, -a];
const open = (x: number, z: number) => pointInRing(x, z, SITE) && !inPond(x, z) && !pointInRing(x, z, HALL_RING) && !pointInRing(x, z, WING);

/** Walk a closed ring, calling fn every `step` metres with the point and the direction of travel. */
function every(ring: P2[], step: number, fn: (p: P2, d: P2, i: number) => void) {
  let left = step / 2, k = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) return;
    const d: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (; left < len; left += step) fn([a[0] + d[0] * left, a[1] + d[1] * left], d, k++);
    left -= len;
  });
}

export function highDetail(b: MeshBuilder) {
  const g = new Geo(b);
  scatter(g, 4, 2, 8);

  // bolts on the shoes of the mega-columns
  for (const p of PETALS) {
    const f = polar(p.B, COL_FOOT_R + 0.05, DECK_Y + 0.07);
    for (const i of [-1, 1]) for (const j of [-1, 0, 1]) {
      const q = madd(madd(f, p.side(), i * 0.38), p.axis(), j * 0.6);
      g.post(M.rail, q[0], q[2], q[1], q[1] + 0.03, 0.025, 6);
    }
  }
  // foot plates of the diagrid and clamps on the glazing behind it
  for (let i = 0; i < DIAGRID; i++) {
    const a = (i / DIAGRID) * TAU;
    g.obox(M.kerb, polar(a, CORE_R + 0.25, DECK_Y + 0.36), polar(a + Math.PI / 2, 0.55), [0, 0.06, 0], polar(a, 0.3));
  }
  for (let i = 0; i < 30; i++) for (const y of [3.2, 5.9, 8.7]) {
    const a = (i / 30) * TAU;
    g.obox(M.rail, polar(a, CORE_GLASS + 0.08, y), polar(a + Math.PI / 2, 0.12), [0, 0.03, 0], polar(a, 0.03), '');
  }
  // drainage slots and submerged fittings along the pond edges
  for (const P of PONDS) every(P, 7, ([x, z], d, i) => {
    let o: P2 = [-d[1], d[0]];
    if (inPond(x + o[0] * 0.6, z + o[1] * 0.6)) o = [-o[0], -o[1]];
    const c: V3 = [x + o[0] * 0.75, DECK_Y + 0.006, z + o[1] * 0.75], t: V3 = [d[0], 0, d[1]], n: V3 = [o[0], 0, o[1]];
    if (open(c[0], c[2])) {
      g.obox(M.kerb, c, mul(t, 0.6), [0, 0.006, 0], mul(n, 0.08));
      for (let k = -5; k <= 5; k++) g.obox(M.rail, madd(add(c, [0, 0.008, 0]), t, k * 0.1), mul(t, 0.015), [0, 0.004, 0], mul(n, 0.07));
    }
    if (i % 2 === 0) g.obox(M.mullion, [x - o[0] * 0.08, KERB_Y - 0.06, z - o[1] * 0.08], mul(t, 0.1), [0, 0.03, 0], mul(n, 0.08), '');
  });
  // fixings under the bench slats
  for (let i = 0; i <= 10; i++) {
    const t = lerp(BENCH[0], BENCH[1], i / 10), A = shore(t, BENCH[2] - 0.43), B = shore(t, BENCH[2] + 0.43);
    g.bar(M.mullion, [A[0], DECK_Y + 0.4, A[1]], [B[0], DECK_Y + 0.4, B[1]], 0.04, 0.05, UP, true);
  }
  g.at(0, 0, 0, -PAV_AXIS * D2R, () => {
    const [a, l, r, hl, hr] = HALL[2], fl = l + 1, fr = r - 1;
    // slim fins behind each mullion of the front
    for (let i = 1; i < 5; i++) {
      const u = i / 5, y0 = F + 2.8, y1 = lerp(hl, hr, u) - 0.1;
      const x = (y: number) => lerp(lerp(fl, fr, u), lerp(l, r, u), (y - F) / (lerp(hl, hr, u) - F));
      g.bar(M.inSteel, L(a - 0.2, x(y0), y0), L(a - 0.2, x(y1), y1), 0.05, 0.25, [0, 0, 1]);
    }
    // door closers, sensors and a card reader
    const x0 = lerp(fl, fr, 0.2), bw = ((fr - fl) * 0.6) / 3;
    for (let i = 0; i < 3; i++) {
      const c = x0 + (i + 0.5) * bw;
      g.box(M.mullion, c - 0.15, F + 2.73, -a - 0.02, c + 0.15, F + 2.78, -a + 0.08, '');
      for (const s of [-1, 1]) g.box(M.rail, c + s * 0.7 - 0.12, F + 2.62, -a + 0.15, c + s * 0.7 + 0.12, F + 2.68, -a + 0.22, '');
    }
    g.box(M.mullion, x0 - 0.3, F + 1.1, -a - 0.05, x0 - 0.18, F + 1.28, -a, '');
    // spot heads on a track along the south wall
    g.bar(M.inDark, L(29, 5.8, 5.6), L(40, 5.8, 5.6), 0.05);
    for (const [s, top] of [[30, 9.1], [35, 9.1], [39.5, 8.6]]) g.bar(M.inDark, L(s, 5.8, 5.6), L(s, 5.8, top), 0.015);
    for (let i = 0; i < 8; i++) {
      const p = L(29.5 + i * 1.4, 5.8, 5.6);
      g.rod(M.inDark, p, add(p, [-0.12, -0.22, 0]), 0.06, 8);
      g.disc(M.inLamp, add(p, [-0.12, -0.23, 0]), 0.05, 8, true);
    }
  });
}

export function ultraDetail(b: MeshBuilder) {
  const g = new Geo(b), R = rng(5);
  scatter(g, 3, 3, 9);
  // stiffeners and bolts on the stair
  for (const [deg, r] of STAIRS) {
    const o = frame(deg, r, STAIR_C);
    g.at(o[0], 0, o[1], -deg * D2R, () => {
      for (const x of [-2.6, 2.6]) for (const z of [-1.5, 1.5]) {
        g.box(M.stair, x - 0.2, DECK_Y, z - 0.2, x + 0.2, DECK_Y + 0.04, z + 0.2);
        for (const i of [-1, 1]) for (const j of [-1, 1]) g.post(M.rail, x + i * 0.15, z + j * 0.15, DECK_Y + 0.04, DECK_Y + 0.08, 0.02, 6);
      }
      for (let y = 1; y < 10; y += 1.4) g.box(M.stair, -0.55, y, -0.18, 0.55, y + 0.05, 0.18, '');
    });
  }
  // inspection covers in the paving
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.2, p = polar(a, 16.2, DECK_Y + 0.005);
    g.obox(M.kerb, p, polar(a + Math.PI / 2, 0.3), [0, 0.005, 0], polar(a, 0.3));
    g.obox(M.tread, add(p, [0, 0.006, 0]), polar(a + Math.PI / 2, 0.26), [0, 0.003, 0], polar(a, 0.26));
  }
  // gravel mulch in the planters
  for (const [x, z, r] of PLANTERS) for (let i = 0; i < 60; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * (r - 0.3), s = 0.03 + R() * 0.04;
    g.with({ col: R() < 0.5 ? 0x6a645c : 0x8a847a }, () => g.ball(M.paint, [x + Math.cos(a) * d, DECK_Y + 0.41, z + Math.sin(a) * d], s, 0.6, 5));
  }
  // fixings on the collar above the diagrid
  for (let i = 0; i < DIAGRID * 2; i++) {
    const a = (i / (DIAGRID * 2)) * TAU;
    g.rod(M.rail, polar(a, CORE_R + 0.58, BELLY_Y + 0.2), polar(a, CORE_R + 0.66, BELLY_Y + 0.2), 0.06, 6, 0.06, true);
  }
  // cable runs and hangers under the hall roof
  g.at(0, 0, 0, -PAV_AXIS * D2R, () => {
    for (const c of [-1, 3]) {
      const path = [L(27, c, 7.6), L(38, c, 7.4), L(45, c, 5.9)];
      for (let i = 0; i < 2; i++) {
        g.rod(M.inDark, path[i], path[i + 1], 0.03, 6);
        for (let k = 0; k < 6; k++) { const p = lerp3(path[i], path[i + 1], k / 6); g.bar(M.inSteel, p, add(p, [0, 0.8, 0]), 0.015); }
      }
    }
    // cups and menus on the cafe tables
    for (const [a, c] of [[29.8, -18], [30.2, -15], [30.4, -12], [32.6, -14.2], [33, -11.2], [35, -10.6]]) {
      g.post(M.inWood, c + 0.15, -a, F + 0.76, F + 0.86, 0.04, 8);
      g.box(M.inDark, c - 0.2, F + 0.76, -a - 0.1, c - 0.05, F + 0.775, -a + 0.12);
    }
  });
}
