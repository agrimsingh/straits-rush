/** Bakes the authored motion in ./motion into a bone atlas. Runs in a worker. */
import { CLIPS } from '../shared/contract';
import { GAITS, VARYING, type GaitDef, type GaitName } from './gait';
import { ACTIONS, LATER } from './motion/actions';
import { ctx, type Clips } from './motion/body';
import { build } from './motion/core';
import { EXTRA } from './motion/extra';
import { FANS } from './motion/fans';
import { IDLES } from './motion/idle';
import { bakeGait, bakeGaitAlt } from './motion/walk';
import { B, BALL_F, BIND, NB, Pose, SHIN, THIGH, add, carry, child, limbQ, mul, norm, qrot, qx, sub, type Q4, type V3 } from './rig';

export { footPose, GRIP } from './motion/core';
export { PROP } from './motion/body';
export { PROP_GRIPS, type PropGrip } from './motion/props';
export { UMB_GRIP } from './motion/extra';
export const SEAT_LEVELS = [0.3, 0.54, 0.78];
const defs: Clips = { ...IDLES, ...ACTIONS, ...FANS, ...EXTRA, ...LATER };

// ------------------------------------------------------------------ bake

export interface ClipInfo { name: string; start: number; levels: number; frames: number; dur: number; prop: number; once: number; seat: number }
export interface AnimBank {
  /** Half-float atlas: x = frame (+1 wrap), rows = (clip block, bone, level). */
  rows: number; quats: Float32Array; trans: Float32Array; overlays: Float32Array;
  /** Packed half floats (filled by generate). */ atlas: Uint16Array;
  clips: Record<string, ClipInfo>; gaits: Record<GaitName, number>;
  /** Second upper-body take of some gaits, same layout and legs. */ gaitAlt?: Partial<Record<GaitName, number>>;
  /** Ground points under each foot per frame, and the map from atlas row to that table. */
  feet: Float32Array; footRow: Int32Array;
  /** Set when a renderer that draws the lap bag is in use. */ lapBags?: boolean;
}
/** Frames per atlas row. Rotation sits in [0, AW), translation in [AW, 2AW). */
export const AW = 64;

