// Extra LOD0 detail for the high and ultra tiers, added through b.detail() so the bake stays valid.
import type { Vec3 } from '../../_kit/kit';
import { on } from '../geom';
import { eastF } from '../plan';
import { BAY_LIGHT, BEAM, BAYW, BUFFET, CANOPY, COLUMNS, DECK, FESTOON, FLOOR, FRONT, GZ, NBAY, PARASOLS, PE, PERGOLA, PL, ROOM, TABLES, beamZ, tableX } from './layout';
import { blk, box, cluster, hash, post, run, type C } from './model';
import { chandelier, festoon, pendant } from './props';
import { creeper, creeperGlow, membraneY } from './terrace';

const MID = (CANOPY.o0 + CANOPY.o1) / 2;

function restaurant(c: C) {
  const { b, m } = c, R = ROOM, U = BUFFET, y = U.y + 0.93;
  // Mouldings along the curved beam.
  const prof: [number, number][] = [[-0.24, R.ceil - BEAM.drop + 0.05], [-0.24, R.ceil - BEAM.drop - 0.03], [0.24, R.ceil - BEAM.drop - 0.03], [0.24, R.ceil - BEAM.drop + 0.05]];
  const path: Vec3[] = Array.from({ length: 41 }, (_, i) => { const x = R.x0 + ((R.x1 - R.x0) * i) / 40; return [x, 0, beamZ(x)]; });
  b.sweep(m.inBeam, path, prof);
  // Column bases and capitals.
  for (let i = 1; i < NBAY; i++) {
    const x = PE + i * BAYW, r = COLUMNS.r;
    b.lathe(m.inBeam, [[r + 0.06, 0], [r + 0.06, 0.25], [r, 0.32]], x, R.floor, COLUMNS.z, 16);
    b.lathe(m.inBeam, [[r, -0.3], [r + 0.08, -0.2], [r + 0.08, 0]], x, R.ceil, COLUMNS.z, 16);
  }
  // Serving dishes, cloches and tiered stands on the buffet.
  for (let x = R.x0 + 1.2; x < R.x1 - 1; x += 0.55) {
    if (Math.abs(x - PL / 2) < 2) continue;
    const h = hash(x * 7), z = U.counter + (h - 0.5) * 0.3;
    if (h < 0.3) b.lathe(m.inBrass, [[0.2, 0], [0.19, 0.08], [0.12, 0.18], [0, 0.22]], x, y, z, 10);
    else if (h < 0.65) b.lathe(m.inChina, [[0.08, 0], [0.18, 0.08], [0.18, 0.1]], x, y, z, 10);
    else if (h < 0.8) {
      b.strut(m.inBrass, [x, y, z], [x, y + 0.5, z], 0.01, 3);
      for (let k = 0; k < 3; k++) b.cylinder(m.inChina, x, y + 0.1 + k * 0.17, z, 0.18 - k * 0.04, 0.02, 10);
    }
  }
  // Glasses on the tables.
  for (const [t, z] of TABLES) for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + t;
    b.cylinder(m.inChina, tableX(t) + Math.cos(a) * 0.2, R.floor + 0.77, z + Math.sin(a) * 0.2, 0.03, 0.12, 5);
  }
  BAY_LIGHT.forEach(([k, warm, off], i) => {
    if (k < 0.8) return;
    const x = PE + (i + 0.5) * BAYW + off;
    for (const d of [-0.7, 0.7]) pendant(c, x + d, R.ceil, 3.2, -4.6, 0.12, warm > 0.5 ? m.bulbWarm : m.bulbIn);
  });
}

