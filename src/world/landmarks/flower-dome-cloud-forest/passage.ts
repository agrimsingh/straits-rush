import type { MeshBuilder, Surface, Vec3 } from '../_kit/kit';
import { CM, M } from './mats';
import { add, norm, section, skin, sub, type V3 } from './mesh';
import { APRON_S, BRANCH_LIVE, LANE_HALF, PASSAGE, TUBE_H, TUBE_HALF, TUBE_S, floorY, mix, mouthS, side, sstep, tubeAt, tubeOY, tubeS } from './shape';

const RECT: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const BEVEL: [number, number][] = [[-0.75, -1], [0.75, -1], [1, -0.75], [1, 0.75], [0.75, 1], [-0.75, 1], [-1, 0.75], [-1, -0.75]];
const L = TUBE_S[1] - TUBE_S[0];
/** Number of bays along the tube. */
export const TUBE_BAYS = Math.round(L / 6.5);

/** Point beside the passage: o to the right of travel. */
export function beside(s: number, o: number, y: number): V3 {
  const [x, z] = side(s, o);
  return [x, y, z];
}
export const samples = (a: number, c: number, step: number) => { const n = Math.max(1, Math.ceil((c - a) / step)); return Array.from({ length: n + 1 }, (_, i) => mix(a, c, i / n)); };
const right = (s: number): V3 => { const d = PASSAGE.dir(s); return [-d[1], 0, d[0]]; };
const fwd = (s: number): V3 => { const d = PASSAGE.dir(s); return [d[0], 0, d[1]]; };
/** Outward direction of the tube section. */
const outward = (s: number, q: number): V3 => { const [o, y] = tubeOY(q); return norm(add(add([0, 0, 0], right(s), o / TUBE_HALF), [0, 1, 0], (y / TUBE_H) * 1.1)); };

const FRAME = BRANCH_LIVE ? M.hoop : CM.frame;
const Q = BRANCH_LIVE ? M : CM;
/** Share of the passage lighting left on. */
export const TUBE_LIGHT = BRANCH_LIVE ? 1 : 0.2;
/** Light along the tube: strongest under each hoop foot. */
const hoopGlow = (x: number, y: number, z: number) => {
  const f = ((PASSAGE.locate(x, z).s - TUBE_S[0]) / L) * TUBE_BAYS, d = Math.abs(f - Math.round(f)) * 2;
  return TUBE_LIGHT * (0.25 + 0.9 * Math.exp(-Math.max(0, y) / 3.5) * (1 - 0.5 * d) + 0.25 * sstep(7, 9.4, y));
};

function hoop(b: MeshBuilder, f: number, nq: number, hw: number, hd: number, grow: number, mat: Surface = FRAME, q0 = 0, q1 = 1, prof = RECT) {
  const st = Array.from({ length: nq + 1 }, (_, j) => {
    const q = mix(q0, q1, j / nq), [o] = tubeOY(q, grow), s = tubeS(f, o), p = tubeAt(f, q, grow);
    if ((j === 0 && q0 === 0) || (j === nq && q1 === 1)) p[1] = -0.6;
    return { p, r: fwd(s), u: outward(s, q), hw, hd };
  });
  section(b, mat, st, prof);
}
/** Longitudinal member following the skewed tube. */
function rail(b: MeshBuilder, fs: number[], o: number, y: (s: number) => number, hw: number, hd: number, mat: Surface, prof = RECT) {
  section(b, mat, fs.map((f) => { const s = tubeS(f, o); return { p: beside(s, o, y(s)), r: right(s), u: [0, 1, 0] as V3, hw, hd }; }), prof);
}

