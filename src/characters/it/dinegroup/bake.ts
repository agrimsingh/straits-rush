/** Appends the motion of standing staff and visitors to the crowd's bone atlas and records where held props sit. */
import { DataUtils } from 'three';
import { AW, type AnimBank } from '../../../world/crowds/people/clips';
import { GAITS } from '../../../world/crowds/people/gait';
import { ctx } from '../../../world/crowds/people/motion/body';
import { build } from '../../../world/crowds/people/motion/core';
import { B, BALL_F, BIND, NB, Pose, add, carry, cross, norm, qbasis, qrot, sub, type Q4, type V3 } from '../../../world/crowds/people/rig';
import { LOOP, MOVES, trayArms, type Held } from './moves';

/** Floats per held prop and frame: position and quaternion. */
export const HS = 7;
export interface Baked { name: string; start: number; frames: number; held: Held[]; /** [frame][prop] */ track: Float32Array }
export interface DineBank { moves: Record<string, Baked>; /** First atlas row of the tray-carrying walk, laid out like the `walk` gait. */ walk: number; walkTrack: Float32Array }

const frame = (up: V3, fwd: V3 = [0, 0, -1]): Q4 => {
  const y = norm(up);
  let x = cross(fwd, y);
  if (Math.hypot(...x) < 1e-3) x = [1, 0, 0];
  x = norm(x);
  return qbasis(x, y, cross(x, y));
};
const d4 = (a: Q4, b: Q4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

export function bakeMoves(bank: AnimBank): DineBank {
  const blocks: { start: number; levels: Pose[][]; feetFrom?: number }[] = [];
  let rows = bank.rows;
  const block = (levels: Pose[][], feetFrom?: number) => { const start = rows; blocks.push({ start, levels, feetFrom }); rows += levels.length * NB; return start; };
  const moves: Record<string, Baked> = {};
  let seed = 300;
  ctx.dur = LOOP;
  ctx.seat = 0.45;
  for (const [name, m] of Object.entries(MOVES)) {
    const n = m.frames ?? 60;
    ctx.seed = ++seed * 1.37;
    const P: Pose[] = [], H: [V3, Q4][][] = [];
    let held: Held[] = [];
    for (let i = 0; i < n; i++) {
      const s = m.fn(i / n);
      held = (s.hold ?? []).map((q) => q.kind);
      P.push(build(s)); H.push((s.hold ?? []).map((q) => [q.at, frame(q.up ?? [0, 1, 0], q.fwd)]));
    }
    const track = new Float32Array(n * held.length * HS);
    let o = 0;
    for (const f of H) for (const [a, q] of f) { track.set([...a, ...q], o); o += HS; }
    moves[name] = { name, start: block([P]), frames: n, held, track };
  }

  // The plain walk with both forearms brought up under a tray.
  const W = AW * 8, g = GAITS.walk, half = bank.atlas.length > 0;
  const read = (row: number, f: number, tr: boolean, k: number) => half ? DataUtils.fromHalfFloat(bank.atlas[row * W + (tr ? AW * 4 : 0) + f * 4 + k]!) : (tr ? bank.trans : bank.quats)[(row * AW + f) * 4 + k]!;
  const walkTrack = new Float32Array(g.levels * g.frames * 3), wl: Pose[][] = [];
  for (let l = 0; l < g.levels; l++) {
    const P: Pose[] = [];
    for (let f = 0; f < g.frames; f++) {
      const p = new Pose();
      for (let b = 0; b < NB; b++) {
        const r = bank.gaits.walk + b * g.levels + l;
        const q: Q4 = [read(r, f, false, 0), read(r, f, false, 1), read(r, f, false, 2), read(r, f, false, 3)];
        p.q[b] = q; p.p[b] = add(qrot(q, BIND[b]!), [read(r, f, true, 0), read(r, f, true, 1), read(r, f, true, 2)]);
      }
      const c: V3 = [p.p[2]![0] * 0.5, p.p[2]![1] - 0.17, p.p[2]![2] - 0.37];
      const a = build({ root: p.p[0]!, arms: trayArms(c), feet: [{ x: -0.1, f: 0 }, { x: 0.1, f: 0 }] });
      // Keep the walker's shoulders and hang the solved arms from them.
      for (const i of [B.armL, B.armR]) {
        const off = sub(p.p[i]!, a.p[i]!);
        for (let j = 0; j < 3; j++) { p.q[i + j] = a.q[i + j]!; p.p[i + j] = add(a.p[i + j]!, off); }
      }
      p.tuck = a.tuck;
      walkTrack.set([c[0], c[1] + (p.p[B.handR]![1] - a.p[B.handR]![1]), c[2]], (l * g.frames + f) * 3);
      P.push(p);
    }
    wl.push(P);
  }
  const walk = block(wl, bank.footRow[bank.gaits.walk]);

  const atlas = new Uint16Array(rows * W);
  if (half) atlas.set(bank.atlas);
  const put = (row: number, f: number, q: Q4, t: V3, a: number) => {
    const o = row * W + f * 4;
    for (let k = 0; k < 4; k++) atlas[o + k] = DataUtils.toHalfFloat(q[k]!);
    for (let k = 0; k < 3; k++) atlas[o + AW * 4 + k] = DataUtils.toHalfFloat(t[k]!);
    atlas[o + AW * 4 + 3] = DataUtils.toHalfFloat(a);
  };
  const extra = blocks.reduce((s, b) => s + b.levels.length, 0), f0 = bank.feet.length / (AW * 6);
  const feet = new Float32Array((f0 + extra) * AW * 6), footRow = new Int32Array(rows);
  feet.set(bank.feet); footRow.set(bank.footRow);
  let fr = f0;
  for (const bl of blocks) {
    const L = bl.levels.length, n = bl.levels[0]!.length;
    for (let b = 0; b < NB; b++) {
      let prev: Q4[] = [];
      for (let l = 0; l < L; l++) {
        const row: Q4[] = [];
        for (let f = 0; f <= n; f++) {
          const p = bl.levels[l]![f % n]!;
          let q = p.q[b]!;
          const ref: Q4 = l > 0 ? prev[f]! : f > 0 ? row[f - 1]! : [0, 0, 0, 1];
          if (d4(q, ref) < 0) q = [-q[0], -q[1], -q[2], -q[3]];
          row.push(q);
          put(bl.start + b * L + l, f, q, sub(p.p[b]!, qrot(q, BIND[b]!)), b === B.handL ? 1 - p.tuck[0] : b === B.handR ? 1 - p.tuck[1] : 1);
        }
        prev = row;
      }
    }
    bl.levels.forEach((ps, l) => {
      footRow[bl.start + l] = fr;
      if (bl.feetFrom !== undefined) feet.set(bank.feet.subarray((bl.feetFrom + l) * AW * 6, (bl.feetFrom + l + 1) * AW * 6), fr * AW * 6);
      else for (let f = 0; f <= n; f++) for (let k = 0; k < 2; k++) {
        const b = k ? B.footR : B.footL, bd = BIND[b]!, c = carry(ps[f % n]!, b, [bd[0], 0, bd[2] - BALL_F]), o = (fr * AW + f) * 6;
        feet[o + k * 2] = c[0]; feet[o + k * 2 + 1] = c[2]; feet[o + 4 + k] = 1;
      }
      fr++;
    });
  }
  bank.atlas = atlas; bank.rows = rows; bank.feet = feet; bank.footRow = footRow;
  return { moves, walk, walkTrack };
}
