// Canopy Afterglow's own dressing: the ribbed gateway into the skyway climb, guide chevrons onto the
// handrail, the skyway balustrade, the Garden Cut gateway, and the assembly of edges and planting.
import * as THREE from 'three';
import type { ModuleInstance, WorldContext } from '../../core/world-types';
import { budgetTier } from '../../perf/budgets';
import { addLights } from '../../render/lighting/shared';
import type { Track } from '../../sim/track';
import { gardenSpan, plantsGarden } from '../../world/lookdev/stretch/plan';
import { FOAM_FROM, SPAN as GROVE, dressesGrove } from '../../world/lookdev/stretches/grove/span';
import { citySite, engineOptions } from '../../world/trackside';
import type { DressingMeta, Trackside } from '../../world/trackside/types';
import { plantDecl } from '../../world/vegetation/api';
import { balustrade, shoreRail } from './balustrade';
import { contactShadows } from './clutter';
import { buildEdges, lantern } from './edges';
import { dressFloor } from './floor';
import { chineseGarden } from './gardens';
import { buildPathLights } from './pathlights';
import { add, lift, type Mesh3, type V } from './mesh';
import { PERGOLA } from './plan';
import { fittingMaterial, leafMaterial, MAT } from './shading';
import { silverGarden } from './silver';
import { Site, walled, type Relight } from './site';
import { climberTrellis as trellis } from './trellis';
import { buildNewLights, buildSigns, buildVerges } from './verges';

const VIOLET = 0xa898d8, LILAC = 0xdcd6ee, AMBER = 0xf0b878, STEEL = 0x4c4d50, WOOD = 0x8a7462;
const TIERS = ['low', 'medium', 'high', 'ultra', 'cinematic'];

function arch(S: Site, p: number, s: number, half: number, post: number, crown: number, n: number): V[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return S.at(p, s, Math.cos(a) * half, post + Math.sin(a) * (crown - post)); });
}

/** Flat quad facing up. */
function decal(g: Mesh3, a: V, b: V, c: V, d: V) {
  const up = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
  if (up > 0) g.quad(a, b, c, d); else g.quad(a, d, c, b);
}
function chevron(S: Site, g: Mesh3, p: number, s: number, half: number, L: number, th: number) {
  const q = (ds: number, d: number) => S.at(p, s + ds, d, 0.05);
  for (const sg of [-1, 1]) decal(g, q(0, sg * half), q(th, sg * half), q(L + th, 0), q(L, 0));
}

function skyway(S: Site) {
  const t = S.t, sky = t.data.paths.find((q) => q.id === 'skyway'), rail = t.data.rails.find((r) => r.name === 'skyway-grind');
  if (!sky || !rail) return;
  const p = sky.index, foot = sky.anchors.lift0 ?? 70, n = S.rich ? 28 : 16;
  // Ribbed hoops that lead the eye up the ramp, echoing the supertree lattice.
  for (let i = 0; i < 5; i++) {
    const s = foot + 6 + i * 14, m = t.sampleAt(p, s), half = m.halfWidth + 0.45, crown = 8.4 - i * 0.3, f = S.fwd(p, s);
    const g = S.g(S.at(p, s)), sides = S.rich ? 8 : 6;
    const ring = (o: number, inset = 0): V[] => [S.at(p, s + o, half - inset, -1), ...arch(S, p, s + o, half - inset, 3.4, crown - inset, n), S.at(p, s + o, -half + inset, -1)];
    const spread = i === 0 ? 1.1 : 0.45;
    const A = ring(-spread), B = ring(spread), C = ring(0, -0.55);
    g.use(MAT.metal, STEEL, 0.6);
    g.tube(A, 0.13, sides); g.tube(B, 0.13, sides); g.tube(C, 0.1, sides);
    for (let k = 0; k < A.length - 1; k++) {
      g.tube([A[k], C[k + 1]], 0.045, 4); g.tube([B[k], C[k + 1]], 0.045, 4);
      if (i === 0 || S.rich) g.tube([C[k], k % 2 ? A[k + 1] : B[k + 1]], 0.04, 4);
    }
    for (const sg of [-1, 1]) {
      const c = S.at(p, s, sg * half, -1.3);
      g.use(MAT.metal, 0x2e3034, 0.5).block(add(c, f, -spread - 0.3), add(c, f, spread + 0.3), 0.5, 1.4, 0.08);
    }
    g.use(MAT.signal, VIOLET, 1.8).tube(ring(0, 0.12).slice(1, -1), 0.06, 5);
    const c = S.at(p, s, 0, 6.5);
    S.lamp(c, S.at(p, s), 0xc8c0e8, 1.0, 16, i % 2 === 0);
  }
  const g0 = S.g(S.at(p, foot));
  g0.use(MAT.signal, VIOLET, 0.55);
  for (let s = foot - 40; s < foot + 5; s += 9) chevron(S, g0, p, s, 1.8, 1.8, 0.4);
  const g = S.g(S.at(p, rail.s0));
  g.use(MAT.signal, VIOLET, 0.55);
  for (let s = rail.s0 - 36; s < rail.s0 - 3; s += 5) chevron(S, g, p, s, Math.max(0.5, 1.8 * (rail.s0 - s) / 36), 1.4, 0.32);
  for (const sg of [-1, 1]) {
    const q = (s: number, o: number) => S.at(p, s, sg * (0.25 + 2.1 * (rail.s0 - s) / 36) + o, 0.05);
    for (let s = rail.s0 - 36; s < rail.s0; s += 2) decal(g, q(s, -0.06), q(s, 0.06), q(s + 2, 0.06), q(s + 2, -0.06));
  }
  balustrade(S, p);
  shoreRail(S);
  // A pale core along the grind rail keeps it legible against the lit canopies.
  g.use(MAT.signal, 0xf0d8b0, 1.4).tube(rail.points.map((q): V => [q.x, q.y + 0.07, q.z]), 0.035, 4);
  const f = S.fwd(p, rail.s0);
  for (const sg of [-1, 1]) {
    const base = S.at(p, rail.s0, sg * 2.3, -0.3), top = lift(base, 2.9);
    g.use(MAT.metal, STEEL, 0.6).tube([base, top], (k) => (k ? 0.1 : 0.16), 8, true);
    g.use(MAT.signal, VIOLET, 2).beam(add(lift(base, 0.9), f, -0.14), add(lift(top, -0.1), f, -0.11), 0.08);
  }
  const e = rail.entry;
  S.lamp([e.x, e.y + 3, e.z], [e.x, e.y, e.z], 0xc8c0e8, 1.0, 12, true);
  S.lights.push({ position: rail.points[rail.points.length >> 1], color: LILAC, preset: 'neon', range: 12 });
}

