import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import type { CrowdsService } from '../../../crowds/api';
import { STRIDE } from '../../../lookdev/stretch/dress/geo';
import { dressMaterial, type Kit } from '../../../lookdev/stretch/dress/material';
import { LightField } from '../../../lookdev/stretch/dress/site';
import { fenceMaterial, glowMesh } from '../../../lookdev/stretches/causeway/fx';
import type { BuildingIndex } from '../../../buildings/api';
import { CARPARK, GANTRIES, S0, S1, TRUSS_SIDE, gradeAt } from '../../../lookdev/stretches/flyer/plan';
import { Run } from '../../../lookdev/stretches/flyer/run';
import { addClearance } from '../../../vegetation/core/api';
import { nightformBOn, takeGround } from '../../../vegetation/nightform-b/gate';
import { lastRecord, later } from '../circuit-b/record';
import { treatmentOf } from '../marinaopen/plan';
import type { Look } from '../viaduct-venues/flag';
import type { Trackside } from '../../types';
import { paintAtlas } from './atlas';
import { clearHost, hostCrowd, hostOf, inPlot, trunksOf, type Plot } from './host';
import type { Yard } from './kit';
import { VARIANTS, layout, type Ground } from './loop';

export interface Rig { update(): void; dispose(): void }
export const ID = 'tracks-it-causeway-b';
/** The Flyer stretch holds exposure 0.9 stops down; this makes up for it. */
const HOST_EV = 1.87;
interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }

/** Floodlight from the rig on side `src`, baked into vertices. */
function bake(Y: Yard, gain: number) {
  const { L, s0, s1, src } = Y, b = Y.g.b, a = b.a;
  new LightField(Y.lamps, [0.05, 0.05, 0.06]).bake(b);
  const C: number[][] = [];
  for (let s = s0 - 40; s <= s1 + 40; s += 3) { const p = L.p(s, 0), q = L.p(s, 1); C.push([p[0], p[1], p[2], q[0] - p[0], q[2] - p[2], L.hw(s), s]); }
  const memo = new Map<number, number>();
  for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
    const x = a[i], y = a[i + 1], z = a[i + 2], key = (Math.floor(x / 3) + 2000) * 4096 + Math.floor(z / 3) + 2000;
    let k = memo.get(key);
    if (k === undefined) { let best = 1e12; k = 0; for (let c = 0; c < C.length; c++) { const dd = (C[c][0] - x) ** 2 + (C[c][2] - z) ** 2; if (dd < best) { best = dd; k = c; } } memo.set(key, k); }
    const c = C[k], d = (x - c[0]) * c[3] + (z - c[2]) * c[4], h = y - c[1], hw = c[5];
    const nd = a[i + 3] * c[3] + a[i + 5] * c[4], ny = a[i + 4];
    // Along-route component: faces turned up the track catch some light too.
    const na = Math.abs(a[i + 3] * -c[4] + a[i + 5] * c[3]);
    const ld = src * (hw + 1.5) - d, lh = 9.5 - h, dist = Math.hypot(ld, lh) || 1;
    const lam = Math.max(0, (nd * ld + ny * lh) / dist);
    const behind = Math.max(0, Math.abs(d) - hw - 1);
    const fall = 1 / (1 + (behind / 14) ** 2), high = h > 12 ? Math.max(0.45, 1 - (h - 12) / 16) : 1;
    const along = 0.85 + 0.15 * Math.sin(c[6] * 0.39);
    let e = (0.3 + 1.5 * lam + 0.45 * na + 0.5 * Math.max(0, -ny) * (behind < 1 ? 1 : 0.4)) * fall * high * along;
    if (h < -0.5) e *= 0.4;
    e *= gain * a[i + 11] * a[i + 19];
    a[i + 16] += e; a[i + 17] += e * 0.97; a[i + 18] += e * 0.93;
  }
}

function plotsOf(Y: Yard): Plot[] {
  return Y.plots.map(({ f, x0, x1, z0, z1, keep }) => {
    const box = new THREE.Box3();
    for (const x of [x0, x1]) for (const z of [z0, z1]) { const p = f.p(x, 0, z); box.expandByPoint(new THREE.Vector3(p[0], p[1] - 3, p[2])); box.expandByPoint(new THREE.Vector3(p[0], p[1] + 14, p[2])); }
    return { o: f.o, x: f.x, z: f.z, x0, x1, z0, z1, keep, box: box.expandByScalar(1) };
  });
}