function frontage(c: C) {
  const { b, m } = c, S = FESTOON;
  // A second festoon run nearer the doors.
  for (let i = 0; i < NBAY; i++) {
    const x = PE + i * BAYW;
    festoon(c, [x + 0.1, S.y + 0.2, -0.3], [x + BAYW - 0.1, S.y + 0.2, -0.3], S.sag, 9, true);
  }
  // Kick plates and inner mouldings on the doors.
  for (let i = 0; i < NBAY; i++) {
    const x0 = PE + i * BAYW + 0.4, w = (BAYW - 0.8) / 3;
    for (let k = 0; k < 3; k++) {
      const a = x0 + k * w;
      blk(b, m.white, a + 0.08, a + w - 0.08, ROOM.floor + 0.55, ROOM.floor + 0.6, GZ - 0.35, GZ - 0.31);
      blk(b, m.brass, a + 0.12, a + w - 0.12, ROOM.floor + 0.06, ROOM.floor + 0.24, GZ - 0.27, GZ - 0.26, '');
    }
  }
  // Coping on the pool edge and a second course of modillions.
  run(c, m.trim, PE, PL - PE, GZ, [[0, DECK + 0.25], [0.05, DECK + 0.28], [0.05, DECK + 0.35], [0, DECK + 0.36]], false);
  for (let x = PE + 0.6; x < PL - PE - 0.2; x += 0.6) blk(b, m.trim, x - 0.06, x + 0.06, DECK - 0.62, DECK - 0.45, GZ, GZ + 0.1, 'b');
  // Side tables between the loungers.
  for (const [x, z, r] of PARASOLS) {
    const d = r ? 0.6 : 0.85;
    post(c, m.white, x + Math.sin(r) * d, z + Math.cos(r) * d, DECK, DECK + 0.42, 0.4, 0.4, 0.02);
  }
}

function terrace(c: C) {
  const { b, m } = c, P = PERGOLA, top = FLOOR + P.h;
  // Fuller lining and further chandeliers under the canopy.
  for (const p of CANOPY.peaks) {
    for (const k of [-1, 1]) chandelier(c, p, membraneY(p, MID + k * 2.2), 3.5, MID + k * 2.2, 0.5);
  }
  b.shade({ glow: creeperGlow }, () => {
    creeper(c, 2);
    // Trailing strands.
    for (let i = 0; i < 40; i++) {
      const x = P.s0 + 2.2 + hash(i * 1.7) * 6, z = i % 2 ? P.o1 + 0.4 : P.o0 - 0.4, len = 0.5 + hash(i * 3.1) * 0.8;
      for (let d = 0; d < len; d += 0.22) cluster(c, m.vine, [x, top - 0.6 - d, z], [0.18, 0, 0.06], [0, 0.2, 0], [0, 1, i % 2 ? 0.7 : -0.7], Math.floor(i * 5 + d * 10));
    }
  });
}

/** High and ultra. */
export function rich(c: C) {
  on(c.b, eastF, () => terrace(c));
  on(c.b, FRONT, () => { restaurant(c); frontage(c); });
}

/** Ultra only, on top of `rich`. */
export function richer(c: C) {
  const { b, m } = c, K = CANOPY, R = ROOM;
  on(b, eastF, () => {
    // Drapes gathered at each post.
    for (let i = 0; i <= 4; i++) for (const o of [K.o0 + 0.15, K.o1 - 0.15]) {
      const s = K.s0 + 0.15 + ((K.s1 - K.s0 - 0.3) * i) / 4;
      b.lathe(m.drape, [[0.22, 0], [0.1, 1.1], [0.3, K.eave - FLOOR - 0.2]], s, FLOOR, o, 8);
    }
    b.shade({ glow: creeperGlow }, () => creeper(c, 3));
  });
  on(b, FRONT, () => {
    BAY_LIGHT.forEach(([k, warm, off], i) => {
      if (k < 0.6) return;
      const x = PE + (i + 0.5) * BAYW + off;
      for (const d of [-0.8, 0.8]) pendant(c, x + d, R.ceil, 3.1, BUFFET.counter, 0.1, warm > 0.5 ? m.bulbWarm : m.bulbIn);
    });
    for (let x = R.x0 + 1; x < R.x1 - 1; x += 1.1) if (Math.abs(x - PL / 2) > 1.5) box(c, m.inFood, x - 0.3, x + 0.3, BUFFET.y + 0.9, BUFFET.y + 1.0, R.back + 0.1, R.back + 0.45);
  });
}
