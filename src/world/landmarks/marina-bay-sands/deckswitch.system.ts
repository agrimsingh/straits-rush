// Chooses which SkyPark deck is drawn. `?st.skypark-deck=0` shows the earlier deck;
// `?st.skypark-deck=dev` exposes window.__skyparkDeck.set(on).
import type * as THREE from 'three';
import type { GameSystem, WorldContext } from '../../../core/world-types';
import { registry, type ResolvedPlant } from '../../vegetation/core/api';
import { safeDecl, type FramedDecl } from '../../vegetation/runtime/service';
import type { LandmarkInstance } from '../_kit/runtime';
import { splitCaster, switchDeck } from './deckswitch';
import { ORIGIN } from './layout';
import { earlierDeck, rebuiltDeck } from './planting';

const FLAG = 'st.skypark-deck';

function capture(d: FramedDecl): ResolvedPlant[] | undefined {
  const before = new Set(registry.plants);
  const h = safeDecl(d);
  const got = [...registry.plants].find((s) => !before.has(s));
  h.remove();
  return got;
}

export default (): GameSystem => {
  let on = true, planted = true;
  let next: ResolvedPlant[] | undefined, old: ResolvedPlant[] | undefined;
  const shown = new WeakMap<THREE.Object3D, { on: boolean; caster: boolean }>();

  const plant = () => {
    if (planted === on) return;
    if (!next) {
      const p = rebuiltDeck.plants[0]?.position;
      if (!p) return;
      next = [...registry.plants].find((s) => s.length === rebuiltDeck.plants.length && Math.abs(s[0].x - (p[0] + ORIGIN[0])) < 0.01 && Math.abs(s[0].z - (p[2] + ORIGIN[2])) < 0.01);
      if (!next) return;
    }
    old ??= capture(earlierDeck as FramedDecl);
    const [add, drop] = on ? [next, old] : [old, next];
    if (drop) registry.plants.delete(drop);
    if (add) registry.plants.add(add);
    registry.version++;
    planted = on;
  };

  const apply = (ctx: WorldContext) => {
    plant();
    const inst = ctx.services.get<{ instances: Map<string, LandmarkInstance> }>('landmarks')?.instances.get('marina-bay-sands');
    if (!inst) return;
    for (const l of inst.levels) {
      if (!l) continue;
      const root = l.root;
      let s = shown.get(root);
      if (!s) shown.set(root, (s = { on: true, caster: false }));
      if (!s.caster && l === inst.levels[0]) {
        const far = inst.levels[1]?.root;
        if (far && root.children.some((c) => c.userData.lmProxy)) { splitCaster(root, far, s.on); s.caster = true; }
      }
      if (s.on !== on) { switchDeck(root, on); s.on = on; }
    }
  };

  return {
    id: 'skypark-deck',
    order: 96,
    init(ctx) {
      const q = ctx.params.raw.get(FLAG);
      on = q !== '0';
      plant();
      if (q === 'dev') (window as any).__skyparkDeck = { set(v: boolean) { on = !!v; apply(ctx); }, get on() { return on; } };
    },
    update(_f, ctx) { apply(ctx); },
    dispose() {
      // The planting outlives the system.
      on = true; plant();
      if (typeof window !== 'undefined') delete (window as any).__skyparkDeck;
    },
  };
};
