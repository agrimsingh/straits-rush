import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import type { CrowdHandle, CrowdSpot, CrowdsService } from '../../../crowds/api';
import { outside, SiteFrame } from '../../../interiors/venues/maxwell/site';
import { plant, plantLine, type PlantSpec, type VegHandle } from '../../../vegetation/core/api';
import { STRIDE, Xf, type Buf, type V } from '../../stretch/dress/geo';
import { dressMaterial, grainTexture, type Kit } from '../../stretch/dress/material';
import { finishDress } from '../../stretch/realism';
import { SHEET, SHEET_H } from './cells';
import { model, occupancy, roadside, TUNE, type Tune } from './model';
import { paintSheet } from './paint';

export interface Look extends Tune {
  /** Gains of the shared material: baked light, emission, daylight inside. */
  gain: number; emit: number; day: number;
  /** People shown, and their light. */
  people: number; crowd: number; crowdIn: number;
  plants: number;
}
export const LOOKS: Record<string, Look> = {
  '1': { ...TUNE, gain: 1.35, emit: 1.6, day: 1.1, people: 40, crowd: 1.2, crowdIn: 0.6, plants: 1 },
};

export interface Built { stats: Record<string, unknown>; root: THREE.Group; kit: Kit; update(cam: THREE.Camera): void; show(on: boolean): void; dispose(): void; force: number }

/** Distances from the hall at which it leaves LOD0, LOD1 and view. */
const REACH = [110, 320, 1600];
const ID = 'lookdev-sky-maxwell-4';

/** Move local geometry into the world, following the fall of the ground. */
function place(b: Buf, f: Xf) {
  const a = b.a;
  for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
    const p = f.p(a[i], a[i + 1], a[i + 2]), n = f.d(a[i + 3], a[i + 4], a[i + 5]), l = Math.hypot(n[0], n[1], n[2]) || 1;
    a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2]; a[i + 3] = n[0] / l; a[i + 4] = n[1] / l; a[i + 5] = n[2] / l;
  }
}

