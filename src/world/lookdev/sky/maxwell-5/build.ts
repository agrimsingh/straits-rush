// Chinatown Complex rebuilt for races on the Chinatown stretch. It is drawn with the stretch's own material,
// so it adds no shader program. Signs and photographed stock come from one atlas packed at load.
// `?sky.maxwell-5=0` keeps the earlier frontage.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { BuildingIndex } from '../../../buildings/api';
import { G, Rng, mergeBufs, type Buf, type Rect } from '../../stretch/dress/geo';
import type { LightField } from '../../stretch/dress/site';
import { occlusionOf } from '../../stretch/realism';
import { paintAtlas, withAtlas } from './atlas';
import { F, LOOK, outside, type Ctx, type Look } from './kit';
import { podium } from './podium';
import { towers } from './towers';

/** The podium, which carries slab 335A, and the separate map outlines of 335B and 335A. */
export const REPLACES = ['w47298646', 'w171985727', 'w870261058', 'w171985729'];
const RANGE = [230, 520];

export type Mode = 'on' | 'off' | 'swap';
/** Free roam keeps the city's building, whose interior can be entered. */
export function complexMode(ctx: WorldContext, race: RaceSession): Mode {
  const v = ctx.params.raw.get('sky.maxwell-5'), mode = String(race.sim.config?.mode ?? race.config.mode ?? '');
  if (v === '0' || v === 'off' || mode === 'freeroam' || mode === 'lepak_cruise') return 'off';
  return v === 'swap' ? 'swap' : 'on';
}

/** Geometry of one level of detail: the body, and the printed matter drawn from this model's own atlas. */
export function model(rects: Record<string, Rect[]>, hi: boolean, lod: number, look: Look = LOOK): { body: Buf; print: Buf } {
  const g = new G(); g.q = hi ? 1 : 0.6;
  const img = (k: string, i: number): Rect => { const r = rects[k]; return r ? r[((i % r.length) + r.length) % r.length] : [0, 0, 1, 1]; };
  const c: Ctx = { g, p: new G(), r: new Rng(335), look, lod, hi, img };
  podium(c);
  c.r = new Rng(3350);
  outside(g);
  towers(c);
  return { body: g.b, print: c.p.b };
}

export interface Host {
  ctx: WorldContext; blds: BuildingIndex; root: THREE.Group; mat: THREE.Material;
  rects: Record<string, Rect[]>; hi: boolean; field: LightField;
  /** The earlier frontage, kept only when swapping in place. */
  old?: Buf[];
}
export interface Complex { stats: Record<string, number>; update(): void; show(on: boolean): void; tune(l: Partial<Look>): void; dispose(): void }

export function buildComplex(h: Host): Complex {
  const ids = REPLACES.filter((id) => h.blds.getBuilding(id));
  const centre = new THREE.Vector3(...F.p(-15, 10, -20));
  const mesh = (b: Buf, name: string, cast: boolean, mat = h.mat) => {
    const m = new THREE.Mesh(b.geometry(), mat); m.name = name; m.matrixAutoUpdate = false;
    m.castShadow = cast && !!h.ctx.quality.shadows; m.receiveShadow = true; m.userData.shadowAlways = true;
    h.root.add(m); return m;
  };
  const drop = (m: THREE.Mesh) => { m.removeFromParent(); m.geometry.dispose(); };
  const atlas = paintAtlas(), printed = withAtlas(h.mat, atlas);
  void h.ctx.track(atlas.ready!);
  let lods: THREE.Mesh[][] = [], on = true;
  const stats: Record<string, number> = { draws: 2 };
  const old = h.old ? mesh(mergeBufs(h.old), 'dress-complex-old', true) : null;
  const make = (look: Look) => {
    lods.flat().forEach(drop);
    const t0 = performance.now();
    lods = [0, 1, 2].map((lod) => {
      const { body, print } = model(h.rects, h.hi, lod, look);
      h.field.bake(body); h.field.bake(print);
      if (lod === 0) occlusionOf([body], () => F.o[1], { cell: 0.75, reach: 5 }).apply([body, print], 0.5);
      stats[`lod${lod}`] = body.tris + print.tris;
      const out = [mesh(body, `dress-complex-${lod}`, lod === 0)];
      if (print.tris) out.push(mesh(print, `dress-complex-${lod}-print`, false, printed));
      return out;
    });
    stats.ms = Math.round(performance.now() - t0);
  };
  const update = () => {
    const d = centre.distanceTo(h.ctx.camera.position), k = d < RANGE[0] ? 0 : d < RANGE[1] ? 1 : 2;
    lods.forEach((l, i) => { for (const m of l) m.visible = on && i === k; });
    if (old) old.visible = !on;
  };
  const show = (v: boolean) => { on = v; for (const id of ids) h.blds.setBuildingOverride(id, v ? { hideVisual: true } : null); update(); };
  try { make(LOOK); } catch (e) { lods.flat().forEach(drop); if (old) drop(old); atlas.dispose(); printed.dispose(); throw e; }
  show(true);
  return {
    stats, update, show,
    tune(l) { make({ ...LOOK, ...l }); update(); },
    dispose() { show(false); lods.flat().forEach(drop); if (old) drop(old); atlas.dispose(); printed.dispose(); },
  };
}
