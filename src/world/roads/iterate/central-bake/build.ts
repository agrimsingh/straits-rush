// Installs the baked streetscape beside Straits View. The Straits View stretch calls in while it builds, hands
// over its verges and barriers, and grows this layout's planting and crowd with its own.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { CrowdsService } from '../../../crowds/api';
import type { Route } from '../../../lookdev/stretch/dress/site';
import { ASSETS, type Dressed } from '../../../lookdev/stretches/straitsview/street';
import { addClearance } from '../../../vegetation/core/api';
import { HANDOVER, handover } from '../central-fit/plan';
import { clipHedges, type Spray } from './green';
import { FROM, LEFT_END, RIGHT_END, layOut, type Ground, type Layout, type Ring } from './layout';
import { bakedMaterial } from './material';
import { PACK, Soup, readPack, type Pack } from './pack';
import { bakeVariant, type Variant } from './plan';
import { drawSigns } from './signs';

export const OWNER = 'roads-it:central-bake';

export interface Baked {
  /** Replaces the stretch's beds, trees and crowd with this layout's. */
  dress(D: Dressed): void;
  /** Builds the meshes once the stretch's foliage stands. */
  install(foliage: THREE.Object3D): { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void };
}

/** Paving joints follow Straits View. */
const GU = [-0.539, 0.842] as const;

/** Loads the models when this is switched on; null leaves the stretch as it was. */
export async function prepareBaked(ctx: WorldContext, race: RaceSession, R: Route, G: Omit<Ground, 'joined'>): Promise<Baked | null> {
  const variant = bakeVariant(ctx.params.raw);
  if (!variant) return null;
  try {
    const [buf, kit] = await Promise.all([assetIO.tryRead(PACK), assetIO.json<{ cards: Record<string, Spray[]> }>(ASSETS + 'kit.json')]);
    if (!buf) return null;
    const pack = await readPack(buf), joined = handover(ctx.params.raw) === HANDOVER;
    const fine = [...(kit.cards.tree_face ?? []), ...(kit.cards.tree2_face ?? [])];
    let L: Layout | null = null, ms = 0;
    return {
      dress(D) {
        const t0 = performance.now();
        L = layOut(R, { ...G, joined }, variant, D.trees);
        D.beds = L.beds; D.trees = L.trees; D.fans = L.fans;
        ms = performance.now() - t0;
      },
      install(foliage) {
        const t0 = performance.now();
        clipHedges(foliage, fine);
        const live = install(ctx, race, R, L!, pack, variant, joined);
        live.stats.buildMs = Math.round(ms + performance.now() - t0);
        (window as unknown as Record<string, unknown>).__roadsItBaked = live.stats;
        return live;
      },
    };
  } catch (e) {
    console.warn(`[${OWNER}] disabled:`, e);
    (window as unknown as Record<string, unknown>).__roadsItBaked = { failed: String((e as Error)?.stack ?? e) };
    return null;
  }
}

function install(ctx: WorldContext, race: RaceSession, R: Route, L: Layout, pack: Pack, variant: Variant, joined: boolean) {
  const undo: (() => void)[] = [];
  const hi = budgetTier(ctx.quality) !== 'medium', y0 = R.p(4000, 0)[1];
  const signs = drawSigns(); undo.push(() => signs.texture.dispose());
  const mat = bakedMaterial(signs.texture); undo.push(() => mat.dispose());
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';

  const cells = new Map<number, { near: Soup; far: Soup }>();
  const cell = (s: number) => { const k = Math.floor((s - FROM) / 90); let c = cells.get(k); if (!c) cells.set(k, (c = { near: new Soup(), far: new Soup() })); return c; };
  const count: Record<string, number> = {};
  for (const it of L.items) {
    const c = cell(it.s), p = { ...it, signs: it.signs?.map((k) => signs.cells[k]) };
    c.near.add(pack, p); c.far.add(pack, p, '_far');
    count[it.model] = (count[it.model] ?? 0) + 1;
  }
  for (const q of L.patches) {
    const c = cell(q.s), M = pack.names.get(q.mat)!, flat = q.n[1] > 0.5;
    for (const S of [c.near, c.far]) {
      const v = q.p.map((p, i) => {
        const u = p[0] * GU[0] + p[2] * GU[1], w = p[2] * GU[0] - p[0] * GU[1];
        return flat ? S.v(p[0], p[1], p[2], 0, 1, 0, M, q.ao[i]!, u, w) : S.v(p[0], p[1], p[2], q.n[0], 0, q.n[2], M, q.ao[i]!, u + w, p[1], p[1] - y0);
      });
      S.quad(v[0]!, v[1]!, v[2]!, v[3]!);
    }
  }
  const mesh = (g: THREE.BufferGeometry, cast: boolean) => {
    const m = new THREE.Mesh(g, mat); m.name = 'roads-central-bake'; m.matrixAutoUpdate = false; m.receiveShadow = true;
    m.castShadow = cast && !!ctx.quality.shadows; m.userData.shadowCascades = hi ? 2 : 1; m.userData.noReflection = true;
    root.add(m); undo.push(() => g.dispose()); return m;
  };
  const live: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Sphere }[] = [];
  let tris = 0;
  for (const c of cells.values()) {
    const g = c.near.build(), f = c.far.build();
    if (!g || !f) continue;
    tris += c.near.tris;
    live.push({ near: mesh(g, true), far: mesh(f, false), c: g.boundingSphere! });
  }

  const band = { minY: y0 - 2, maxY: y0 + 5 };
  undo.push(() => ctx.exclusions.removeOwner(OWNER));
  const clear = (polygon: Ring, affects: 'all' | 'understory') => { const h = addClearance({ polygon, affects, clearGrass: true, yMin: y0 - 3, yMax: y0 + 6 }); undo.push(() => h.remove()); };
  for (const ring of L.clear) { ctx.exclusions.addMask(OWNER, { ring, appliesTo: ['furniture'], ...band }); clear(ring, 'understory'); }
  for (const ring of L.fell) clear(ring, 'all');
  // The placed crowd past s 4062 stands in for the derived one.
  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds) for (const [side, end] of [[1, joined ? LEFT_END : RIGHT_END], [-1, RIGHT_END + 2]] as const) {
    const A: Ring = [], B: Ring = [];
    for (let s = 4060; ; s = Math.min(end, s + 5)) { const a = R.out(s, side, 0), b = R.out(s, side, 10); A.push([a[0], a[2]]); B.push([b[0], b[2]]); if (s >= end) break; }
    undo.push(crowds.suppress(`${OWNER}:${side}`, { ring: [...A, ...B.reverse()], ...band }));
  }
  race.root.add(root);

  const box = new THREE.Box3().setFromObject(root), near = hi ? 140 : 60;
  const update = (cam: THREE.Camera) => {
    root.visible = box.distanceToPoint(cam.position) < 450;
    if (!root.visible) return;
    for (const l of live) { const d = l.c.distanceToPoint(cam.position); l.near.visible = d < near; l.far.visible = d >= near; }
  };
  update(ctx.camera);
  const stats: Record<string, unknown> = { variant, tris, cells: live.length, count, beds: L.beds.length, trees: L.trees.length, fans: L.fans.length };
  return { stats, update, dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); } };
}