/** `open+drop` names a variant and a treatment of the stands before the avenue together. */
export async function buildRig(ctx: WorldContext, race: RaceSession, t: Track, pick: string, viaduct: Look | null = null): Promise<Rig | null> {
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  if (!ts?.cut) return null;
  const [name, how] = pick.split('+');
  const v = VARIANTS.find((x) => x === name) ?? VARIANTS[0];
  const hi = budgetTier(ctx.quality) !== 'medium';
  const tex = await loadHeroTextures(ctx.renderer, ctx.quality.level);
  const { t: atlas, rects } = paintAtlas(), noise = noiseTexture();
  const kit: Kit = { tex, atlas, rects: {}, noise, grain: noise, env: { value: new THREE.Vector4(1, 0.3, 0, 0.1) }, tune: { value: new THREE.Vector4(1, 1.2, 1, 0.3) }, bytes: 0, dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); } };
  const mat = dressMaterial(kit, !hi, false), fm = fenceMaterial(kit.env);
  const root = new THREE.Group(); root.name = ID; root.userData.perfLayer = 'tracks';
  const undo: (() => void)[] = [];
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const host = hostOf(race.root);
  let tris = 0, people = 0, cull = true;
  const site = ts.site, roads = ctx.world.services.get('roads') as Roads | undefined;
  const G: Ground = {
    viaduct,
    opening: v === 'open' || v === 'clear' ? treatmentOf(how ?? ctx.params.raw.get('it.marinaopen')) : null,
    below: (x, z, y) => { const m = ts.madeGround?.(x, z) ?? -Infinity; if (m > -Infinity) return m; const h = roads?.surfaceAt?.(x, z, y); return h && h.kind !== 'water' ? h.y : ctx.world.groundHeight(x, z); },
    free: (x, z) => !site?.inBuilding?.(x, z, 0.3),
    park: host?.getObjectByName('flyer-carpark') ? (ctx.world.services.get('buildings') as BuildingIndex | undefined)?.getBuilding(CARPARK)?.parts as Ground['park'] : undefined,
  };
  const t0 = performance.now(), hosted: Plot[] = [];
  const hour = ctx.env.timeOfDay;
  if (nightformBOn(ctx) && !(hour > 6.5 && hour < 19)) G.trunks = trunksOf(t, (x, z, y) => {
    const made = ts.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return { y: made, kind: 'paved' };
    return roads?.surfaceAt ? roads.surfaceAt(x, z, y) : { y: ctx.world.groundHeight(x, z), kind: 'paved' };
  }, (x, z, r) => !!site?.inBuilding?.(x, z, r));
  if (host && v === 'open') {
    const R = new Run(t, S0, S1, {
      surface: (x, z, y) => { const m = ts.madeGround?.(x, z) ?? -Infinity; if (m > -Infinity) return { y: m, kind: 'paved' }; return roads?.surfaceAt ? roads.surfaceAt(x, z, y) : { y: ctx.world.groundHeight(x, z), kind: 'paved' }; },
      building: (x, z, r) => !!site?.inBuilding?.(x, z, r),
    });
    // The stretch's lighting posts stand every 24 m: truss feet on one side, masts on the other.
    G.verge = { foot: (s, side) => R.footY(s, side), free: (s, side) => (R.walled(s, side) ? R.free(s, side) : 0), post: (s, side) => {
      const u = (((s - S0 - 2 - (side === TRUSS_SIDE ? 0 : 18)) % 24) + 24) % 24;
      return Math.min(u, 24 - u) < 1 || GANTRIES.some((q) => Math.abs(q - s) < 1.5);
    } };
  }
  if (lastRecord()?.late.edges.length && ctx.params.raw.get('it.circuit-b') !== 'first') G.fenced = later;
  const parts = layout(t, rects, hi, v, G).filter((p) => p.Y.g.b.n).map(({ id, Y, host: inside }) => {
    bake(Y, Y.gain);
    const grp = new THREE.Group();
    const m = new THREE.Mesh(Y.g.b.geometry(), mat); m.name = `${ID}-${id}`; m.matrixAutoUpdate = false; m.receiveShadow = true; m.userData.noReflection = true;
    m.castShadow = hi && !!ctx.quality.shadows; m.userData.shadowCascades = 2;
    grp.add(m); tris += Y.g.b.tris;
    if (Y.fence.b.tris) { const f = new THREE.Mesh(Y.fence.b.geometry(), fm); f.matrixAutoUpdate = false; f.renderOrder = 3; f.userData.noReflection = true; grp.add(f); }
    root.add(grp);
    if (Y.glows.length) { const gl = glowMesh(Y.glows, kit.env); gl.userData.noReflection = true; grp.add(gl); undo.push(() => (gl.material as THREE.Material).dispose()); }
    const plots = plotsOf(Y);
    // Trees, street lamps and furniture give way on the taken ground.
    for (const q of plots) {
      const ring = [[q.x0, q.z1], [q.x1, q.z1], [q.x1, q.z0], [q.x0, q.z0]].map(([a, b]): [number, number] => [q.o[0] + q.x[0] * a + q.z[0] * b, q.o[2] + q.x[2] * a + q.z[2] * b]);
      const c = addClearance({ polygon: ring, yMin: q.o[1] - 10, yMax: q.o[1] + 16, affects: 'all', clearGrass: false, margin: 1.5 }); undo.push(() => c.remove());
      ctx.exclusions.addMask(ID, { ring, minY: q.o[1] - 3, maxY: q.o[1] + 12, appliesTo: ['lamps', 'furniture', 'signs'] });
    }
    if (inside) hosted.push(...plots);
    if (!(inside && host) && plots.length) {
      const box = new THREE.Box3(); for (const q of plots) box.union(q.box);
      const mid = (Y.s0 + Y.s1) / 2;
      // Kit props on the taken ground go; barriers, signs and the lighting rig stay.
      undo.push(ts.cut!({ layers: ['solid', 'detail', 'fence'], box, hit: (x, y, z) => {
        if (!plots.some((q) => inPlot(q, x, z))) return false;
        const l = t.locateOn(0, x, y, z, mid); return Math.abs(l.offset) - l.halfWidth > 4.5;
      } }));
    }
    people += Y.people.length;
    const fans = host ? hostCrowd(host, Y.people, inside ? 1.7 : 1.25, Y.shade) : null;
    if (fans) grp.add(fans);
    // Groups under forty keep their own light, so figures on raised decks carry the deck's floodlight.
    else for (let k = 0; crowds && k < Y.people.length; k += 36) {
      const spots = Y.people.slice(k, k + 36);
      const h = crowds.place({ id: `${ID}:${v}:${id}:${k}`, owner: 'trackside', count: spots.length, style: 'spectator', fixedCount: true, spots, inRaces: true, radius: 170, lighting: { indoor: 0, skyVis: 1, irradiance: [2.4, 2.32, 2.2] } });
      if (h) undo.push(() => h.release());
    }
    return { grp, c: m.geometry.boundingSphere! };
  });
  undo.push(() => ctx.exclusions.removeOwner(ID));
  if (host && hosted.length) undo.push(clearHost(host, hosted));
  if (hosted.length) undo.push(takeGround((x, z) => hosted.some((q) => inPlot(q, x, z, q.keep ? 0.3 : 2.5))));
  const buildMs = Math.round(performance.now() - t0);
  race.root.add(root);
  let hint = 4100;
  const update = () => {
    const cam = ctx.camera.position;
    let k = 1;
    if (host?.visible) { const l = t.locateOn(0, cam.x, cam.y, cam.z, hint), w = gradeAt(l.s, l.outside); if (w > 0) hint = l.s; k = HOST_EV ** w; }
    kit.env.value.set(THREE.MathUtils.smoothstep(env.night, 0.05, 0.5), k / Math.max(0.2, env.baseExposure), env.time, 0.1);
    for (const p of parts) p.grp.visible = !cull || p.c.center.distanceTo(cam) - p.c.radius < 450;
  };
  update();
  const rig: Rig = {
    update,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const f of undo.splice(0).reverse()) f();
      mat.dispose(); fm.dispose(); kit.dispose();
    },
  };
  if (ctx.params.manual) (window as unknown as Record<string, unknown>).__causewayB = { tris, people, buildMs, root, kit, v, rig, ctx, race, t, pin() { cull = false; update(); } };
  return rig;
}
