// Baked Marina Centre cluster: Parkroyal Collection Marina Bay, One Raffles Link and Marina Square
// as one mesh per LOD over a shared atlas, drawn with the existing baked-hero material.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { env } from '../../../../render/lighting/shared/state';
import type { BuildingIndex } from '../../../buildings/api';
import { loadBaked } from '../../../buildings/hero/baked/runtime';
import { HERO_DIR } from '../../../buildings/hero/format';
import type { HeroEntry } from '../../../buildings/hero/format';
import { perTower } from '../../../buildings/night/pertower/look';

const ID = 'marinactr-b';
const PACK = `lookdev/sky/${ID}/cluster-nf-r2.pack.bin`;
const MOUNT = `local/${ID}/`;
/** Outer edge of LOD0 and LOD1 in metres from the cluster bounds, and where it stops drawing. */
const REACH = [320, 1100, 3200];

type Lod = Awaited<ReturnType<typeof loadBaked>>;

export function pickLod(d: number, prev: number, level: number, scale = 1): number {
  const lim = (i: number) => REACH[i] * scale * (prev >= 0 && prev <= i ? 1.08 : 1);
  if (d > lim(2)) return -1;
  if (level >= 1 && d < lim(0)) return 0;
  return d < lim(1) ? 1 : 2;
}

/** Lamps come up through dusk: 60% at 19:18, full from 19:45. */
export function duskGain(h: number): number {
  if (h < 12) return 1;
  const t = Math.min(1, Math.max(0, (h - 19) / .75));
  return .4 + .6 * t * t * (3 - 2 * t);
}

export default (): GameSystem => {
  let root: THREE.Group | null = null, lods: Lod[] = [], entry: HeroEntry | null = null, index: BuildingIndex | null = null;
  let shadow: THREE.Mesh | null = null, gain: THREE.Vector4 | null = null, started = false, dead = false, cur = -2, force = -1, night = 1, max = 1, mounted = false;

  const show = (l: number, ctx: WorldContext) => {
    if (l === cur) return;
    cur = l;
    lods.forEach((m, i) => { m.group.visible = i === l; });
    if (shadow) shadow.visible = l === 0 && ctx.quality.shadows;
  };

  async function load(ctx: WorldContext) {
    const b = ctx.services.get('buildings') as BuildingIndex | undefined;
    const rt = ctx.services.get('buildingsRuntime') as { mats?: { env?: THREE.IUniform<THREE.Vector4> } } | undefined;
    const time = rt?.mats?.env;
    if (!b || !time || typeof DecompressionStream === 'undefined' || !ctx.renderer) return;
    if (!b.getBuilding('w742205653')) return;
    await assetIO.mount(PACK, HERO_DIR + MOUNT, { mode: 'whole' }); mounted = true;
    const e = await assetIO.json<HeroEntry>(HERO_DIR + MOUNT + 'entry.json');
    max = e.baked!.lightMax;
    const host = {
      renderer: ctx.renderer, level: ctx.quality.level, shadows: false, env: time,
      extend: (m: THREE.MeshStandardMaterial) => {
        ctx.materials.extend?.(m, { wettable: 1, kind: 'buildings' }); perTower(m);
        // Reach the shared gain uniform without adding a program variant.
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (s, r) => { prev.call(m, s, r); gain = (s.uniforms.bkGain?.value as THREE.Vector4) ?? gain; tune(); };
      },
    };
    const got = await Promise.all(e.lods.map(async (l) => loadBaked(e, 0, await assetIO.read(HERO_DIR + l.file), host)));
    if (dead) { got.forEach((m) => m.dispose()); return; }
    entry = e; lods = got; index = b;
    root = new THREE.Group(); root.name = `lookdev-sky:${ID}`; root.userData.surface = true; root.matrixAutoUpdate = false;
    got.forEach((m, i) => { m.group.name = `${ID}:lod${i}`; m.group.visible = false; root!.add(m.group); });
    const sh = got[0].shadow;
    if (sh) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sh.pos, 3)); g.setIndex(new THREE.BufferAttribute(sh.idx, 1));
      g.computeBoundingSphere(); const n = sh.idx.length; g.setDrawRange(0, 0);
      const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); mat.shadowSide = THREE.FrontSide;
      shadow = new THREE.Mesh(g, mat); shadow.name = 'hero-shadow'; shadow.castShadow = true; shadow.userData.bake = { exclude: true }; shadow.matrixAutoUpdate = false; shadow.visible = false;
      shadow.onBeforeShadow = () => g.setDrawRange(0, n); shadow.onAfterShadow = () => g.setDrawRange(0, 0);
      root.add(shadow);
    }
    ctx.cityRoot.add(root);
    for (const id of e.replaces) b.setBuildingOverride(id, { hideVisual: true });
    step(ctx, ctx.camera.position);
  }

  // Night light is authored in exposed units, like the per-tower skyline look.
  const tune = () => { if (gain) gain.x = (max * night * duskGain(env.hours)) / Math.max(env.baseExposure || 1, 1); };

  const step = (ctx: WorldContext, p: { x: number; y: number; z: number }) => {
    if (!entry) return;
    const { min, max: hi } = entry;
    const d = Math.hypot(Math.max(min[0] - p.x, 0, p.x - hi[0]), Math.max(min[1] - p.y, 0, p.y - hi[1]), Math.max(min[2] - p.z, 0, p.z - hi[2]));
    show(force >= 0 ? force : pickLod(d, cur, ctx.quality.level, Math.max(1, ctx.quality.distanceScale)), ctx);
    tune();
  };

  const start = (ctx: WorldContext) => {
    if (started) return;
    started = true;
    const q = ctx.params.raw;
    if (q.get(`sky.${ID}`) === '0') return;
    night = Number(q.get(`sky.${ID}.night`) ?? 1) || 1;
    if (q.has(`sky.${ID}.lod`)) force = Number(q.get(`sky.${ID}.lod`));
    void ctx.track(load(ctx).catch((err) => console.warn(`[${ID}] disabled:`, String(err))));
  };

  return {
    id: `lookdev-sky-${ID}`, order: 25, inSandbox: false,
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(f, ctx) {
      if (!ctx.inCity) return;
      if (!started) start(ctx);
      else if (entry) step(ctx, f.focus ?? ctx.camera.position);
    },
    dispose() {
      dead = true;
      if (entry && index) for (const id of entry.replaces) index.setBuildingOverride(id, null);
      lods.forEach((m) => m.dispose()); lods = [];
      if (shadow) { shadow.geometry.dispose(); (shadow.material as THREE.Material).dispose(); shadow = null; }
      root?.removeFromParent(); root = null; entry = null; gain = null;
      if (mounted) assetIO.unmount(PACK);
    },
  };
};
