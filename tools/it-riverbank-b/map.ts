// Dumps the water, course and placed kit geometry around river-run's water course for layout work.
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { createTrackRuntime, getTrackDef } from '../../src/sim/registry';
import { trackOf } from '../../src/sim/track/adapter';
import { loadWorld, world } from '../../src/sim/world';
import { buildTrackside } from '../../src/world/trackside/build';
import { loadSite } from '../../src/world/trackside/city';

export default async function ([out]: string[]) {
  await loadWorld();
  const t = trackOf(createTrackRuntime(getTrackDef('river-run')!, []))!, d = t.data;
  const geo = world.services.get('geo') as any;
  const site = await loadSite(geo, t);
  const kit = buildTrackside(t, { inCity: true, quality: 'medium', theme: 'river', propDensity: 0.6, site, groundHeight: (x, z) => world.groundHeight(x, z) });
  const x0 = -900, z0 = -860, W = 820, H = 600, g = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + i + 0.5, z = z0 + j + 0.5;
    let v = 0;
    if (site.waterAt!(x, z) !== null) { v = site.blocked!(x, z, 0) ? 1 : 2; if (site.onCityDeck!(x, z)) v += 4; }
    else if (site.inBuilding!(x, z, 0)) v = 3;
    g[j * W + i] = v;
  }
  kit.group.updateMatrixWorld(true);
  const names: string[] = [];
  kit.group.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    names.push(m.name + ':' + (m.material as THREE.Material).name);
    if (/decal|shade|fx|road|surface/.test(m.name)) return;
    const p = m.geometry.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = Math.floor(p.getX(i) - x0), z = Math.floor(p.getZ(i) - z0);
      if (x >= 0 && z >= 0 && x < W && z < H && g[z * W + x] === 1) g[z * W + x] = 9;
    }
  });
  const paths = d.paths.map((p) => ({ id: p.id, samples: p.samples.map((q) => [q.s, q.pos.x, q.pos.z, q.halfWidth, q.kind, q.heading]) }));
  writeFileSync(out + '.bin', g);
  writeFileSync(out + '.json', JSON.stringify({ x0, z0, W, H, paths, anchors: d.paths[0]!.anchors, ramps: d.ramps, rails: d.rails.map((r) => ({ s0: r.s0, s1: r.s1 })), corners: d.corners, hazards: d.hazards, water: d.water, stats: kit.stats, names: [...new Set(names.map((n) => n.replace(/\d+/g, '#')))], spect: kit.spectators.length, layers: Object.keys(kit.layers) }));
}
