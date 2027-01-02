import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { earlyAtlas } from '../../../../perf/mem/dressing/atlas';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { addLights, env, type LocalLightDesc } from '../../../../render/lighting/shared';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { STRIDE, type Buf, type V } from '../../../lookdev/stretch/dress/geo';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import { offRoad } from '../../../lookdev/trials/fixtures/kitroad';
import { SYSTEM as FIXTURES } from '../../../lookdev/trials/fixtures2/gate';
import type { Shared } from '../../../lookdev/trials/fixtures2/share';
import { addClearance, plant } from '../../../vegetation/core/api';
import type { Roads } from '../../sim/api';
import { hooks, lent } from './hook';
import { COLS, LAYERS } from './kit';
import { MODE, makeMaterial } from './material';
import { Street, type Lamp, type Look } from './scene';

const DIR = 'roads/bayfront-photo/';
export const OWNER = 'roads-it:bayfront-photo';

interface Tune { look: Look; gain: number; fill: number; leaf: number; sat: number; emit: number; own: number }
export const LOOKS: Record<string, Tune> = {
  one: { look: { tall: 1.0, dense: 1, gantry: false, palms: true, raise: 0.4, near: false, trees: 0.2 }, gain: 1, fill: 0.38, leaf: 2.0, sat: 0.88, emit: 0.9, own: 0.95 },
  two: { look: { tall: 1.25, dense: 1.1, gantry: false, palms: true, raise: 0.55, near: true, trees: 0.3 }, gain: 1.05, fill: 0.46, leaf: 2.8, sat: 1.05, emit: 1.1, own: 1.15 },
};

export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

const bitmap = (b: ArrayBuffer) => createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
function pixels(b: ImageBitmap) {
  const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height).data;
}
/** Colour and coverage travel in separate opaque sheets so neither is premultiplied. */
function layers(C: ImageBitmap, A: ImageBitmap) {
  const c = pixels(C), a = pixels(A), W = C.width, n = W / COLS, out = new Uint8Array(n * n * 4 * LAYERS);
  for (let l = 0; l < LAYERS; l++) {
    const x0 = (l % COLS) * n, y0 = Math.floor(l / COLS) * n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = ((y0 + y) * W + x0 + x) * 4, o = ((l * n + y) * n + x) * 4;
      out[o] = c[i]; out[o + 1] = c[i + 1]; out[o + 2] = c[i + 2]; out[o + 3] = a[i];
    }
  }
  const t = new THREE.DataArrayTexture(out, n, n, LAYERS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Bake the circuit's floodlight, the roofs' own lamps and a soft fill from the street into the vertices. */
function bake(b: Buf, S: Shared, lamps: Lamp[], T: Tune) {
  const a = b.a, o: V = [0, 0, 0], g: V = [0, 0, 0], cache = new Map<number, number>(), cells = new Map<number, Lamp[]>();
  for (const l of lamps) for (let i = Math.floor((l.p[0] - l.r) / 8); i <= Math.floor((l.p[0] + l.r) / 8); i++) for (let j = Math.floor((l.p[2] - l.r) / 8); j <= Math.floor((l.p[2] + l.r) / 8); j++) {
    const k = i * 4096 + j; let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(l);
  }
  for (let i = 0; i < b.n * STRIDE; i += STRIDE) {
    const mode = a[i + 15]; if (mode === MODE.glow || a[i + 19] < 0) continue;
    const leaf = mode === MODE.cut || mode === MODE.leaf, x = a[i], y = a[i + 1], z = a[i + 2], nx = a[i + 3], ny = a[i + 4], nz = a[i + 5];
    const q = leaf ? 2.5 : 5;
    const key = ((Math.round(x * q) * 73856093) ^ (Math.round(y * q) * 19349663) ^ (Math.round(z * q) * 83492791) ^ (Math.round(nx * 2) * 31 + Math.round(ny * 2) * 7 + Math.round(nz * 2) + (leaf ? 999 : 0))) | 0;
    let e = cache.get(key);
    if (e === undefined) {
      e = ext.length;
      S.scene.rig.eval(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, nx, ny, nz, o, undefined, leaf ? 0.7 : mode === MODE.metal ? 0.5 : 0.15);
      S.bounce(x, y, z, nx, ny, nz, g);
      const m = Math.max(o[0], o[1], o[2]), kn = leaf ? 3 : 1.6, k = (m > kn ? (kn + (m - kn) / (1 + (m - kn) / kn)) / m : 1) * S.gain;
      // Spill from the street and frontages, stronger from above and from the side facing the circuit.
      const q = S.plan.loc(x, z); let side = 0.5;
      if (q) { const l = S.plan.st[q.i].l, sg = q.d > 0 ? -1 : 1; side = 0.5 + 0.5 * sg * (nx * l[0] + nz * l[2]); }
      const f = T.fill * (0.45 + 0.4 * (ny * 0.5 + 0.5) + 0.4 * side) * (leaf ? 1 : 0.6);
      let r = 0, gg = 0, bb = 0;
      for (const l of cells.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8)) ?? []) {
        const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= l.r * l.r) continue;
        const d = Math.sqrt(d2) + 1e-3, w = (1 - d2 / (l.r * l.r)) ** 2, nd = Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + 0.25) / 1.25);
        const beam = 1 - (l.down ?? 0) * (1 - Math.max(0, dy / d));
        const v = ((l.k * w * nd * beam) / (d2 + 1.5)) * T.own;
        r += l.c[0] * v; gg += l.c[1] * v; bb += l.c[2] * v;
      }
      ext.push(o[0] * k + g[0] * S.gain + f, o[1] * k + g[1] * S.gain + f * 0.97, o[2] * k + g[2] * S.gain + f * 0.95, r, gg, bb);
      cache.set(key, e);
    }
    const rc = a[i + 19];
    a[i + 16] += ext[e] * rc + ext[e + 3]; a[i + 17] += ext[e + 1] * rc + ext[e + 4]; a[i + 18] += ext[e + 2] * rc + ext[e + 5];
  }
  ext.length = 0;
}
const ext: number[] = [];

