/** Race spectators with several photographed angles and a calm and a hot pose each. */
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import type { QualitySettings } from '../../../core/quality';
import type { WorldContext } from '../../../core/world-types';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { FAR_LIGHT_PARS, farLightPars } from '../../../world/crowds/people/farlight';
import { makeLook } from '../../../world/crowds/people/looks';
import { BODY, CLIP, FLAG, isLocomotion, MAX_ZONES, STYLES, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../world/crowds/shared/contract';
import { kidScale, kidsOn, stature } from '../../kit/kids';
import { loadVolumes, type Volumes } from '../../cast/volume';
import { createMotion } from '../motion';
import { fanShaders, NEAR_CODE, sharedContact, sharedMaterial } from '../perf/material';
import { CastPacer, PACE } from '../perf/pace';
import { fastView, NeighbourGrid, RecordCache, wrap, type FastView } from '../perf/tables';
import { newTier, pickTier, splitWindows, stepTier, type TierState } from '../perf/tiers';
import { warmFans } from '../perf/warm';
import { VSHADOW } from '../shader';
import { ACTS, askedRail, Casting, explicit, hash, isRail, rnd, roleOf, rosterFor, seated, seatedClip, supported, target, want, WANT, type Choice } from './cast';
import { trialHooks, type FigureInfo } from './hooks';
import { DMAIN, FLIGHT, FLIGHT_STD, FNORMAL, FPOST, FPOST_FAR } from './shader';
import { findRail, type Rail } from './rail';
import { watchPrograms } from './guard';
import { floodZone, isRace, isSpectator, validManifest, type Manifest } from './select';
import { ATLAS_BUDGET, loadAtlases, type Loaded } from './textures';

export const DIR2 = 'characters/trial-r2/';
const NAMES = ['tPos', 'tA', 'tB', 'tC', 'tD', 'tE', 'tF', 'tG', 'tH', 'tI', 'tJ'];
const IA = NAMES.length * 4;
const CODE: Record<string, number> = { cheer: 0, fist: 1, wave: 2, leanCheer: 2, clap: 3, film: 4, lean: 6, leanFilm: 6 };
const STAFF = STYLES.indexOf('staff');

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t * t * (3 - 2 * t);
/** Dither window [lo, hi) packed into one float. */
const window_ = (lo: number, hi: number) => Math.round(lo * 255) * 2 + (hi >= 0.999 ? 1.5 : hi);

const pack6 = (c?: number[]) => (c ? c.reduce((s, v, k) => s + Math.round(Math.sqrt(clamp(v, 0, 1)) * 63) * 64 ** k, 0) * 4 : 0);

interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; attr: THREE.InstancedInterleavedBuffer; data: Float32Array; n: number; cap: number; tris: number }

function batch(nx: number, ny: number, cap: number, mat: THREE.Material, name: string): Batch {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(i / nx, j / ny, 0);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 2 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const data = new Float32Array(cap * IA);
  const attr = new THREE.InstancedInterleavedBuffer(data, IA, 1).setUsage(THREE.DynamicDrawUsage);
  NAMES.forEach((n, k) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(attr, 4, k * 4)));
  geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.receiveShadow = true;
  mesh.userData.perfLayer = 'crowds'; mesh.userData.bake = { exclude: true };
  return { mesh, geo, attr, data, n: 0, cap, tris: idx.length / 3 };
}

interface Person {
  c: Choice; kid?: boolean; sit: boolean; x: number; z: number; legacy: boolean; rail: Rail | null;
  keen: number; ph: number; sc: number; bright: number; turn: number; delay: number;
  view: number; mir: number; prev: number; prevMir: number; vx: number;
  rise: number; hot: number; goal: number; wait: number; en: number; occ: number; look: number; seen: number; occAt: number;
  lod: TierState;
  /** Cached record of a settled distant figure, the frame it was made and its fade. */
  rec: number; recAt: number; recFade: number;
  /** Last frame this person was kept ready off screen, and the fade-in of someone who waited. */
  held: number; appear: number;
}

export interface Trial2Assets { man: Manifest; roster: number; dir?: string; A_: Loaded; R_: Loaded; bytes: number; ms?: number }

/** Fetch, decode and compress one roster. null when the assets are missing. */
export async function loadTrial2(ctx: WorldContext): Promise<Trial2Assets | null> {
  const q = ctx.params?.raw, t0 = performance.now();
  let man = await assetIO.tryJson<Manifest>(DIR2 + 'figures.json');
  if (!man) return null;
  if (!validManifest(man)) throw new Error('invalid trial-r2 figures.json');
  // A large library is split over rosters; each session loads one.
  const who = ctx.params?.track ?? (ctx.params?.manual ? undefined : String(Math.floor(Math.random() * 1000)));
  let dir = DIR2, roster = rosterFor(1 + (man.rosters?.length ?? 0), who, q?.get('trialRoster'));
  if (roster > 0) {
    const alt = DIR2 + man.rosters![roster - 1], other = await assetIO.tryJson<Manifest>(alt + 'figures.json');
    if (validManifest(other)) { man = other; dir = alt; } else roster = 0;
  }
  const [ab, rb] = await Promise.all([assetIO.tryRead(dir + 'albedo.webp'), assetIO.tryRead(dir + 'relief.webp')]);
  if (!ab || !rb) return null;
  const hero = q?.get('trial') === 'hero';
  const budget = Number(q?.get('trialTexMB')) * 1048576 || ATLAS_BUDGET * ([0.6, 1, 1.5, 2][ctx.quality?.level ?? 1] ?? 1);
  const [A_, R_] = await loadAtlases(ctx.renderer, ab, rb, hero || q?.get('trialTex') === 'raw', budget);
  return { man, roster, dir, A_, R_, bytes: ab.byteLength + rb.byteLength, ms: Math.round(performance.now() - t0) };
}

