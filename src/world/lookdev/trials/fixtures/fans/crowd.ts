/** Race spectators drawn as posed, relit relief figures, taken from the characters team's first spectator trial.
 * Only people inside the dressed run are drawn here; everyone else stays with the wrapped renderer. */
import * as THREE from 'three';
import { assetIO } from '../../../../../core/assets-io';
import type { QualitySettings } from '../../../../../core/quality';
import type { WorldContext } from '../../../../../core/world-types';
import { extendMaterial, inject } from '../../../../../render/lighting/shared';
import { FAR_LIGHT_PARS, farLightPars } from '../../../../crowds/people/farlight';
import { BODY, CLIP, FLAG, isLocomotion, MAX_ZONES, STYLES, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../../../../crowds/shared/contract';
import { decodeImage, type Img } from '../../../../../characters/runtime/image';
import { DMAIN, DPARS, FLIGHT, FLIGHT_STD, FMAIN, FNORMAL, FPARS, FPOST, FPOST_FAR, VERT, VSHADOW } from './shader';

interface Fig { id: string; kind: 'stand' | 'sit'; act: 'c' | 'k' | 'f' | 'w'; senior: boolean; yaw: number; anchor: number; box: number[]; at: number[]; height: number; piv: number[][] }
interface Manifest { size: number[]; cell: number[]; foot: number; depth: number[]; figures: Fig[] }

const DIR = 'lookdev/trials/fixtures/fans/';
const IA = 24;
const NAMES = ['tPos', 'tA', 'tB', 'tC', 'tD', 'tE'];
const ACT = { c: 0, k: 1, f: 2, w: 3 };
const FAN = STYLES.indexOf('spectator'), STAFF = STYLES.indexOf('staff');
const SEATED = new Set<number>([CLIP.sit, CLIP.eat, CLIP.drink, CLIP.sitphone, CLIP.sitCheer]);
const LIVELY = new Set<number>([CLIP.cheer, CLIP.clap, CLIP.sitCheer, CLIP.photo]);
const SKIP = new Set<number>([CLIP.kneel, CLIP.pray, CLIP.work, CLIP.hold, CLIP.ride, CLIP.sidestep, CLIP.eat]);

const hash = (n: number) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };
const rnd = (n: number, k: number) => hash(n + Math.imul(k, 0x9e3779b1)) / 4294967296;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function texture(img: Img, srgb: boolean) {
  const t = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = srgb ? 4 : 1; t.needsUpdate = true;
  return t;
}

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

interface Person { stand: number; sit: number; mir: number; ang: number; en: number; occ: number; seen: number; occAt: number }

