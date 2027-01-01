// Swaps river-run's moored bumboats for the modelled fleet and low floating landings.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import { Frame, Geo } from '../../geo';
import type { Trackside } from '../../types';
import { waterOn } from '../../water/flag';
import { contact } from '../../water/parts';
import { comboSwitches } from '../rivercombo/flag';
import { SYSTEM as STUNTS_C } from '../stunts-c/flag';
import { Batch, loadFleet, type Reach } from './fleet';
import { layout, type Item } from './layout';
import { DEFAULT, SYSTEM, VARIANTS, type Variant } from './plan';
import { fleetShader } from './shader';
import { worldOf } from './world';

export interface Live { stats: Record<string, unknown>; items?: Item[]; show(v: string): Record<string, unknown>; update(): void; dispose(): void }

const REACH: Record<'medium' | 'high', Reach> = {
  medium: { near: 55, mid: 150, far: 400, maxNear: 6, maxMid: 18 },
  high: { near: 110, mid: 220, far: 700, maxNear: 16, maxMid: 50 },
};

interface Set_ { items: Item[]; batch: Batch; decal: THREE.Mesh | null; stats: Record<string, unknown> }

export async function build(ctx: WorldContext, race: RaceSession, t: Track, mode: Variant | 'dev'): Promise<Live | null> {
  const kit = ctx.services.get('trackside') as Trackside | undefined;
  if (!kit?.site?.waterAt) return null;
  const [loaded] = await Promise.all([loadFleet(), kit.ready]);
  if (!loaded) return null;
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const src = find('trackside-feature') ?? find('trackside-solid'), dsrc = waterOn() ? find('trackside-decal') : null;
  if (!src) return null;
  const hi = budgetTier(ctx.quality) !== 'medium', reach = REACH[hi ? 'high' : 'medium'];
  // Stunt set pieces start earlier and moor platforms beside the same course.
  const setPieces = race.root.getObjectByName(`${STUNTS_C}-body`) as THREE.Mesh | undefined;
  const W = worldOf(t, kit, (x, z) => ctx.world.groundHeight(x, z), setPieces ? [setPieces] : []);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  race.root.add(root);

  const patched = new WeakSet<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return m;
    patched.add(m);
    // After the stunt patterns, so these codes are tested first.
    extendMaterial(m, { id: SYSTEM, order: 2020, apply: (s) => { s.fragmentShader = fleetShader(s.fragmentShader); } });
    if (mode === 'dev') { const key = m.customProgramCacheKey, tag = `|${performance.now()}`; m.customProgramCacheKey = () => key.call(m) + tag; }
    m.needsUpdate = true;
    return m;
  };

  const sets = new Map<string, Set_>();
  const make = (v: Variant): Set_ => {
    const t0 = performance.now();
    const L = layout(t, loaded.fleet, W);
    const batch = new Batch(loaded.fleet, L.items, L.lines, W.water, patch(src.material as THREE.Material), reach, ctx.camera);
    const m = batch.mesh;
    m.name = `${SYSTEM}-fleet`; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
    m.castShadow = !!ctx.quality.shadows; m.userData.shadowCascades = hi ? 3 : 2;
    m.userData.bake = { exclude: true }; m.userData.noMerge = true;
    root.add(m);
    let decal: THREE.Mesh | null = null;
    if (dsrc) {
      const g = new Geo();
      for (const it of L.items) {
        if (it.hl < 1) continue;
        const flat = it.m === 'jetty';
        // Moored craft lie in calm water: the foam collar tucks under the hull and leaves mostly shade.
        contact(g, Frame.at([it.x, W.water, it.z], it.h), it.hw * (flat ? 0.9 : 0.62), it.hl * (flat ? 0.95 : 0.7), 1.6, 0.4, flat ? 0.15 : 0.9);
      }
      decal = new THREE.Mesh(g.build(), dsrc.material);
      decal.name = `${SYSTEM}-decal`; decal.matrixAutoUpdate = false; decal.renderOrder = dsrc.renderOrder; decal.receiveShadow = dsrc.receiveShadow;
      decal.userData.noReflection = true; decal.userData.bake = { exclude: true };
      root.add(decal);
    }
    const s = { items: L.items, batch, decal, stats: { variant: v, avoided: W.cells.size, items: L.items.length, craft: L.items.filter((i) => i.hl > 5).length, mb: +(batch.bytes / 1048576).toFixed(1), kb: Math.round(loaded.bytes / 1024), buildMs: Math.round(performance.now() - t0) } };
    sets.set(v, s); return s;
  };

  let cur: Set_ | null = null, stock: THREE.Object3D | undefined, look = 0;
  const live: Live = {
    stats: {},
    show(v) {
      const hollow = v === 'hollow';
      const name = hollow ? DEFAULT : (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : null;
      cur = name ? sets.get(name) ?? make(name) : null;
      for (const s of sets.values()) { s.batch.mesh.visible = s === cur; if (s.decal) s.decal.visible = s === cur && !hollow; }
      if (cur) { cur.batch.hollow = hollow; cur.batch.update(true); }
      if (mode === 'dev') live.items = cur?.items;
      look = 0; live.update();
      return (live.stats = cur ? { ...cur.stats, tris: cur.batch.tris, stock: !!stock } : { variant: 'off', stock: !!stock });
    },
    update() {
      if (!stock && look-- <= 0) { stock = race.root.getObjectByName('river-run-boats') ?? ctx.scene.getObjectByName('river-run-boats'); look = 30; }
      if (stock) stock.visible = !cur;
      if (!cur) return;
      cur.batch.mesh.material = patch(src.material as THREE.Material);
      if (cur.decal && dsrc) cur.decal.material = dsrc.material;
      cur.batch.update();
    },
    dispose() {
      if (stock) stock.visible = true;
      comboSwitches.delete('fleet');
      for (const s of sets.values()) { s.batch.dispose(); s.decal?.geometry.dispose(); }
      root.removeFromParent();
    },
  };
  live.show(mode === 'dev' ? DEFAULT : mode);
  if (mode === 'dev') comboSwitches.set('fleet', (on) => live.show(on ? DEFAULT : '0'));
  return live;
}