function gardenCut(S: Site) {
  const cut = S.t.data.paths.find((q) => q.branch?.kind === 'boost');
  if (!cut) return;
  // Amber chevrons lead off the main road into the cut, and a lit gateway marks its mouth.
  const g0 = S.g(S.at(cut.index, 0));
  g0.use(MAT.signal, 0xf4b060, 0.9);
  for (let s = 4; s < cut.branch!.commitS + 8; s += 6) chevron(S, g0, cut.index, s, 1.4, 1.7, 0.5);
  let gate = cut.branch!.commitS;
  while (gate < 60 && !(walled(S.t.sampleAt(cut.index, gate), 1) && walled(S.t.sampleAt(cut.index, gate), -1))) gate++;
  gate += 3;
  const gf = S.t.frameAt(cut.index, gate), gm = (gf.L - gf.R) / 2, gh = (gf.L + gf.R) / 2 + 0.7, gfw = S.fwd(cut.index, gate);
  const bow = (o: number, up: number) => Array.from({ length: 17 }, (_, k): V => { const a = (k / 16) * Math.PI; return add(S.at(cut.index, gate, gm + Math.cos(a) * gh, 4.2 + up + Math.sin(a) * 2.2), gfw, o); });
  for (const o of [-0.18, 0.18]) {
    const r = bow(o, 0);
    g0.base = gf.y; g0.use(MAT.wood, WOOD, 0, S.rnd());
    for (let k = 0; k < 16; k++) g0.beam(r[k], r[k + 1], 0.34, 0.14, gfw);
    for (const e of [r[0], r[16]]) g0.beam(lift(e, -6), lift(e, 0.1), 0.14, 0.34, gfw);
  }
  g0.use(MAT.signal, AMBER, 2).tube(bow(-0.3, -0.12).slice(1, -1), 0.06, 5);
  for (const k of [4, 8, 12]) {
    const c = bow(0, 0)[k], h = lift(c, -1.3);
    g0.use(MAT.metal, 0x2c2e30, 0.5).beam(lift(h, 0.6), c, 0.03);
    lantern(g0, h, 0.26, 0.62, AMBER, 3.2);
  }
  S.lamp(S.at(cut.index, gate, gm, 5), S.at(cut.index, gate, gm), 0xffdcc0, 1.2, 16, true);
  S.take(...xz(bow(0, 0)[0]), 1.5); S.take(...xz(bow(0, 0)[16]), 1.5);
}

const xz = (p: V): [number, number] => [p[0], p[2]];

