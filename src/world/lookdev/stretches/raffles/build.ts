import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { kartLamps } from '../../../../render/fx/lib/lamps';
import { env } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { VehicleService, VehicleView } from '../../../../vehicles/core/types';
import type { CrowdsService } from '../../../crowds/api';
import type { Trackside } from '../../../trackside/types';
import { addClearance, plant } from '../../../vegetation/core/api';
import type { Built, Fixture } from './dress';
import { S1, SYSTEM } from './plan';
import { patchProps, patchRoad } from './road';

export interface Live { stats: Record<string, unknown>; update(cam: THREE.Camera): void; dispose(): void }

const TIERS: Record<string, { karts: number; casts: number; rich: boolean }> = {
  medium: { karts: 4, casts: 2, rich: false },
  high: { karts: 6, casts: 3, rich: true },
  ultra: { karts: 10, casts: 3, rich: true },
  cinematic: { karts: 12, casts: 4, rich: true },
};
/** Share of the stock headlight output left under the floodlights. */
const HEAD_GAIN = 0.3;
const REACH = 45;
const smooth = THREE.MathUtils.smoothstep;
const v4 = (x: number, y: number, z: number, w: number) => ({ value: new THREE.Vector4(x, y, z, w) });
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Reversible shader layer over a material another team owns. */
function layer(m: THREE.Material, id: string, u: Record<string, THREE.IUniform>, f: (src: string) => string) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); Object.assign(s.uniforms, u); s.fragmentShader = f(s.fragmentShader); };
  m.customProgramCacheKey = () => `${key.call(m)}|${id}`;
  m.needsUpdate = true;
  return () => { m.onBeforeCompile = prev; m.customProgramCacheKey = key; m.needsUpdate = true; };
}

/** The truss lamps that throw the strongest shadows at a point: [shift x, shift z per metre, weight]. */
export function casters(fx: Fixture[], x: number, y: number, z: number, n: number) {
  const out: [number, number, number][] = [];
  let total = 0;
  for (const { p } of fx) {
    const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 1600 || dy < 1) continue;
    const w = dy / Math.sqrt(d2) / (d2 + 16);
    total += w;
    const l = Math.hypot(dx, dz) / dy, k = l > 1.3 ? 1.3 / l : 1;
    out.push([(-dx / dy) * k, (-dz / dy) * k, w]);
  }
  out.sort((a, b) => b[2] - a[2]);
  // Fade each bank in above the first one left out, so shadows never pop while driving.
  const floor = out[n]?.[2] ?? 0;
  out.length = Math.min(n, out.length);
  // Each stands for a bank of lamps; the others fill its shadow in.
  for (const c of out) c[2] = Math.min(0.5, ((c[2] - floor) / total) * 4);
  return out;
}

