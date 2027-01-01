import type * as THREE from 'three';
import { DEFAULT_WATER_Y } from '../../../core/geo';
import type { Rect2 } from '../../../core/geo';
import type { GameSystem, WorldContext } from '../../../core/world-types';
import { farsideOn } from '../sky/farside-a/flag';
import { budgetFor } from './layout';
import type { FarRow, Roof, Site } from './layout';
import { loadMap } from './map';
import type { Rect } from './map';
import { SkylineScene } from './scene';

// Structural views of other teams' services; any of them may be missing.
type Ring = [number, number][];
interface Src { id: string; h: number }
interface Buildings {
  bounds: Rect; file: { far?: FarRow[] }; entries: Map<string, { src: Src; excluded: boolean }>;
  getBuilding(id: string): { parts: { footprint: Ring; maxY: number }[]; excluded: boolean } | undefined;
}
interface BuildingsRuntime { root: THREE.Group }
interface Geo { coverage: Rect2; waterY: number; manifest?: { groundY?: number }; heightAt(x: number, z: number): number }
interface Traffic { near?(x: number, z: number, r: number, kind?: string): { pos: { x: number; z: number } }[] }

const rect = (r: Rect2): Rect => [r.minX, r.minZ, r.maxX, r.maxZ];
/** Distance the streamed ground reaches at distance scale 1. */
const GROUND_RANGE = 2600;

function tallRoofs(b: Buildings): Roof[] {
  const out: Roof[] = [];
  for (const { src, excluded } of b.entries.values()) {
    if (excluded || src.h < 180) continue;
    const info = b.getBuilding(src.id);
    if (!info?.parts.length) continue;
    const p = info.parts.reduce((a, c) => (c.maxY > a.maxY ? c : a));
    let x = 0, z = 0; for (const q of p.footprint) { x += q[0]; z += q[1]; }
    x /= p.footprint.length; z /= p.footprint.length;
    out.push({ x, y: p.maxY, z, r: Math.max(...p.footprint.map((q) => Math.hypot(q[0] - x, q[1] - z))) });
  }
  return out;
}

export default (): GameSystem => {
  let scene: SkylineScene | null = null, started = false, dead = false, poll = 0;
  let hidden: THREE.Object3D[] = [];
  let hasGround = true;

  async function build(ctx: WorldContext) {
    const geo = ctx.world.services.get('geo') as Geo | undefined;
    const b = (ctx.services.get('buildings') ?? ctx.world.services.get('buildings')) as Buildings | undefined;
    if ((!geo?.coverage && !b?.bounds) || !ctx.services.get('render')) return;
    if (typeof DecompressionStream === 'undefined') return;
    const map = await loadMap();
    if (dead) return;
    const core = geo?.coverage ? rect(geo.coverage) : b!.bounds;
    const groundY = geo?.manifest?.groundY ?? 4;
    const site: Site = {
      map, core, waterY: geo?.waterY ?? DEFAULT_WATER_Y, groundY,
      ground: (x, z) => (geo?.heightAt ? geo.heightAt(x, z) : ctx.world.groundHeight(x, z)),
      focus: [450, -300],
    };
    hasGround = ctx.world.services.has('roads');
    const rt = ctx.services.get('buildingsRuntime') as BuildingsRuntime | undefined;
    const horizon = rt?.root?.children.filter((o) => o.name === 'buildings:horizon') ?? [];
    // Take over the coarse far blocks only when the originals can be swapped out; dispose restores them.
    const rows = horizon.length ? b?.file?.far ?? [] : [];
    scene = new SkylineScene({ site, budget: budgetFor(ctx.quality.level), rows, roofs: b?.entries ? tallRoofs(b) : [], refine: farsideOn(ctx.params?.raw) });
    hidden = horizon; for (const o of hidden) o.visible = false;
    ctx.cityRoot.add(scene.root);
  }

  const start = (ctx: WorldContext) => {
    if (started) return;
    started = true;
    void ctx.track(build(ctx).catch((e) => console.warn('[lookdev-skyline] disabled:', String(e))));
  };

  return {
    id: 'lookdev-skyline', order: 20, inSandbox: false,
    onCity(active, ctx) { if (active) start(ctx); },
    lateUpdate(f, ctx) {
      if (!ctx.inCity) return;
      if (!scene) { start(ctx); return; }
      if (poll >= 0 && poll-- === 0) {
        poll = 30;
        const t = ctx.services.get('traffic') as Traffic | undefined;
        const other = t?.near?.(3000, 3000, 8000, 'ship');
        if (other?.length) { scene.shareAnchorage(other.map((o) => o.pos)); poll = -1; }
      }
      const hide = hasGround ? GROUND_RANGE * ctx.quality.distanceScale - 100 : 0;
      scene.update(ctx.camera.far, f.focus.x, f.focus.z, hide, ctx.env.night);
    },
    dispose() {
      dead = true;
      for (const o of hidden) o.visible = true;
      hidden = []; scene?.dispose(); scene = null;
    },
  };
};
