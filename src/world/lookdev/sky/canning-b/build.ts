// Draws the baked CanningHill Piers cluster through the shared baked-hero material.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { loadBaked } from '../../../buildings/hero/baked/runtime';
import type { BakedEntry } from '../../../buildings/hero/baked/runtime';
import type { HeroEntry } from '../../../buildings/hero/format';
import { perTower } from '../../../buildings/night/pertower/look';
import type { BuildingsRuntime } from '../../../buildings/runtime';

export interface Built { stats: Record<string, unknown>; update(ctx: WorldContext): void; dispose(): void }

const DIR = 'lookdev/sky/canning-b/';
/** The baked loader resolves maps from the hero folder. */
const FROM_HERO = '../../';

interface Tune { pack: string; night: number; dusk: number; bounce: number; sky: number; envMax: number; near: number; far: number; lod: number }
const BASE: Tune = { pack: 'canning-nf-n8.pack.bin', night: 1, dusk: 0.7, bounce: 6, sky: 0.95, envMax: 2.4, near: 160, far: 750, lod: -1 };
const HIDE_BEYOND = 2400;

type Lod = Awaited<ReturnType<typeof loadBaked>>;

export async function build(ctx: WorldContext): Promise<Built | null> {
  const rt = ctx.services.get('buildingsRuntime') as BuildingsRuntime | undefined;
  const blds = ctx.services.get('buildings') as BuildingIndex | undefined;
  if (!rt || !blds) return null;
  const over = (window as unknown as { __cbOver?: Partial<Tune> }).__cbOver ?? {};
  const t: Tune = { ...BASE, ...over };
  const root = `${DIR}${t.pack}/`;
  const src = await assetIO.tryJson<HeroEntry>(`${root}site.json`);
  if (!src?.baked) return null;
  const maps = Object.fromEntries(Object.entries(src.baked.maps).map(([k, f]) => [k, FROM_HERO + root + f])) as BakedEntry['maps'];
  const e: HeroEntry = { ...src, baked: { ...src.baked, maps, night: (src.baked.night ?? 1) * t.night, bounce: t.bounce, sky: t.sky, envMax: t.envMax, maxSize: 2048 } };
  const level = ctx.quality.level;
  // Lights come up gently through dusk and reach full strength by 20h.
  const full = e.baked!.lightMax * e.baked!.night!;
  const gains = new Set<THREE.Vector4>();
  const dim = () => {
    const h = ctx.env.timeOfDay, k = h > 12 ? THREE.MathUtils.lerp(t.dusk, 1, THREE.MathUtils.smoothstep(h, 19.65, 20)) : 1;
    for (const g of gains) g.x = full * k;
  };
  const host = {
    renderer: ctx.renderer, level, shadows: false, env: rt.mats.env,
    extend: (m: THREE.MeshStandardMaterial) => { ctx.materials.extend?.(m, { wettable: 1, kind: 'buildings' }); perTower(m);
      // Reach the shared gain uniform without adding a program variant.
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (s, r) => { prev.call(m, s, r); if (s.uniforms.bkGain) gains.add(s.uniforms.bkGain.value as THREE.Vector4); dim(); };
    },
  };
  const box = new THREE.Box3(new THREE.Vector3(...e.min), new THREE.Vector3(...e.max));
  const k = ctx.quality.distanceScale || 1;
  const pick = (prev: number) => {
    if (t.lod >= 0) return Math.min(t.lod, e.lods.length - 1);
    const d = box.distanceToPoint(ctx.camera.position) / k;
    const lim = [t.near, t.far].map((l, i) => l * (prev > i ? 0.92 : prev === i ? 1.08 : 1));
    const l = d < lim[0]! ? 0 : d < lim[1]! ? 1 : 2;
    return level < 1 ? Math.max(1, l) : l;
  };

  const group = new THREE.Group(); group.name = 'sky-canning-b'; group.userData.perfLayer = 'buildings'; group.userData.surface = true;
  const lods: (Lod | null)[] = e.lods.map(() => null), busy: (Promise<void> | null)[] = e.lods.map(() => null);
  let shown = -1, dead = false;
  const stats: Record<string, unknown> = { tris: e.lods.map((l) => l.tris), draws: 1, lod: -1, merged: false };
  const show = (l: number) => {
    if (l === shown || !lods[l]) return;
    if (shown >= 0) lods[shown]!.group.removeFromParent();
    group.add(lods[l]!.group); shown = l; stats.lod = l;
  };
  const load = (l: number) => (busy[l] ??= (async () => {
    const m = await loadBaked(e, l, await assetIO.read(root + e.lods[l]!.file), host);
    if (dead) { m.dispose(); return; }
    for (const c of m.group.children) { c.castShadow = false; if (l === 2) c.userData.noReflection = true; }
    lods[l] = m; stats.bytes = m.bytes;
  })());

  const first = pick(-1);
  await Promise.all([load(first), rt.mats.ready]);
  show(first);
  ctx.cityRoot.add(group);
  for (const id of e.replaces) blds.setBuildingOverride(id, { hideVisual: true });
  if (ctx.params.manual) await rt.settle(15000, true);

  return {
    stats,
    update() {
      dim();
      group.visible = box.distanceToPoint(ctx.camera.position) < HIDE_BEYOND;
      const l = pick(shown);
      if (l === shown) return;
      if (lods[l]) show(l);
      else if (!busy[l]) void ctx.track(load(l).then(() => { if (!dead) show(pick(shown)); }).catch((err) => console.warn('[sky-canning-b]', err)));
    },
    dispose() {
      dead = true; group.removeFromParent();
      for (const m of lods) m?.dispose();
      for (const id of e.replaces) blds.setBuildingOverride(id, null);
    },
  };
}
