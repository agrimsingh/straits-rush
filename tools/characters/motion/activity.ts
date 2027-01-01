// Trunk and arm movement in the dining, work, sitting and cheering clips.
// node tools/eval/lib/node.mjs tools/characters/motion/activity.ts [out.json]
import { writeFileSync } from 'node:fs';
import { sampleBone } from '../../../src/world/crowds/people/anim';
import { bakeAnim } from '../../../src/world/crowds/people/clips';
import { add, B, BIND, qrot, sub, type Q4, type V3 } from '../../../src/world/crowds/people/rig';

const deg = (r: number) => (r * 180) / Math.PI;
const r1 = (x: number) => Math.round(x * 10) / 10;
const range = (a: number[]) => Math.max(...a) - Math.min(...a);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const GROUPS: Record<string, RegExp> = { dining: /^eat\d?$/, work: /^work[23]?$/, sitting: /^sit(\d|phone\d?|Bag)?$/, seatedCheering: /^sitCheer2?$/ };

export default function main(args: string[]) {
  const bank = bakeAnim(), s = new Float32Array(3);
  const q = (b: number) => { const v = sampleBone(bank, s, b, bank.quats), l = Math.hypot(...v); return v.map((x) => x / l) as Q4; };
  const pt = (b: number): V3 => { const t = sampleBone(bank, s, b); return add(qrot(q(b), BIND[b]!), [t[0]!, t[1]!, t[2]!]); };
  const clips: Record<string, Record<string, number>> = {};
  for (const c of Object.values(bank.clips)) {
    if (!Object.values(GROUPS).some((g) => g.test(c.name))) continue;
    const lean: number[] = [], curl: number[] = [], yaw: number[] = [], roll: number[] = [], hip: number[] = [], hands: V3[][] = [];
    let up = 0;
    for (let f = 0; f < c.frames; f++) {
      s.set([f, c.start + (c.seat ? ((0.45 - 0.3) / 0.48) * (c.levels - 1) : 0), c.levels]);
      const p = pt(B.pelvis), d = sub(pt(B.neck), p), ch = q(B.chest), fw = qrot(ch, [0, 0, -1]), x = qrot(ch, [1, 0, 0]);
      const pitch = (b: number) => { const u = qrot(q(b), [0, 1, 0]); return deg(Math.atan2(-u[2], u[1])); };
      lean.push(deg(Math.atan2(-d[2], d[1]))); curl.push(pitch(B.chest) - pitch(B.pelvis));
      yaw.push(deg(Math.atan2(-fw[0], -fw[2]))); roll.push(deg(Math.asin(x[1]))); hip.push(p[1]);
      const h = [pt(B.handL), pt(B.handR)]; hands.push(h);
      if (Math.max(h[0]![1], h[1]![1]) > pt(B.head)[1]) up++;
    }
    let peak = 0;
    hands.forEach((h, i) => { const n = hands[(i + 1) % hands.length]!; for (let k = 0; k < 2; k++) peak = Math.max(peak, (Math.hypot(...sub(h[k]!, n[k]!)) * c.frames) / c.dur); });
    clips[c.name] = { leanMean: r1(mean(lean)), leanRange: r1(range(lean)), backCurl: r1(mean(curl)), twistRange: r1(range(yaw)), rollRange: r1(range(roll)), hipTravelCm: r1(range(hip) * 100), armsUpS: r1((up / c.frames) * c.dur), handPeak: r1(peak) };
  }
  const groups = Object.fromEntries(Object.entries(GROUPS).map(([g, re]) => {
    const L = Object.entries(clips).filter(([n]) => re.test(n)).map(([, v]) => v);
    return [g, Object.fromEntries(Object.keys(L[0]!).map((k) => [k, r1(mean(L.map((v) => v[k]!)))]))];
  }));
  const out = JSON.stringify({ groups, clips }, null, 1);
  if (args[0]) writeFileSync(args[0], out);
  console.log(JSON.stringify(groups));
}
