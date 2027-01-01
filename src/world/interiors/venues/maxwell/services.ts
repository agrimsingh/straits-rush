import type { Rect } from '../../kit/atlas';
import { PAT, type Batch, type Surf } from '../../kit/batch';
import { cable, clearTrolley, extinguisher, mop, notice, pl, switchBox, vent } from './clutter';
import { bin, crate, lantern } from './fittings';
import { columns, frameZ, GAP0, GAP1, hash, Rng, stalls, TOILET, Z0, Z1 } from './layout';
import { LAMP_Y, lamps, RACKS, RUNS, tieY } from './plan';
import type { Decals } from './signs';
import { foot } from './soft';

const gas = pl(0x9a7c30, 0.55), pvc = pl(0x9a9892, 0.55), wire = pl(0x1e1e1e, 0.6), galv: Surf = { c: 0x8e9092, r: 0.45, m: 0.8, p: PAT.brushed };

/** Clearing trolleys parked off the walking lines: x, z, turn. */
export const TROLLEYS: [number, number, number][] = [[-2.7, 1.7, 0.1], [-17.9, -32.8, 0.2], [13.4, -32.8, 0.1], [-14.5, 1.7, -0.1], [-2.7, 4.3, 0.2], [12.55, 1.6, 0], [-2.8, 39.8, 0.1], [0.8, 1.8, 1.4], [-17.8, 4.2, 0.3]];

/** Downlight cans, pipe runs, cable trays and lanterns. */
export function overhead(b: Batch, coarse = false) {
  for (const l of lamps) {
    b.use(pl(0xb8b6b0, 0.5)).tube([l.x, LAMP_Y + 0.3, l.z], [l.x, tieY(l.x), l.z], 0.012, 4);
    b.use(pl(0xc8c6c0, 0.5)).lathe(l.x, LAMP_Y, l.z, [[0.12, 0], [0.12, 0.26], [0.06, 0.32], [0, 0.32]], 10);
    b.use({ c: 0xfff0dc, e: 6, p: 0 }).lathe(l.x, LAMP_Y - 0.005, l.z, [[0, 0], [0.1, 0]], 10);
  }
  // Rows of small spotlights and box fittings between the trusses.
  if (!coarse) for (let i = 1; i < frameZ.length - 1; i++) {
    const z = frameZ[i];
    for (const c of [13.75, 0, -13.75]) {
      for (const o of [-3.3, 3.3]) {
        const x = c + o, y = tieY(x) - 0.05;
        b.use(pl(0x3a3a3a, 0.6)).cube(x, y - 0.1, z, 0.03, 0.1, 0.03, 'yY');
        b.push(x, y - 0.16, z, 0, 0, o > 0 ? 0.5 : -0.5);
        b.use(pl(0xc4c2bc, 0.5)).lathe(0, -0.07, 0, [[0.06, 0], [0.05, 0.14]], 6);
        b.use({ c: 0xfff4e4, e: 5, p: 0 }).lathe(0, -0.072, 0, [[0, 0], [0.05, 0]], 6);
        b.pop();
      }
      if ((i + Math.round(c)) % 3 === 0) {
        const x = c + (i % 2 ? 0.9 : -0.9), y = tieY(x);
        b.use(pl(0xc8c6c0, 0.6)).cube(x, y - 0.36, z, 0.26, 0.3, 0.22).cube(x, y - 0.4, z, 0.18, 0.04, 0.16);
      }
    }
  }
  for (const [x, face, z0, z1] of RUNS) {
    const o = (d: number) => x + face * d;
    if (x < -5 && x > -6) { b.use(gas).tube([o(0.12), 3.55, z0], [o(0.12), 3.55, z1], 0.035, 6); b.use(pvc).tube([o(0.1), 3.7, z0], [o(0.1), 3.7, z1], 0.03, 6); }
    else b.use(pl(0x4a4846, 0.6)).tube([o(-0.2), 3.45, z0], [o(-0.2), 3.45, z1], 0.03, 6);
    b.use(galv).box(Math.min(o(-0.9), o(-0.5)), 3.6, z0, Math.max(o(-0.9), o(-0.5)), 3.66, z1);
    if (!coarse) for (let z = z0 + 0.5; z < z1; z += 3.1) {
      if (x < -5 && x > -6) b.use(galv).cube(o(0.08), 3.35, z, 0.04, 0.45, 0.04, 'yY');
      if (x < -5 && x > -6 && hash(z + x) < 0.5) b.use(gas).tube([o(0.12), 3.55, z + 0.3], [o(-1.5), 3.4, z + 0.3], 0.02, 4);
      if (hash(z * 1.3 + x) < 0.4) { b.use(wire); cable(b, [o(0.06), 3.42, z], [o(0.06), 3.42, z + 3.1], 0.12, 0.008, 5); }
    }
  }
  // Fluorescent battens under the long beam on the open side.
  for (let i = 0; i < frameZ.length - 2; i += 2) {
    const z = frameZ[i + 1];
    b.use(pvc).cube(-19.75, 3.3, z, 0.1, 0.05, 1.3);
    b.use({ c: 0xf4f8ff, e: 5, p: 0 }).cube(-19.75, 3.27, z, 0.05, 0.03, 1.2);
  }
  // Conduit along the middle of the narrow aisle.
  b.use(pvc).box(13.7, tieY(13.75) + 0.16, Z0, 13.8, tieY(13.75) + 0.22, Z1);
  // Festive lanterns in two straight rows over every aisle, strung on wires between the trusses.
  for (const c of [13.4, -0.6, -15.4]) for (const o of [-1.0, 1.0]) {
    const x = c + o, y = tieY(x) - 0.08;
    b.use(wire).tube([x, y, frameZ[1]], [x, y, frameZ[frameZ.length - 2]], 0.006, 3);
    for (let i = 1; i < frameZ.length - 2; i++) lantern(b, x, 3.6, (frameZ[i] + frameZ[i + 1]) / 2, 0.72, y);
  }
}

