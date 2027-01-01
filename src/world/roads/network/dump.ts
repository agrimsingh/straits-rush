// Export for plot.py.
import fs from 'node:fs';
import { project } from '../kit/geom';
import type { Roads } from '../sim/api';
import { RANK } from '../sim/movements';

export function dump(file: string, R: Roads, hubs: { id: string; x: number; z: number; lane: number }[], sep: { x: number; z: number; lo: number; hi: number }[]) {
  const { data: d, laneGraph: G, city } = R;
  const pathOf = (lanes: number[]) => { const p: number[] = []; for (const id of lanes) { const l = G.lane(id); for (let s = 0; s <= l.length; s += 5) { const q = G.sample(id, s); p.push(q.x, q.y, q.z); } } return p; };
  const follow = (start: number) => {
    const walk = (id: number, fwd: boolean) => {
      const out: number[] = []; let cur = id, len = 0; const seen = new Set([id]);
      while (len < 700) {
        const l = G.lane(cur), c = (fwd ? l.next : l.prev).filter((i) => !seen.has(i) && G.lane(i).turn !== 'uturn');
        if (!c.length) break;
        const sc = (i: number) => { let q = G.lane(i); const t = q.turn === 'through' ? 0 : 5; if (q.kind === 'connector') q = G.lane(fwd ? q.next[0] : q.prev[0]); return t + (d.edges[q.edge].name === d.edges[l.edge].name ? 0 : 2) + (d.edges[q.edge].link ? 1 : 0); };
        cur = c.sort((a, b) => sc(a) - sc(b))[0]; seen.add(cur); len += G.lane(cur).length; out.push(cur);
      }
      return out;
    };
    return [...walk(start, false).reverse(), start, ...walk(start, true)];
  };
  const profiles = [];
  for (const test of ['Benjamin Sheares Bridge', 'Esplanade Bridge', 'Coleman Bridge', 'Elgin Bridge', 'Ophir Flyover', 'Central Expressway']) {
    const st = d.structures.find((s) => s.name === test && (test !== 'Central Expressway' || s.kind === 'tunnel'));
    const e = st?.edges.map((i) => d.edges[i]).sort((a, b) => b.length - a.length).find((q) => G.lanesOnEdge(q.id, 1).length);
    if (!e) continue;
    const pts: number[][] = [], grade: string[] = [], cross: number[] = [], crossY: number[] = [];
    let s0 = 0;
    for (const id of follow(G.lanesOnEdge(e.id, 1)[0].id)) {
      const l = G.lane(id), n = Math.max(1, Math.ceil(l.length / 6)), p = Array.from(l.pts), cum = [0];
      for (let i = 3; i < p.length; i += 3) cum.push(cum[cum.length - 1] + Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]));
      for (const c of sep) {
        if (Math.hypot(c.x - p[0], c.z - p[2]) > l.length + 30) continue;
        const pr = project(p, cum, c.x, c.z);
        if (pr.dist < 15 && pr.s > 0 && pr.s < cum[cum.length - 1]) { cross.push(s0 + pr.s); crossY.push(Math.abs(pr.y - c.lo - 0) < 3 ? c.hi : c.lo); }
      }
      for (let i = 0; i < n; i++) { const q = G.sample(id, (l.length * i) / n); pts.push([s0 + q.s, q.y, R.terrainHeight(q.x, q.z), R.isWater(q.x, q.z) ? 1 : 0]); grade.push(l.grade); }
      s0 += l.length;
    }
    profiles.push({ name: test, pts, grade, cross, crossY });
  }
  const pick = (a: string, b: string) => d.junctions.find((j) => [a, b].every((n) => j.arms.some((q) => d.edges[q.edge].name === n)));
  const chosen = [pick('Raffles Boulevard', 'Temasek Boulevard'), pick('Nicoll Highway', 'Esplanade Drive') ?? pick('Nicoll Highway', 'Republic Boulevard'), pick('Victoria Street', 'Bras Basah Road'), pick('Maxwell Road', 'South Bridge Road') ?? pick('Cross Street', 'South Bridge Road'),
    d.junctions.find((j) => j.kind === 'merge' && j.arms.length === 3 && j.arms.some((q) => d.edges[q.edge].kind === 'motorway' && d.edges[q.edge].link) && j.arms.every((q) => d.edges[q.edge].grade === 'elevated')), d.junctions.find((j) => j.arms.some((q) => d.edges[q.edge].slip) && j.arms.length >= 3 && j.arms.some((q) => RANK[d.edges[q.edge].kind] >= 3))].filter((j) => !!j);
  const junctions = chosen.map((j) => {
    const r = j.kind === 'merge' ? 60 : 50, rect = { minX: j.x - r, minZ: j.z - r, maxX: j.x + r, maxZ: j.z + r };
    const ls = G.lanesIn(rect.minX, rect.minZ, rect.maxX, rect.maxZ).map((i) => G.lane(i));
    const names = [...new Set(j.arms.map((q) => d.edges[q.edge].name).filter(Boolean))];
    return { x: j.x, z: j.z, r, name: `${names.slice(0, 2).join(' / ') || 'link'} (${j.kind}, ${j.nodes.length} nodes)`, edges: city.edgesIn(rect).filter((e) => !city.innerEdges.has(e.id)).map((e) => ({ pts: e.pts, w: e.width })),
      hulls: R.field.hullList.filter((h) => Math.hypot(d.junctions[h.id].x - j.x, d.junctions[h.id].z - j.z) < r * 1.5).map((h) => Array.from(h.ring)),
      lanes: ls.filter((l) => l.kind === 'lane').map((l) => Array.from(l.pts)), conn: ls.filter((l) => l.kind === 'connector').map((l) => ({ pts: Array.from(l.pts), turn: l.turn })),
      stops: ls.flatMap((l) => l.stops.map((s) => { const p = G.sample(l.id, s.s); return [p.x, p.z]; })), cross: G.crossings.filter((c) => Math.hypot(c.a.x - j.x, c.a.z - j.z) < r * 1.4).map((c) => [c.a.x, c.a.z, c.b.x, c.b.z]) };
  });
  const routes = hubs.map((a, i) => { const b = hubs[(i + 5) % hubs.length], r = G.route(a.lane, b.lane); return { pts: r ? pathOf(r.lanes) : [] }; }).filter((r) => r.pts.length);
  fs.writeFileSync(file, JSON.stringify({ coverage: d.coverage, edges: d.edges.map((e) => ({ pts: e.pts })), land: d.land.map((p) => p.ring), water: d.water.filter((w) => w.cutsLand).map((w) => w.ring), shores: d.shores, profiles, junctions, routes, hubs,
    signals: d.signals.map((s) => [s.x, s.z]), features: { erp: R.features('erp').map((f) => [f.x, f.z]), busStop: R.features('busStop').map((f) => [f.x, f.z]) } }));
}
