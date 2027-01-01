// Mean grounded foot drift per 60 Hz frame (mm) in the second after a walk stops, over many people and phases.
// Mirrors the renderer's blend and foot lock on the CPU.
// node tools/eval/lib/node.mjs tools/characters/motion/stop.ts [out.json]
import { writeFileSync } from 'node:fs';
import { advanceGait, applyBody, clipFor, clipRows, gaitFor, gaitRows, newTrack, sampleBone } from '../../../src/world/crowds/people/anim';
import { bakeAnim } from '../../../src/world/crowds/people/clips';
import { footDown, lockFoot, newLock, sampleFeet } from '../../../src/world/crowds/people/feet';
import { hash32, makeLook } from '../../../src/world/crowds/people/looks';
import { add, B, BALL_F, BIND, mix3, qrot, sub, type Q4, type V3 } from '../../../src/world/crowds/people/rig';
import { BLEND_TIME, CLIP } from '../../../src/world/crowds/shared/contract';

const nq = (q: number[]): Q4 => { const l = Math.hypot(...q); return q.map((x) => x / l) as Q4; };

export default function main(args: string[]) {
  const bank = bakeAnim(), dt = 1 / 60;
  const bone = (A: Float32Array, i: number, b: number) => { const s = A.subarray(i, i + 3), q = nq(sampleBone(bank, s, b, bank.quats)), t = sampleBone(bank, s, b); return { q, p: add(qrot(q, BIND[b]!), [t[0]!, t[1]!, t[2]!]) }; };
  const res: Record<string, number> = {};
  for (const gentle of [false, true]) for (const lock of [true, false]) {
    let sum = 0, n = 0;
    for (let r = 0; r < 40; r++) {
      const L = { ...makeLook(hash32(r * 31 + 7), r % 6, 0), carry: false, calm: false }, kind = gaitFor(CLIP.walk, L), tr = newTrack(), K = newLock();
      const c = clipFor(bank, 'stand', CLIP.stand, L, 1, 0), A = new Float32Array(36), fa = new Float32Array(6), fb = new Float32Array(6);
      let v = 1.3, d = r * 0.137, moving = true, bl = 1, ct = 0, after = -1;
      const last: (V3 | null)[] = [null, null];
      for (let f = 0; f < 400 && after < 60; f++) {
        if (f >= 60) { if (gentle) v = Math.max(0, v - 2.6 * dt); else v = 0; }
        if (moving && f >= 60 && v <= 0.18) { moving = false; bl = 0; after = 0; }
        if (!moving) { bl = Math.min(1, bl + dt / BLEND_TIME); ct += dt; after++; }
        d += v * dt;
        const e = bl * bl * (3 - 2 * bl);
        if (moving || e < 1) advanceGait(tr, d, v, kind, L, dt, f === 0, !moving);
        if (moving) { gaitRows(bank, kind, tr.phase, tr.L / L.scale, A, 8); A[14] = 1; }
        else { clipRows(c, ct, L, 0.45, A, 8); if (e < 1) gaitRows(bank, kind, tr.phase, tr.L / L.scale, A, 12); }
        A[11] = e; A[16] = A[19] = 0;
        applyBody(tr, A, 0, v, 0, 0, moving, moving ? 1 : 1 - e, dt, f === 0, L.phase);
        if (lock) { sampleFeet(bank.feet, bank.footRow, A, 8, fa); if (e < 1) { sampleFeet(bank.feet, bank.footRow, A, 12, fb); for (let j = 0; j < 6; j++) fa[j] = fb[j]! + (fa[j]! - fb[j]!) * e; } }
        for (let k = 0; k < 2; k++) {
          let o: V3 = [0, 0, 0];
          if (lock) { const lift = lockFoot(K, k, fa[k * 2]! * L.scale, fa[k * 2 + 1]! * L.scale - d, footDown(K, k, fa[4 + k]!, !moving && e < 1), !moving && e > 0.6, dt, L.scale); o = [K.ox[k]! / L.scale, lift / L.scale, K.oz[k]! / L.scale]; }
          if (moving) continue;
          const b = k ? B.footR : B.footL, x = bone(A, 8, b), w = A[11]!;
          let { q, p } = x;
          if (w < 0.999) { const y = bone(A, 12, b), sg = q.reduce((s, u, i) => s + u * y.q[i]!, 0) < 0 ? -1 : 1; p = mix3(y.p, p, w); q = nq(q.map((u, i) => y.q[i]! * (1 - w) + sg * u * w)); }
          const m = add(add(p, qrot(q, sub([BIND[b]![0], 0, -BALL_F], BIND[b]!))), o).map((u) => u * L.scale) as V3;
          const l = last[k];
          if (l && m[1] < 0.012 && l[1] < 0.012) { sum += Math.hypot(m[0] - l[0], m[2] - l[2]) * 1000; n++; }
          last[k] = m;
        }
        K.on = true;
      }
    }
    res[`${gentle ? 'slow' : 'abrupt'}${lock ? 'Locked' : 'Unlocked'}`] = +(sum / Math.max(1, n)).toFixed(2);
  }
  console.log(JSON.stringify(res));
  if (args[0]) writeFileSync(args[0], JSON.stringify(res, null, 1));
}