export function bakeAnim(): AnimBank {
  const blocks: { levels: Pose[][]; wrap: boolean; start: number; g?: GaitDef }[] = [];
  let rows = 0;
  const block = (levels: Pose[][], wrap: boolean, g?: GaitDef) => { const start = rows; blocks.push({ levels, wrap, start, g }); rows += levels.length * NB; return start; };
  const gaits = {} as Record<GaitName, number>;
  const gaitAlt: Partial<Record<GaitName, number>> = {};
  for (const k of Object.keys(GAITS) as GaitName[]) {
    const g = GAITS[k], Ls = Array.from({ length: g.levels }, (_, l) => g.minL + ((g.maxL - g.minL) * l) / (g.levels - 1));
    const lv = Ls.map((L) => bakeGait(k, L));
    gaits[k] = block(lv, true, g);
    if (VARYING[k]) gaitAlt[k] = block(lv.map((ps, l) => bakeGaitAlt(k, Ls[l]!, ps)), true, g);
  }
  const clips: Record<string, ClipInfo> = {};
  const MIRROR = ['stand1', 'stand3', 'stand5', 'stand6', 'stand7', 'sit', 'sit2', 'look2', 'look3', 'queue', 'talk2', 'talk3', 'wait', 'cheer2', 'cheer3', 'sitCheer2', 'watch2', 'stand8', 'stand9', 'queue2', 'talk', 'sit4', 'watch', 'eat4', 'sitLean', 'sitTalk'];
  let seed = 0;
  for (const [name, d] of Object.entries(defs)) {
    const n = d.frames ?? 36;
    if (n >= AW) throw new Error('clip too long ' + name);
    const lv = d.seat ? SEAT_LEVELS : [0.45];
    ctx.dur = d.dur; ctx.seed = ++seed * 1.37;
    const all = lv.map((h) => {
      ctx.seat = h;
      return Array.from({ length: n }, (_, i) => { const p = build(d.fn(d.once ? i / (n - 1) : i / n)); if (name === 'kneel') fixKneel(p); return p; });
    });
    ctx.seat = 0.45;
    const info = (ps: Pose[][], nm = name): ClipInfo => ({ name: nm, start: block(ps, !d.once), levels: lv.length, frames: n, dur: d.dur, prop: d.prop ?? 0, once: d.once ? 1 : 0, seat: d.seat ? 1 : 0 });
    clips[name] = info(all);
    if (MIRROR.includes(name)) clips[name + 'M'] = info(all.map((ps) => ps.map(mirror)), name + 'M');
  }
  for (const c of CLIPS) if (!clips[c] && !(c in GAITS)) throw new Error('missing clip ' + c);

  const quats = new Float32Array(rows * AW * 4), trans = new Float32Array(rows * AW * 4);
  const Q: Q4[][] = [];
  const d4 = (a: Q4, b: Q4) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  for (const bl of blocks) {
    const L = bl.levels.length, n = bl.levels[0]!.length;
    for (let b = 0; b < NB; b++) {
      Q.length = 0;
      for (let l = 0; l < L; l++) {
        const row: Q4[] = (Q[l] = []);
        for (let f = 0; f <= n; f++) {
          const p = bl.levels[l]![f === n ? (bl.wrap ? 0 : n - 1) : f]!;
          let q = p.q[b]!;
          const ref = l > 0 ? Q[l - 1]![f]! : f > 0 ? row[f - 1]! : ([0, 0, 0, 1] as Q4);
          if (d4(q, ref) < 0) q = [-q[0], -q[1], -q[2], -q[3]];
          row.push(q);
          const t = sub(p.p[b]!, qrot(q, BIND[b]!));
          const o = ((bl.start + b * L + l) * AW + f) * 4;
          // Alpha below 1 on hand bones tucks that hand into a pocket.
          quats.set(q, o); trans[o] = t[0]; trans[o + 1] = t[1]; trans[o + 2] = t[2]; trans[o + 3] = b === B.handL ? 1 - p.tuck[0] : b === B.handR ? 1 - p.tuck[1] : 1;
        }
      }
    }
  }
  const overlays = new Float32Array(72);
  ([['ovPhone', B.armR], ['ovUmb', B.armR], ['ovBag', B.armL]] as const).forEach(([name, a0], k) => {
    for (let j = 0; j < 3; j++) { const o = (clips[name]!.start + a0 + j) * AW * 4; overlays.set(quats.subarray(o, o + 4), (k * 3 + j) * 8); overlays.set(trans.subarray(o, o + 3), (k * 3 + j) * 8 + 4); }
  });
  const footRow = new Int32Array(rows), feet = new Float32Array(blocks.reduce((n, b) => n + b.levels.length, 0) * AW * 6);
  let fr = 0;
  for (const bl of blocks) bl.levels.forEach((ps, l) => {
    const n = ps.length;
    footRow[bl.start + l] = fr;
    for (let f = 0; f <= n; f++) {
      const fi = f === n ? (bl.wrap ? 0 : n - 1) : f, p = ps[fi]!, o = (fr * AW + f) * 6;
      for (let k = 0; k < 2; k++) {
        const b = k ? B.footR : B.footL, bd = BIND[b]!;
        const c = carry(p, b, [bd[0], 0, bd[2] - BALL_F]);
        feet[o + k * 2] = c[0]; feet[o + k * 2 + 1] = c[2];
        // The ball only holds still once the foot is flat. A lower flag during heel contact lets a stop catch the foot early.
        const ph = (fi / n + k * 0.5) % 1;
        feet[o + 4 + k] = bl.g ? (ph >= bl.g.flat0 * bl.g.duty + 0.5 / n && ph <= bl.g.duty ? 1 : ph > 0 && ph < bl.g.duty ? 0.45 : 0) : c[1] < 0.03 && !p.air[k] ? 1 : 0;
      }
    }
    fr++;
  });
  return { quats, trans, overlays, atlas: new Uint16Array(0), rows, clips, gaits, gaitAlt, feet, footRow };
}

/** Place shins flat on the floor behind the knees. */
function fixKneel(p: Pose) {
  for (let side = 0; side < 2; side++) {
    const i = side ? B.thighR : B.thighL, sx = side ? 1 : -1;
    const hip = p.p[i]!;
    const ky = 0.065, dy = hip[1] - ky;
    const knee: V3 = [hip[0] + sx * 0.02, ky, hip[2] - Math.sqrt(Math.max(0.0, THIGH * THIGH - dy * dy - 0.0004))];
    const kd = norm(sub(knee, hip));
    const k2 = add(hip, mul(kd, THIGH));
    const sd = norm([-sx * 0.05, 0.04, 1]);
    const ank = add(k2, mul(sd, SHIN));
    const hinge: V3 = [1, 0, 0];
    p.q[i] = limbQ(kd, hinge); p.p[i + 1] = k2; p.q[i + 1] = limbQ(sd, hinge); p.p[i + 2] = ank;
    p.q[i + 2] = qx(-2.75); p.p[i + 3] = child(p, i + 3); p.q[i + 3] = qx(-2.9);
  }
}

function mirror(p: Pose): Pose {
  const o = new Pose();
  o.tuck = [p.tuck[1], p.tuck[0]]; o.air = [p.air[1], p.air[0]];
  const src = (b: number) => (b < 5 ? b : b < 8 ? b + 3 : b < 11 ? b - 3 : b < 15 ? b + 4 : b - 4);
  for (let b = 0; b < NB; b++) { const k = src(b), q = p.q[k]!, v = p.p[k]!; o.q[b] = [q[0], -q[1], -q[2], q[3]]; o.p[b] = [-v[0], v[1], v[2]]; }
  return o;
}