export async function wrapTrial2(ctx: WorldContext, inner: CrowdRenderer, capacity: number, assets: Promise<Trial2Assets | null> = loadTrial2(ctx)): Promise<CrowdRenderer | null> {
  const q = ctx.params?.raw;
  const loaded = await assets;
  if (!loaded) return null;
  const { man, roster, A_, R_ } = loaded;
  const hero = q?.get('trial') === 'hero';
  const alb = A_.tex, rel = R_.tex;
  const [W, H] = man.size as [number, number], ppm = man.ppm;
  const zoneA = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4()), zoneB = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4(1, 0, 0, 0));
  const U = {
    tAlbedo: { value: alb }, tRelief: { value: rel },
    tTime: { value: new THREE.Vector4() }, tEye: { value: new THREE.Vector4(0, 0, 0, 1) },
    tAtlas: { value: new THREE.Vector4(ppm / W, ppm / H, man.depth[0], man.depth[1]! - man.depth[0]!) },
    tZoneA: { value: zoneA }, tZoneB: { value: zoneB },
    tTune: { value: new THREE.Vector4(Number(q?.get('trialGain') ?? 1.05), q?.get('trialGrey') ? 1 : 0, Number(q?.get('trialFill') ?? 0.8), 0) },
  };

  const SH = fanShaders(A_.format === 'bc1a', Math.max(0, Math.log2(W / 2 / (rel.image as { width: number }).width)));
  const mo = createMotion(ctx, man.people, man.views, SH);
  if (mo) { Object.assign(U, mo.uniforms); Object.assign(SH, mo.glsl, { key: SH.key + 'm' }); }
  const { vert: VERT, fpars: FPARS, fmain: FMAIN, dpars: DPARS } = SH;
  // One program for all tiers; `?trialSplit=1` restores the separate near material.
  const shared = !hero && q?.get('trialSplit') !== '1' ? sharedMaterial(U, SH) : null;
  const std = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  std.name = 'trial-fans';
  extendMaterial(std, {
    id: 'trial-fans-v2' + SH.key, uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', VERT);
      v = inject(v, 'beginnormal_vertex', 'trialPose(); objectNormal = gN;');
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
      let f = inject(s.fragmentShader, 'common', '#define TRIAL_SELF\n' + FPARS);
      f = inject(f, 'map_fragment', FMAIN);
      f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = mix(0.85, 0.55, tSkin);');
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT_STD, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST);
    },
  });
  const city = farLightPars() ?? 'varying vec3 vCityD; varying vec3 vCityF;\nvoid crowdCity(vec3 p, vec3 N, float indoor) { vCityD = vec3(0.0); vCityF = vec3(0.0); }';
  const lam = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  lam.name = 'trial-fans-far';
  extendMaterial(lam, {
    id: 'trial-fans-far-v2' + SH.key, uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', VERT + city);
      v = inject(v, 'beginnormal_vertex', 'trialPose(); objectNormal = gN; crowdCity(gP, gN, vT2.w);');
      v = inject(v, 'begin_vertex', 'transformed = gP;');
      s.vertexShader = inject(v, 'shadowmap_vertex', VSHADOW);
      let f = inject(s.fragmentShader, 'common', FAR_LIGHT_PARS + '\n' + FPARS);
      f = inject(f, 'map_fragment', FMAIN);
      f = inject(f, 'normal_fragment_maps', FNORMAL);
      f = inject(f, 'lights_fragment_begin', FLIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', FPOST_FAR);
    },
  });

  const group = new THREE.Group();
  group.name = 'trial-fans'; group.matrixAutoUpdate = false; group.userData.perfLayer = 'crowds';
  // Shell cost follows vertex count. Their depth is blurred and limbs move per pixel, so sparser grids
  // draw the same figures. `?trialLean=0` restores the dense grids and per-pixel light on solid bodies.
  const lean = !!shared && q?.get('trialLean') !== '0';
  const tiers = hero
    ? [batch(20, 40, capacity * 2, std, 'trial-near'), batch(8, 16, capacity * 2, std, 'trial-mid'), batch(3, 6, capacity + 4, lam, 'trial-far')]
    : [batch(lean ? 6 : 14, lean ? 12 : 28, 200, shared ?? std, 'trial-near'), batch(4, 8, 600, shared ?? lam, 'trial-mid'), batch(2, lean ? 2 : 4, capacity + 4, shared ?? lam, 'trial-far')];
  const reach = hero ? [45, 90] : [22, 50];
  const most = hero ? [capacity, capacity] : [120, 400];
  for (const t of tiers) group.add(t.mesh);

  const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const caster = batch(2, 4, 160, none, 'trial-shadow');
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = inject(inject(s.vertexShader, 'common', VERT), 'begin_vertex', 'trialPose(); transformed = gP;');
    s.fragmentShader = inject(inject(s.fragmentShader, 'common', DPARS), 'alphatest_fragment', DMAIN);
  };
  dm.customProgramCacheKey = () => 'trial-fans-depth-v2' + SH.key;
  const sphere = (caster.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40));
  Object.assign(caster.mesh, { customDepthMaterial: dm, castShadow: true, receiveShadow: false, frustumCulled: true });
  caster.mesh.userData.shadowCascades = 1;
  caster.mesh.onBeforeRender = () => { caster.geo.instanceCount = 0; };
  caster.mesh.onAfterRender = () => { caster.geo.instanceCount = caster.n; };
  if (ctx.services?.get<any>('render')?.pipeline?.systems?.some((x: { name: string }) => x.name === 'sun'))
    caster.mesh.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(caster.mesh);
  group.add(caster.mesh);

  const BC = 400;
  const bgeo = new THREE.InstancedBufferGeometry();
  bgeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  bgeo.setIndex([0, 2, 1, 0, 3, 2]);
  const lent = sharedContact(inner.object), BS = lent ? 8 : 4;
  const bdata = new Float32Array(BC * BS);
  const battr = new THREE.InstancedInterleavedBuffer(bdata, BS, 1).setUsage(THREE.DynamicDrawUsage);
  bgeo.setAttribute('bPos', new THREE.InterleavedBufferAttribute(battr, 4, 0));
  if (lent) {
    bgeo.setAttribute('bAux', new THREE.InterleavedBufferAttribute(battr, 4, 4));
    for (let i = 0; i < BC; i++) { bdata[i * 8 + 4] = bdata[i * 8 + 5] = 0.42; }
  }
  const bmat = lent ?? new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec4 bPos; varying vec3 vB; void main(){ vB = vec3(position.xz, bPos.w); gl_Position = projectionMatrix * viewMatrix * vec4(bPos.xyz + vec3(position.x * 0.42, 0.015, position.z * 0.42), 1.0); }',
    fragmentShader: 'varying vec3 vB; void main(){ float a = clamp(1.0 - length(vB.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * (3.0 - 2.0 * a) * vB.z); }',
  });
  const blobs = new THREE.Mesh(bgeo, bmat);
  blobs.frustumCulled = false; blobs.matrixAutoUpdate = false; blobs.renderOrder = -1; blobs.visible = false; blobs.userData.perfLayer = 'crowds';
  group.add(blobs);

  const F = man.people, V: FastView[] = [];
  // Solid bodies for the nearest few stream in behind the relief figures.
  let solid: Volumes | null = null, gone = false;
  const dropSolid = (err: unknown) => { console.warn('[characters] solid spectators unavailable', err); solid?.dispose(); solid = null; };
  loadVolumes(ctx, (loaded.dir ?? DIR2).slice(DIR2.length), F, { tTime: U.tTime, tEye: U.tEye, tZoneA: U.tZoneA, tZoneB: U.tZoneB, tTune: U.tTune }, hero, mo ? mo.uniforms.mTune.value.x : -1)
    .then((v) => { if (!v) return; if (gone) v.dispose(); else { solid = v; group.add(v.mesh); watchPrograms([v.mesh], dropSolid); } })
    .catch(dropSolid);
  const hasSit = F.some((f) => f.kind === 'sit'), hasStand = F.some((f) => f.kind === 'stand');
  const casting = new Casting(F);
  casting.heights = F.map((f) => stature(f, man.views[f.v]!.h));
  const base = F.map((f) => pack6(f.top));
  const dens = F.map((f) => Math.round(((f.ppm ?? ppm) / ppm) * 200));
  F.forEach((f, i) => { for (let k = f.v; k < f.v + 2 * f.n; k++) V[k] = fastView(man!.views[k]!, W, H, (ppm * dens[i]!) / 200); });
  const rails = F.map(isRail);
  const variants = new Map<number, number>();
  const variant = (b: CrowdBuffer, i: number) => {
    const k = b.seed[i]! * 64 + b.style[i]! * 4 + b.body[i]!;
    let v = variants.get(k);
    if (v === undefined) { v = makeLook(b.seed[i]!, b.style[i]!, b.body[i]!, true).idle ?? -1; variants.set(k, v); }
    return v;
  };

  const people = new Map<number, Person>();
  const hidden = new Float32Array(capacity), taken = new Int32Array(capacity);
  let order = new Float64Array(capacity);
  const grid = new NeighbourGrid(1.5), cache = new RecordCache(IA);
  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.4), cam = new THREE.Vector3();
  // Further views in split screen.
  const more: { fr: THREE.Frustum; cam: THREE.Vector3 }[] = [];
  let nMore = 0;
  const stats: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0] };
  const info = {
    on: true, version: 2, figures: 0, draws: 0, triangles: 0, perTier: [0, 0, 0], casters: 0, cpuMs: 0, cast: F.length, roster, views: V.length,
    cheering: 0, blending: 0, leaning: 0, risen: 0, textureMB: +((A_.bytes + R_.bytes) / 1048576).toFixed(1), format: A_.format,
    downloadKB: Math.round(loaded.bytes / 1024), tune: U.tTune.value, failed: '', loadMs: loaded.ms ?? 0,
    /** Buffer slots drawn here last frame. */
    slots: () => Array.from(taken.subarray(0, nTaken)),
    /** Debug: force every figure's pose weight (-1 off) or turn every body by this many radians. */
    force: -1, spin: 0,
    /** Debug: tier distances, figures crossfading between tiers, state of shader warming. */
    reach, fading: 0, warm: 'off',
    kids: kidsOn(q?.get('trialKids')), kidsDrawn: 0,
    /** People in view waiting to be cast, and everyone whose casting is kept. */
    waiting: 0, known: 0,
    list: () => [...people].filter(([, p]) => p.seen === frame).map(([uid, p]) => ({ uid, id: F[p.c.fig]!.id, person: F[p.c.fig]!.person, col: p.c.col, x: p.x, z: p.z, view: p.view, hot: p.hot })),
  };
  (globalThis as any).__trial = info;
  let pace = 0, passing = 0;
  let frame = 0, shadows = ctx.quality?.shadows ?? true, level = ctx.quality?.level ?? 1, gridAt = -99, nTaken = 0, flood = 0;
  const fail = (why: unknown) => {
    if (info.failed) return;
    info.failed = String(why); info.on = false; group.visible = false;
    console.warn('[characters] trial spectators off, using the stock crowd:', why);
  };
  watchPrograms(tiers.map((t) => t.mesh), fail);

  const eligible = (b: CrowdBuffer, i: number) => {
    const c = b.clip[i]!;
    if ((b.body[i] === BODY.child && !info.kids) || b.flags[i]! & FLAG.umbrella || isLocomotion(c) || b.speed[i]! > 0.05 || !isSpectator(b, i, flood) || !supported(b, i)) return false;
    if (!(seated(b, i) ? hasSit : hasStand)) return false;
    return !trialHooks.skip?.(b, i);
  };

  let front = false, seatedBy = 0;
  const occlusion = (b: CrowdBuffer, i: number) => {
    const x = b.x[i]!, z = b.z[i]!, y = b.y[i]!, fx = -Math.sin(b.heading[i]!), fz = -Math.cos(b.heading[i]!);
    let o = 0, beside = 0;
    front = true; seatedBy = 0;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const l = grid.at(x + a * 1.5, z + c * 1.5);
      for (const j of l) {
        if (j === i || Math.abs(b.y[j]! - y) > 1.2) continue;
        const dx = b.x[j]! - x, dz = b.z[j]! - z, d = Math.sqrt(dx * dx + dz * dz);
        if (d > 1.8 || d < 1e-3) continue;
        if (seated(b, j)) seatedBy++;
        const ahead = dx * fx + dz * fz;
        if (ahead > 0.35 && Math.abs(dx * fz - dz * fx) < 0.8) front = false;
        else if (Math.abs(ahead) < 0.4) beside++;
        o += (1 - d / 1.8) * (0.45 + 0.55 * Math.max(0, ahead / d) + (b.y[j]! > y + 0.1 ? -0.2 : 0));
      }
    }
    // Only rows along a barrier count as a front row.
    front &&= beside > 0;
    return Math.min(1, 0.15 + o * 0.9);
  };

  const cast = (b: CrowdBuffer, i: number, sit: boolean) => {
    // Someone first seen on their feet among seated neighbours has got up from a seat.
    if (!sit && casting.hasPairs && (seatedClip(b.prevClip[i]!) || (seatedBy >= 2 && b.seat[i]! > 0.05)))
      return { c: casting.choose(b.uid[i]!, b.body[i]!, false, 'risen', b.x[i]!, b.z[i]!, b.party?.[i] ?? 0), legacy: false, rail: null };
    if (b.body[i] === BODY.child) {
      // Stand-ins stay off the rail, which a shortened figure can't reach.
      const role = roleOf(b, i, -1, false) === 'film' ? 'film' : 'fan';
      return { c: casting.choose(b.uid[i]!, BODY.child, sit, role, b.x[i]!, b.z[i]!, b.party?.[i] ?? 0), legacy: false, rail: null };
    }
    const asked = askedRail(b, i);
    const rail = !sit && !asked && front && b.zone[i]! > 0 ? findRail(ctx.race?.track, b.x[i]!, b.y[i]!, b.z[i]!) : null;
    const v = b.clip[i] === CLIP.cheer && !sit && !explicit(b, i) ? variant(b, i) : -1;
    const role = roleOf(b, i, v, !!rail);
    return { c: casting.choose(b.uid[i]!, b.body[i]!, sit, role, b.x[i]!, b.z[i]!, b.party?.[i] ?? 0), legacy: v === 4, rail };
  };

  const enlist = (b: CrowdBuffer, i: number, sit: boolean, seen: number): Person => {
    const uid = b.uid[i]!;
    pacer.start();
    const occ = occlusion(b, i);
    const P: Person = { ...cast(b, i, sit), sit, x: b.x[i]!, z: b.z[i]!, keen: rnd(uid, 8), ph: rnd(uid, 4), sc: 0.96 + 0.08 * rnd(uid, 3), bright: 0.9 + 0.18 * rnd(uid, 5), turn: (rnd(uid, 1) - 0.5) * 0.5, delay: 0.05 + 0.35 * rnd(uid, 9), view: 0, mir: 1, prev: 0, prevMir: 1, vx: 1, rise: 1, hot: 0, goal: 0, wait: 0, en: 0, occ, look: b.lookYaw[i]!, seen, occAt: frame, lod: newTier(), rec: -1, recAt: -1, recFade: 0, held: frame, appear: 1 };
    if (b.body[i] === BODY.child) { P.kid = true; P.sc = kidScale(rnd(uid, 21), casting.heights[P.c.fig]!); }
    people.set(uid, P);
    pacer.stop();
    return P;
  };

  /** Casts a few people near the camera who are out of view, so a turn or a cut finds them ready. */
  let scan = 0;
  const castAhead = (b: CrowdBuffer, n: number, far: number) => {
    const r2 = (far + PACE.margin) ** 2;
    for (let k = Math.min(n, PACE.scan); k > 0; k--) {
      if (scan >= n) scan = 0;
      const i = scan++, dx = b.x[i]! - cam.x, dz = b.z[i]! - cam.z;
      if (dx * dx + dz * dz > r2) continue;
      const P = people.get(b.uid[i]!);
      if (P) { P.held = frame; continue; }
      if (b.fade[i]! <= 0.01 || !eligible(b, i)) continue;
      if (!pacer.spare) { scan = i; return; }
      if (frame - gridAt > 20) { gridAt = frame; grid.build(b.x, b.z, n); }
      enlist(b, i, seated(b, i), frame - 100);
    }
  };

  /** How far to turn a photographed shell so the body stays on its world facing. */
  const turnOf = (face: number, toCam: number, yaw: number, mir: number) => clamp(wrap(face - yaw * mir - toCam), -0.6, 0.6);

  const smooth = q?.get('trialFade') !== '0', reuseFar = q?.get('trialReuse') !== '0', lastCam = new THREE.Vector3();
  // Scripted captures may take a still after one step, so they cast everyone at once unless `?trialPace=1`.
  const pacing = q?.get('trialPace'), pacer = new CastPacer(pacing === '1' || (pacing !== '0' && !hero && !ctx.params?.manual));
  const room = (t: number) => tiers[t]!.n < most[t]! && tiers[t]!.n + 4 <= tiers[t]!.cap;
  const batches = [...tiers, caster];

  const draw = (b: CrowdBuffer, f: CrowdRenderFrame): number => {
    frame++;
    for (const t of tiers) t.n = 0;
    caster.n = 0;
    solid?.begin(f.time % 3600, Math.min(f.dt, 0.1));
    info.figures = info.cheering = info.blending = info.leaning = info.risen = info.fading = info.kidsDrawn = 0;
    let nb = 0, nt = 0;
    if (info.on && isRace(f)) {
      const views = ctx.views, split = !!views && views.length > 1, main = split ? views[0]!.camera : f.camera;
      main.updateMatrixWorld();
      fr.setFromProjectionMatrix(m4.multiplyMatrices(main.projectionMatrix, main.matrixWorldInverse));
      cam.setFromMatrixPosition(main.matrixWorld);
      nMore = split ? views.length - 1 : 0;
      for (let v = 0; v < nMore; v++) {
        const c = views[v + 1]!.camera, O = (more[v] ??= { fr: new THREE.Frustum(), cam: new THREE.Vector3() });
        c.updateMatrixWorld();
        O.fr.setFromProjectionMatrix(m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
        O.cam.setFromMatrixPosition(c.matrixWorld);
      }
      sphere.center.copy(cam); sphere.radius = nMore ? 1e5 : 40;
      flood = floodZone(b);
      // A camera cut changes every tier at once.
      const moved = lastCam.distanceTo(cam), jump = moved > 10;
      lastCam.copy(cam);
      // At driving speed each spectator keeps one view for the whole pass.
      const tick = Math.min(f.dt, 0.1);
      if (f.dt > 1 || moved > 30) { pace = 0; passing = 0; }
      else if (tick > 0) { pace += (moved / tick - pace) * Math.min(1, tick * 8); passing = pace > 9 ? 1 : Math.max(0, passing - tick); }
      U.tEye.value.set(cam.x, cam.y, cam.z, nMore ? 0 : 1);
      const T = (U.tTime.value.x = f.time % 3600);
      for (let z = 0; z < MAX_ZONES; z++) { const Z = b.zones[z]; if (!Z) break; zoneA[z]!.set(Z.r, Z.g, Z.b, Z.indoor); zoneB[z]!.x = Z.skyVis; }
      const n = Math.min(b.count, capacity);
      if (order.length < n) order = new Float64Array(n * 2);
      const qs = [0.5, 1, 1.5, 2][level] ?? 1;
      const far = 220 * (0.6 + 0.4 * qs) * (0.5 + 0.5 * f.budget);
      let m = 0;
      for (let i = 0; i < n; i++) {
        if (b.fade[i]! <= 0.01 || !eligible(b, i)) continue;
        taken[nt] = i; hidden[nt++] = b.fade[i]!;
        sph.center.set(b.x[i]!, b.y[i]! + 0.9, b.z[i]!);
        let d = sph.center.distanceTo(cam);
        if (!(d < far && (d < 4 || fr.intersectsSphere(sph)))) d = Infinity;
        for (let v = 0; v < nMore; v++) { const O = more[v]!, e = sph.center.distanceTo(O.cam); if (e < d && e < far && (e < 4 || O.fr.intersectsSphere(sph))) d = e; }
        if (d < far) order[m++] = Math.floor(d * ((b.flags[i]! & FLAG.frontRow) ? 40 : 50)) * 65536 + i;
      }
      if (frame - gridAt > 20 && m) {
        gridAt = frame;
        grid.build(b.x, b.z, n);
      }
      order.subarray(0, m).sort();
      const backlog = pacer.deferred > 0 && !jump;
      pacer.begin(f.dt <= 1);
      const sun = ctx.env?.sunDir;
      const castOn = shadows && !!sun && sun.y > 0.05;
      const sunAng = sun ? Math.atan2(sun.x, sun.z) : 0;
      const step = Math.min(f.dt, 0.1);
      const M = mo?.cpu ? mo : null;
      M?.begin(f.time, step, cam);
      // Distant figures change little between frames, so each is worked out every third frame.
      const reuse = reuseFar && !jump && f.dt <= 1 && info.force < 0 && info.spin === 0 && !trialHooks.hot, farFrom = reach[1]! * 1.05;
      for (let o = 0; o < m; o++) {
        const key = order[o]!, i = key % 65536, d = Math.floor(key / 65536) / 50;
        const uid = b.uid[i]!, x = b.x[i]!, y = b.y[i]!, z = b.z[i]!;
        let P = people.get(uid);
        let dt = step;
        if (reuse && P && P.recAt >= 0) {
          const age = frame - P.recAt;
          if (age < 3 && (uid + frame) % 3 !== 0 && frame - P.seen === 1 && d > farFrom && d < far * 0.9 && b.fade[i] === P.recFade && x === P.x && z === P.z) {
            const D = tiers[2]!;
            if (D.n + 4 > D.cap) break;
            cache.load(P.rec, D.data, D.n++ * IA);
            P.seen = frame; info.figures++; info.perTier[2]!++;
            if (P.kid) info.kidsDrawn++;
            if (P.hot > 0.5) info.cheering++;
            if (rails[P.c.fig]) info.leaning++;
            if (!P.sit && casting.pair[P.c.fig]! >= 0) info.risen++;
            continue;
          }
          dt = Math.min(0.1, step * Math.min(age, 3));
        }
        if (!P && !pacer.allow(d)) continue;
        const fresh = !P || frame - P.seen > 30 || f.dt > 1;
        const t = pickTier(d, fresh || jump || !smooth ? -1 : P!.lod.tier, reach, room);
        const B = tiers[t]!;
        if (B.n + 4 > B.cap) break;
        let eye = cam;
        for (let v = 0; v < nMore; v++) { const e = more[v]!.cam; if (Math.hypot(e.x - x, e.z - z) < Math.hypot(eye.x - x, eye.z - z)) eye = e; }
        const toCam = Math.atan2(eye.x - x, eye.z - z);
        let sit = seated(b, i);
        if (!P) {
          P = enlist(b, i, sit, frame);
          if (backlog && smooth && d >= PACE.now) P.appear = 0;
        } else if (frame - P.occAt > 90 || (fresh && P.lod.tier >= 0)) { if (frame - gridAt < 25) { P.occ = occlusion(b, i); P.occAt = frame - (uid % 30); } }
        // A paired person gets up and sits down as the same individual. Others cheer sitting down.
        const twin = P.sit !== sit ? casting.swap(P.c) : null;
        if (twin) { P.c = twin; P.sit = sit; P.rise = fresh || t === 2 ? 1 : 0; P.vx = 1; }
        const risen = P.sit && !sit;
        if (P.sit !== sit && !risen) { casting.release(uid, P.c.fig, P.x, P.z); Object.assign(P, cast(b, i, sit), { sit, x, z, view: 0 }); }
        P.rise = Math.min(1, P.rise + dt / 0.4);
        sit = P.sit;
        const from = stepTier(P.lod, t, step, fresh || jump || !smooth || frame - P.seen > 2);
        P.seen = frame; P.recAt = -1;
        const G = F[P.c.fig]!, rail = rails[P.c.fig]!;

        // ---- pose
        const { keen, ph, sc, bright } = P;
        let w = want(b, i);
        if (P.legacy) {
          // The simulation holds these in one clip; let them react now and then.
          w = Math.abs(b.lookYaw[i]!) > 0.5 && (T * 0.15 + ph * 10) % 1 < 0.5 ? WANT.hot : WANT.calm;
        }
        const energy = b.energy?.[i] ?? 0;
        const ext = trialHooks.hot?.(b, i, G, f.time, f.dt);
        let goal = target(G, w, keen, explicit(b, i) || P.legacy);
        if (energy > 0.75 && !goal && G.hot !== 'film' && keen > 0.5) goal = 1;
        if (M) M.motion.step(b, i, P, P.c.fig, x, y, z, goal, fresh, info.force >= 0 ? info.force : ext ?? -1, d, info.force >= 0);
        else if (info.force >= 0 || ext !== undefined) { P.hot = P.goal = clamp(info.force >= 0 ? info.force : ext!, 0, 1); }
        else if (fresh) { P.hot = P.goal = goal; P.wait = 0; }
        else {
          if (goal !== P.goal) { P.wait += dt; if (P.wait > P.delay) { P.goal = goal; P.wait = 0; } } else P.wait = 0;
          const rate = P.vx < 1 ? 0 : P.goal > P.hot ? 1 / (0.4 + 0.2 * ph) : 1 / (0.6 + 0.3 * ph);
          P.hot = P.goal > P.hot ? Math.min(P.goal, P.hot + dt * rate) : Math.max(P.goal, P.hot - dt * rate);
        }
        const eg = Math.max(energy, 0.2 + 0.8 * P.hot * (0.6 + 0.4 * keen));
        P.en = fresh ? eg : P.en + (eg - P.en) * Math.min(1, dt * 3);
        P.look = fresh ? b.lookYaw[i]! : P.look + (b.lookYaw[i]! - P.look) * Math.min(1, dt * 4);

        // ---- facing: fixed in the world, with a small share of the gaze
        let face = (rail && P.rail ? Math.atan2(P.rail.dx, P.rail.dz) : b.heading[i]! + Math.PI) + info.spin + (rail ? 0 : P.turn + P.look * 0.3);
        const last = V[G.v + G.n - 1]!.yr;
        let relA = wrap(face - toCam);
        // Figures without a rear view turn just enough to stay within their range.
        if (last < 2 && Math.abs(relA) > last + 0.45) { relA = Math.sign(relA) * (last + 0.45); face = toCam + relA; }
        const ang = Math.abs(relA);
        let best = 0;
        for (let k = 1; k < G.n; k++) if (Math.abs(V[G.v + k]!.yr - ang) < Math.abs(V[G.v + best]!.yr - ang)) best = k;
        const mir = relA >= 0 ? 1 : -1;
        if (fresh || P.view >= G.n) { P.view = P.prev = best; P.mir = P.prevMir = mir; P.vx = 1; }
        else {
          const cur = Math.abs(V[G.v + P.view]!.yr - ang), nxt = Math.abs(V[G.v + best]!.yr - ang);
          if (!M && P.view === 0 && P.vx >= 1 && V[G.v]!.yaw === 0) P.mir = mir;
          // With motion a figure keeps its mirroring until the camera is well round the other side.
          const flip = mir !== P.mir && best > 0 && (!M || ang > 0.6);
          // One change at a time: never start a new view during a crossfade or a change of pose.
          const posing = P.hot !== P.goal;
          if (passing <= 0 && P.vx >= 1 && !posing && ((best !== P.view && cur - nxt > 0.06) || flip)) {
            P.prev = P.view; P.prevMir = P.mir; P.view = best; P.mir = mir; P.vx = t < 2 ? 0 : 1;
          }
          P.vx = Math.min(1, P.vx + dt / 0.4);
        }

        let fade = b.fade[i]!;
        if (d > far * 0.9) fade *= Math.max(0, (far - d) / (far * 0.1));
        if (P.appear < 1) { P.appear = jump || f.dt > 1 ? 1 : Math.min(1, P.appear + Math.max(dt, 1 / 120) / PACE.fade); fade *= P.appear; }
        let lift = 0, px = x, py = y, pz = z;
        if (b.seat[i]! > 0.05) lift = clamp(b.seat[i]! - 0.43 * sc, -0.25, 0.3) * (sit ? (P.rise < 1 ? ease(P.rise) : 1) : 1 - ease(P.rise));
        if (risen) { px = P.x; pz = P.z; }
        // Step up to the barrier and settle the forearms on it.
        let settle = 0;
        if (rail) {
          const reachF = (G.reach?.[0] ?? 0.45) * sc;
          if (P.rail) { const step = clamp(P.rail.gap - reachF + 0.12, -0.1, 0.7); px += P.rail.dx * step; pz += P.rail.dz * step; }
          if (G.reach) settle = clamp((1.02 - G.reach[1]! * sc) / sc, -0.16, 0.05);
        }
        py += lift;
        const zone = b.zone[i]! < MAX_ZONES ? b.zone[i]! : 0;
        // The images swap through the middle of the move while the limbs travel over all of it.
        const e = ease(P.hot), mixw = t === 2 ? (P.hot > 0.5 ? 1 : 0) : clamp((P.hot - 0.3) / 0.4, 0, 1);
        const beat = T * (0.85 + 0.3 * ((ph * 7.13) % 1)) + ph * 40;
        const A = B.data, dn = dens[P.c.fig]!, first = B.n;
        const flagsOf = (S: FastView) => (t < 2 ? S.fl : 0);
        const swingOf = (S: FastView, hot: boolean, lag: number, Q: FigureInfo = G) => {
          // The shader reads the swing only for raised arms.
          if (!flagsOf(S)) return 0;
          const pose = hot ? Q.hot : Q.calm, side = S.side;
          const amp = (pose === 'wave' ? 0.16 : 0.07 + 0.06 * P!.en) * (0.4 + 0.6 * side), hz = pose === 'wave' ? 9 : 7.5;
          return (hot ? 1 - e : e) * 0.22 * side + amp * (0.5 + 0.5 * Math.sin(beat * hz + lag));
        };
        const place = (S: FastView, o: number, r: number) => {
          A[o] = S.u; A[o + 1] = S.v;
          A[r] = S.x0; A[r + 1] = S.y0; A[r + 2] = S.x1; A[r + 3] = S.y1;
        };
        /** One instance showing image `hot` of `view`, blended toward image `hot2` of `view2` by `w2`. */
        const emit = (view: number, mr: number, hot: boolean, lo: number, hi: number, view2: number, hot2: boolean, w2: number, Q: FigureInfo = G) => {
          const S = V[Q.v + view + (hot ? Q.n : 0)]!, O = V[Q.v + view + (hot ? 0 : Q.n)]!;
          const pose = hot ? Q.hot : Q.calm;
          const a = B.n++ * IA, r1 = Q.v + view + (hot ? Q.n : 0);
          A[a] = px; A[a + 1] = py; A[a + 2] = pz; A[a + 3] = toCam;
          place(S, a + 4, a + 8);
          A[a + 6] = sc * mr; A[a + 7] = window_(lo, hi);
          A[a + 12] = ph; A[a + 13] = M ? M.motion.amp : P!.en; A[a + 14] = P!.occ; A[a + 15] = zone + 16 * dn;
          const away = hot ? 1 - e : e; // how far this image is from the current pose
          A[a + 16] = S.sh[0]!; A[a + 17] = S.sh[1]!; A[a + 18] = S.h; A[a + 19] = (CODE[pose] ?? 8) + (Q.kind === 'sit' ? 16 : 0) + 32 * (M ? M.flags[r1]! : flagsOf(S)) + (shared && t === 0 ? NEAR_CODE : 0);
          if (M) { A[a + 20] = P!.hot; A[a + 21] = M.motion.code; }
          else { A[a + 20] = swingOf(S, hot, 0, Q); A[a + 21] = swingOf(S, hot, 1.3, Q); }
          A[a + 22] = clamp(O.sh[0]! - S.sh[0]!, -0.3, 0.3) * away; A[a + 23] = clamp(O.h - S.h, -0.3, 0.3) * away + settle * (G.hot === 'leanCheer' ? 1 : 1 - e);
          A[a + 24] = P!.c.gain[0]; A[a + 25] = P!.c.gain[1]; A[a + 26] = P!.c.gain[2]; A[a + 27] = bright;
          A[a + 28] = S.hand[0]!; A[a + 29] = S.hand[1]!;
          A[a + 30] = M ? M.codes[r1]! : t === 0 ? clamp(P!.look * 0.02, -0.02, 0.02) * mr : 0;
          A[a + 31] = turnOf(face, toCam, S.yr, mr);
          A[a + 34] = w2; A[a + 35] = base[P!.c.fig]!;
          if (w2 > 0) {
            const S2 = V[G.v + view2 + (hot2 ? G.n : 0)]!;
            place(S2, a + 32, a + 36);
            const r2 = G.v + view2 + (hot2 ? G.n : 0);
            A[a + 35] += M ? M.flags[r2]! : flagsOf(S2);
            A[a + 40] = S2.sh[0]!; A[a + 41] = S2.sh[1]!; A[a + 42] = S2.h; A[a + 43] = M ? M.codes[r2]! : swingOf(S2, hot2, 0);
            A[a + 31] += (turnOf(face, toCam, S2.yr, mr) - A[a + 31]!) * w2;
            if (Q !== G) {
              // Getting up or sitting down: the body travels between the two heights.
              A[a + 34] = -w2;
              A[a + 22] = clamp(S2.sh[0]! - S.sh[0]!, -0.6, 0.6) * w2; A[a + 23] = clamp(S2.h - S.h, -0.6, 0.6) * w2;
            }
          }
          return a;
        };
        const layer = (view: number, mr: number, lo: number, hi: number) =>
          mixw > 0.01 && mixw < 0.99 ? emit(view, mr, false, lo, hi, view, true, mixw) : emit(view, mr, mixw >= 0.99, lo, hi, view, false, 0);
        let main: number;
        let share = 0;
        if (solid && t === 0 && P.rise >= 1) {
          try { share = solid.draw({ uid, fig: P.c.fig, d, fresh, x: px, y: py, z: pz, face, scale: sc, fade, phase: ph, energy: P.en, occ: P.occ, zone, e, mix: mixw, settle: settle * (G.hot === 'leanCheer' ? 1 : 1 - e), look: P.look, gain: P.c.gain, bright, motion: M?.motion.now }); } catch (err) { dropSolid(err); }
        }
        if (share > 0) main = layer(P.view, P.mir, share, fade);
        else if (P.rise < 1) {
          const h = P.hot > 0.5, Q = F[casting.pair[P.c.fig]!]!;
          main = emit(Math.min(P.view, Q.n - 1), P.mir, h, 0, fade, P.view, h, Math.max(0.02, ease(P.rise)), Q);
        } else if (P.vx < 1 && P.vx > 0.01 && P.prevMir === P.mir && (mixw <= 0.01 || mixw >= 0.99)) {
          const h = mixw >= 0.99;
          main = emit(P.prev, P.mir, h, 0, fade, P.view, h, P.vx);
        } else if (P.vx < 1 && P.vx > 0.01) { const s = fade * P.vx; main = layer(P.view, P.mir, 0, s); layer(P.prev, P.prevMir, s, fade); }
        else main = layer(P.view, P.mir, 0, fade);
        // A solid body runs its own fade.
        if (from >= 0 && share > 0) P.lod.from = -1;
        else if (from >= 0) {
          // The outgoing tier keeps the pixels the incoming one gives up.
          const O = tiers[from]!, k = P.lod.mix, cnt = B.n - first;
          if (O.n + cnt <= O.cap) {
            O.data.set(A.subarray(first * IA, B.n * IA), O.n * IA);
            if (shared) for (let j = 0; j < cnt; j++) { const c = (O.n + j) * IA + 19; O.data[c] = (O.data[c]! % NEAR_CODE) + (from === 0 ? NEAR_CODE : 0); }
            splitWindows(O.data, IA, O.n, O.n + cnt, fade, k, 1 - k);
            splitWindows(A, IA, first, B.n, fade, 0, k);
            O.n += cnt; info.fading++;
          } else P.lod.from = -1;
        } else if (reuse && t === 2 && P.hot === P.goal && P.wait === 0 && P.vx >= 1 && P.rise >= 1 && P.appear >= 1 && !risen && d < far * 0.9) {
          if (P.rec < 0) P.rec = cache.alloc();
          cache.save(P.rec, A, main); P.recAt = frame; P.recFade = b.fade[i]!;
        }
        info.figures++; info.perTier[t]!++;
        if (P.kid) info.kidsDrawn++;
        if (P.hot > 0.5) info.cheering++;
        if (P.hot > 0 && P.hot < 1) info.blending++;
        if (rail) info.leaning++;
        if (!sit && casting.pair[P.c.fig]! >= 0) info.risen++;

        if (castOn && d < 25 && caster.n < (hero ? 160 : 40) && fade > 0.5 && !(b.flags[i]! & FLAG.noShadow)) {
          const c = caster.n++ * IA, ca = B.data[main + 3]!;
          for (let k = 0; k < IA; k++) caster.data[c + k] = B.data[main + k]!;
          let sa = sunAng; if (Math.abs(wrap(sa - ca)) > Math.PI / 2) sa += Math.PI;
          caster.data[c + 3] = ca + wrap(sa - ca) * 0.6; caster.data[c + 31] = 0;
        }
        if (share >= fade - 0.004 && share > 0) B.n = first;
        if (d < 30 && nb < BC) { const c = nb++ * BS; bdata[c] = px; bdata[c + 1] = y; bdata[c + 2] = pz; bdata[c + (lent ? 6 : 3)] = 0.8 * fade * Math.min(1, (30 - d) / 10); }
      }
      if (pacer.idle) castAhead(b, n, far);
      info.waiting = pacer.deferred; info.known = people.size;
      if ((frame & 511) === 0) for (const [k, p] of people) if (frame - Math.max(p.seen, p.held) > 1800) { casting.release(k, p.c.fig, p.x, p.z); cache.release(p.rec); people.delete(k); }
    }
    info.draws = info.triangles = 0;
    if (solid) { solid.end(); info.draws += solid.info.draws; info.triangles += solid.info.triangles; }
    batches.forEach((B, k) => {
      B.geo.instanceCount = B.n; B.mesh.visible = B.n > 0;
      if (B.n) { B.attr.clearUpdateRanges(); B.attr.addUpdateRange(0, B.n * IA); B.attr.needsUpdate = true; }
      if (k < 3) { info.triangles += B.n * B.tris; if (B.n) info.draws++; }
    });
    info.casters = caster.n; info.warm = warm.state;
    bgeo.instanceCount = nb; blobs.visible = nb > 0;
    if (nb) { battr.clearUpdateRanges(); battr.addUpdateRange(0, nb * BS); battr.needsUpdate = true; info.draws++; info.triangles += nb * 2; }
    return nt;
  };

  const sample = new Float32Array(IA), S0 = V[F[0]!.v]!;
  sample.set([S0.u, S0.v, 1, window_(0, 1), S0.x0, S0.y0, S0.x1, S0.y1, 0.5, 0.5, 0.3, 16 * dens[0]!, S0.sh[0]!, S0.sh[1]!, S0.h, 8], 4);
  sample[27] = 1;
  const warm = warmFans(ctx, [...batches.map((B) => ({ mesh: B.mesh, record: sample })), { mesh: blobs, record: new Float32Array(lent ? [0, 0, 0, 0, 0.42, 0.42, 0.8, 0] : [0, 0, 0, 0.8]) }], [alb, rel]);

  const self: CrowdRenderer = {
    object: inner.object,
    update(b, f) {
      const t0 = performance.now();
      info.perTier.fill(0);
      let nt = 0;
      try { nt = draw(b, f); } catch (err) { fail(err); info.figures = info.draws = info.triangles = 0; info.perTier.fill(0); }
      nTaken = nt;
      info.cpuMs += (performance.now() - t0 - info.cpuMs) * 0.1;
      for (let k = 0; k < nt; k++) b.fade[taken[k]!] = 0;
      try { inner.update(b, f); } finally { for (let k = 0; k < nt; k++) b.fade[taken[k]!] = hidden[k]!; }
    },
    setQuality(s: QualitySettings) { shadows = s.shadows; level = s.level; inner.setQuality(s); },
    stats() {
      const s = inner.stats();
      stats.visible = s.visible + info.figures; stats.draws = s.draws + info.draws; stats.triangles = s.triangles + info.triangles;
      stats.perLod = s.perLod.map((v, k) => v + (info.perTier[k] ?? 0));
      return stats;
    },
    acts: () => ACTS,
    lookKey: (seed, style, body) => (style === STAFF || (body === BODY.child && !info.kids) ? inner.lookKey?.(seed, style, body) ?? seed : hash(seed) % F.length),
    dispose() {
      warm.dispose();
      gone = true; solid?.dispose(); solid = null;
      if ((globalThis as any).__trial === info) delete (globalThis as any).__trial;
      for (const B of [...tiers, caster]) B.geo.dispose();
      for (const r of [alb, rel, std, lam, none, dm, bgeo, ...(lent ? [] : [bmat]), ...(shared ? [shared] : [])]) r.dispose();
      group.removeFromParent();
      inner.dispose();
    },
  };
  const dbg = (inner as any).debug;
  // Forward to the stock renderer's debug object so overrides written here reach it.
  if (dbg) (self as any).debug = Object.assign(Object.create(dbg, Object.fromEntries(Object.keys(dbg).filter((k) => k !== 'detail').map((k) => [k, { get: () => dbg[k], set: (v: unknown) => { dbg[k] = v; }, enumerable: true, configurable: true }]))), {
    detail: () => ({ ...dbg.detail(), ...self.stats(), cpuMs: dbg.detail().cpuMs + info.cpuMs, trialFigures: info.figures, trialDraws: info.draws, trialTriangles: info.triangles, trialCpuMs: +info.cpuMs.toFixed(3), trialTextureMB: info.textureMB, trialCheering: info.cheering, trialBlending: info.blending, trialLeaning: info.leaning, trialRisen: info.risen, trialKids: info.kidsDrawn }),
  });
  inner.object.add(group);
  return self;
}
