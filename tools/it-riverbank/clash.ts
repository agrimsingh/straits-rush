// Lists the authored riverside planting along both banks.
import plan from '../../src/world/vegetation/riverside/plans/river-run.json';
import shore from '../../src/world/trackside/it/riverbank/shore.json';
import { banks } from '../../src/world/trackside/it/riverbank/layout';
export default async function () {
  const B = banks(), a = plan.plants;
  const at = (x: number, z: number) => {
    const s0 = B[0].find(x, z), s1 = B[1].find(x, z), p = B[0].at(s0), q = B[1].at(s1);
    const n = Math.hypot(p.x - x, p.z - z) < Math.hypot(q.x - x, q.z - z) ? 0 : 1, o = n ? q : p;
    return { n, s: n ? s1 : s0, d: (x - o.x) * o.nx + (z - o.z) * o.nz, r: Math.hypot(x - o.x, z - o.z) };
  };
  const rows: any[] = [];
  for (let i = 0; i < a.length; i += 8) rows.push({ ...at(a[i + 2], a[i + 4]), k: plan.species[a[i]], y: a[i + 3], sc: a[i + 6] });
  for (let i = 0; i < plan.drop.length; i += 2) rows.push({ ...at(plan.drop[i], plan.drop[i + 1]), k: 'DROP', y: 0, sc: 0 });
  for (const [x, z] of shore.trees) rows.push({ ...at(x, z), k: 'old', y: 0, sc: 0 });
  rows.sort((p, q) => p.n - q.n || p.s - q.s);
  const g = new Map<string, string[]>();
  for (const r of rows) if (r.r < 25) { const k = `${'SN'[r.n]}${String(Math.floor(r.s / 10) * 10).padStart(3, '0')}`; (g.get(k) ?? g.set(k, []).get(k)!).push(`${r.k.slice(0, 9)}@${r.d.toFixed(0)}${r.y > 4.1 ? '^' + r.y.toFixed(1) : r.y && r.y < 3.8 ? 'v' + r.y.toFixed(1) : ''}`); }
  for (const [k, v] of g) console.log(k, v.join(' '));
}
