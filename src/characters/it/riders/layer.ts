/** Draws the passengers and crew of nearby river boats as fitted bodies. */
import { nearChosen } from '../../../perf/mem/crowds/near';
import { ownAtlases } from '../../../perf/mem/crowds/peds';
import { freeMesh } from '../../../perf/mem/crowds/free';
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { budgetTier, type BudgetTier } from '../../../perf/budgets';
import { prewarm, prewarmBlock } from '../../../perf/precompile';
import { env } from '../../../render/lighting/shared';
import { loadAtlas } from '../../trial/r2/textures';
import { hold, sample, type Baked } from '../pedfit/acts';
import { decode, PACK, type Manifest } from '../pedfit/format';
import { lent } from '../pedfit/lend';
import { tailor } from '../pedfit/posture';
import { bakeRide, ride, SEAT } from './acts';
import { Riders } from './batch';
import { castOf, planBoat, type Hull, type Mix, type Rider, type Stock } from './plan';
import { DeckShade } from './shade';

interface Plan { dist: [number, number, number]; max: [number, number]; tris: number; shadows: number }
const PLANS: Record<BudgetTier, Plan> = {
  low: { dist: [0, 12, 50], max: [0, 12], tris: 30000, shadows: 0 },
  medium: { dist: [9, 26, 110], max: [6, 40], tris: 110000, shadows: 12 },
  high: { dist: [12, 32, 130], max: [10, 50], tris: 150000, shadows: 16 },
  ultra: { dist: [15, 38, 150], max: [14, 60], tris: 190000, shadows: 20 },
  cinematic: { dist: [20, 45, 180], max: [24, 80], tris: 260000, shadows: 30 },
};

export interface Tune extends Mix {
  /** Daylight under the roof, sun through the openings, sky kept under the roof, cabin lamps. */
  light: number; sun: number; sky: number; lamps: number;
  gain: number; sat: number;
  /** Draw after dark too. */
  night: number;
}
export const TUNE: Tune = { fill: 0.72, deck: 3.5, lively: 1, lift: 0.08, colour: 0.55, light: 1.7, sun: 0.9, sky: 0.45, lamps: 0.3, gain: 1.05, sat: 1.05, night: 1 };

const HULLS: Record<string, Hull> = { 'boats-near': 'bumboat', 'boats-mid': 'bumboat', 'cats-near': 'catamaran', 'cats-mid': 'catamaran', 'river-boats-near': 'bumboat', 'river-boats-mid': 'bumboat' };
/** Least occupancy that clears every baked figure from a hull. */
const CLEAR = 2;

interface Source { mesh: THREE.InstancedMesh; hull: Hull; stock: Stock[]; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute }
interface Boat { src: Source; i: number; d: number; seed: number; load: number; fade: number; lamps: number; moored: boolean; m: THREE.Matrix4 }
interface Crew { list: (Rider & { baked: Baked })[]; seen: number }

const shown = (o: THREE.Object3D | null) => { for (; o; o = o.parent) { if (!o.visible) return false; if ((o as THREE.Scene).isScene) return true; } return false; };

