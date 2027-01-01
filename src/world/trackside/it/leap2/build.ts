// Assembles the night launch or the skyway climb and retires what it replaces.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { addClearance } from '../../../vegetation/core/api';
import type { Ctx } from '../../ctx';
import { cutTriangles } from '../../cut';
import type { Geo } from '../../geo';
import type { Trackside } from '../../types';
import { Batch, type Piece } from '../stunts/batch';
import { paintNight } from './art';
import { bayPlan } from './bay';
import { SYSTEM, VARIANTS, type Variant } from './flag';
import { Works, type Lamp, type Surround } from './kit';
import { nightShader } from './shader';
import { skywayPlan } from './skyway';

type Kind = 'solid' | 'sign' | 'fence' | 'shade' | 'fx';
const PREFIX: Record<Kind, string> = { solid: 'trackside-feature', sign: 'trackside-sign', fence: 'trackside-fence', shade: 'trackside-shade', fx: 'trackside-fx' };

export interface Live { stats: Record<string, unknown>; show(v: string): Record<string, unknown>; update(): void; dispose(): void }
interface Built { root: THREE.Group; batches: { b: Batch; k: Kind }[]; crew: CrowdHandle | null; claim: (on: boolean) => void; stats: Record<string, unknown> }

export function build(ctx: WorldContext, race: RaceSession, t: Track, kit: Trackside, K: Ctx, mode: Variant | 'dev'): Live {
  const hi = K.tier >= 2, garden = t.data.id === 'supertree-loop';
  const env: Surround = {
    ground(x, z) { const g = ctx.world.groundHeight(x, z), m = kit.madeGround?.(x, z) ?? -Infinity; return Math.max(g, m); },
    water: (x, z) => kit.site?.waterAt?.(x, z) ?? null,
    blocked: (x, z, r) => !!kit.site?.inBuilding?.(x, z, r),
    causeway: !!race.root.getObjectByName('lookdev-stretch-causeway'),
  };
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre) && (o as THREE.Mesh).isMesh) return o as THREE.Mesh; return null; };
  const src: Record<Kind, THREE.Mesh | null> = { solid: find(PREFIX.solid) ?? find('trackside-solid'), sign: find(PREFIX.sign), fence: find(PREFIX.fence), shade: find(PREFIX.shade), fx: find(PREFIX.fx) };
  if (!src.solid) throw new Error('no kit material');
  const plan = garden ? skywayPlan(t, K, env) : bayPlan(t, K, env);
  if (!plan) throw new Error('nothing to build');
  const art = paintNight(K.atlas, garden);
  const patched = new Set<THREE.Material>();
  const patch = (m: THREE.Material) => {
    if (patched.has(m)) return; patched.add(m);
    extendMaterial(m, { id: `it-leap2:${t.data.id}`, order: 2010, apply: (s) => { s.fragmentShader = nightShader(s.fragmentShader, plan.tint, plan.gain); } });
  };

  let retired: (() => void)[] | null = null;
  const retire = (on: boolean) => {
    if (on === !!retired) return;
    if (!on) { for (const f of retired!.reverse()) f(); retired = null; return; }
    const undo: (() => void)[] = (retired = plan.cuts.map((c) => kit.cut!(c)));
    for (const { name, cut } of plan.own) kit.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name === name) { const r = cutTriangles(m.geometry, cut); if (r) undo.push(r.undo); }
    });
  };

  const sets = new Map<string, Built>();
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const make = (v: Variant): Built => {
    const t0 = performance.now();
    const w = new Works(v, art, hi, plan.look(v));
    plan.build(w);
    const root = new THREE.Group(); root.name = `${SYSTEM}-${v}`;
    const batches: Built['batches'] = [];
    let tris = 0, far = 0;
    const groups: Record<Kind, Piece[]> = { solid: [], sign: [], fence: [], shade: [], fx: [{ near: w.fx }] };
    for (const p of w.parts.values()) {
      light(p.near, w.lamps, w.fill); light(p.far, w.lamps, w.fill); light(p.sign, w.lamps, 0.6);
      tris += p.near.triangles; far += p.far.triangles;
      groups.solid.push({ near: p.near, far: p.far });
      groups.sign.push({ near: p.sign }); groups.fence.push({ near: p.fence }); groups.shade.push({ near: p.shade });
    }
    const [near, limit] = plan.reach;
    const reach: Record<Kind, [number, number]> = { solid: [hi ? near * 1.6 : near, limit], sign: [300, 300], fence: [180, 180], shade: [120, 120], fx: [limit, limit] };
    for (const k of Object.keys(groups) as Kind[]) {
      const s = src[k];
      if (!s || !groups[k].some((p) => p.near.idx.length)) continue;
      const b = new Batch(groups[k], s.material as THREE.Material, ...reach[k]);
      const m = b.mesh;
      m.name = `${SYSTEM}-${k}`; m.matrixAutoUpdate = false; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder;
      m.castShadow = k === 'solid' && hi && !!ctx.quality.shadows; m.userData.shadowCascades = 2;
      m.userData.bake = { exclude: true }; m.userData.noReflection = true;
      root.add(m); batches.push({ b, k });
    }
    const undo: (() => void)[] = [], owner = `${SYSTEM}:${v}`;
    const claim = (on: boolean) => {
      for (const f of undo.splice(0).reverse()) f();
      if (!on) return;
      w.clear.forEach((c, i) => {
        if (crowds) undo.push(crowds.suppress(`${owner}:${i}`, { ring: c.ring, minY: c.y - 3, maxY: c.y + 20 }));
        const h = addClearance({ polygon: c.ring, affects: c.trees ? 'all' : 'understory', clearGrass: false, margin: 0.3, yMin: c.y - 4, yMax: c.y + 30 });
        undo.push(() => h.remove());
      });
    };
    const crew = crowds && w.crew.length ? crowds.place({ id: `${owner}:crew`, owner: 'tracks', count: w.crew.length, style: 'staff', fixedCount: true, spots: w.crew, inRaces: true, radius: 200, lighting: { indoor: 0, skyVis: 1, irradiance: [0.9, 0.85, 0.78] } }) : null;
    return { root, batches, crew, claim, stats: { variant: v, tris, far, parts: w.parts.size, crew: w.crew.length, buildMs: Math.round(performance.now() - t0) } };
  };

  const host = new THREE.Group(); host.name = SYSTEM; host.userData.perfLayer = 'tracks'; host.userData.noReflection = true;
  kit.group.add(host);
  let cur: Built | null = null;
  const cam = new THREE.Vector3();
  const live: Live = {
    stats: {},
    show(v) {
      const pick = (VARIANTS as readonly string[]).includes(v) ? (v as Variant) : null;
      if (cur && cur.stats.variant === pick) return live.stats;
      if (cur) { cur.root.visible = false; cur.crew?.setVisible?.(false); cur.claim(false); }
      cur = null;
      if (pick) {
        cur = sets.get(pick) ?? null;
        if (!cur) { cur = make(pick); sets.set(pick, cur); host.add(cur.root); }
        cur.root.visible = true; cur.crew?.setVisible?.(true); cur.claim(true);
      }
      retire(!!pick);
      live.update();
      return (live.stats = cur ? { ...cur.stats, near: cur.batches[0]?.b.near ?? 0 } : { variant: 'off' });
    },
    update() {
      if (!cur) return;
      host.visible = kit.isLayerVisible('feature');
      ctx.camera.getWorldPosition(cam);
      for (const { b, k } of cur.batches) {
        const m = src[k]!.material as THREE.Material;
        if (k === 'solid') patch(m);
        b.mesh.material = m; b.update(cam);
      }
    },
    dispose() {
      for (const b of sets.values()) { b.crew?.release(); b.claim(false); for (const { b: q } of b.batches) q.mesh.geometry.dispose(); }
      sets.clear(); cur = null; retire(false); host.removeFromParent();
    },
  };
  try { live.show(mode === 'dev' ? '0' : mode); } catch (e) { live.dispose(); throw e; }
  return live;
}

