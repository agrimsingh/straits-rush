// Share of spectators with a hand raised or a phone out, over many fans and moments.
import { clipFor, clipRows, sampleBone } from '../../../src/world/crowds/people/anim';
import { bakeAnim } from '../../../src/world/crowds/people/clips';
import { hash32, makeLook } from '../../../src/world/crowds/people/looks';
import { add, B, BIND, qrot, type Q4 } from '../../../src/world/crowds/people/rig';
import { CLIP, CLIPS } from '../../../src/world/crowds/shared/contract';

export default function main() {
  const bank = bakeAnim(), s = new Float32Array(3);
  const pt = (b: number) => { const t = sampleBone(bank, s, b); return add(qrot(sampleBone(bank, s, b, bank.quats) as Q4, BIND[b]!), [t[0]!, t[1]!, t[2]!]); };
  const out: Record<string, unknown> = {};
  for (const clip of [CLIP.cheer, CLIP.clap, CLIP.sitCheer, CLIP.sit]) {
    let up = 0, phone = 0, n = 0;
    for (let i = 0; i < 400; i++) {
      const L = makeLook(hash32(i + 77), 7, 0), c = clipFor(bank, CLIPS[clip]!, clip, L, 1, 0);
      for (let k = 0; k < 5; k++) {
        clipRows(c, i * 0.37 + k * 1.9, L, 0.45, s, 0);
        const h = pt(B.head), l = pt(B.handL), r = pt(B.handR), top = Math.max(l[1], r[1]);
        n++;
        if (c.prop === 1) phone++;
        else if (top > h[1] - 0.05) up++;
      }
    }
    const pc = (v: number) => +((100 * v) / n).toFixed(1);
    out[CLIPS[clip]!] = { armsUpPct: pc(up), phonePct: pc(phone) };
  }
  console.log(JSON.stringify(out));
}