export async function loadLayer(ctx: WorldContext) {
  const capture = !!ctx.params?.manual;
  let own: THREE.Texture[] = [], bytes = 0;
  await nearChosen(ctx);
  let L = lent.get(ctx);
  const borrowed = !!L;
  if (!L) {
    const man = await assetIO.tryJson<Manifest>(`${PACK}/pedfit.json`);
    if (!man || man.v !== 1 || !man.people?.length) return null;
    const [bin, alb, msk] = await Promise.all(['pedfit.bin', 'pedfit.webp', 'mask.webp'].map((f) => assetIO.read(`${PACK}/${f}`)));
    // Passengers are seldom seen up close, so a copy of our own is kept at half size.
    const k = ownAtlases(ctx);
    const [geo, A, M] = await Promise.all([decode(man, bin!), loadAtlas(ctx.renderer, alb!, true, k.raw, k.scale, false, k.half), loadAtlas(ctx.renderer, msk!, false, false, k.scale, false, k.half)]);
    tailor(man, geo);
    own = [A.tex, M.tex]; bytes = A.bytes + M.bytes;
    L = { man, geo, map: A.tex, mask: M.tex };
  }
  const { man } = L, geo = L.again ? await L.again() : L.geo, people = man.people, cast = castOf(people);
  let plan = PLANS[budgetTier(ctx.quality)], shadows = ctx.quality.shadows;
  const R = new Riders(man, geo, L.map, L.mask, 320, plan.tris > 150000 ? 300000 : 180000), batch = R.batch;
  freeMesh(geo, 'riders'); batch.settle();
  const root = new THREE.Group(); root.name = 'characters-riders-root'; root.userData.surface = true;
  const shade = new DeckShade(48);
  root.add(batch.mesh, shade.mesh); ctx.cityRoot.add(root);
  if (!capture && !prewarmBlock(ctx)) await prewarm(batch.mesh, { timeoutMs: 3000 }).catch(() => null);

  const topLum = people.map((p) => 0.2126 * p.topLin[0] + 0.7152 * p.topLin[1] + 0.0722 * p.topLin[2]);
  const pose = new Float32Array(22 * 8), tuck = [0, 0], col = new THREE.Color();
  const crews = new Map<number, Crew>();
  let sources: Source[] = [], T: Tune = { ...TUNE }, frame = 0, cpu = 0, scanAt = -1e9, boatsNow = 0, cleared = 0;
  const per = [0, 0, 0];
  const pool: Boat[] = [], list: Boat[] = [];
  const cam = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), O = new THREE.Vector3(), Ld = new THREE.Vector3(), Qi = new THREE.Quaternion();
  const frustum = new THREE.Frustum(), VP = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.3);

  const put = (o: number, a: number, b: number, c: number, d: number) => { const D = batch.inst; D[o] = a; D[o + 1] = b; D[o + 2] = c; D[o + 3] = d; };
  const tune = (t: Partial<Tune> = {}) => {
    const was = T; T = { ...TUNE, ...t };
    R.cabin.value.set(T.light, T.sun, T.sky, T.lamps); R.look.value.x = T.gain; R.look.value.y = T.sat;
    if (was.fill !== T.fill || was.deck !== T.deck || was.lively !== T.lively || was.lift !== T.lift || was.colour !== T.colour) crews.clear();
  };
  tune();

  const take = (o: THREE.Object3D) => {
    const hull = HULLS[o.name], mesh = o as THREE.InstancedMesh;
    if (!hull || !mesh.isInstancedMesh) return;
    const g = mesh.geometry, stock = g.userData.aboard as Stock[] | undefined;
    if (stock?.length) sources.push({ mesh, hull, stock, a: g.getAttribute('aInst') as THREE.InstancedBufferAttribute, b: g.getAttribute('aInst2') as THREE.InstancedBufferAttribute });
  };
  let moored: THREE.Object3D | null = null, sought: object | null = null, tries = 0;
  const scan = () => {
    sources = [];
    ctx.cityRoot.children.find((o) => o.name === 'traffic')?.children.find((o) => o.name === 'marine')?.children.forEach(take);
    // Boats moored along a course.
    const race = ctx.race;
    if (race !== sought) { sought = race; moored = null; tries = 0; }
    if (race && !moored && tries++ < 5) moored = race.root.getObjectByName('river-run-boats') ?? null;
    moored?.children.forEach(take);
  };
  /** Gives the baked figures back. */
  const restore = () => {
    for (const s of sources) {
      let any = false;
      for (let i = 0; i < s.mesh.count; i++) if (s.b.getX(i) === CLEAR) { s.b.setX(i, 0); any = true; }
      if (any) s.b.needsUpdate = true;
    }
    cleared = 0;
  };
  const crewOf = (b: Boat) => {
    const key = Math.floor(b.seed * 16777216) * 4 + (b.src.hull === 'catamaran' ? 1 : 0) + (b.moored ? 2 : 0);
    let c = crews.get(key);
    if (!c) {
      // Both levels of a hull share one plan, laid out against the fuller one.
      const full = sources.find((s) => s.hull === b.src.hull && s.mesh.name.endsWith('near') && s.stock.length > 1) ?? b.src;
      c = { list: planBoat(b.src.hull, b.seed, b.load, full.stock, people, cast, T, b.moored).map((r) => ({ ...r, baked: bakeRide(r.act, r.flip) })), seen: frame };
      crews.set(key, c);
    }
    c.seen = frame;
    return c.list;
  };

  const draw = (time: number) => {
    frame++;
    if (time - scanAt > 2 || time < scanAt || ctx.race !== sought || (!sources.length && (frame & 15) === 0)) { scanAt = time; scan(); }
    const camera = ctx.camera; camera.updateMatrixWorld();
    cam.setFromMatrixPosition(camera.matrixWorld);
    frustum.setFromProjectionMatrix(VP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    batch.begin(cam.x, cam.y, cam.z); shade.begin(); per.fill(0); list.length = 0; boatsNow = 0;
    const lamps = THREE.MathUtils.smoothstep(ctx.env.night, 0.08, 0.6);
    R.lamp.value.set(Math.min(1.6, 4.2 / Math.max(1, env.baseExposure || 1)), 0, 0, lamps);
    const on = api.enabled && !batch.broken && (T.night > 0 || lamps < 0.5) && ctx.inCity && ctx.surfaceVisible !== false;
    if (!on) { if (cleared) restore(); R.end(); shade.end(); return; }
    const race = !!ctx.race && ctx.race.sim.config.mode !== 'spectate';
    const reach = plan.dist[2] * (race ? 0.6 : 1), allow = plan.tris * (race ? 0.5 : 1);
    for (const s of sources) {
      const n = s.mesh.count;
      if (!n || !shown(s.mesh)) continue;
      s.mesh.updateWorldMatrix(true, false);
      for (let i = 0; i < n; i++) {
        const k = list.length, b = (pool[k] ??= { src: s, i, d: 0, seed: 0, load: 0, fade: 0, lamps: 0, moored: false, m: new THREE.Matrix4() });
        b.m.fromArray(s.mesh.instanceMatrix.array, i * 16).premultiply(s.mesh.matrixWorld);
        const e = b.m.elements, d = Math.hypot(e[12]! - cam.x, e[13]! - cam.y, e[14]! - cam.z);
        if (d > reach + (s.b.getX(i) === CLEAR ? 8 : 0)) { if (s.b.getX(i) === CLEAR) { s.b.setX(i, 0); s.b.needsUpdate = true; } continue; }
        b.src = s; b.i = i; b.d = d; b.seed = s.a.getX(i); b.fade = s.a.getZ(i); b.lamps = s.a.getW(i);
        b.moored = s.b.getZ(i) < 0.5;
        b.load = b.moored ? Math.max(s.b.getW(i), 0.6 + 0.4 * ((b.seed * 23.7) % 1)) : s.b.getW(i);
        list.push(b);
      }
    }
    list.sort((a, b) => a.d - b.d);
    let casters = 0;
    const sun = shadows ? 0.8 * (1 - Math.min(1, env.overcast * 1.5)) * (1 - Math.min(1, lamps * 2)) * THREE.MathUtils.smoothstep(env.lightDir.y, 0.08, 0.3) : 0;
    const t = time % 3600;
    if (batch.proven) for (const b of list) {
      const riders = crewOf(b), cat = b.src.hull === 'catamaran';
      // A boat is taken whole or left to its baked figures.
      const far = b.d > 60, take = far ? Math.ceil(riders.length * 0.7) : riders.length;
      if (batch.tris + take * 330 > allow * 1.25 || batch.n + take > batch.cap) {
        if (b.src.b.getX(b.i) === CLEAR) { b.src.b.setX(b.i, 0); b.src.b.needsUpdate = true; }
        continue;
      }
      if (b.src.b.getX(b.i) !== CLEAR) { b.src.b.setX(b.i, CLEAR); b.src.b.needsUpdate = true; }
      cleared++; boatsNow++;
      b.m.decompose(O, Q, S);
      Ld.copy(env.lightDir).applyQuaternion(Qi.copy(Q).invert());
      const fall = 1 / Math.max(Ld.y, 0.4), sx = -Ld.x * fall, sz = -Ld.z * fall;
      const ox = O.x, oy = O.y, oz = O.z, crowd = Math.min(1, riders.length / 22);
      for (let k = 0; k < take; k++) {
        const r = riders[k]!;
        ball.center.set(r.x, r.y + 0.9, r.z).applyMatrix4(b.m);
        if (!frustum.intersectsSphere(ball)) continue;
        const d = ball.center.distanceTo(cam);
        const set = r.inside && !cat ? R.busts[r.body]! : batch.bodies[r.body]!;
        // People on the open deck are seen whole, so they keep detail longer.
        const dd = r.inside ? d : d * 0.8;
        let lvl = dd < plan.dist[0] && per[0]! < plan.max[0] ? 0 : dd < plan.dist[1] && per[1]! < plan.max[1] ? 1 : 2;
        if (lvl < 2 && batch.tris > allow) lvl = 2;
        const piece = set[lvl]!;
        if (!batch.fits(piece)) break;
        per[lvl]!++;
        const p = people[r.body]!, a = ride(r.act);
        sample(r.baked, t * r.pace + r.clock, pose, tuck);
        for (let j = 0; j < 3; j++) { pose[(5 + j) * 8 + 4]! -= p.shoulder; pose[(8 + j) * 8 + 4]! += p.shoulder; }
        if (a.right && lvl < 2) hold(pose, a.right, undefined);
        const o = batch.open(pose, tuck[0]!, tuck[1]!);
        put(o, r.x, r.y, r.z, r.yaw); put(o + 4, r.scale, b.fade, 0, r.gain);
        put(o + 8, 0, 0, 0, r.seat ? r.seat / r.scale - SEAT : 0);
        put(o + 12, r.dye[0], r.dye[1], r.dye[2], r.dye[3]); put(o + 16, 0, 0, 0, 0);
        put(o + 20, 1, topLum[r.body]!, p.hem > 0 ? (r.seat ? -1 : Math.min(0.7, Math.max(0.3, p.hem))) : 0, 0);
        R.carry(Q, ox, oy, oz, cat, r.inside ? (cat ? 0.6 : 1) : 0, b.lamps, crowd);
        batch.add(piece);
        if (lvl < 2) {
          const prop = a.right ? batch.props.get(a.right === 'phone' || a.right === 'phoneWide' ? 'handset' : a.right) : a.lap ? batch.props.get('lapBag') : undefined;
          if (prop) { col.setHex(r.tint); put(o + 24, col.r, col.g, col.b, 0); put(o + 28, col.r, col.g, col.b, 0); batch.add(prop); }
        }
        if (!r.inside && casters < plan.shadows && d < 45) {
          casters++;
          // Under the feet, a little ahead of the hips when seated.
          const f = r.seat ? 0.4 : 0.03;
          shade.add(Q, O, cat, r.x - Math.sin(r.yaw) * f, r.y, r.z - Math.cos(r.yaw) * f, (r.seat ? 1.0 : 1.68) * r.scale, sx, sz, sun, b.fade * Math.min(1, (45 - d) / 10));
        }
      }
    }
    R.end(); shade.end();
    if ((frame & 511) === 0) for (const [k, c] of crews) if (frame - c.seen > 1800) crews.delete(k);
  };

  let last = 0;
  const api = {
    enabled: true,
    setEnabled(on: boolean) { api.enabled = on; draw(last); },
    tune(t: Partial<Tune> = {}) { tune(t); draw(last); },
    plan(p: Partial<Plan>) { plan = { ...plan, ...p }; },
    get values() { return { ...T }; },
    stats: () => ({ boats: boatsNow, figures: batch.n, triangles: batch.tris, perLod: [...per], sources: sources.length, borrowed, textureMB: +(bytes / 1048576).toFixed(2), geometryMB: +(batch.bytes / 1048576).toFixed(2), cpuMs: +cpu.toFixed(3), proven: batch.proven, broken: batch.broken }),
    list: () => list.map((b) => ({ hull: b.src.hull, d: b.d, seed: b.seed, riders: crewOf(b).map((r) => ({ id: people[r.body]!.id, act: r.act, x: r.x, z: r.z })) })),
  };
  (globalThis as { __riders?: unknown }).__riders = api;

  return {
    get stale() { return borrowed && lent.get(ctx) !== L; },
    update(f: FrameInfo) { const t0 = performance.now(); last = f.time; draw(last); cpu += (performance.now() - t0 - cpu) * 0.05; },
    setQuality(q: QualitySettings) { plan = PLANS[budgetTier(q)]; shadows = q.shadows; },
    dispose() {
      restore(); R.dispose(); shade.dispose(); root.removeFromParent(); for (const t of own) t.dispose(); crews.clear();
      const g = globalThis as { __riders?: unknown }; if (g.__riders === api) delete g.__riders;
    },
  };
}