/** Bakes the light of the structures' own fittings into their vertices. */
function light(g: Geo, lamps: Lamp[], fill: number) {
  const P = g.pos.a, N = g.nrm.a, L = g.lit.a, box = new THREE.Box3(), v = new THREE.Vector3();
  if (!g.count) return;
  for (let i = 0; i < g.count; i++) box.expandByPoint(v.fromArray(P, i * 3));
  const ls = lamps.filter((l) => box.distanceToPoint(v.set(...l.p)) < l.r);
  for (let i = 0; i < g.count; i++) {
    let e = 0;
    for (const l of ls) {
      const dx = l.p[0] - P[i * 3]!, dy = l.p[1] - P[i * 3 + 1]!, dz = l.p[2] - P[i * 3 + 2]!, d2 = dx * dx + dy * dy + dz * dz, r2 = l.r * l.r;
      if (d2 > r2) continue;
      const ndl = (dx * N[i * 3]! + dy * N[i * 3 + 1]! + dz * N[i * 3 + 2]!) / (Math.sqrt(d2) || 1);
      e += l.k * (1 - d2 / r2) * (1.8 * Math.exp((-6 * d2) / r2) + 0.1) * (0.2 + 0.8 * Math.max(0, ndl));
    }
    L[i * 2] = fill + 1.6 * (1 - Math.exp(-e * 0.8));
  }
}