export async function buildStreet(ctx: WorldContext, race: RaceSession, S: Shared, name: string): Promise<Live | null> {
  const t0 = performance.now(), T = LOOKS[name] ?? LOOKS.one;
  const [rc, ra] = await Promise.all([assetIO.tryRead(DIR + 'tiles.webp'), assetIO.tryRead(DIR + 'alpha.webp')]);
  if (!rc || !ra) return null;
  let tiles = (await earlyAtlas(ctx, 'bTiles', 'bayfront-photo', { kind: 'grid', files: [rc, ra], cols: COLS, layers: LAYERS }, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }))?.tex;
  if (!tiles) { const [C, A] = await Promise.all([bitmap(rc), bitmap(ra)]); tiles = layers(C, A); C.close(); A.close(); }
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const feats = roads?.features(['bollard', 'cabinet', 'sign', 'guardRail', 'erp', 'bikeParking'], { minX: 700, minZ: -320, maxX: 900, maxZ: 70 }) ?? [];
  const hook = await hooks.get?.(ctx, race);
  const st = new Street(S.plan, T.look, feats), t1 = performance.now();
  hook?.shape(st);

  const undo: (() => void)[] = [() => tiles!.dispose()];
  const { m, u } = makeMaterial(tiles); undo.push(() => m.dispose());
  u.bK.value.y = T.gain; u.bT.value.set(T.leaf, T.sat, T.emit, 1);
  const root = new THREE.Group(); root.name = OWNER; root.userData.perfLayer = 'roads';
  const parts: THREE.Mesh[] = []; let tris = 0;
  const cEnv = { value: new THREE.Vector4(1, 0.2, 1, 1) };
  const expose = () => { const expo = env.baseExposure * 2 ** S.ev; u.bK.value.x = 1 / expo; cEnv.value.set(1, 0.2 / expo, 1, 1); };
  for (const g of st.chunks.values()) {
    bake(g.b, S, st.lamps, T); hook?.lit(g.b, st); tris += g.b.tris;
    const o = new THREE.Mesh(g.b.geometry(), m); o.name = 'bayfront-photo'; o.matrixAutoUpdate = false; o.userData.noReflection = true;
    o.onBeforeRender = expose;
    root.add(o); parts.push(o);
  }
  const glow = glowMesh(st.halos, cEnv); glow.name = 'bayfront-photo-glow'; glow.userData.noReflection = true; root.add(glow);
  undo.push(() => (glow.material as THREE.Material).dispose());
  race.root.add(root);
  const t2 = performance.now();

  // Clear what this replaces. Traffic signals stay where they are.
  const band = { minY: 2, maxY: 12 };
  for (const z of st.zones) {
    ctx.exclusions.addMask(OWNER, { ring: z.ring, appliesTo: ['furniture', 'signs'], ...band });
    if (z.kind === 'solid') continue;
    const h = addClearance({ polygon: z.ring, affects: z.kind === 'roof' ? 'all' : 'understory', clearGrass: false, margin: z.kind === 'roof' ? 0.8 : 0 });
    undo.push(() => h.remove());
  }
  if (st.trees.length) { const h = plant(st.trees); undo.push(() => h.remove()); }
  // The generic shelter the city stands at stop 03509.
  ctx.exclusions.addMask(OWNER, { ring: [[776, -8], [790, -8], [790, -24], [776, -24]], appliesTo: ['furniture'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(OWNER));

  const lights: LocalLightDesc[] = st.live.map((l) => offRoad({ position: { x: l.p[0], y: l.p[1], z: l.p[2] }, color: 0xfff0e0, intensity: l.k * 0.8, range: l.r, preset: 'window', mode: 'night', ownerBaked: true }));
  undo.push(addLights(lights));

  // Spectators step out of beds and columns and gather under the roofs.
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  let moved = 0;
  if (crowds) {
    const fans = S.scene.fans, group = (spots: CrowdSpot[]) => crowds.place({ id: `${FIXTURES}:fans`, owner: 'lookdev', count: spots.length, style: 'spectator', fixedCount: true, inRaces: true, radius: 220, spots });
    // Anyone standing where a bed or column now is steps toward the barrier.
    const spots = fans.map((f) => {
      let { x, y, z } = f.pos;
      if (st.inside(x, z, ['bed', 'solid'])) {
        const l = S.plan.loc(x, z);
        if (l) for (let e = l.out - 0.4; e > 0.5; e -= 0.4) {
          const p = S.plan.out(l.s, Math.sign(l.d), e);
          if (!st.inside(p[0], p[2], ['bed', 'solid'])) { x = p[0]; z = p[2]; y = st.ground(x, z); moved++; break; }
        }
      }
      if (st.inside(x, z, ['roof'])) { y += 0.07; moved++; }
      return x === f.pos.x && y === f.pos.y ? f : { ...f, pos: { x, y, z } };
    });
    if (moved) { const h = group(spots); undo.push(() => { h?.release(); if (S.root.parent) group(fans); }); }
    const h = crowds.place({ id: `${OWNER}:people`, owner: 'roads', count: st.people.length, style: 'commuter', fixedCount: true, inRaces: true, radius: 200, spots: st.people });
    if (h) undo.push(() => h.release());
  }

  let shown = true;
  const update = (cam: THREE.Camera) => {
    expose();
    root.visible = shown;
    for (const p of parts) { const b = p.geometry.boundingSphere!; p.visible = b.center.distanceTo(cam.position) - b.radius < 300; }
  };
  update(ctx.camera);
  if (hook) undo.push(hook.live(st, S));
  const loan = (lent.live = { st, S, root, material: m, bake: (b: Buf, lamps: Lamp[]) => bake(b, S, lamps, T) });
  undo.push(() => { if (lent.live === loan) lent.live = null; });
  const stats = { look: name, tris, draws: root.children.length, count: st.count, lamps: st.lamps.length, people: st.people.length, moved, sceneMs: Math.round(t1 - t0), bakeMs: Math.round(t2 - t1) };
  (window as unknown as Record<string, unknown>).__bp = {
    stats, u, st,
    show(on: boolean) { shown = on; root.visible = on; },
    set(k: string | null) { const t = LOOKS[k ?? name] ?? T; u.bK.value.y = t.gain; u.bT.value.set(t.leaf, t.sat, t.emit, 1); },
  };
  return {
    stats, update,
    dispose() { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); for (const f of undo.splice(0).reverse()) f(); },
  };
}
