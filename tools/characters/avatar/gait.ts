// Trunk and limb motion of the avatar in steady travel. Single values are peak to peak.
// node tools/eval/lib/node.mjs tools/characters/avatar/gait.ts [out.json]
import { writeFileSync } from 'node:fs';
import { Locomotion, type LocoInput } from '../../../src/characters/avatar/locomotion';
import { carryPt } from '../../../src/characters/avatar/skeleton';

const deg = 180 / Math.PI;
type P = readonly number[];
const fwd = (a: P, b: P) => Math.atan2(a[2]! - b[2]!, a[1]! - b[1]!) * deg;
const bend = (a: P, b: P, c: P) => {
  const u = [0, 1, 2].map((i) => b[i]! - a[i]!), v = [0, 1, 2].map((i) => c[i]! - b[i]!);
  return Math.acos(Math.min(1, (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (Math.hypot(...u) * Math.hypot(...v)))) * deg;
};

export function measure(v: number) {
  const L = new Locomotion(() => 0), dt = 1 / 60;
  const i: LocoInput = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: -v }, view: 0, viewPitch: 0, grounded: true, intent: { x: 0, z: -1 } };
  const S: Record<string, number[]> = {}, R: Record<string, number[]> = {};
  const put = (k: string, x: number) => (S[k] ??= []).push(x), span = (k: string, x: number) => (R[k] ??= []).push(x);
  L.update(0, i);
  let steps = 0;
  for (let n = 0; n < 780; n++) {
    i.pos.z -= v * dt; L.update(dt, i);
    if (n === 180) steps = L.steps;
    if (n < 180 || n >= 420) continue;
    const r = L.rig, p = r.p;
    for (const [name, b] of [['pelvis', 0], ['chest', 2]] as const) {
      const a = carryPt(r, b, [-0.1, 1, 0]), c = carryPt(r, b, [0.1, 1, 0]);
      put(name + 'TwistDeg', Math.atan2(c[2] - a[2], c[0] - a[0]) * deg);
      put(name + 'TiltDeg', Math.atan2(c[1] - a[1], c[0] - a[0]) * deg);
    }
    put('shoulderTwistDeg', Math.atan2(p[8]![2] - p[5]![2], p[8]![0] - p[5]![0]) * deg);
    put('pelvisSwayCm', p[0]![0] * 100); put('headSwayCm', p[4]![0] * 100); put('pelvisBobCm', p[0]![1] * 100);
    put('handSideCm', p[10]![0] * 100); put('handSwingCm', p[10]![2] * 100);
    span('upperArmDeg', fwd(p[8]!, p[9]!)); span('elbowDeg', bend(p[8]!, p[9]!, p[10]!));
    span('thighDeg', fwd(p[15]!, p[16]!)); span('kneeDeg', bend(p[15]!, p[16]!, p[17]!));
  }
  const f = (x: number) => +x.toFixed(1);
  return {
    ...Object.fromEntries(Object.entries(S).map(([k, a]) => [k, f(Math.max(...a) - Math.min(...a))])),
    ...Object.fromEntries(Object.entries(R).map(([k, a]) => [k, [f(Math.min(...a)), f(Math.max(...a))]])),
    stepsPerMin: (L.steps - steps) * 6,
  };
}

export default function (args: string[]) {
  const res = { walk: measure(1.6), stroll: measure(1.3), run: measure(5.2) };
  console.log(JSON.stringify(res));
  if (args[0]) writeFileSync(args[0], JSON.stringify(res, null, 1));
}