export async function wrapTrial(ctx: WorldContext, inner: CrowdRenderer, capacity: number, inside: (x: number, y: number, z: number) => boolean): Promise<CrowdRenderer> {
  const q = ctx.params?.raw;
  const man = await assetIO.tryJson<Manifest>(DIR + 'figures.json');
  if (!man) return inner;
  const [ab, rb] = await Promise.all([assetIO.tryRead(DIR + 'albedo.webp'), assetIO.tryRead(DIR + 'relief.webp')]);
  if (!ab || !rb) return inner;
  const hero = q?.get('trial') === 'hero';
  const [ai, ri] = await Promise.all([decodeImage(ab, 'a.webp', hero ? 8192 : 2560), decodeImage(rb, 'r.webp', hero ? 4096 : 1280)]);
  const alb = texture(ai, true), rel = texture(ri, false);
  const zoneA = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4()), zoneB = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4(1, 0, 0, 0));
  const U = {
    tAlbedo: { value: alb }, tRelief: { value: rel },
    tCell: { value: new THREE.Vector4(man.cell[0], man.cell[1], man.foot, 0) },
    tAtlas: { value: new THREE.Vector4(man.size[0], man.size[1], man.depth[0], man.depth[1]! - man.depth[0]!) },
    tZoneA: { value: zoneA }, tZoneB: { value: zoneB },
    tTune: { value: new THREE.Vector4(Number(q?.get('trialGain') ?? 1.05), q?.get('trialGrey') ? 1 : 0, Number(q?.get('trialFill') ?? 0.8), 0) },
  };

  const std = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  std.name = 'trial-fans';
  extendMaterial(std, {
    id: 'fixtures-fans-v1', uniforms: U,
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
    id: 'fixtures-fans-far-v1', uniforms: U,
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
  group.name = 'fixtures-fans'; group.matrixAutoUpdate = false; group.userData.perfLayer = 'crowds';
  inner.object.add(group);
  const tiers = hero
    ? [batch(16, 32, capacity, std, 'trial-near'), batch(8, 16, capacity, std, 'trial-mid'), batch(3, 6, capacity, lam, 'trial-far')]
    : [batch(8, 16, 160, std, 'trial-near'), batch(4, 8, 500, lam, 'trial-mid'), batch(2, 4, capacity, lam, 'trial-far')];
  const reach = hero ? [45, 90] : [22, 50];
  const most = hero ? [capacity, capacity] : [120, 400];
  for (const t of tiers) group.add(t.mesh);

  // Sun shadows come from a coarse copy turned toward the light.
  const none = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const caster = batch(2, 4, 160, none, 'trial-shadow');
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = inject(inject(s.vertexShader, 'common', VERT), 'begin_vertex', 'trialPose(); transformed = gP;');
    s.fragmentShader = inject(inject(s.fragmentShader, 'common', DPARS), 'alphatest_fragment', DMAIN);
  };
  dm.customProgramCacheKey = () => 'trial-fans-depth-v1';
  const sphere = (caster.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40));
  Object.assign(caster.mesh, { customDepthMaterial: dm, castShadow: true, receiveShadow: false, frustumCulled: true });
  caster.mesh.userData.shadowCascades = 2;
  caster.mesh.onBeforeRender = () => { caster.geo.instanceCount = 0; };
  caster.mesh.onAfterRender = () => { caster.geo.instanceCount = caster.n; };
  if (ctx.services?.get<any>('render')?.pipeline?.systems?.some((x: { name: string }) => x.name === 'sun'))
    caster.mesh.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(caster.mesh);
  group.add(caster.mesh);

  // Contact shadows.
  const BC = 400;
  const bgeo = new THREE.InstancedBufferGeometry();
  bgeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  bgeo.setIndex([0, 2, 1, 0, 3, 2]);
  const bdata = new Float32Array(BC * 4);
  const battr = new THREE.InstancedBufferAttribute(bdata, 4).setUsage(THREE.DynamicDrawUsage);
  bgeo.setAttribute('bPos', battr);
  const bmat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: 'attribute vec4 bPos; varying vec3 vB; void main(){ vB = vec3(position.xz, bPos.w); gl_Position = projectionMatrix * viewMatrix * vec4(bPos.xyz + vec3(position.x * 0.42, 0.015, position.z * 0.42), 1.0); }',
    fragmentShader: 'varying vec3 vB; void main(){ float a = clamp(1.0 - length(vB.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * (3.0 - 2.0 * a) * vB.z); }',
  });
  const blobs = new THREE.Mesh(bgeo, bmat);
  blobs.frustumCulled = false; blobs.matrixAutoUpdate = false; blobs.renderOrder = -1; blobs.visible = false; blobs.userData.perfLayer = 'crowds';
  group.add(blobs);

  // Pools by posture and age. Cheering figures are thinned so most of a crowd watches.
  const F = man.figures;
  const pool = (kind: string, senior: boolean) => {
    const out: number[] = [];
    F.forEach((f, i) => {
      if (f.kind !== kind || (f.senior && !senior)) return;
      // The few older figures share their pool with the rest so they don't repeat.
      const w = senior ? (f.senior ? (f.act === 'c' ? 2 : 5) : 1) : f.id === 'stand8-0' ? 1 : f.act === 'w' ? 6 : f.act === 'c' ? 2 : f.act === 'k' ? 3 : 4;
      for (let k = 0; k < w; k++) out.push(i);
    });
    return out;
  };
  const pools = [pool('stand', false), pool('stand', true), pool('sit', false), pool('sit', true)];
  // Figures handed out per 3 m cell, so neighbours differ.
  const cells = new Map<number, number[]>();
  const cellKey = (x: number, z: number) => (Math.floor(x / 3) + 4096) * 8192 + Math.floor(z / 3) + 4096;
  const choose = (P: number[], seed: number, x: number, z: number) => {
    const used = new Set<number>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of cells.get(cellKey(x + a * 3, z + b * 3)) ?? []) used.add(i);
    let pick = P[hash(seed) % P.length]!;
    for (let k = 1; k < 12 && used.has(pick); k++) pick = P[hash(seed + k * 7919) % P.length]!;
    const key = cellKey(x, z), l = cells.get(key);
    if (l) { l.push(pick); if (l.length > 24) l.shift(); } else cells.set(key, [pick]);
    return pick;
  };

  const people = new Map<number, Person>();
  const hidden = new Float32Array(capacity), taken = new Int32Array(capacity);
  let order = new Float64Array(capacity);
  const grid = new Map<number, number[]>();
  const gkey = (x: number, z: number) => (Math.floor(x / 1.5) + 8192) * 16384 + Math.floor(z / 1.5) + 8192;
  const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.4), cam = new THREE.Vector3();
  const stats: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0] };
  const info = { on: true, figures: 0, draws: 0, triangles: 0, perTier: [0, 0, 0], casters: 0, cpuMs: 0, textureMB: +(((ai.data.byteLength + ri.data.byteLength) * 1.33) / 1048576).toFixed(1), downloadKB: Math.round((ab.byteLength + rb.byteLength) / 1024), tune: U.tTune.value };
  (globalThis as any).__fixturesFans = info;
  let frame = 0, shadows = ctx.quality?.shadows ?? true, gridAt = -99;

  const eligible = (b: CrowdBuffer, i: number) => {
    const c = b.clip[i]!, st = b.style[i]!, z = b.zone[i]!;
    if (b.body[i] === BODY.child || st === STAFF || b.flags[i]! & FLAG.umbrella || isLocomotion(c) || SKIP.has(c) || b.speed[i]! > 0.05) return false;
    const Z = b.zones[z];
    return (st === FAN || (z > 0 && !!Z && Z.indoor === 0)) && inside(b.x[i]!, b.y[i]!, b.z[i]!);
  };

  const occlusion = (b: CrowdBuffer, i: number) => {
    const x = b.x[i]!, z = b.z[i]!, y = b.y[i]!, fx = -Math.sin(b.heading[i]!), fz = -Math.cos(b.heading[i]!);
    let o = 0;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const l = grid.get(gkey(x + a * 1.5, z + c * 1.5));
      if (!l) continue;
      for (const j of l) {
        if (j === i || Math.abs(b.y[j]! - y) > 1.2) continue;
        const dx = b.x[j]! - x, dz = b.z[j]! - z, d = Math.hypot(dx, dz);
        if (d > 1.8 || d < 1e-3) continue;
        o += (1 - d / 1.8) * (0.45 + 0.55 * Math.max(0, (dx * fx + dz * fz) / d) + (b.y[j]! > y + 0.1 ? -0.2 : 0));
      }
    }
    return Math.min(1, 0.15 + o * 0.9);
  };

  const draw = (b: CrowdBuffer, f: CrowdRenderFrame): number => {
    frame++;
    for (const t of tiers) t.n = 0;
    caster.n = 0;
    let nb = 0, nt = 0;
    const racing = !!ctx.race || f.budget < 1;
    if (info.on && racing) {
      f.camera.updateMatrixWorld();
      fr.setFromProjectionMatrix(m4.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse));
      cam.setFromMatrixPosition(f.camera.matrixWorld);
      sphere.center.copy(cam);
      U.tCell.value.w = f.time % 3600;
      for (let z = 0; z < MAX_ZONES; z++) { const Z = b.zones[z]; if (!Z) break; zoneA[z]!.set(Z.r, Z.g, Z.b, Z.indoor); zoneB[z]!.x = Z.skyVis; }
      const n = Math.min(b.count, capacity);
      if (order.length < n) order = new Float64Array(n * 2);
      const qs = [0.5, 1, 1.5, 2][ctx.quality?.level ?? 1] ?? 1;
      const far = 220 * (0.6 + 0.4 * qs) * (0.5 + 0.5 * f.budget);
      let m = 0;
      for (let i = 0; i < n; i++) {
        if (b.fade[i]! <= 0.01 || !eligible(b, i)) continue;
        taken[nt] = i; hidden[nt++] = b.fade[i]!;
        sph.center.set(b.x[i]!, b.y[i]! + 0.9, b.z[i]!);
        const d = sph.center.distanceTo(cam);
        if (d < far && (d < 4 || fr.intersectsSphere(sph))) order[m++] = Math.floor(d * 50) * 65536 + i;
      }
      if (frame - gridAt > 20 && m) {
        grid.clear(); gridAt = frame;
        for (let i = 0; i < n; i++) { const k = gkey(b.x[i]!, b.z[i]!), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
      }
      order.subarray(0, m).sort();
      const sun = ctx.env?.sunDir;
      const castOn = shadows && !!sun && sun.y > 0.05;
      const sunAng = sun ? Math.atan2(sun.x, sun.z) : 0;
      for (let o = 0; o < m; o++) {
        const key = order[o]!, i = key % 65536, d = Math.floor(key / 65536) / 50;
        let t = d < reach[0]! ? 0 : d < reach[1]! ? 1 : 2;
        while (t < 2 && tiers[t]!.n >= most[t]!) t++;
        const B = tiers[t]!;
        if (B.n >= B.cap) break;
        const uid = b.uid[i]!, seed = b.seed[i]!, x = b.x[i]!, y = b.y[i]!, z = b.z[i]!, clip = b.clip[i]!;
        const sit = SEATED.has(clip);
        const toCam = Math.atan2(cam.x - x, cam.z - z), face = b.heading[i]! + Math.PI;
        let P = people.get(uid);
        const fresh = !P || frame - P.seen > 30;
        if (!P) {
          const old = b.body[i] === BODY.senior ? 1 : 0;
          P = { stand: sit ? -1 : choose(pools[old]!, seed, x, z), sit: sit ? choose(pools[2 + old]!, seed, x, z) : -1, mir: 1, ang: toCam, en: 0, occ: 0, seen: frame, occAt: -99 };
          people.set(uid, P);
        }
        if (sit && P.sit < 0) P.sit = choose(pools[b.body[i] === BODY.senior ? 3 : 2]!, seed, x, z);
        if (!sit && P.stand < 0) P.stand = choose(pools[b.body[i] === BODY.senior ? 1 : 0]!, seed, x, z);
        const fi = sit ? P.sit : P.stand, G = F[fi]!;
        const rel_ = wrap(face - toCam);
        if (fresh) {
          // Turn the photographed body the way this person faces.
          const jitter = (rnd(seed, 1) - 0.5) * 0.5;
          P.mir = rel_ + jitter > 0 ? -1 : 1;
        }
        const yaw = (G.yaw * Math.PI) / 180;
        // Ideal card angle, held near the view direction: spectators follow the passing race.
        const want = wrap(rel_ + yaw * P.mir) + (rnd(seed, 2) - 0.5) * 0.3;
        const lim = sit ? 0.45 : 0.55;
        const target = toCam + Math.max(-lim, Math.min(lim, want * 0.6));
        const goal = LIVELY.has(clip) ? 1 : G.act === 'c' ? 0.55 : 0.25;
        if (fresh || f.dt > 1) { P.ang = target; P.en = goal; }
        else {
          P.ang += wrap(target - P.ang) * Math.min(1, f.dt * 8);
          const off = wrap(P.ang - toCam);
          if (Math.abs(off) > lim + 0.15) P.ang = toCam + Math.sign(off) * (lim + 0.15);
          P.en += (goal - P.en) * Math.min(1, f.dt * 3);
        }
        if (frame - P.occAt > 90 || fresh) { if (frame - gridAt < 25) { P.occ = occlusion(b, i); P.occAt = frame - (uid % 30); } }
        P.seen = frame;

        let fade = b.fade[i]!;
        if (d > far * 0.9) fade *= Math.max(0, (far - d) / (far * 0.1));
        const sc = 0.96 + 0.08 * rnd(seed, 3);
        let lift = 0;
        if (sit && b.seat[i]! > 0.05) lift = Math.max(-0.25, Math.min(0.3, b.seat[i]! - 0.43 * sc));
        const A = B.data, a = B.n++ * IA;
        A[a] = x; A[a + 1] = y + lift; A[a + 2] = z; A[a + 3] = P.ang;
        A[a + 4] = G.at[0]!; A[a + 5] = G.at[1]!; A[a + 6] = sc * P.mir; A[a + 7] = fade;
        A[a + 8] = G.box[0]!; A[a + 9] = G.box[1]!; A[a + 10] = G.box[2]!; A[a + 11] = G.box[3]!;
        A[a + 12] = G.anchor; A[a + 13] = rnd(seed, 4); A[a + 14] = P.en; A[a + 15] = P.occ;
        A[a + 16] = (G.piv[0]![0]! + G.piv[1]![0]!) / 2; A[a + 17] = G.piv[0]![1]!; A[a + 18] = G.height; A[a + 19] = ACT[G.act] + (sit ? 8 : 0);
        A[a + 20] = b.zone[i]! < MAX_ZONES ? b.zone[i]! : 0; A[a + 21] = rnd(seed, 5); A[a + 22] = (rnd(seed, 6) - 0.3) * 0.1; A[a + 23] = 0;
        if (castOn && d < 30 && caster.n < (hero ? 160 : 60) && fade > 0.5) {
          const c = caster.n++ * IA;
          caster.data.set(A.subarray(a, a + IA), c);
          // Halfway between view and light keeps a usable silhouette.
          let sa = sunAng; if (Math.abs(wrap(sa - P.ang)) > Math.PI / 2) sa += Math.PI;
          caster.data[c + 3] = P.ang + wrap(sa - P.ang) * 0.6;
        }
        if (d < 30 && nb < BC) { const c = nb++ * 4; bdata[c] = x; bdata[c + 1] = y; bdata[c + 2] = z; bdata[c + 3] = 0.8 * fade * Math.min(1, (30 - d) / 10); }
      }
      if ((frame & 511) === 0) { for (const [k, p] of people) if (frame - p.seen > 1200) people.delete(k); if (cells.size > 4000) cells.clear(); }
    }
    info.figures = info.draws = info.triangles = 0;
    [...tiers, caster].forEach((B, k) => {
      B.geo.instanceCount = B.n; B.mesh.visible = B.n > 0;
      if (B.n) { B.attr.clearUpdateRanges(); B.attr.addUpdateRange(0, B.n * IA); B.attr.needsUpdate = true; }
      if (k < 3) { info.perTier[k] = B.n; info.figures += B.n; info.triangles += B.n * B.tris; if (B.n) info.draws++; }
    });
    info.casters = caster.n;
    bgeo.instanceCount = nb; blobs.visible = nb > 0;
    if (nb) { battr.clearUpdateRanges(); battr.addUpdateRange(0, nb * 4); battr.needsUpdate = true; info.draws++; info.triangles += nb * 2; }
    return nt;
  };

  const self: CrowdRenderer = {
    object: inner.object,
    update(b, f) {
      const t0 = performance.now();
      const nt = draw(b, f);
      info.cpuMs += (performance.now() - t0 - info.cpuMs) * 0.1;
      for (let k = 0; k < nt; k++) b.fade[taken[k]!] = 0;
      try { inner.update(b, f); } finally { for (let k = 0; k < nt; k++) b.fade[taken[k]!] = hidden[k]!; }
    },
    setQuality(s: QualitySettings) { shadows = s.shadows; inner.setQuality(s); },
    stats() {
      const s = inner.stats();
      stats.visible = s.visible + info.figures; stats.draws = s.draws + info.draws; stats.triangles = s.triangles + info.triangles;
      stats.perLod = s.perLod.map((v, k) => v + (info.perTier[k] ?? 0));
      return stats;
    },
    dispose() {
      for (const B of [...tiers, caster]) B.geo.dispose();
      for (const r of [alb, rel, std, lam, none, dm, bgeo, bmat]) r.dispose();
      group.removeFromParent();
      inner.dispose();
    },
  };
  const dbg = (inner as any).debug;
  if (dbg) (self as any).debug = Object.assign(Object.create(dbg), {
    detail: () => ({ ...dbg.detail(), ...self.stats(), cpuMs: dbg.detail().cpuMs + info.cpuMs, trialFigures: info.figures, trialDraws: info.draws, trialTriangles: info.triangles, trialCpuMs: +info.cpuMs.toFixed(3), trialTextureMB: info.textureMB }),
  });
  return self;
}