export function buildPassage(b: MeshBuilder) {
  const lod = b.lod, nq = b.pick(14, 10), per = 1;
  const fs = Array.from({ length: TUBE_BAYS * per + 1 }, (_, i) => i / (TUBE_BAYS * per));
  const centre = (p: Vec3): V3 => sub(p, beside(PASSAGE.locate(p[0], p[2]).s, 0, 1));

  // Paved floor, easing down to the ground at both ends.
  const road = samples(APRON_S[0], APRON_S[1], b.pick(4, 8));
  const os = lod === 0 ? [-1, -0.6, 0, 0.6, 1] : [-1, 1];
  const hw = (s: number) => mix(LANE_HALF, TUBE_HALF + 0.2, Math.min(sstep(APRON_S[0], APRON_S[0] + 8, s), sstep(APRON_S[1], APRON_S[1] - 8, s)));
  const R = road.map((s) => os.map((o) => beside(s, o * hw(s), floorY(s))));
  b.shade({ glow: (x, y, z) => { const { s, d } = PASSAGE.locate(x, z); return TUBE_LIGHT * (0.35 + 0.9 * sstep(1, 6, d)) * Math.min(sstep(TUBE_S[0] - 12, TUBE_S[0], s), sstep(TUBE_S[1] + 12, TUBE_S[1], s)) * (0.7 + (0.3 * hoopGlow(x, y, z)) / TUBE_LIGHT); } },
    () => skin(b, Q.road, R, { outward: () => [0, 1, 0] }));
  for (const [j, sg] of [[0, -1], [os.length - 1, 1]]) skin(b, Q.edging, R.map((r) => [r[j], [r[j][0], -0.8, r[j][2]] as V3]), { outward: (p) => add([0, 0, 0], right(PASSAGE.locate(p[0], p[2]).s), sg) });

  b.shade({ glow: hoopGlow }, () => {
    for (const sg of [-1, 1]) {
      // Kerb wall carrying the glazing.
      rail(b, fs, sg * (LANE_HALF + 0.75), (s) => floorY(s) - 0.3, 0.7, 0.8, Q.kerb);
      if (BRANCH_LIVE) rail(b, fs, sg * (LANE_HALF + 0.04), (s) => floorY(s) + 0.32, 0.03, 0.05, M.led);
    }
    for (let i = 1; i < TUBE_BAYS; i++) {
      const f = i / TUBE_BAYS;
      if (lod === 1 && i % 2) continue;
      hoop(b, f, nq, 0.1, 0.18, 0.1);
      if (lod === 0) {
        // Light slots on the inner face of the legs and a crown fitting on alternate hoops.
        if (BRANCH_LIVE) {
          hoop(b, f, 4, 0.05, 0.03, -0.11, M.led, 0.03, 0.16);
          hoop(b, f, 4, 0.05, 0.03, -0.11, M.led, 0.84, 0.97);
          if (i % 2) hoop(b, f, 4, 0.06, 0.03, -0.11, M.led, 0.44, 0.56);
        }
        b.detail('high', (d) => {
          for (const sg of [-1, 1]) {
            const s = tubeS(f, sg * TUBE_HALF), p = beside(s, sg * (TUBE_HALF + 0.1), floorY(s) + 0.45), t = PASSAGE.dir(s);
            d.block(M.steel, p[0], p[1], p[2], 0.5, 0.35, 0.4, { rotY: Math.atan2(t[0], t[1]) });
          }
        }, { light: 'none' });
      }
    }
    for (const q of [0.25, 0.5, 0.75]) {
      const [o, y] = tubeOY(q, 0.22);
      rail(b, fs, o, () => y, 0.06, 0.09, FRAME);
    }
  });

  // Portals: a plain frame while the branch is unused, a deep lit one once it opens.
  for (const k of [0, 1]) {
    const f0 = k, dir = k ? -1 : 1, at = (m: number) => f0 + (dir * m) / L;
    b.shade({ glow: (_x, y) => TUBE_LIGHT * (0.35 + 1.1 * Math.exp(-Math.max(0, y) / 5)) }, () => {
      const w = BRANCH_LIVE ? 1 : 0.5;
      hoop(b, at(0.5), nq, 0.7 * w, 0.65 * w, 0.6 * w + 0.05, FRAME, 0, 1, lod === 0 ? BEVEL : RECT);
      if (BRANCH_LIVE) hoop(b, at(2.6), nq, 0.25, 0.4, 0.45);
      if (lod === 0) {
        if (BRANCH_LIVE) hoop(b, at(0.5), nq, 0.12, 0.04, -0.07, M.ledCool, 0.04, 0.96);
        // Plinths under the portal legs.
        for (const sg of [-1, 1]) {
          const s = mouthS(k, sg * TUBE_HALF) + dir * 0.6, p = beside(s, sg * (TUBE_HALF + 0.6), 0), d = PASSAGE.dir(s), rotY = Math.atan2(d[0], d[1]);
          b.block(Q.concrete, p[0], -1.5, p[2], 1.1, 2.4, 1.6, { rotY, bevel: 0.1 });
        }
      }
    });
  }

  // Glazing last.
  const G = fs.map((f) => Array.from({ length: nq + 1 }, (_, j) => tubeAt(f, j / nq, 0.25)));
  b.shade({ glow: 0, phase: 0 }, () => skin(b, Q.clear, G, { outward: centre, uv: (i, j) => [(fs[i] * TUBE_BAYS) * 5, (j / nq) * 26] }));
}

