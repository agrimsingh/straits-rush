/** Far-field proxy check: ?scene=stream-impostor&show=proxy&kind=impostor|mesh&night=1 */
import * as THREE from 'three';
import type { SandboxModule, TileInfo, WorldContext } from '../../../../core/world-types';
import { tileBounds } from '../../../../core/geo';
import { meshesFromData } from '../../meshData';
import { FarField } from '../farfield';
import builder from './stress.builder';

const make = async (ctx: WorldContext, tx: number, tz: number) => {
  const tile: TileInfo = { id: `${tx}_${tz}`, tx, tz, size: 256, bounds: tileBounds(tx, tz) };
  const out = (await builder.build({ tile, lod: 0, level: 1, exclusions: [], params: { density: 0.5 }, assetBase: '' }))!;
  const g = meshesFromData(out.meshes.filter((m) => m.material !== 'metal' && m.material !== 'marking'), ctx.materials);
  g.position.set(tile.bounds.minX, 0, tile.bounds.minZ);
  return g;
};

export default {
  id: 'stream-impostor', kind: 'other', ground: false, radius: 400,
  async build(ctx, args) {
    const ff = new FarField(ctx), root = new THREE.Group();
    const mode = args.get('show') ?? 'source', kind = args.get('kind') === 'mesh' ? 'mesh' : 'impostor';
    const src = new THREE.Group();
    for (const tx of [-1, 0]) src.add(await make(ctx, tx, 0));
    const glow = new THREE.Mesh(new THREE.BoxGeometry(40, 260, 40).translate(0, 130, 128), args.get('night') === '1' ? ctx.materials.get('emissive', { emissive: 0xff9040, emissiveIntensity: 1.5, mode: 'night' }) : new THREE.MeshStandardMaterial({ color: 0xb8a48a, emissive: 0xff9040, emissiveIntensity: 0.6 }));
    src.add(glow);
    root.add(src);
    const t0 = performance.now();
    const p = await ff.bake(src, { mode: kind, resolution: Number(args.get('res') ?? 320), views: 12, rows: 2, nightEmissive: args.get('night') === '1' });
    (window as any).__impostor = { ms: performance.now() - t0, bytes: p?.bytes };
    if (p) { p.object.visible = mode === 'proxy'; root.add(p.object); }
    src.visible = mode !== 'proxy';
    (window as any).__impostor.show = (m: string) => { src.visible = m !== 'proxy'; if (p) p.object.visible = m === 'proxy'; };
    return root;
  },
  view: { pos: { x: 520, y: 150, z: 1100 }, target: { x: 0, y: 90, z: 128 }, fov: 28 },
} satisfies SandboxModule;
