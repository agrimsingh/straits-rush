// npm run headless -- src/world/vegetation/species/hero-a/tools/build.ts [species[:variant]...]  Prefix an id with `high/` for the high tier.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { triCount } from '../../../core/build';
import { modelPath, type AtlasManifest } from '../../../core/model';
import { CITY, HIGH_DIR } from '../index';
import { packHero } from '../../../runtime/heroEncode';
import { RICH, RICH_HIGH, buildRich } from './rich';
import { ready } from './skin';
import { GROVE_KINDS, buildGrove } from './grove';
import { KINDS, buildTree, type Mod } from './tree';

const A = 'public/__cursor/assets/vegetation', B = '.cache/hero/bake';

export default async function (args: string[]) {
  await ready();
  mkdirSync(`${A}/models/${HIGH_DIR}`, { recursive: true });
  const kinds = [...KINDS.map((K) => ({ ...K, dir: '', build: (v: number, m: AtlasManifest, mods: Mod[]) => buildTree(v, m, mods, K) })),
    ...GROVE_KINDS.filter((K) => CITY.some(([id]) => id === K.id)).map((K) => ({ ...K, dir: '', build: (v: number, m: AtlasManifest, mods: Mod[]) => buildGrove(v, m, mods, K) })),
    ...RICH.map((K) => ({ ...K, dir: '', build: (v: number, m: AtlasManifest, mods: Mod[]) => buildRich(v, m, mods, K) })),
    ...RICH_HIGH.map((K) => ({ ...K, dir: HIGH_DIR, build: (v: number, m: AtlasManifest, mods: Mod[]) => buildRich(v, m, mods, K) }))];
  const name = (K: { id: string; dir: string }) => (K.dir ? `high/${K.id}` : K.id);
  const jobs = (args.length ? args : kinds.map(name)).flatMap((a) => {
    const [id, v] = a.split(':'), K = kinds.find((k) => name(k) === id);
    if (!K) throw new Error(`unknown species ${id}`);
    return (v === undefined ? K.habits.map((_, i) => i) : [Number(v)]).map((i) => ({ K, v: i }));
  });
  for (const { K, v } of jobs) {
    const man = JSON.parse(readFileSync(`${A}/atlas/${K.atlas}.json`, 'utf8')) as AtlasManifest, mods = JSON.parse(readFileSync(`${B}/${K.bake}/modules.json`, 'utf8'));
    const t = Date.now(), { model, stats } = K.build(v, man, mods), bin = await packHero(model);
    writeFileSync(`${A}/${modelPath(K.id, v, K.dir || undefined)}`, bin);
    const s = { species: K.id, variant: v, height: +model.height.toFixed(2), crown: +model.crown.toFixed(2), clearHeight: model.clearHeight,
      centreX: +((model.min[0] + model.max[0]) / 2).toFixed(2), centreZ: +((model.min[2] + model.max[2]) / 2).toFixed(2),
      tris: model.lods.map(triCount), woodTris: model.lods.map((l) => l.parts[0].geometry.index.length / 3), bytes: bin.length, bakeMs: Date.now() - t, ...stats };
    writeFileSync(`${B}/stats-${K.dir ? 'high-' : ''}${K.id}-${v}.json`, JSON.stringify(s));
    console.log(JSON.stringify(s));
  }
}
