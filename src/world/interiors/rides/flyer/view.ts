// Assembles and drives the cabin visuals. Loaded on demand.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { prewarm } from '../../../../perf/precompile';
import { env } from '../../../../render/lighting/shared';
import { textureSet } from '../../../../render/materials/textures';
import { toWorld } from '../../../landmarks/_kit/meta';
import { FRAME, HUB_Y } from '../../../landmarks/singapore-flyer/wheel';
import { yieldFrame } from '../../kit/atlas';
import type { CabinFrame } from './cabin';
import { AXIS } from './layout';
import { cabinMaterial, cabinUniforms, glassMaterial, noiseTexture, SCANS } from './material';
import { buildModel } from './model';
import { Signs } from './signs';
import { wearTexture } from './wear';

export interface CabinView {
  root: THREE.Group;
  place(f: CabinFrame): void;
  show(on: boolean): void;
  update(index: number, progress: number, height: number, phase: string, left: string, dt: number): void;
  /** Lighting for passengers, matching the cabin. */
  fill(): { indoor: number; skyVis: number; irradiance: [number, number, number] };
  stats(): { tris: number; draws: number; buildMs: number; worstSlice: number };
  dispose(): void;
}

const HUB = toWorld(FRAME, [0, HUB_Y, 0]);

export async function buildView(ctx: WorldContext, signal: AbortSignal): Promise<CabinView> {
  const t0 = performance.now(), q = ctx.quality;
  const scans = Promise.all(SCANS.map((s) => textureSet(s).ready));
  let slice = performance.now(), worst = 0;
  const gen = buildModel(q.level === 0 ? 0.7 : 1);
  let r = gen.next();
  while (!r.done) {
    const t = performance.now(); r = gen.next(); const now = performance.now();
    worst = Math.max(worst, now - t);
    if (now - slice > 4) { await yieldFrame(); slice = performance.now(); }
    if (signal.aborted) throw new Error('aborted');
  }
  const M = r.value;
  await Promise.race([scans, new Promise((res) => setTimeout(res, 1200))]);
  const noise = noiseTexture(); await yieldFrame();
  const signs = new Signs(q.anisotropy); await yieldFrame();
  const wear = await wearTexture(q.level === 0 ? 512 : 1024, yieldFrame);
  const u = cabinUniforms(noise, signs.texture, wear);
  const solidM = cabinMaterial(u, q.level >= 2), glassM = glassMaterial(u);

  const root = new THREE.Group();
  root.name = 'flyer-ride:cabin';
  root.userData.perfLayer = 'interiors'; root.userData.noReflection = true; root.userData.reflection = false; root.userData.bake = { exclude: true };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => { const o = new THREE.Mesh(g, m); o.name = name; o.matrixAutoUpdate = false; root.add(o); return o; };
  const solid = mesh(M.solid.build(), solidM, 'cabin'); solid.receiveShadow = true;
  await yieldFrame();
  const glass = mesh(M.glass.build(), glassM, 'glass'); glass.renderOrder = 2;
  const tris = [solid, glass].reduce((n, o) => n + o.geometry.index!.count / 3, 0);

  await prewarm(root, { timeoutMs: 1500 }).catch(() => null);
  const hub = new THREE.Vector3();

  const lightUp = () => {
    const night = env.night, comp = 1 / Math.max(1, env.baseExposure);
    const on = THREE.MathUtils.smoothstep(night, 0.05, 0.7);
    // Held to a steady on-screen level so the city outside stays the subject.
    u.uLamp.value.set(on * 1.2 * comp, 1.3 * comp, Math.max(comp, 0.12) * 0.9, night);
    hub.set(HUB[0], HUB[1], HUB[2]).applyMatrix4(u.uToLocal.value);
    const l = Math.hypot(hub.y - AXIS, hub.z) || 1;
    u.uHub.value.set((hub.y - AXIS) / l, hub.z / l, on * 0.12 * comp * 1.6, 0);
  };

  const view: CabinView = {
    root,
    place(f) {
      root.position.set(f.x, f.y, f.z); root.rotation.y = f.heading; root.updateMatrixWorld(true);
      u.uToLocal.value.copy(root.matrixWorld).invert();
    },
    show(on) {
      if (on) {
        if (!root.parent) ctx.cityRoot.add(root);
        root.updateMatrixWorld(true);
        lightUp();
      } else root.removeFromParent();
    },
    update(i, p, h, phase, left, dt) { lightUp(); signs.update(i, p, h, phase, left, dt); },
    fill() {
      lightUp();
      // After dark the crowd renderer adds a street flood unless people count as enclosed.
      const n = THREE.MathUtils.smoothstep(env.night, 0.05, 0.6), k = u.uLamp.value.x * 1.1, d = 0.15 * (1 - n);
      return { indoor: 0.1 + 0.9 * n, skyVis: 0.8, irradiance: [d + k * 0.7, d + k * 0.76, d * 1.05 + k * 1.05] };
    },
    stats: () => ({ tris, draws: 2, buildMs, worstSlice: worst }),
    dispose() {
      view.show(false);
      for (const o of [solid, glass]) o.geometry.dispose();
      for (const m of [solidM, glassM]) m.dispose();
      noise.dispose(); wear.dispose(); signs.dispose(); root.clear();
    },
  };
  const buildMs = performance.now() - t0;
  if (signal.aborted) { view.dispose(); throw new Error('aborted'); }
  return view;
}