export async function buildRaffles(ctx: WorldContext, race: RaceSession, t: Track, kit: Trackside, built: Built): Promise<Live> {
  const t0 = performance.now(), name = budgetTier(ctx.quality), tier = TIERS[name] ?? TIERS.medium!;
  const stride = (3 + tier.casts) * 4;
  const u = {
    tmSurf: v4(1.0, 0.9, 0.7, 0.86),
    tmWear: v4(0.3, 0.85, 0.8, 0.95),
    tmBeam: v4(0.35, 1, 12, 1),
    tmFlood: v4(0.35, 1.1, 1, 0.5),
    tmShade: v4(1.0, 0.9, 1, 0.3),
    tmKartN: v4(0, 0, 0, 0),
    tmKart: { value: new Float32Array(tier.karts * stride) },
  };
  const stats: Record<string, unknown> = { tier: name, road: false, missed: [], plants: built.plants.length, people: built.people.length, seats: built.seats, farTris: built.triangles, dressMs: Math.round(built.ms), ms: 0 };
  const undo: (() => void)[] = [];
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';
  race.root.add(root);

  const y = t.pointAt(0, 0, 0, 0).y;
  for (const ring of built.walks) {
    ctx.exclusions.addMask(SYSTEM, { ring, appliesTo: ['props'], minY: y - 2, maxY: y + 5 });
    const c = addClearance({ polygon: ring, affects: 'understory', clearGrass: true });
    undo.push(() => c.remove());
  }
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));
  if (built.plants.length) { const h = plant(built.plants); undo.push(() => h.remove()); }

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  if (crowds) {
    const groups: [string, typeof built.people, string][] = [['staff', built.staff, 'staff']];
    const parts = Math.ceil(built.people.length / 400), size = Math.ceil(built.people.length / Math.max(1, parts));
    for (let i = 0; i < parts; i++) groups.push([`watchers${i}`, built.people.slice(i * size, (i + 1) * size), 'spectator']);
    for (const [id, spots, style] of groups) {
      if (!spots.length) continue;
      const h = crowds.place({ id: `${SYSTEM}:${id}`, owner: 'lookdev', count: spots.length, style, inRaces: true, radius: 220, spots, fixedCount: id === 'staff' });
      if (h) undo.push(() => h.release());
    }
  }

  let dead = false, live = false;
  const seen = new Set<THREE.Material>();
  const scan = () => kit.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!m || Array.isArray(m) || seen.has(m)) return;
    seen.add(m);
    if (m.name === 'trackside-scan-road') {
      undo.push(layer(m, `raffles:${name}`, u, (src) => { const r = patchRoad(src, tier); stats.missed = r.missed; return r.src; }));
      live = true; stats.road = true;
    } else if (m.name === 'trackside-scan-solid' || m.name === 'trackside-solid') undo.push(layer(m, 'raffles-props', {}, patchProps));
  });
  scan();
  if (kit.ready) void ctx.track(kit.ready.then(() => { if (!dead) scan(); }));

  // How far inside the stretch a point on the route lies.
  const L = t.data.paths[0]!.length;
  const inside = (s: number, fade = 25) => { const r = s > L / 2 ? s - L : s; return smooth(r, -fade, 0) * (1 - smooth(r, S1 - fade, S1)); };
  const near: VehicleView[] = [];
  let blob: THREE.InstancedMesh | undefined, gain = 1;
  const update = (cam: THREE.Camera) => {
    const views = (ctx.services.get('vehicles') as VehicleService | undefined)?.views ?? [];
    const focus = race.sim.karts[race.focus];
    const g = focus ? 1 - (1 - HEAD_GAIN) * inside(focus.s, 40) : 1;
    if (g !== gain) { kartLamps.head = gain = g; u.tmBeam.value.w = 1 / g; }
    if (!live) return;
    blob ??= race.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined;
    near.length = 0;
    for (const v of views) {
      const k = v?.state.kart;
      if (!k || !v.root.visible || k.route !== 'main' || k.s > S1 - 12 || k.mode === 'water' || k.mode === 'wall' || k.mode === 'rail' || k.mode === 'glide') continue;
      if (v.root.position.distanceToSquared(cam.position) < REACH * REACH) near.push(v);
    }
    if (near.length > tier.karts) near.sort((a, b) => a.root.position.distanceToSquared(cam.position) - b.root.position.distanceToSquared(cam.position));
    const D = u.tmKart.value, night = env.night;
    let cx = 0, cz = 0, m = 0;
    for (let i = 0; i < Math.min(near.length, tier.karts); i++) {
      const v = near[i]!, k = v.state.kart!, W = v.anchors.wheels, e = v.root.matrixWorld.elements, p = v.root.position;
      if (blob) { blob.setMatrixAt(v.id, ZERO); blob.instanceMatrix.needsUpdate = true; }
      const air = Math.max(0, p.y - k.groundY) + Math.max(0, (v.root.children[0]?.position.y ?? 0.5) - 0.5);
      const str = (1 - smooth(air, 0.1, 1.4)) * (1 - smooth(p.distanceTo(cam.position), REACH - 12, REACH));
      const l = Math.hypot(e[0]!, e[2]!);
      if (str < 0.01 || l < 0.1) continue;
      const o = m++ * stride;
      D.set([p.x, k.groundY, p.z, str, e[0]! / l, e[2]! / l, air, v.anchors.wheelRadius || 0.24, Math.abs(W[1][0]), W[1][2], Math.abs(W[3][0]), W[3][2]], o);
      cx += p.x; cz += p.z;
      const cs = night > 0.02 ? casters(built.fixtures, p.x, k.groundY, p.z, tier.casts) : [];
      for (let j = 0; j < tier.casts; j++) { const c = cs[j]; D.set(c ? [c[0], c[1], c[2] * night, 0] : [0, 0, 0, 0], o + 12 + j * 4); }
    }
    let R = 0;
    if (m) { cx /= m; cz /= m; for (let i = 0; i < m; i++) R = Math.max(R, Math.hypot(D[i * stride]! - cx, D[i * stride + 2]! - cz) + 3.5); }
    u.tmKartN.value.set(m, R, cx, cz);
  };
  stats.ms = Math.round(performance.now() - t0);
  return {
    stats, update,
    dispose() {
      dead = true; root.removeFromParent();
      if (gain !== 1) kartLamps.head = 1;
      for (const f of undo.splice(0).reverse()) f();
    },
  };
}
