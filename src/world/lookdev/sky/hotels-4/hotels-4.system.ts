// NS Square construction site in front of the Marina Centre hotels, drawn as one merged mesh per LOD.
// `?sky.hotels-4=0` restores the kit's empty lot.
import * as THREE from 'three';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { env } from '../../../../render/lighting/shared/state';
import type { TileMesh } from '../../../buildings/render/material';
import { siteMaterial, syncDefines } from './material';
import { Pen } from './pen';
import { CX, CZ, NS_SQUARE, site } from './site';

const ID = 'sky.hotels-4';
/** Distances from the site centre at which LOD1 and LOD2 take over and the site is hidden. */
const REACH = [380, 1000, 2400];
/** Work light gain, ambient fill, share of lit bays. */
const NIGHT: [number, number, number] = [1.4, 0.1, 0.1];
/** Circuit spill, crane light, lamp gain, albedo gain. */
const LOOK: [number, number, number, number] = [0.12, 0.3, 2.4, 1.0];
/** Daylight fill, filter width, interior tone, rolloff. */
const SHADE: [number, number, number, number] = [0.04, 0.45, 1.0, 0.12];

export default (): GameSystem => {
  const root = new THREE.Group(); root.name = 'lookdev-hotels-4';
  let tiles: TileMesh[] = [], mat: THREE.MeshStandardMaterial | null = null, cur = -1, fixed = -1;
  let build: ((lod: number) => TileMesh) | null = null;
  const k = new THREE.Vector4(...NIGHT, 0.2);

  const start = (ctx: WorldContext) => {
    if (mat) return;
    const idx = ctx.services.get('buildings'), rt = ctx.services.get('buildingsRuntime');
    if (!idx || !rt) return;
    const b = idx.getBuilding(NS_SQUARE);
    if (!b || b.excluded) return;
    const d = new THREE.Vector4(...LOOK), e = new THREE.Vector4(...SHADE);
    const m = (mat = siteMaterial(rt.mats, k, d, e));
    syncDefines(rt.mats, m);
    const q = ctx.params.raw;
    fixed = q.has(ID + '.lod') ? Number(q.get(ID + '.lod')) : -1;
    const tris: number[] = [];
    build = (lod) => {
      const P = new Pen(lod, b.groundY ?? 4, CX, CZ);
      site(P);
      const t = rt.mats.createTile(P.build(), lod < 2 && !!ctx.quality.shadows);
      const mesh = t.group.children[0] as THREE.Mesh;
      mesh.material = m; mesh.castShadow = lod === 0 && !!ctx.quality.shadows;
      t.group.visible = false; root.add(t.group); tris[lod] = t.tris;
      return t;
    };
    idx.setBuildingOverride(NS_SQUARE, { hideVisual: true });
    root.userData.stats = { tris };
    ctx.cityRoot.add(root);
    void ctx.track(rt.mats.ready);
  };

  const pick = (ctx: WorldContext, x: number, y: number, z: number) => {
    const raw = Math.hypot(x - CX, Math.max(0, y - 40), z - CZ);
    const d = raw / Math.max(0.6, ctx.quality.distanceScale / 0.85);
    let lod = raw > REACH[2]! ? 3 : d < REACH[0]! ? 0 : d < REACH[1]! ? 1 : 2;
    if (cur >= 0 && cur < 3 && lod < 3 && lod !== cur && Math.abs(d - REACH[Math.min(cur, lod)]!) < 25) lod = cur;
    if (ctx.quality.level < 1 && lod === 0) lod = 1;
    if (fixed >= 0) lod = fixed;
    if (lod === cur || !build) return;
    if (tiles[cur]) tiles[cur]!.group.visible = false;
    if (lod < 3) { tiles[lod] ??= build(lod); tiles[lod]!.group.visible = true; }
    cur = lod;
  };

  const sys: GameSystem = {
    id: 'lookdev-hotels-4', order: 20, inSandbox: false,
    enabled: (ctx) => typeof document !== 'undefined' && ctx.params.raw.get(ID) !== '0',
    init(ctx) { start(ctx); },
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(fr, ctx) {
      if (!ctx.inCity) return;
      if (!mat) { start(ctx); if (!mat) return; }
      const rt = ctx.services.get('buildingsRuntime');
      if (rt) syncDefines(rt.mats, mat);
      // Night light is authored in exposed units.
      k.w = 1 / Math.max(env.baseExposure || 1, 1);
      pick(ctx, fr.focus.x, fr.focus.y, fr.focus.z);
    },
    dispose(ctx) {
      if (mat) ctx.services.get('buildings')?.setBuildingOverride(NS_SQUARE, null);
      for (const t of tiles) t?.dispose();
      mat?.dispose(); root.removeFromParent();
      tiles = []; mat = null; build = null; cur = -1;
    },
  };
  return sys;
};