export async function build(ctx: WorldContext, v: string, over: Partial<Look> = {}): Promise<Built | null> {
  const shell = ctx.cityRoot.getObjectByName('interior-shell:maxwell');
  // A hidden shell means the walk-in venue itself is loaded.
  if (!shell?.visible) return null;
  const look: Look = { ...(LOOKS[v] ?? LOOKS['1']), ...over };
  const t0 = performance.now();
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium' && tier !== 'low';
  const [tex, sheet] = await Promise.all([loadHeroTextures(ctx.renderer, ctx.quality.level), paintSheet(hi ? 8 : 4)]);
  const noise = noiseTexture(), grain = grainTexture(64);
  const kit: Kit = {
    tex, atlas: sheet, rects: {}, noise, grain, bytes: SHEET * SHEET_H * 5.33,
    env: { value: new THREE.Vector4(1, 0.3, 0, 0) }, tune: { value: new THREE.Vector4(look.gain, look.emit, look.day, 1) },
    dispose() { tex.dispose(); sheet.dispose(); noise.dispose(); grain.dispose(); },
  };
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const site = new SiteFrame(ground), c = Math.cos(site.heading), s = Math.sin(site.heading);
  const F = new Xf([c, site.gx, -s], [0, 1, 0], [s, site.gz, c], [site.x, site.y, site.z]);
  const drop = (x: number, z: number) => site.below(ground, x, z);

  // The same program the Chinatown stretch already compiles.
  const mat = dressMaterial(kit, !hi, false);
  finishDress(mat, { floor: site.y - 0.4, fill: 0.78, sun: 1.2 });

  const root = new THREE.Group(); root.name = ID;
  const hour = ctx.env.timeOfDay;
  const models = [0, 1, 2].map((l) => model(l, hour, drop, look));
  const meshes = models.map((m, l) => {
    place(m.g.b, F);
    const mesh = new THREE.Mesh(m.g.b.geometry(), mat); mesh.name = `${ID}:lod${l}`; mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true; mesh.castShadow = l === 0 && !!ctx.quality.shadows; mesh.userData.shadowCascades = 2;
    mesh.visible = false; root.add(mesh);
    return mesh;
  });
  const undo: (() => void)[] = [];

  // Diners on the venue's own seats nearest the road, spread along the open side.
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  let diners: CrowdHandle | null = null;
  const share = occupancy(hour);
  const list = roadside(models[0].people, Math.round(look.people * share));
  const seat = () => {
    if (!crowds || !list.length || diners) return;
    const spots: CrowdSpot[] = list.map((p) => { const w = F.p(p.x, 0, p.z); return { pos: { x: w[0], y: w[1], z: w[2] }, heading: F.heading(p.yaw), pose: p.pose, seatHeight: p.seat, style: p.style }; });
    const k = look.crowd;
    diners = crowds.place({ id: ID + ':diners', owner: 'lookdev', count: spots.length, fixedCount: true, style: 'hawker', indoor: true, inRaces: true, radius: 140, seed: 3, spots,
      lighting: { indoor: look.crowdIn, skyVis: 0.4, irradiance: [k, k * 0.9, k * 0.78] } });
  };
  const leave = () => { diners?.release(); diners = null; };
  seat(); undo.push(leave);

  // Planting before the entrance end. The Maxwell Road verge has its own streetscape.
  let grown: VegHandle[] = [];
  const grow = () => {
    if (look.plants <= 0 || grown.length) return;
    const at = (x: number, z: number): V => { const w = F.p(x, 0, z); return [w[0], ground(w[0], w[2]), w[2]]; };
    const specs: PlantSpec[] = [];
    const hedge = (a: V, b: V, seed: number) => { grown.push(plantLine('hedge-low', [a, b], { seed })); };
    for (const [x0, x1] of [[-21, -17], [-11.5, -8], [5.5, 9], [17.5, 20.5]]) hedge(at(x0, -39), at(x1, -39), 9);
    for (const [x, z, sp, ht] of [[-9.5, -40.5, 'frangipani', 3.6], [-20.5, -39.8, 'hibiscus', 1.8], [-8.2, -42.5, 'ixora', 1.4], [-19, -40.3, 'bougainvillea', 1.6], [-10.5, -42.8, 'broadleaf-cluster', 1.3]] as [number, number, string, number][])
      specs.push({ species: sp, position: at(x, z), height: ht });
    grown.push(plant(specs));
  };
  const clear = () => { for (const h of grown) h.remove(); grown = []; };
  grow(); undo.push(clear);

  const was = shell.visible;
  shell.visible = false;
  ctx.cityRoot.add(root);
  const stats: Record<string, unknown> = { tris: models.map((m) => m.g.b.tris), draws: 1, people: diners ? list.length : 0, open: models[0].open, stalls: models[0].total, texMB: Math.round(kit.bytes / 1e6), buildMs: Math.round(performance.now() - t0), lod: -1 };
  const L = { x: 0, y: 0, z: 0 }, k = Math.min(1.3, Math.max(0.8, (ctx.quality.distanceScale || 1) / 0.85));
  let shown = -1;
  const api: Built = {
    stats, root, kit, force: -1,
    update(cam) {
      const on = THREE.MathUtils.smoothstep(env.night, 0.05, 0.5);
      kit.env.value.set(on, 1 / Math.max(0.2, env.baseExposure), env.time, 0.06);
      site.toLocal(cam.position, L);
      const d = outside(L.x, L.z) / k;
      const lim = (i: number) => REACH[i] * (shown > i ? 0.92 : 1);
      const l = api.force >= 0 ? api.force : d < lim(0) ? 0 : d < lim(1) ? 1 : d < lim(2) ? 2 : 3;
      if (l === shown) return;
      shown = l; stats.lod = l;
      meshes.forEach((m, i) => { m.visible = i === l; });
    },
    show(on) { root.visible = on; shell.visible = on ? false : was; if (on) { seat(); grow(); } else { leave(); clear(); } },
    dispose() {
      root.removeFromParent(); shell.visible = was;
      for (const u of undo.splice(0).reverse()) u();
      for (const m of meshes) m.geometry.dispose();
      mat.dispose(); kit.dispose();
    },
  };
  api.update(ctx.camera);
  return api;
}
