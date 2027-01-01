import { writeFileSync } from 'node:fs';
import { trackOf } from '../../src/sim/track';
import def from '../../src/tracks/river-run/track';
import { loadCity } from '../../src/world/roads/sim/data';
import { layoutOf } from '../../src/world/roads/ground/layout';
import { stairsOf } from '../../src/world/roads/ground/city-shore';

export default async function main() {
  const city = await loadCity(), L = layoutOf(city), t = trackOf(def)!;
  const inb = (x: number, z: number) => x > -950 && x < -60 && z > -900 && z < -250;
  const stairs = stairsOf(city, L);
  const runs: any[] = [];
  for (const r of L.runs) {
    const st = r.st.map((o, i) => ({ ...o, i })).filter((o) => inb(o.x, o.z)).map((o) => {
      const l = t.locateOn(0, o.x, 1, o.z), a = t.locate(o.x, 1, o.z);
      return { ...o, ts: l.s, off: l.offset, out: a.outside };
    });
    if (st.length) runs.push({ own: r.own, st, stairs: (stairs.get(r) ?? []).map((f) => ({ ...f, x: r.st[f.i].x, z: r.st[f.i].z })) });
  }
  const any = (ring: ArrayLike<number>) => { for (let i = 0; i < ring.length; i += 2) if (inb(ring[i], ring[i + 1])) return true; return false; };
  const D = city.data;
  writeFileSync('/tmp/dump.json', JSON.stringify({
    runs, anchors: t.data.paths[0].anchors, corners: t.data.corners, ramps: t.data.ramps,
    paths: t.data.paths.map((p) => ({ id: p.id, s: p.samples.filter((_, i) => i % 2 === 0).map((m) => [m.s, m.pos.x, m.pos.z, m.halfWidth, m.pos.y, m.kind]) })),
    piers: L.piers.filter((p) => any(p.ring)),
    bld: D.buildings.filter((b) => any(b.ring)).map((b) => ({ id: b.geo, n: b.name, h: b.height, r: Array.from(b.ring) })),
    feats: D.features.filter((f) => inb(f.x, f.z)),
    cover: D.cover.filter((c) => any(c.ring)).map((c) => ({ k: c.kind, n: c.name, r: Array.from(c.ring) })),
    edges: D.edges.filter((e: any) => e.pts && inb(e.pts[0], e.pts[2])).map((e: any) => ({ n: e.name, w: e.width, p: Array.from(e.pts), c: e.cls ?? e.kind })),
    walks: D.walks.filter((e: any) => e.pts && inb(e.pts[0], e.pts[2])).map((e: any) => ({ n: e.name, w: e.width, p: Array.from(e.pts) })),
    spec: t.data.spectators,
  }));
  console.log(Object.keys(D.edges[0]), Object.keys(D.walks[0]));
}