/** The vegetation layer already clears the route. Add only the footprint of the trellis, whose legs reach past that. */
function clearances(S: Site, from: number, to: number) {
  const L: [number, number][] = [], R: [number, number][] = [];
  for (let s = from - 1; s <= to + 1.01; s += (to - from + 2) / 8) { L.push(xz(S.beside(0, s, 1, 2.6))); R.unshift(xz(S.beside(0, s, -1, 2.6))); }
  const y = S.t.frameAt(0, (from + to) / 2).y;
  S.clear.push({ polygon: [...L, ...R], yMin: y - 6, yMax: y + 12, affects: 'trees', margin: 0.5 });
}

export interface Prepared { S: Site; env: { value: THREE.Vector4 }; span: [number, number]; ms: number; suppress?: DressingMeta['suppress'] }

/** Kit dressing the authored grove replaces. The gantry there is cut afterwards, so that none moves elsewhere.
 * The foam blocks kept at the carousel keep their chevrons. */
const groveSuppress: DressingMeta['suppress'] = [
  { from: GROVE[0], to: GROVE[1], layers: ['kerbs', 'lights', 'markers', 'fence', 'flags'] },
  { from: GROVE[0], to: GROVE[1], side: 'right', layers: ['barriers', 'signs'] },
  { from: GROVE[0], to: FOAM_FROM, side: 'left', layers: ['barriers', 'signs'] },
];

/** Lay out the set pieces before the kit is built, so the kit can bake their lamps. */
export async function prepare(t: Track, ctx: WorldContext): Promise<Prepared> {
  const t0 = performance.now(), level = Math.max(0, TIERS.indexOf(budgetTier(ctx.quality)));
  const opts = engineOptions(ctx, ctx.inCity, 4);
  const S = new Site(t, level, (x, z) => ctx.world.groundHeight(x, z), await citySite(ctx, t), [], opts.canPlace);
  const A = t.data.paths[0].anchors, from = A.sw + PERGOLA.from.plus, to = A.w2 + PERGOLA.to.plus;
  const env = { value: new THREE.Vector4(1, 1, 1, 0) };
  skyway(S);
  trellis(S, from, to);
  buildNewLights(S); buildSigns(S); silverGarden(S);
  gardenCut(S);
  if (await plantsGarden(ctx)) S.skip = gardenSpan(A); else chineseGarden(S);
  const grove = await dressesGrove(ctx);
  if (grove) S.also.push(GROVE);
  buildPathLights(S);
  return { S, env, span: [from, to], ms: performance.now() - t0, suppress: grove ? groveSuppress : undefined };
}

