// NTUC Centre as a baked tower: a detailed model baked to albedo, normal, occlusion and emissive maps on a light mesh.
// `?sky.ntuc-b=0` keeps the kit building.
import { Vector3 } from 'three';
import type { IUniform, Vector4 } from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { loadTower } from './tower';
import type { Look, Tower } from './tower';

const ID = 'w172915350';
const PACK = 'lookdev/sky/ntuc-sign/ntuc.bin';
// earlier bakes, used where the newest is not published
const OLD_PACKS = ['lookdev/sky/nf-ntuc-b/ntuc.bin', 'lookdev/sky/ntuc-b/ntuc.bin'];

interface Index { getBuilding(id: string): { groundY: number; excluded: boolean } | undefined; setBuildingOverride(id: string, o: { hideVisual: boolean } | null): void }
interface Runtime { mats: { env: IUniform<Vector4>; sun: IUniform<Vector3> }; settle(ms: number): Promise<void> }
type Variant = Partial<Look> & { off?: boolean; lod?: number };

export default (): GameSystem => {
  let tower: Tower | null = null, hidden: Index | null = null, dead = false, started = false, off = false;
  const eye = new Vector3();

  async function start(ctx: WorldContext) {
    const rt = ctx.services.get('buildingsRuntime') as Runtime | undefined, index = ctx.services.get('buildings') as Index | undefined;
    const info = index?.getBuilding(ID);
    if (!rt || !index || !info || info.excluded) return;
    // hide before the first tiles are built, so the kit tower is never generated
    index.setBuildingOverride(ID, { hideVisual: true }); hidden = index;
    let buf = await assetIO.tryRead(PACK);
    for (const old of OLD_PACKS) buf ??= await assetIO.tryRead(old);
    if (dead) return;
    if (!buf) throw new Error('pack missing');
    const t = await loadTower(buf, {
      renderer: ctx.renderer, level: ctx.quality.level, shadows: ctx.quality.shadows, env: rt.mats.env, sun: rt.mats.sun,
      extend: (m) => { ctx.materials.extend?.(m, { wettable: 1, kind: 'buildings' }); },
    });
    if (dead) { t.dispose(); return; }
    t.root.position.y = info.groundY; t.root.updateMatrix(); t.root.updateMatrixWorld(true);
    tower = t; ctx.cityRoot.add(t.root);
    step(ctx);
    if (ctx.params.manual) (window as any).__sky = {
      set: async (v: Variant) => {
        const { off: o = false, lod = -1, ...look } = v;
        t.setLook(look); t.force = lod; t.root.visible = !o; step(ctx);
        if (o !== off) { off = o; index.setBuildingOverride(ID, o ? null : { hideVisual: true }); await rt.settle(15000); }
      },
      stats: () => ({ lod: t.lod, tris: t.tris, mb: +(t.bytes / 1048576).toFixed(1), env: rt.mats.env.value.toArray(), sun: rt.mats.sun.value.toArray() }),
    };
  }

  function step(ctx: WorldContext) {
    if (!tower) return;
    (ctx.views[0]?.camera ?? ctx.camera).getWorldPosition(eye);
    tower.update(eye, ctx.quality.distanceScale, ctx.env.timeOfDay, ctx.env.night);
  }

  const restore = () => { hidden?.setBuildingOverride(ID, null); hidden = null; };
  const begin = (ctx: WorldContext) => {
    if (started || !ctx.services.get('buildingsRuntime')) return;
    started = true;
    void ctx.track(start(ctx).catch((e) => { restore(); console.warn('[ntuc-b] disabled:', String(e)); }));
  };

  return {
    id: 'sky-ntuc-b', order: 20, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('sky.ntuc-b') !== '0',
    init: begin,
    onCity(active, ctx) { if (active) begin(ctx); },
    lateUpdate(_f, ctx) { if (ctx.inCity) { begin(ctx); step(ctx); } },
    dispose() { dead = true; restore(); tower?.dispose(); tower = null; },
  };
};
