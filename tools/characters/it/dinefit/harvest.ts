// node scripts/headless.mjs tools/characters/it/dinefit/harvest.ts OUT site,site
// Writes the street-level triangles of authored buildings so seats.py can find their dining chairs.
import fs from 'node:fs';
import path from 'node:path';
import { loadWorld } from '../../../../src/sim/world';
import { getBuildingIndex, loadBuildingIndex } from '../../../../src/world/buildings/api';
import { hashStr, Rng } from '../../../../src/world/buildings/core/geom';
import { HeroMesh } from '../../../../src/world/buildings/hero/api';
import type { HeroInstance } from '../../../../src/world/buildings/hero/api';
import { loadSites } from '../../../../src/world/buildings/hero/registry';
import { flatInstances, instSurfs, xfPoint } from '../../../../src/world/buildings/hero/tools/mesh';

export default async function run([out, list]: string[]) {
  const want = new Set(list!.split(','));
  fs.mkdirSync(out!, { recursive: true });
  const sites = await loadSites((s) => want.has(s));
  await loadWorld();
  const index = getBuildingIndex() ?? (await loadBuildingIndex());
  const acc = new Map<string, { t: number[]; f: number[]; g: number }>();
  for (const { site, h } of sites) {
    const b = h.replaces.map((id) => index.resolved(id)!).filter(Boolean);
    const g = b[0]?.groundY ?? 0;
    const m = new HeroMesh();
    try { h.build({ lod: 0, m, rng: new Rng(hashStr(h.id)), b }); } catch (e) { console.log(site, 'failed', e); continue; }
    const A = acc.get(site) ?? { t: [], f: [], g }; acc.set(site, A);
    const add = (src: HeroMesh, I: HeroInstance | null) => {
      const S = I ? instSurfs(I) : src.surfs;
      const p = (i: number) => (I ? xfPoint(I, src.pos[i * 3]!, src.pos[i * 3 + 1]!, src.pos[i * 3 + 2]!) : [src.pos[i * 3]!, src.pos[i * 3 + 1]!, src.pos[i * 3 + 2]!]);
      for (const f of src.faces) {
        const s = S[f.surf];
        const flag = f.win >= 0 || s?.mat === 'glass-clear' ? 2 : (s?.indoor ?? 0);
        for (let k = 0; k < f.count; k += 3) {
          const q = [0, 1, 2].map((j) => p(src.idx[f.start + k + j]!));
          if (Math.min(q[0]![1]!, q[1]![1]!, q[2]![1]!) > g + 4 || Math.max(q[0]![1]!, q[1]![1]!, q[2]![1]!) < g - 2.5) continue;
          for (const v of q) A.t.push(v[0]!, v[1]!, v[2]!);
          A.f.push(flag);
        }
      }
    };
    add(m, null); for (const I of flatInstances(m)) add(I.mod.mesh, I);
  }
  for (const [site, A] of acc) {
    fs.writeFileSync(path.join(out!, `${site}.bin`), new Uint8Array(Float32Array.from(A.t).buffer));
    fs.writeFileSync(path.join(out!, `${site}.flag`), new Uint8Array(Float32Array.from(A.f).buffer));
    console.log(site, A.f.length, A.g);
  }
}