export function buildSetPieces({ S, env, span, ms }: Prepared, kit: Trackside, ctx: WorldContext): ModuleInstance {
  const t0 = performance.now(), opts = engineOptions(ctx, ctx.inCity, 4), host = opts.host;
  S.crowds.push(...kit.spectators);
  buildEdges(S);
  S.banks.clearCrowds();
  buildVerges(S);
  S.banks.build();
  kit.madeGround = (x, z) => S.banks.surface(x, z);
  clearances(S, span[0], span[1]);
  const mat = fittingMaterial(env, S.rich), reach = S.rich ? 700 : 450;
  const root = new THREE.Group(); root.name = 'supertree-loop-setpieces';
  const chunks: THREE.Mesh[] = [], lampMeshes: [THREE.BufferGeometry, [number, number][]][] = [], palmMeshes: [THREE.BufferGeometry, [number, number][]][] = [];
  let tris = 0;
  for (const g of S.chunks.values()) {
    if (!g.idx.length) continue;
    g.bake(S.baked);
    const mesh = g.build(mat, !!opts.castShadows);
    mesh.name = 'supertree-solid';
    const parts = S.lampParts.get(g);
    if (parts) lampMeshes.push([mesh.geometry, parts]);
    const own = S.palmParts.get(g);
    if (own) palmMeshes.push([mesh.geometry, own]);
    tris += g.idx.length / 3;
    root.add(mesh); chunks.push(mesh);
    // Onlookers keep clear of whatever the kit lists as solid.
    (kit.layers.solid ??= []).push(mesh);
  }
  const leafMat = leafMaterial(env);
  S.leaves.bake(S.baked);
  const leaves = S.leaves.build(leafMat, false);
  leaves.name = 'supertree-leaves';
  tris += S.leaves.idx.length / 3;
  root.add(leaves);
  const soft: { mesh: THREE.Mesh; reach: number }[] = [];
  const addSoft = (list: Mesh3[], m: THREE.Material, name: string, far: number) => {
    for (const g of list) {
      if (!g.idx.length) continue;
      g.bake(S.baked);
      const mesh = g.build(m, false);
      mesh.name = name;
      const own = S.palmParts.get(g);
      if (own) palmMeshes.push([mesh.geometry, own]);
      tris += g.idx.length / 3;
      root.add(mesh); soft.push({ mesh, reach: far });
    }
  };
  addSoft(S.cards, leafMat, 'supertree-cards', S.rich ? 320 : 200);
  addSoft(S.banks.meshes, mat, 'supertree-banks', reach);
  // The crowds service treats every unlisted child of the kit as an obstacle. Listing the group under a
  // layer of its own keeps embankments and foliage out of that test; the solid fittings above still count.
  kit.layers.setpieces = [root];
  // Spectator lines of the kit find their footing on drawn geometry, so give them the bank beneath them.
  const footing = S.banks.footing();
  if (footing) (kit.layers.feature ??= []).push(footing);
  const unfloor = dressFloor(S.t, kit);
  const shade = contactShadows(S);
  root.add(shade.mesh);
  const veg = plantDecl({ plants: S.plants, clearances: S.clear });
  let releaseLamps = addLights(S.lights.filter((l) => S.lampLights.has(l)));
  const release = addLights(S.lights.filter((l) => !S.lampLights.has(l)));
  const relight: Relight = {
    palms: S.palms, uplights: S.uplights, mounted: S.mounted,
    hidePalms() {
      // Collapse the palms' vertices, which stays valid however the indices were filtered since.
      const back = palmMeshes.map(([g, parts]) => {
        const P = g.attributes.position as THREE.BufferAttribute, A = P.array as Float32Array, kept = parts.map(([a, b]) => A.slice(a * 3, b * 3));
        for (const [a, b] of parts) for (let v = a * 3; v < b * 3; v += 3) { A[v] = A[a * 3]; A[v + 1] = -500; A[v + 2] = A[a * 3 + 2]; }
        P.needsUpdate = true;
        return () => { parts.forEach(([a], i) => A.set(kept[i], a * 3)); P.needsUpdate = true; };
      });
      return () => back.forEach((f) => f());
    },
    hidePathLamps(where) {
      const back: (() => void)[] = [];
      for (const [g, parts] of lampMeshes) {
        const I = g.index!, P = g.attributes.position, keep: number[] = [];
        let at = 0;
        const hit = parts.filter(([a, b]) => { if (!where || a === b) return true; const v = I.array[a]; return where(P.getX(v), P.getY(v), P.getZ(v)); });
        for (const [a, b] of [...hit, [I.count, I.count]]) { for (; at < a; at++) keep.push(I.array[at]); at = b; }
        g.setIndex(I.array instanceof Uint16Array ? new THREE.Uint16BufferAttribute(keep, 1) : new THREE.Uint32BufferAttribute(keep, 1));
        back.push(() => g.setIndex(I));
      }
      releaseLamps();
      releaseLamps = where ? addLights(S.lights.filter((l) => S.lampLights.has(l) && !where(l.position.x, l.position.y, l.position.z))) : () => {};
      return () => { back.forEach((f) => f()); releaseLamps = addLights(S.lights.filter((l) => S.lampLights.has(l))); };
    },
  };
  root.userData.relight = relight;
  const sync = (time: number) => {
    const e = host?.env?.() ?? {};
    env.value.set(e.night ?? 1, 1 / (e.exposure || 1), 1, time);
  };
  sync(0);
  const stats = { tier: budgetTier(ctx.quality), triangles: tris, meshes: chunks.length + soft.length, plants: S.plants.length, fixtures: S.fixtures.length, lights: S.lights.length, buildMs: Math.round(ms + performance.now() - t0) };
  root.userData.stats = stats;
  return {
    object: root, stats,
    update(f, c) {
      sync(f.time);
      for (const k of chunks) k.visible = k.geometry.boundingBox!.distanceToPoint(c.camera.position) < reach;
      for (const k of soft) k.mesh.visible = k.mesh.geometry.boundingBox!.distanceToPoint(c.camera.position) < k.reach;
    },
    dispose() {
      release(); releaseLamps(); unfloor(); veg.remove(); shade.dispose();
      delete kit.layers.setpieces;
      if (footing) { kit.layers.feature.splice(kit.layers.feature.indexOf(footing), 1); footing.geometry.dispose(); (footing.material as THREE.Material).dispose(); }
      if (kit.layers.solid) kit.layers.solid.splice(0, kit.layers.solid.length, ...kit.layers.solid.filter((o) => o.parent !== root));
      for (const k of chunks) k.geometry.dispose();
      leaves.geometry.dispose();
      for (const k of soft) k.mesh.geometry.dispose();
      leafMat.dispose();
      mat.dispose();
    },
  };
}
