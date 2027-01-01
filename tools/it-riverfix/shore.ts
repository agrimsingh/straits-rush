// Writes the stretches of river bank that riverfix fills with spectators, read from the ground layer's shore layout.
// node tools/eval/lib/node.mjs tools/it-riverfix/shore.ts
import fs from 'node:fs';
import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/river-run/track';
import { stairsOf } from '../../src/world/roads/ground/city-shore';
import { STAIR_HEAD, STAIR_LEN } from '../../src/world/roads/ground/hero-shore';
import { insetShape, isInset, layoutOf, lowY, segKind } from '../../src/world/roads/ground/layout';
import { loadCity } from '../../src/world/roads/sim/data';

const r2 = (v: number) => Math.round(v * 100) / 100;

export default async function () {
  const city: any = await loadCity(), L = layoutOf(city), t = trackOf(def)!, stairs = stairsOf(city, L);
  const out: string[] = [];
  for (const run of L.runs) {
    let cur: { k: string; i0: number; i1: number } | null = null;
    const flush = () => {
      if (!cur) return;
      const { k, i0, i1 } = cur; cur = null;
      const a = run.st[i0]!, len = run.st[i1]!.s - a.s;
      if (len < 12) return;
      const inset = isInset(k as any), sh = inset ? insetShape(a, k as any) : { floor: 0, n: 0 };
      // Keep only the points where the line bends.
      const pts: number[][] = [];
      for (let i = i0; i <= i1; i++) {
        const o = run.st[i]!;
        if (pts.length >= 2 && i < i1) {
          const [px, pz] = pts[pts.length - 2]!, [qx, qz] = pts[pts.length - 1]!, dx = o.x - px!, dz = o.z - pz!, l = Math.hypot(dx, dz);
          if (Math.abs((qx! - px!) * dz - (qz! - pz!) * dx) / l < 0.08) pts.pop();
        }
        pts.push([r2(o.x), r2(o.z)]);
      }
      const gaps = (stairs.get(run) ?? []).map((f) => {
        const u = f.s - a.s, lo = f.dir > 0 ? u - STAIR_HEAD : u - STAIR_LEN, hi = f.dir > 0 ? u + STAIR_LEN : u + STAIR_HEAD;
        return [r2(lo), r2(hi)];
      }).filter(([lo, hi]) => hi! > 0 && lo! < len);
      out.push(`  { low: ${inset ? r2(lowY(a, k as any)) : r2(a.top)}, top: ${r2(a.top)}, depth: ${inset ? a.d : 0}, floor: ${r2(sh.floor)}, steps: ${sh.n}, stairs: ${JSON.stringify(gaps)},\n    line: [${pts.flat().join(', ')}] },`);
    };
    for (let i = 0; i + 1 < run.st.length; i++) {
      const a = run.st[i]!, b = run.st[i + 1]!;
      if (a.x < -850 || a.x > -150 || a.z < -850 || a.z > -330) { flush(); continue; }
      const k = segKind(a, b), l = t.locateOn(0, a.x, 1, a.z);
      const ok = l.s > 990 && l.s < 1800 && l.outside < 75 && a.open && !a.under && !b.under && a.rail !== 'none' && a.room >= 3 && (k === 'quay' || isInset(k));
      if (!ok || (cur && (cur.k !== k || run.st[cur.i0]!.d !== a.d))) flush();
      if (!ok) continue;
      if (cur) (cur as { i1: number }).i1 = i + 1; else cur = { k, i0: i, i1: i + 1 };
    }
    flush();
  }
  fs.writeFileSync('src/world/trackside/it/riverfix/shore.ts', `// Stretches of river bank beside the course, written by tools/it-riverfix/shore.ts.\n// \`line\` follows the water's edge as x, z pairs with land on its left. \`depth\` 0 is a plain quay.\nexport interface Bank { low: number; top: number; depth: number; floor: number; steps: number; stairs: [number, number][]; line: number[] }\n\nexport const BANKS: Bank[] = [\n${out.join('\n')}\n];\n`);
  console.log(out.length, 'banks');
}