/** Trolleys, bins and the fittings on exposed walls. */
export function ground(b: Batch, g: Batch, dec: Decals, R: Record<string, Rect>) {
  const r = new Rng(77);
  for (const [x, z, ry] of TROLLEYS) clearTrolley(b, x, z, ry, r);
  for (const [x, z] of columns) {
    foot(b, x, z, 0.2, 0.2, 0.6, 0.5);
    if (x > 0) continue;
    b.at(x + 0.18, 0, z, Math.PI / 2, () => {
      const q = r.next();
      b.use(pvc).tube([0.12, 0.5, 0.02], [0.12, 3.3, 0.02], 0.015, 4);
      if (q < 0.3) { extinguisher(b, -0.03, 0.7, 0.09); notice(g, -0.03, 1.45, 0.005, 0.2, 0.26, R.fire, 0); }
      else if (q < 0.55) switchBox(b, 0, 1.5, 0, 0.26, 0.34, 3.3);
      else if (q < 0.8) notice(g, -0.04, 1.6, 0.005, 0.2, 0.27, dec.notices[r.pick([6, 9, 10])], r.range(-0.05, 0.05));
    });
  }
  for (const s of stalls) for (const e of [-1, 1]) {
    const z = s.z + (e * s.w) / 2;
    if (stalls.some((o) => o.row === s.row && Math.abs(o.z - (s.z + e * s.w)) < 0.1)) continue;
    const x = s.x - (s.face * s.d) / 2, ry = e > 0 ? 0 : Math.PI, wz = z + e * 0.06;
    const racked = RACKS.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 1);
    b.at(x, 0, wz, ry, () => {
      vent(b, -1.15, 2.95, 0, 0.5, 0.3);
      if (r.next() < 0.4) switchBox(b, 1.15, 2.0, 0, 0.4, 0.5, 3.35);
      extinguisher(b, -0.6, 0.8, 0.09);
      b.use(pvc).tube([-1.5, 3.28, 0.03], [1.5, 3.28, 0.03], 0.02, 4);
      if (!racked && z < 40 && z > -33) {
        const q = r.next();
        if (q < 0.35) mop(b, 0.9, 0.3);
        else if (q < 0.7) { bin(b, 1.0, 0.3, 0x4a5a50, 0.22, 0.75); crate(b, 0.45, 0, 0.25, 0x8a8c8c); }
      }
    });
    g.at(x, 0, wz, ry, () => {
      notice(g, -0.6, 1.6, 0.006, 0.2, 0.26, R.fire, 0);
      notice(g, 0.2, 1.45, 0.006, 0.24, 0.32, dec.notices[r.pick([6, 9, 10])], r.range(-0.04, 0.04));
      notice(g, 0.5, 1.4, 0.008, 0.2, 0.27, dec.notices[r.pick([13, 8, 0])], r.range(-0.05, 0.05));
      if (Math.abs(z - GAP0) < 0.1 || Math.abs(z - GAP1) < 0.1) notice(g, 0, 2.7, 0.006, 0.5, 0.25, R.exit, 0);
    });
  }
  const t = TOILET, tz = (t.z0 + t.z1) / 2;
  b.at(t.x1, 0, tz, Math.PI / 2, () => {
    // In this frame +x runs toward the entrance.
    switchBox(b, -1.5, 2.45, 0, 0.24, 0.28, 3.3);
    b.use(pvc).tube([-3.6, 3.15, 0.04], [3.6, 3.15, 0.04], 0.02, 4).tube([-3.6, 2.95, 0.04], [0.6, 2.95, 0.04], 0.016, 4)
      .tube([-1.75, 2.95, 0.04], [-1.75, 1.3, 0.04], 0.016, 4).tube([-1.75, 2.6, 0.04], [-1.6, 2.6, 0.04], 0.014, 4)
      .tube([0.6, 2.95, 0.04], [0.6, 2.3, 0.04], 0.014, 4).tube([1.2, 2.8, 0.04], [3.6, 2.8, 0.04], 0.016, 4);
    b.use(gas).tube([-3.7, 3.42, 0.1], [3.7, 3.42, 0.1], 0.04, 6);
    b.use(galv).tube([-3.7, 3.55, 0.12], [3.7, 3.55, 0.12], 0.035, 6);
    b.use(pl(0xc8c6c0, 0.5)).cube(-1.75, 1.2, 0.05, 0.12, 0.14, 0.06).cube(0.6, 2.2, 0.05, 0.14, 0.12, 0.06);
    // Paper towel dispenser and a small mirror.
    b.use(pl(0xd8d8d2, 0.4)).cube(1.25, 1.1, 0.08, 0.28, 0.36, 0.12);
    b.use({ c: 0xb8bcc0, r: 0.15, m: 1 }).cube(0, 1.05, 0.035, 0.5, 0.4, 0.01);
  });
  g.at(t.x1, 0, tz, Math.PI / 2, () => {
    notice(g, -0.9, 1.95, 0.01, 0.26, 0.34, dec.notices[8], 0.02);
    notice(g, -0.45, 2.0, 0.01, 0.24, 0.32, dec.notices[9], 0);
    notice(g, -0.1, 2.02, 0.01, 0.28, 0.36, dec.notices[10], -0.01);
    notice(g, -1.2, 1.65, 0.01, 0.3, 0.2, dec.notices[13], 0);
    notice(g, 0, 1.62, 0.03, 0.36, 0.24, dec.notices[12], 0);
    notice(g, 2.4, 1.9, 0.01, 0.22, 0.3, dec.notices[6], 0.03);
  });
  g.at(t.x1 + 0.11, 0, t.z1 - 0.05, Math.PI / 2, () => notice(g, 0, 2.0, 0.005, 0.2, 0.26, dec.notices[11], 0));
  b.at(t.x0 - 0.02, 0, t.z0 + 0.5, -Math.PI / 2, () => switchBox(b, 0, 1.3, 0, 0.4, 0.5, 3.3));
  bin(b, t.x1 + 0.35, tz - 1.6, 0x2e5a40, 0.25, 0.9);
}
