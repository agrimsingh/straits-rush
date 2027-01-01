import * as THREE from 'three';
import type { QualitySettings } from '../../../core/quality';
import type { WorldContext } from '../../../core/world-types';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { CLIP, CLIPS, FLAG, isLocomotion, MAX_ZONES, STYLES, type CrowdBuffer, type CrowdRenderer, type CrowdRenderFrame, type CrowdRenderStats } from '../shared/contract';
import { advanceGait, applyBody, familyOf, SHIFTS, VARIED, clipFor, clipRows, gaitFor, gaitRows, newTrack, type Track } from './anim';
import { AW, PROP, type ClipInfo } from './clips';
import { LAYERS, TILE } from './atlas';
import { beginCrowdFrame, crowdFocusFade, crowdFocusOn, crowdGive, given, releaseCrowdFrame, stepAside } from './focus';
import { type Generated } from './generate';
import { LOOK_TEXELS, makeLook, packLook, type Look } from './looks';
import { GROUP_MASK, P, STRIDE } from './parts';
import { FRAG_AO, FRAG_LIGHT, FRAG_MAIN, FRAG_NORMAL, FRAG_PARS, VERT_VARY, vertPars } from './shaders';
import { POSE_GLSL } from './pose.glsl';
import { FAR_LIGHT_PARS, FAR_LIGHT_VERT, farLightPars } from './farlight';
import { LEAN_AO, LEAN_FPARS, LEAN_FRAG, LEAN_LIGHT, LEAN_VERT, LEAN_VPARS } from './lean.glsl';
import { footDown, lockFoot, newLock, sampleFeet, type FootLock } from './feet';
import { B } from './rig';
import { createNearLayer } from '../../../characters/runtime';
import type { NearLayer, SeamFigure } from '../../../characters/shared/seam';
import type { DineFactory } from '../../../characters/it/dinegroup/hook';

export const TRI_BUDGET = 220000;
const LODS = 4;
/** Outer distance and max count per LOD at medium. */
const LOD_DIST = [12, 25, 55];
const LOD_MAX = [8, 26, 200];
const SHARE = [0.3, 0.28];
const lodMax = [0, 0, 0];
/** Working share of the cap at full budget. Reduced (race) budgets may use more of theirs. */
const SPEND = 0.4;
/** Seconds of dithered hand-over between LODs. */
const XFADE = 0.35;
const FAR = 220;
const SHADOW_MAX = 60, SHADOW_DIST = 28;
/** Tighter limits while the host reduces the budget for a race. */
const RACE_DIST = [10, 21, 45], RACE_MAX = [6, 20, 140], RACE_SPEND = 0.34;

interface Batch { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; attr: THREE.InstancedInterleavedBuffer; data: Float32Array; n: number; cap: number; tris: number; mask: number }
const IA = 36;
const IATTR = ['iPos', 'iA', 'iS0', 'iS1', 'iM', 'iO', 'iC', 'iX', 'iF'];
function setInst(geo: THREE.BufferGeometry, attr: THREE.InstancedInterleavedBuffer) { IATTR.forEach((n, k) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(attr, 4, k * 4))); }

export interface PeopleRenderer extends CrowdRenderer {
  /** Debug overrides for the sandbox. */
  debug: { /** GPU ms of the crowd alone in a 1280x720 target, minus the empty scene. */ gpuMs: () => number; forceLod: number; noLock: boolean; fixedIdle: boolean; detail: () => Record<string, number>; /** World position of a bind-space point skinned to `bone`, read back from the GPU. */
    probe: (uid: number, bone: number, p: [number, number, number]) => number[] | null; trackOf: (uid: number) => (Track & { scale: number }) | null };
}

export function buildRenderer(ctx: WorldContext, gen: Generated, capacity: number, direct?: DineFactory): PeopleRenderer {
  const R = ctx.renderer;
  const bank = gen.anim;

  const animTex = new THREE.DataTexture(bank.atlas, AW * 2, bank.rows, THREE.RGBAFormat, THREE.HalfFloatType);
  animTex.minFilter = animTex.magFilter = THREE.LinearFilter; animTex.needsUpdate = true;
  const LOOKS = Math.max(1024, Math.min(2048, capacity));
  const lookData = new Float32Array(LOOKS * LOOK_TEXELS * 4);
  const lookTex = new THREE.DataTexture(lookData, LOOK_TEXELS, LOOKS, THREE.RGBAFormat, THREE.FloatType);
  lookTex.needsUpdate = true;
  const detTex = new THREE.DataArrayTexture(gen.detail, TILE, TILE, LAYERS);
  detTex.format = THREE.RGBAFormat; detTex.type = THREE.UnsignedByteType;
  detTex.wrapS = THREE.RepeatWrapping; detTex.wrapT = THREE.ClampToEdgeWrapping; detTex.generateMipmaps = true;
  detTex.minFilter = THREE.LinearMipmapLinearFilter; detTex.magFilter = THREE.LinearFilter; detTex.anisotropy = 2; detTex.needsUpdate = true;

  const zoneA = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4()), zoneB = Array.from({ length: MAX_ZONES }, () => new THREE.Vector4(1, 0, 0, 0));
  const ov = bank.overlays;
  const U = { uAnim: { value: animTex }, uAnimSize: { value: new THREE.Vector2(1 / (AW * 2), 1 / bank.rows) },
    uOvQ: { value: Array.from({ length: 9 }, (_, k) => new THREE.Vector4().fromArray(ov, k * 8)) }, uOvT: { value: Array.from({ length: 9 }, (_, k) => new THREE.Vector3().fromArray(ov, k * 8 + 4)) },
    uLook: { value: lookTex }, uDetail: { value: detTex }, uZoneA: { value: zoneA }, uZoneB: { value: zoneB } };
  const bodyMat = (soft: boolean) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, transparent: soft, depthWrite: !soft });
    mat.name = soft ? 'crowd-people-soft' : 'crowd-people';
    extendMaterial(mat, {
      id: soft ? 'crowd-people-soft-v1' : 'crowd-people-v3', uniforms: U,
      apply(s) {
        let v = inject(s.vertexShader, 'common', vertPars(true));
        v = inject(v, 'beginnormal_vertex', VERT_VARY);
        v = inject(v, 'begin_vertex', 'transformed = gP;');
        s.vertexShader = v;
        let f = inject(s.fragmentShader, 'common', FRAG_PARS);
        f = inject(f, 'map_fragment', soft ? FRAG_MAIN.replace('if (dn > vAux.x) discard;', 'diffuseColor.a = vAux.x;') : FRAG_MAIN);
        f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = cRough;');
        f = inject(f, 'emissivemap_fragment', FRAG_NORMAL);
        f = inject(f, 'lights_fragment_begin', FRAG_LIGHT, 'before');
        f = inject(f, 'aomap_fragment', FRAG_AO);
        s.fragmentShader = f;
      },
    });
    return mat;
  };
  const mat = bodyMat(false);
  // Distant figures: diffuse only, with city light evaluated per vertex.
  const farPars = farLightPars() ?? 'varying vec3 vCityD; varying vec3 vCityF;\nvoid crowdCity(vec3 p, vec3 N, float indoor) { vCityD = vec3(0.0); vCityF = vec3(0.0); }';
  const farMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  farMat.name = 'crowd-people-far';
  extendMaterial(farMat, {
    id: 'crowd-people-far-v3', uniforms: U,
    apply(s) {
      let v = inject(s.vertexShader, 'common', vertPars(false) + LEAN_VPARS + farPars);
      v = inject(v, 'beginnormal_vertex', `crowdSkin(); objectNormal = gN;\n${LEAN_VERT}\n${FAR_LIGHT_VERT}`);
      s.vertexShader = inject(v, 'begin_vertex', 'transformed = gP;');
      let f = inject(s.fragmentShader, 'common', FAR_LIGHT_PARS + LEAN_FPARS);
      f = inject(f, 'map_fragment', LEAN_FRAG);
      f = inject(f, 'lights_fragment_begin', LEAN_LIGHT, 'before');
      s.fragmentShader = inject(f, 'aomap_fragment', LEAN_AO);
    },
  });
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = inject(inject(s.vertexShader, 'common', vertPars(false)), 'begin_vertex', 'crowdSkin(); transformed = gP;');
  };
  depthMat.customProgramCacheKey = () => 'crowd-people-depth-v3';
  const noColor = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

  const group = new THREE.Group();
  group.name = 'crowd-people'; group.userData.perfLayer = 'crowds'; group.userData.noReflection = true; group.matrixAutoUpdate = false;

  const vertBufs = gen.meshes.map((m) => new THREE.InterleavedBuffer(m.data, STRIDE));
  const makeBatch = (lod: number, cap: number, m: THREE.Material, group_ = -1, extra?: Uint16Array, xmask = 0): Batch => {
    const src = gen.meshes[lod]!, vb = vertBufs[lod]!;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    geo.setAttribute('aSkin', new THREE.InterleavedBufferAttribute(vb, 4, 6));
    geo.setAttribute('aInfo', new THREE.InterleavedBufferAttribute(vb, 4, 10));
    geo.setAttribute('aMorph', new THREE.InterleavedBufferAttribute(vb, 4, 14));
    const idx = extra ?? (group_ < 0 ? src.index : src.groups[group_]!.index);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const data = new Float32Array(cap * IA);
    const attr = new THREE.InstancedInterleavedBuffer(data, IA, 1).setUsage(THREE.DynamicDrawUsage);
    setInst(geo, attr);
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.userData.perfLayer = 'crowds'; mesh.name = `people-lod${lod}`;
    mesh.receiveShadow = true; mesh.visible = false;
    group.add(mesh);
    return { mesh, geo, attr, data, n: 0, cap, tris: idx.length / 3, mask: extra ? xmask : group_ > 0 ? GROUP_MASK[group_]! : 0 };
  };
  const caps = [48, 120, 800, capacity].map((c) => Math.min(capacity, c));
  const cat = (l: number, ...g: number[]) => { const a = g.flatMap((k) => Array.from(gen.meshes[l]!.groups[k]!.index)); return new Uint16Array(a); };
  const batches = caps.map((c, l) => makeBatch(l, c, l < 2 ? mat : farMat, 0));
  // Optional geometry: per-LOD skirt and accessory batches, one shared umbrella batch.
  const extras: Batch[][] = [[], [], [], []];
  for (let l = 0; l < 2; l++) extras[l]!.push(makeBatch(l, caps[l]!, mat, 1), makeBatch(l, caps[l]!, mat, 2));
  extras[2]!.push(makeBatch(2, caps[2]!, farMat, -1, cat(2, 1, 2), GROUP_MASK[1]! | GROUP_MASK[2]!));
  const umbNear = makeBatch(1, caps[0]! + caps[1]!, mat, 3);
  // The coarse canopy is one-sided; add the reverse winding so it shows from below.
  const uix = gen.meshes[2]!.groups[3]!.index, both = new Uint16Array(uix.length * 2); both.set(uix);
  for (let k = 0; k < uix.length; k += 3) { both[uix.length + k] = uix[k]!; both[uix.length + k + 1] = uix[k + 2]!; both[uix.length + k + 2] = uix[k + 1]!; }
  const umbFar = makeBatch(2, capacity, farMat, 3, both, GROUP_MASK[3]);
  extras[0]!.push(umbNear); extras[1]!.push(umbNear); extras[2]!.push(umbFar); extras[3]!.push(umbFar);
  // Stationary distant figures, rebuilt every third frame.
  const kept = makeBatch(3, capacity, farMat, 0);
  const keptTr: Tr[] = [], keptAt = new THREE.Vector3(), keptDir = new THREE.Vector3(), dirNow = new THREE.Vector3();
  let keptAge = 9, keptUid = new Float64Array(capacity).fill(-1);
  // Figures fading in front of a followed player are blended smoothly: depth first, then colour.
  const softMat = bodyMat(true);
  const softDepth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  softDepth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = inject(inject(s.vertexShader, 'common', vertPars(true)), 'begin_vertex', 'crowdSkin(); transformed = gP;');
  };
  softDepth.customProgramCacheKey = () => 'crowd-people-softdepth-v1';
  const soft = [0, 1].map((l) => {
    const B = makeBatch(l, 6, softMat, -1, l ? cat(1, 0, 1, 2, 3) : cat(0, 0, 1, 2));
    const D = new THREE.Mesh(B.geo, softDepth); D.frustumCulled = false; D.matrixAutoUpdate = false; D.userData.perfLayer = 'crowds'; D.renderOrder = 3; D.name = 'people-soft-depth';
    B.mesh.add(D); B.mesh.renderOrder = 4; B.mesh.name = 'people-soft';
    return B;
  });
  const all = [...batches, ...new Set(extras.flat()), ...soft];
  const caster = makeBatch(2, SHADOW_MAX * 2, noColor);
  caster.mesh.name = 'people-shadow';
  // Only the two nearest cascades; culling lets the cascade limit apply.
  caster.mesh.userData.shadowCascades = 2; caster.mesh.frustumCulled = true;
  const castSphere = (caster.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), SHADOW_DIST * 1.5)); caster.mesh.castShadow = true; caster.mesh.receiveShadow = false; caster.mesh.customDepthMaterial = depthMat;
  // Keep the proxy out of colour passes.
  caster.mesh.onBeforeRender = (_r, _s, _c, g) => { (g as THREE.InstancedBufferGeometry).instanceCount = 0; };
  caster.mesh.onAfterRender = (_r, _s, _c, g) => { (g as THREE.InstancedBufferGeometry).instanceCount = caster.n; };
  // Under the cascaded sun, reject colour passes outright: even an empty draw there can stall on its first use.
  if (ctx.services?.get<any>('render')?.pipeline?.systems?.some((x: { name: string }) => x.name === 'sun'))
    caster.mesh.intersectsFrustum = (f) => (f as { shadowCascade?: boolean }).shadowCascade === true && f.intersectsObject(caster.mesh);

  // Contact shadows.
  const blobCap = 300;
  const blobGeo = new THREE.InstancedBufferGeometry();
  blobGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  blobGeo.setIndex([0, 2, 1, 0, 3, 2]);
  const blobData = new Float32Array(blobCap * 8);
  const blobAttr = new THREE.InstancedInterleavedBuffer(blobData, 8, 1).setUsage(THREE.DynamicDrawUsage);
  blobGeo.setAttribute('bPos', new THREE.InterleavedBufferAttribute(blobAttr, 4, 0));
  blobGeo.setAttribute('bAux', new THREE.InterleavedBufferAttribute(blobAttr, 4, 4));
  blobGeo.instanceCount = 0;
  const blobMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 bPos; attribute vec4 bAux; varying vec3 vB;
      void main(){ vec2 q = position.xz * vec2(bAux.x, bAux.y); float c = cos(bPos.w), s = sin(bPos.w);
        vec3 p = bPos.xyz + vec3(q.x*c + q.y*s, 0.012 - q.y*bAux.w, -q.x*s + q.y*c); vB = vec3(position.xz, bAux.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec3 vB; void main(){ float d = length(vB.xy); float a = clamp(1.0 - d, 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, min(1.0, a*a*(3.0-2.0*a)) * vB.z); }`,
  });
  const blobs = new THREE.Mesh(blobGeo, blobMat);
  blobs.frustumCulled = false; blobs.matrixAutoUpdate = false; blobs.userData.perfLayer = 'crowds'; blobs.renderOrder = -1; blobs.name = 'people-contact'; blobs.visible = false;
  group.add(blobs);

  // ---- appearance cache
  interface Entry { look: Look; row: number; seen: number; key: number; ck: number }
  const looks = new Map<number, Entry>();
  const byRow: (Entry | undefined)[] = [];
  let nextRow = 0, frameNo = 0;
  const lookKey = (seed: number, style: number, body: number, fan: boolean) => seed * 512 + (fan ? 256 : 0) + (style << 2) + (body & 3);
  const lookFor = (seed: number, style: number, body: number, fan: boolean): Entry => {
    const key = lookKey(seed, style, body, fan);
    let e = looks.get(key);
    if (!e) {
      let row = nextRow;
      if (nextRow < LOOKS) nextRow++;
      else { for (let k = 0; k < LOOKS; k++) { const r = (lookCursor = (lookCursor + 1) % LOOKS); if (byRow[r]!.seen !== frameNo) { row = r; break; } } row %= LOOKS; looks.delete(byRow[row]!.key); byRow[row]!.key = -1; }
      const look = makeLook(seed, style, body, fan);
      e = { look, row, seen: frameNo, key, ck: costKey(look.mask) };
      packLook(e.look, lookData, row * LOOK_TEXELS * 4);
      lookTex.addUpdateRange(row * LOOK_TEXELS * 4, LOOK_TEXELS * 4);
      lookTex.needsUpdate = true;
      looks.set(key, e); byRow[row] = e;
    }
    e.seen = frameNo;
    return e;
  };
  let lookCursor = 0;
  const dressed = new WeakMap<Look, Entry>();
  const dressRow = (look: Look): number => {
    let e = dressed.get(look);
    if (!e || byRow[e.row] !== e) {
      let row = nextRow;
      if (nextRow < LOOKS) nextRow++;
      else { for (let k = 0; k < LOOKS; k++) { const r = (lookCursor = (lookCursor + 1) % LOOKS); if (byRow[r]!.seen !== frameNo) { row = r; break; } } row %= LOOKS; looks.delete(byRow[row]!.key); byRow[row]!.key = -1; }
      e = { look, row, seen: frameNo, key: -1, ck: 0 };
      packLook(look, lookData, row * LOOK_TEXELS * 4);
      lookTex.addUpdateRange(row * LOOK_TEXELS * 4, LOOK_TEXELS * 4);
      lookTex.needsUpdate = true;
      dressed.set(look, e); byRow[row] = e;
    }
    e.seen = frameNo;
    return e.row;
  };

  type Tr = Track & { scale: number; batch: Batch; at: number; x: number; z: number; passed: number; clip: number; cache: (ClipInfo | undefined)[]; ckey: number; from: number; xf: number; lock: FootLock | null; slot: number; clipNew: boolean; hold: number; was: ClipInfo | null; sw: number; look: Entry | null };
  const tracks = new Map<number, Tr>();
  // Tracks by buffer slot; slots are usually stable between frames.
  const bySlot: (Tr | undefined)[] = new Array(capacity);
  const fa = new Float32Array(6), fbk = new Float32Array(6);

  // ---- culling
  const frusta: THREE.Frustum[] = [], cams: THREE.Vector3[] = [];
  let nViews = 0;
  const m4 = new THREE.Matrix4(), sph = new THREE.Sphere(new THREE.Vector3(), 1.3);
  const addView = (c: THREE.Camera) => {
    c.updateMatrixWorld();
    const fr = (frusta[nViews] ??= new THREE.Frustum());
    fr.setFromProjectionMatrix(m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    (cams[nViews] ??= new THREE.Vector3()).setFromMatrixPosition(c.matrixWorld);
    nViews++;
  };
  const planes = new Float64Array(24);
  let order = new Float64Array(1024), dist = new Float32Array(1024), farList = new Int32Array(1024);

  const costKey = (mk: number) => (mk & GROUP_MASK[1]! ? 1 : 0) | (mk & GROUP_MASK[2]! ? 2 : 0) | (mk & GROUP_MASK[3]! ? 4 : 0);
  const costOf = [0, 1, 2, 3].map((l) => Array.from({ length: 8 }, (_, k) => {
    const mk = (k & 1 ? GROUP_MASK[1]! : 0) | (k & 2 ? GROUP_MASK[2]! : 0) | (k & 4 ? GROUP_MASK[3]! : 0);
    return batches[l]!.tris + extras[l]!.reduce((s, x) => s + (x.mask & mk ? x.tris : 0), 0);
  }));
  let probe: { geo: THREE.BufferGeometry; attr: THREE.InstancedInterleavedBuffer; mat: THREE.ShaderMaterial; pts: THREE.Points; rt: THREE.WebGLRenderTarget; out: Float32Array } | null = null;
  const runProbe = (inst: Float32Array, bone: number, p: [number, number, number]) => {
    if (!probe) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
      const attr = new THREE.InstancedInterleavedBuffer(new Float32Array(IA), IA, 1); setInst(geo, attr);
      const pm = new THREE.ShaderMaterial({
        uniforms: { ...U, uB: { value: 0 }, uP: { value: new THREE.Vector3() } },
        vertexShader: `attribute vec4 iPos, iA, iS0, iS1, iM, iO, iC, iX, iF; uniform int uB; uniform vec3 uP; varying vec3 vO;
${POSE_GLSL}
void main(){ pF0 = vec3(iX.zw, iF.x); pF1 = iF.yzw; pS0 = iS0; pS1 = iS1; pM = iM; pO = iO; pC = iC; vec3 q = skinV(poseBone(uB), uB, uP) * iA.x;
float c = cos(iPos.w), s = sin(iPos.w); vO = iPos.xyz + vec3(q.x*c + q.z*s, q.y, -q.x*s + q.z*c); gl_Position = vec4(0, 0, 0, 1); gl_PointSize = 4.0; }`,
        fragmentShader: 'varying vec3 vO; void main(){ gl_FragColor = vec4(vO, 1.0); }', depthTest: false,
      });
      attr.meshPerAttribute = 1;
      const pts = new THREE.Points(geo, pm); pts.frustumCulled = false;
      probe = { geo, attr, mat: pm, pts, rt: new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false }), out: new Float32Array(4) };
    }
    probe.attr.array.set(inst); probe.attr.needsUpdate = true;
    probe.mat.uniforms.uB!.value = bone; probe.mat.uniforms.uP!.value.set(...p);
    const prev = R.getRenderTarget();
    R.setRenderTarget(probe.rt); R.render(probe.pts, ctx.camera); R.readRenderTargetPixels(probe.rt, 0, 0, 1, 1, probe.out); R.setRenderTarget(prev);
    return Array.from(probe.out);
  };

  let qScale = 1, shadowsOn = true;
  const stats: CrowdRenderStats = { visible: 0, draws: 0, triangles: 0, perLod: [0, 0, 0, 0] };
  const perLod = [0, 0, 0, 0];
  let cpuMs = 0, budgetNow = TRI_BUDGET, culled = 0;

  const pick = (tr: { cache: (ClipInfo | undefined)[]; ckey: number; side: number; slot: number }, clip: number, L: Look, flags: number, wet: boolean) => {
    const ck = (flags & FLAG.umbrella) | (tr.side > 0 ? 2 : 0) | (wet ? 4 : 0) | (tr.slot << 3);
    if (ck !== tr.ckey) { tr.cache.length = 0; tr.ckey = ck; }
    return (tr.cache[clip] ??= clipFor(bank, CLIPS[clip] ?? 'stand', clip, L, tr.side, flags, tr.slot, wet));
  };
  // Pose families in use near the camera (x, z, family, uid), from this frame and the last.
  const NEAR = 64;
  let nbA = new Float32Array(NEAR * 4), nbB = new Float32Array(NEAR * 4), nA = 0, nB = 0;
  const taken = (x: number, z: number, uid: number) => {
    let m = 0;
    for (let q = 0; q < 2; q++) {
      const T = q ? nbB : nbA, cnt = q ? nB : nA;
      for (let k = 0; k < cnt * 4; k += 4) {
        const dx = T[k]! - x, dz = T[k + 1]! - z;
        if (dx * dx + dz * dz < 16 && T[k + 3] !== uid) m |= 1 << T[k + 2]!;
      }
    }
    return m;
  };
  const fam = (c: ClipInfo, slot: number) => { const f = familyOf(c.name); return f < 0 ? 16 + slot : f; };
  const freeSlot = (want: number, x: number, z: number, uid: number, clip: number, L: Look, flags: number, avoid = -1) => {
    const m = taken(x, z, uid) | (avoid >= 0 ? 1 << avoid : 0);
    if (!m) return want;
    for (let k = 0; k < 10; k++) { const s = (want + k * 3) % 10; if (!(m & (1 << fam(clipFor(bank, CLIPS[clip]!, clip, L, 1, flags, s), s)))) return s; }
    return want;
  };

  let near: NearLayer | null = null, gone = false;
  const dine = direct?.(group, U) ?? null;
  const held: Batch = { ...batches[0]!, data: new Float32Array(256 * IA), n: 0, cap: 256 };
  const fig = {} as SeamFigure;
  const steppers = new WeakSet<FootLock>(), home = [0, 0, 0, 0], lifts = [0, 0];
  createNearLayer({ ctx, root: group, bank, uniforms: U }).then((l) => { if (gone) l?.dispose(); else near = l; }, (err) => console.warn('[characters] near layer unavailable', err));

  const setQ = (q: QualitySettings) => { qScale = [0.5, 1, 1.5, 2][q.level] ?? 1; shadowsOn = q.shadows; };
  if (ctx.quality) setQ(ctx.quality);

  const self: PeopleRenderer = {
    object: group,
    debug: {
      forceLod: -1, noLock: false, fixedIdle: false,
      gpuMs() {
        const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType }), hp = new Uint16Array(4);
        const hidden = ctx.scene.children.filter((c) => c.visible && !(c as THREE.Light).isLight);
        const parent = group.parent, bg = ctx.scene.background, cast = caster.mesh.castShadow, prev = R.getRenderTarget();
        for (const c of hidden) c.visible = false;
        ctx.scene.add(group); group.visible = true; ctx.scene.background = null; caster.mesh.castShadow = false;
        const run = (on: boolean) => {
          group.visible = on; R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
          const s = performance.now();
          for (let k = 0; k < 30; k++) R.render(ctx.scene, ctx.camera);
          R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
          return (performance.now() - s) / 30;
        };
        run(true); run(false);
        const a: number[] = [], b: number[] = [];
        for (let k = 0; k < 7; k++) { b.push(run(false)); a.push(run(true)); }
        const med = (v: number[]) => v.sort((x, y) => x - y)[3]!;
        R.setRenderTarget(prev); group.visible = true; ctx.scene.background = bg; caster.mesh.castShadow = cast;
        if (parent) parent.add(group); else group.removeFromParent();
        for (const c of hidden) c.visible = true;
        rt.dispose();
        return +(med(a) - med(b)).toFixed(3);
      },
      detail: () => ({ visible: stats.visible, draws: stats.draws, triangles: stats.triangles, cpuMs, shadowCasters: caster.n, budget: budgetNow, dropped: culled, genMs: gen.ms, gpuMB: gpuBytes / 1048576 }),
      probe: (uid, bone, p) => {
        const t = tracks.get(uid);
        if (!t || t.seen !== frameNo) return null;
        return runProbe(t.batch.data.subarray(t.at, t.at + IA), bone, p);
      },
      trackOf: (uid) => tracks.get(uid) ?? null,
    },
    setQuality: (q) => { setQ(q); near?.setQuality(q); },
    stats: () => stats,
    dispose() {
      releaseCrowdFrame();
      gone = true; near?.dispose(); near = null; dine?.dispose();
      for (const b of [...all, kept, caster]) b.geo.dispose();
      if (probe) { probe.geo.dispose(); probe.mat.dispose(); probe.rt.dispose(); }
      for (const d of [animTex, lookTex, detTex, mat, farMat, depthMat, softMat, softDepth, noColor, blobGeo, blobMat]) d.dispose();
      group.removeFromParent();
    },
    update(b: CrowdBuffer, f: CrowdRenderFrame) {
      const t0 = performance.now();
      frameNo++;
      nViews = 0;
      const views = ctx.views;
      if (views && views.length > 1) for (let v = 0; v < views.length; v++) addView(views[v]!.camera);
      else addView(f.camera);
      castSphere.center.copy(cams[0]!); castSphere.radius = nViews > 1 ? 1e5 : SHADOW_DIST * 1.5;
      for (let z = 0; z < MAX_ZONES; z++) {
        const Z = b.zones[z]; if (!Z) break;
        zoneA[z]!.set(Z.r, Z.g, Z.b, Z.indoor); zoneB[z]!.set(Z.skyVis, 0, 0, 0);
      }

      dine?.begin(b, f, near);
      beginCrowdFrame(b, cams[0]!, nViews === 1, f.dt);
      const n = Math.min(b.count, capacity);
      if (order.length < n) { order = new Float64Array(n * 2); dist = new Float32Array(n * 2); farList = new Int32Array(n * 2); keptUid = new Float64Array(n * 2).fill(-1); keptAge = 9; }
      const race = f.budget < 1 && f.indoor <= 0.5, LD = race ? RACE_DIST : LOD_DIST, LM = race ? RACE_MAX : LOD_MAX;
      // Beyond every detailed tier order doesn't matter, so those figures skip the sort.
      const sortTo = self.debug.forceLod >= 0 ? 1e9 : LD[2]! * 1.12 * (1 + 0.5 * f.indoor) * (1 + Math.max(0, qScale - 1) * 0.3) + 1;
      let nf = 0;
      // cull
      let m = 0, numbs = 0;
      for (let q = 0; q < 6; q++) { const P_ = frusta[0]!.planes[q]!; planes[q * 4] = P_.normal.x; planes[q * 4 + 1] = P_.normal.y; planes[q * 4 + 2] = P_.normal.z; planes[q * 4 + 3] = P_.constant; }
      const far = FAR * (0.6 + 0.4 * qScale) * (0.5 + 0.5 * f.budget);
      const keepOn = nViews === 1 && self.debug.forceLod < 0 && f.dt > 0 && f.dt < 0.1, keepFrom = race ? 32 : Math.max(50, sortTo);
      const keep2 = keepFrom * keepFrom;
      f.camera.getWorldDirection(dirNow);
      const reuse = keepOn && keptAge < 2 && keptAt.distanceToSquared(cams[0]!) < 9 && keptDir.dot(dirNow) > 0.999;
      if (reuse) keptAge++;
      else { if (kept.n) keptUid.fill(-1); kept.n = 0; keptAge = 0; keptAt.copy(cams[0]!); keptDir.copy(dirNow); }
      const c0x = cams[0]!.x, c0y = cams[0]!.y, c0z = cams[0]!.z, far2 = far * far;
      for (let i = 0; i < n; i++) {
        if (reuse && keptUid[i] === b.uid[i]) continue;
        if (b.fade[i]! <= 0.01) continue;
        const x = b.x[i]!, y = b.y[i]! + 0.9, z = b.z[i]!;
        let best = 1e9;
        if (nViews === 1) {
          const dx = x - c0x, dy = y - c0y, dz = z - c0z, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 >= far2) continue;
          if (d2 >= 16) {
            let out = false;
            // Extra margin covers camera motion while distant figures are held.
            const mg = keepOn && d2 > keep2 ? -3.5 - Math.sqrt(d2) * 0.05 : -1.3;
            for (let q = 0; q < 24; q += 4) if (planes[q]! * x + planes[q + 1]! * y + planes[q + 2]! * z + planes[q + 3]! < mg) { out = true; break; }
            if (out) continue;
          }
          best = Math.sqrt(d2);
        } else {
        sph.center.set(x, y, z);
        for (let v = 0; v < nViews; v++) {
          const d = sph.center.distanceTo(cams[v]!);
          if (d < best && d < far && (d < 4 || frusta[v]!.intersectsSphere(sph))) best = d;
        }
        if (best > far) continue;
        }
        const close = (b.flags[i]! & FLAG.close) !== 0;
        let key = close ? best * 0.7 : best;
        if (key < sortTo) {
          let tr = bySlot[i];
          if (!tr || tr.uid !== b.uid[i]) tr = bySlot[i] = tracks.get(b.uid[i]!);
          if (tr && frameNo - tr.seen < 3 && tr.lod < 2) key *= 0.95; // keeps order stable where caps bind
        }
        if (b.flags[i]! & FLAG.umbrella) numbs++;
        dist[i] = key;
        if (key < sortTo) order[m++] = Math.floor(key * 100) * 65536 + i; else farList[nf++] = i;
      }
      order.subarray(0, m).sort();
      for (let k = 0; k < nf; k++) order[m + k] = farList[k]!;
      m += nf;
      const sub = order, total = m + kept.n;
      culled = 0;

      const fb = Math.max(0, Math.min(1, f.budget));
      // The host's reduction already bounds cost, so apply it to the full allowance.
      budgetNow = Math.floor(TRI_BUDGET * (f.indoor > 0.5 ? 0.9 * fb : race ? Math.min(RACE_SPEND, fb * 0.45) : SPEND) * qScale);
      const indoor = f.indoor;
      // Split what remains after everyone has at least the far form, so no tier starves the next.
      // Every figure costs shading time whatever its mesh, so very large crowds upgrade fewer of them.
      const crowdTax = Math.max(0, total - 600) * 60;
      const spare = Math.max(0, budgetNow - crowdTax - total * (batches[3]!.tris + 4) - numbs * umbFar.tris);
      for (let l = 0; l < 2; l++) lodMax[l] = Math.min(caps[l]!, Math.round(LM[l]! * qScale * (l === 0 ? 1 + indoor : 1)), Math.floor((spare * (total < 120 ? 0.6 : SHARE[l]!) * (l === 0 ? 1 + indoor : 1)) / (batches[l]!.tris + 250 - batches[3]!.tris)));
      lodMax[2] = Math.min(caps[2]!, Math.round(LM[2]! * qScale), Math.max(race ? 40 : 60, Math.floor(spare * 0.6 / (batches[2]!.tris + 40))));
      const dsc = (1 + 0.5 * indoor) * (qScale < 1 ? 0.75 : 1 + (qScale - 1) * 0.3);
      for (let l = 0; l < all.length; l++) all[l]!.n = 0;
      held.n = 0;
      near?.begin({ focus: crowdFocusOn(), buf: b, frame: f, race, budget: budgetNow, forceLod: self.debug.forceLod, lookAt: (i) => lookFor(b.seed[i]!, b.style[i]!, b.body[i]!, false).look });
      const keepTo = near?.keepTo && self.debug.forceLod < 0 ? Math.min(near.keepTo, far * 0.9) : 0;
      caster.n = 0; perLod.fill(0);
      { const T = nbB; nbB = nbA; nbA = T; nB = nA; nA = 0; }
      let nb = 0, used = kept.n * batches[3]!.tris, fading = 0, slot = kept.n, minLod = 0;
      perLod[3] = kept.n;
      for (let k = 0; k < kept.n; k++) { const t = keptTr[k]!; t.seen = frameNo; t.look!.seen = frameNo; }
      const farTris = batches[3]!.tris + 1;
      const shadowMax = shadowsOn ? Math.min(caster.cap, Math.round(SHADOW_MAX * (race ? 0.4 : 1) * qScale)) : 0, shadowDist = race ? 20 : SHADOW_DIST, blobDist = race ? 25 : 45;
      const dt = f.dt;

      for (let o = 0; o < m; o++) {
        const i = sub[o]! % 65536, uid = b.uid[i]!, flags = b.flags[i]!, d = dist[i]!;
        if (flags & FLAG.umbrella) numbs--;
        let tr = bySlot[i];
        if (!tr || tr.uid !== uid) tr = bySlot[i] = tracks.get(uid);
        if (reuse && tr && tr.seen === frameNo) continue;
        const fresh = !tr || frameNo - tr.seen > 2;
        if (keepTo && tr && !fresh && d < keepTo && d >= blobDist && !dine?.has(i) && near!.keep!(uid, i, d)) {
          tr.seen = frameNo; tr.look!.seen = frameNo; tr.lod = 3; tr.from = -1; tr.xf = 1;
          perLod[3]!++; slot++;
          continue;
        }
        if (!tr) { tr = Object.assign(newTrack(), { uid, scale: 1, batch: batches[0]!, at: 0, x: b.x[i]!, z: b.z[i]!, passed: 0, clip: -1, cache: [] as (ClipInfo | undefined)[], ckey: -1, from: -1, xf: 1, lock: null, slot: -1, clipNew: false, hold: 0, was: null, sw: 1, look: null }); tracks.set(uid, tr); bySlot[i] = tr; }

        const zone = b.zone[i]! < MAX_ZONES ? b.zone[i]! : 0;
        const Z = b.zones[zone];
        // During a race an outdoor light zone marks the host's floodlit spectators.
        const fan = zone > 0 && fb < 1 && !!Z && Z.indoor === 0 && b.style[i] !== FAN_STYLE;
        let e = tr.look;
        if (!e || e.key !== lookKey(b.seed[i]!, b.style[i]!, b.body[i]!, fan)) e = tr.look = lookFor(b.seed[i]!, b.style[i]!, b.body[i]!, fan);
        e.seen = frameNo;
        const L = e.look;
        const soaked = f.rain > 0.4 && !(flags & (FLAG.umbrella | FLAG.sheltered)) && !(Z && Z.indoor > 0.5);
        const emask = e.ck | (flags & FLAG.umbrella ? 4 : 0);
        let lod: number;
        if (self.debug.forceLod >= 0) lod = self.debug.forceLod;
        else if (d >= sortTo) lod = 3;
        else {
          lod = minLod;
          while (lod < 3) {
            const lim = LD[lod]! * dsc * (flags & FLAG.close && lod === 0 ? 1.3 : 1);
            const h = !fresh && tr.lod <= lod ? 1.12 : 1;
            if (d >= lim * h) { lod++; continue; }
            const need = costOf[lod]![emask]! + Math.max(0, Math.min(m - o - 1, blobCap - nb - 1)) * 2 + 2 + (m - o - 1) * farTris + numbs * umbFar.tris;
            if (batches[lod]!.n + (near ? perLod[lod]! - batches[lod]!.n : 0) < lodMax[lod]! && used + need <= budgetNow) break;
            lod++; minLod = lod;
          }
        }
        const cost = costOf[lod]![emask]!;
        const B = batches[lod]!;
        if (B.n >= B.cap || (self.debug.forceLod < 0 && used + cost + (nb < blobCap ? 2 : 0) > budgetNow)) { culled++; continue; }
        if (fresh || dt > 1) { tr.from = -1; tr.xf = 1; }
        else if (lod !== tr.lod) { tr.from = tr.lod; tr.xf = 0; }
        if (tr.from >= 0 && (tr.xf += dt / XFADE) >= 1) { tr.from = -1; tr.xf = 1; }
        used += cost; perLod[lod]!++; tr.lod = lod; tr.seen = frameNo; tr.batch = B; tr.at = B.n * IA;

        tr.scale = L.scale;
        let clip = b.clip[i]!, prev = b.prevClip[i]!;
        if (clip >= CLIPS.length) clip = 0;
        if (prev >= CLIPS.length) prev = 0;
        const moving = isLocomotion(clip), wasMoving = isLocomotion(prev);
        let blend = b.blend[i]!;
        if (prev === clip) blend = 1;
        blend = blend * blend * (3 - 2 * blend);
        const led = dine !== null && dine.has(i), own = led ? dine!.dress(i, L) : null, base = led ? dine!.wear(i, L) : L;
        const worn = own ?? near?.dress?.(uid, base, d, fresh || dt > 1) ?? null;
        // Gait and posture follow what the figure is seen wearing.
        const M = worn ?? L;
        const speed = Math.abs(b.speed[i]!);
        if (tr.slot < 0) { tr.slot = L.idle; tr.hold = 2 + L.phase * 6; }
        if (clip !== tr.clip) { tr.clipNew = wasMoving; tr.was = null; tr.sw = 1; tr.clip = clip; tr.passed = 0; tr.side = b.lookYaw[i]! > 0 ? 1 : b.lookYaw[i]! < 0 ? -1 : (L.idle & 1 ? 1 : -1); }
        let ct = b.clipTime[i]!;
        if (clip === CLIP.sidestep) {
          // Step toward the actual sideways travel, repeating while it continues.
          const dx = b.x[i]! - tr.x, dz = b.z[i]! - tr.z, h = b.heading[i]!, lat = dx * Math.cos(h) - dz * Math.sin(h);
          if (!fresh && Math.abs(lat) > 0.004) tr.side = lat > 0 ? 1 : -1;
          const adv = fresh ? 0 : Math.abs(b.travel[i]! - tr.travel);
          if (adv > 0 && adv < 1) tr.passed += adv;
          if (tr.passed > 0.05) ct = Math.min(0.79, 0.1 + ((tr.passed / (0.9 * L.scale)) % 1) * 0.6);
        }
        tr.x = b.x[i]!; tr.z = b.z[i]!;

        let a = B.n++ * IA;
        const A = B.data, w0 = a + 8, w1 = a + 12;
        let prop = 0, s0 = 0, s1 = 0, d0 = 0, d1 = 0, mv = 0;
        const seatM = (b.seat[i]! > 0.05 ? b.seat[i]! : 0.45) / L.scale;
        A[w1] = 0; A[w1 + 1] = 0; A[w1 + 2] = 1;
        if (moving || (wasMoving && blend < 1)) {
          const kind = gaitFor(moving ? clip : prev, M, soaked);
          advanceGait(tr, b.travel[i]!, speed, kind, L, dt, fresh, !moving);
          if (moving) gaitRows(bank, kind, tr.phase, tr.L / L.scale, A, w0);
          if (!moving) gaitRows(bank, kind, tr.phase, tr.L / L.scale, A, w1);
          else if (wasMoving && blend < 1) gaitRows(bank, gaitFor(prev, M, soaked), tr.phase, tr.L / L.scale, A, w1);
        } else tr.travel = b.travel[i]!;
        if (!moving && VARIED[clip] && d < (L.fan ? 22 : 30) && !self.debug.fixedIdle) {
          const uidf = uid & 0xffff;
          if (fresh || tr.clipNew) tr.slot = freeSlot(tr.slot, b.x[i]!, b.z[i]!, uidf, clip, M, flags);
          else if (blend >= 1 && !(flags & FLAG.umbrella) && !soaked && SHIFTS(clip, M) && (tr.hold -= dt) <= 0) {
            // Change posture every several seconds.
            tr.was = pick(tr, clip, M, flags, soaked); tr.sw = 0;
            tr.slot = freeSlot((tr.slot + 1 + ((uid + frameNo) % 8)) % 10, b.x[i]!, b.z[i]!, uidf, clip, M, flags, fam(tr.was, tr.slot));
            tr.hold = 5 + ((L.phase * 13.7 + tr.slot * 0.37) % 1) * 5;
          }
          if (nA < NEAR) { const k = nA++ * 4; nbA[k] = b.x[i]!; nbA[k + 1] = b.z[i]!; nbA[k + 2] = fam(pick(tr, clip, M, flags, soaked), tr.slot); nbA[k + 3] = uidf; }
        }
        tr.clipNew = false;
        if (!moving) {
          const c0 = pick(tr, clip, M, flags, soaked); d0 = clipRows(c0, ct, L, seatM, A, w0); s0 = c0.seat; prop = c0.prop;
          if (tr.was) {
            tr.sw += dt / 1.1;
            if (tr.sw >= 1 || blend < 1 || dt > 1) { tr.was = null; tr.sw = 1; }
            else {
              const c1 = tr.was; d1 = clipRows(c1, ct, L, seatM, A, w1); s1 = c1.seat;
              blend = tr.sw * tr.sw * (3 - 2 * tr.sw); prev = clip;
              if (blend < 0.5) prop = c1.prop;
            }
          }
        } else mv = blend;
        if (blend < 1 && !tr.was) {
          if (!wasMoving) { const c1 = pick(tr, prev, M, flags, soaked); d1 = clipRows(c1, b.prevTime[i]!, L, seatM, A, w1); s1 = c1.seat; if (blend < 0.5) prop = c1.prop; } else { mv += 1 - blend; if (blend < 0.5) prop = 0; }
        }
        const seatW = s0 * blend + s1 * (1 - blend);
        const slope = Math.max(-0.8, Math.min(0.8, b.slope[i]!)) * (seatW > 0.5 || clip === CLIP.kneel || clip === CLIP.ride ? 0 : 1);
        const dy = d0 * blend + d1 * (1 - blend) - Math.abs(slope) * (0.08 + 0.1 * mv);
        A[w0 + 3] = blend; A[w1 + 3] = dy;
        const gz = (GLANCE[clip]! * blend) + (GLANCE[prev]! * (1 - blend));
        // An external look target overrides the idle glance.
        const look = b.lookYaw[i]!;
        A[a + 16] = Math.max(-1.3, Math.min(1.3, look + (L.gaze * gz * (L.calm ? 0.3 : 1)) / (1 + 6 * Math.abs(look))));
        A[a + 17] = Math.max(-0.1, Math.min(0.1, b.turn[i]! * speed * 0.025)) * mv;
        A[a + 18] = slope;
        A[a + 19] = L.stoop + (soaked && !L.calm && (L.carry || L.gait === 2) ? 0.12 : 0) + (moving ? Math.max(-0.05, Math.min(0.1, slope * 0.2)) : 0);

        if (lod < 2 && seatW === 0) applyBody(tr, A, a, speed, b.turn[i]!, look, moving, mv, dt, fresh, L.phase); else { tr.lag = 0; if (!moving) tr.going = 0; }
        const seated = s0 === 1 || clip === CLIP.kneel;
        const calmPose = clip === CLIP.pray || clip === CLIP.kneel;
        const umb = (flags & FLAG.umbrella) !== 0 && !seated && !calmPose;
        const phone = (flags & FLAG.phoneWalk) !== 0 && !umb && !L.calm && PHONE_OK[clip] === 1;
        const carry = L.carry && !seated && !calmPose;
        A[a + 20] = umb ? -1 : phone ? 1 : 0;
        A[a + 21] = carry ? (!CALM_ARMS[clip] ? 1 : moving ? (clip === CLIP.walk && !soaked && L.gait !== 2 ? 0.1 : 0.6) : 0.85) : umb && RAISED[clip] ? 1 : 0;
        A[a + 22] = phone ? 0.4 : 0;
        A[a + 23] = L.shoulder;

        let mask = worn ? worn.mask : L.mask;
        if (!carry) mask &= ~(1 << P.bag);
        if (seated) mask &= ~(1 << P.tote);
        if (umb) mask |= 1 << P.umbrella;
        else if (prop === PROP.phone || phone) mask |= 1 << P.phone;
        else if (prop === PROP.cup) mask |= 1 << P.cup;


        let fade = b.fade[i]!, bx = b.x[i]!, bz = b.z[i]!, turn = 0, veil = 1, aside = false;
        if (d < 16 && crowdFocusOn()) {
          if (!seated && crowdGive(i)) {
            bx = given.x; bz = given.z; turn = given.turn; aside = !moving;
            A[a + 16] = Math.max(-1.3, Math.min(1.3, A[a + 16]! + given.look * (1 - Math.min(1, Math.abs(look) * 3))));
          }
          veil = crowdFocusFade(bx, b.y[i]!, bz, umb, uid, L.scale); fade *= veil;
        }
        if (d > far * 0.9 && !(flags & FLAG.close)) fade *= Math.max(0, (far - d) / (far * 0.1));
        // Figures that crowd the lens dissolve.
        if (d < 2 && nViews === 1 && !crowdFocusOn()) { const dd = Math.hypot(b.x[i]! - cams[0]!.x, b.z[i]! - cams[0]!.z); if (cams[0]!.y < b.y[i]! + 2.2) fade *= Math.max(0, Math.min(1, (dd - (flags & FLAG.close ? 0.35 : 0.6)) / 0.4)); }
        const wet = flags & FLAG.sheltered || (Z && Z.indoor > 0.5) ? 0 : umb ? 0.35 : 1;
        A[a] = bx; A[a + 1] = b.y[i]!; A[a + 2] = bz; const hd = b.heading[i]! - tr.lag + turn; A[a + 3] = hd;
        const kept3 = keepTo > 0 && lod === 3 && d < keepTo && !led;
        A[a + 4] = L.scale; A[a + 5] = worn && !kept3 ? dressRow(worn) : e.row; A[a + 6] = mask; A[a + 7] = fade;
        A[a + 24] = zone; A[a + 25] = wet + (soaked ? 1 : 0); A[a + 26] = L.headScale;
        A[a + 27] = lod < 2 ? 1 : lod === 3 ? -1 : 0;
        if (lod === 3) { A[w0 + 3] = 1; A[a + 16] = 0; A[a + 21] = 0; }
        A[a + 28] = 0; A[a + 29] = L.fan ? 1 : 0; if (lod < 2) for (let j = 30; j < 36; j++) A[a + j] = 0;
        let posed = false;
        if (led && dine!.pose(i, A, a, L, lod)) { posed = true; prop = 0; }
        if (posed) { if (tr.lock) tr.lock.on = false; }
        else if (lod < 2 && !self.debug.noLock && LOCKABLE[clip] && (blend >= 1 || LOCKABLE[prev])) {
          const K = (tr.lock ??= newLock());
          if (fresh || dt > 1) K.on = false;
          sampleFeet(bank.feet, bank.footRow, A, w0, fa);
          if (blend < 1) { sampleFeet(bank.feet, bank.footRow, A, w1, fbk); for (let j = 0; j < 6; j++) fa[j] = fbk[j]! + (fa[j]! - fbk[j]!) * blend; }
          const ch_ = Math.cos(hd), sh_ = Math.sin(hd), sc = L.scale;
          const stepping = aside && (given.busy > 0.02 || steppers.has(K));
          if (stepping !== steppers.has(K)) {
            K.step[0] = K.step[1] = -1; K.held[0] = K.held[1] = true;
            if (stepping) steppers.add(K); else steppers.delete(K);
          }
          if (stepping) {
            for (let k = 0; k < 2; k++) { const lx_ = fa[k * 2]! * sc, lz_ = fa[k * 2 + 1]! * sc; home[k * 2] = bx + lx_ * ch_ + lz_ * sh_; home[k * 2 + 1] = bz - lx_ * sh_ + lz_ * ch_; }
            if (!stepAside(K, home, given.vx, given.vz, dt, sc, lifts)) steppers.delete(K);
          }
          for (let k = 0; k < 2; k++) {
            const lx_ = fa[k * 2]! * sc, lz_ = fa[k * 2 + 1]! * sc;
            const lift = stepping ? lifts[k]! : lockFoot(K, k, bx + lx_ * ch_ + lz_ * sh_, bz - lx_ * sh_ + lz_ * ch_, footDown(K, k, fa[4 + k]!, !moving && wasMoving && blend < 1), !moving && blend > 0.6, dt, sc);
            const ox = K.ox[k]! / sc, oz = K.oz[k]! / sc, o = a + 30 + k * 3;
            A[o] = ox * ch_ - oz * sh_; A[o + 1] = lift / sc; A[o + 2] = ox * sh_ + oz * ch_;
          }
          K.on = true;
        } else if (tr.lock) tr.lock.on = false;
        let mine = false;
        let hand = 0;
        if (near && !own && (kept3 || ((lod <= (near.maxLod ?? 1) || (worn && lod < 3)) && held.n < held.cap))) {
          if (lod >= 2) for (let j = 30; j < 36; j++) A[a + j] = 0;
          const F = fig;
          F.uid = uid; F.slot = i; F.look = base; F.dist = d; F.lod = lod; F.clip = clip; F.seated = seated; F.fresh = fresh;
          F.veil = veil < 0.999; F.prop = phone ? 1 : prop; F.umbrella = umb; F.inst = A; F.at = a;
          near.adjust?.(F);
          fig.handover = 0; fig.moved = false;
          const spent = near.offer(F);
          hand = F.handover ?? 0;
          if (worn && kept3 && (spent < 0 || hand)) A[a + 5] = dressRow(worn);
          if (hand && kept3 && held.n >= held.cap) hand = 0;
          if (hand) { tr.from = -1; tr.xf = 1; A[a + 28] = hand; }
          // A layer may stand the figure a step aside; its contact shadow goes with it.
          if (spent >= 0 && F.moved) { bx = A[a]!; bz = A[a + 2]!; }
          if (spent >= 0 && kept3 && (!hand || held.n >= held.cap)) { mine = true; used -= cost; tr.from = -1; tr.xf = 1; B.n--; }
          else if (spent >= 0) {
            mine = true; used += spent - cost; tr.from = -1; tr.xf = 1;
            const c = held.n++ * IA;
            held.data.set(A.subarray(a, a + IA), c);
            if (!hand) B.n--;
            tr.batch = held; tr.at = c;
          }
        }
        if (!mine && veil < 0.999 && lod < 2) {
          const S = soft[umb ? 1 : lod]!;
          if (veil < 0.01 || S.n < S.cap) {
            const T = veil < 0.01 ? held : S;
            if (T.n < T.cap) {
              const c = T.n++ * IA; T.data.set(A.subarray(a, a + IA), c);
              B.n--; tr.batch = T; tr.at = c; tr.from = -1; tr.xf = 1; mine = true;
            }
          }
        }
        const O = tr.from >= 0 ? batches[tr.from]! : null;
        // Hand-over copies sit outside the working budget so they never displace other figures.
        if (O && O.n < O.cap && used + fading + costOf[tr.from]![emask]! < Math.min(TRI_BUDGET * qScale, budgetNow * 1.3)) {
          const c = O.n++ * IA, D = O.data, x = Math.max(0.02, Math.min(0.98, tr.xf));
          for (let j = 0; j < IA; j++) D[c + j] = A[a + j]!;
          D[c + 27] = tr.from < 2 ? 1 : tr.from === 3 ? -1 : 0; D[c + 28] = -x;
          if (lod >= 2) for (let j = 30; j < 36; j++) D[c + j] = 0;
          if (tr.from === 3) { D[c + 11] = 1; D[c + 16] = 0; D[c + 21] = 0; }
          fading += costOf[tr.from]![emask]!;
          A[a + 28] = x;
          const Y = extras[tr.from]!;
          for (let k = 0; k < Y.length; k++) {
            const xb = Y[k]!;
            if (!(xb.mask & mask) || xb.n >= xb.cap) continue;
            const e2 = xb.n++ * IA;
            for (let j = 0; j < IA; j++) xb.data[e2 + j] = D[c + j]!;
            xb.data[e2 + 27] = Math.max(0, D[c + 27]!);
          }
        }
        const X = extras[lod]!;
        for (let k = 0; (!mine || hand) && k < X.length; k++) {
          const xb = X[k]!;
          if (!(xb.mask & mask) || xb.n >= xb.cap) continue;
          const c = xb.n++ * IA;
          for (let j = 0; j < IA; j++) xb.data[c + j] = A[a + j]!;
          xb.data[c + 27] = Math.max(0, A[a + 27]!);
        }
        if (keepOn && !mine && lod === 3 && d > keepFrom && !moving && !(wasMoving && blend < 1) && !umb && fade >= 1 && tr.from < 0 && kept.n < kept.cap) {
          const c = kept.n * IA;
          for (let j = 0; j < IA; j++) kept.data[c + j] = A[a + j]!;
          B.n--; tr.batch = kept; tr.at = c; keptTr[kept.n++] = tr; keptUid[i] = uid;
          slot++;
          continue;
        }
        if (!(mine && near?.ownShadow) && caster.n < shadowMax && d < shadowDist && !(flags & FLAG.noShadow) && fade > 0.5 && !(Z && Z.indoor > 0.7)) {
          const c = caster.n++ * IA;
          for (let j = 0; j < IA; j++) caster.data[c + j] = A[a + j]!;
          caster.data[c + 27] = 0;
        }
        if (nb < blobCap && d < blobDist) {
          used += 2;
          a = nb++ * 8;
          const off = (s0 ? 0.2 : 0) * L.scale, h = b.heading[i]!;
          blobData[a] = bx - Math.sin(h) * off; blobData[a + 1] = b.y[i]!; blobData[a + 2] = bz - Math.cos(h) * off; blobData[a + 3] = h;
          blobData[a + 4] = 0.38 * L.scale; blobData[a + 5] = (0.38 + 0.3 * mv + (s0 ? 0.15 : 0)) * L.scale;
          blobData[a + 6] = 0.85 * fade * Math.min(1, (blobDist - d) / 10); blobData[a + 7] = slope;
        }
        slot++;
      }
      if ((frameNo & 255) === 0) { for (const [k, t] of tracks) if (frameNo - t.seen > 600) tracks.delete(k); bySlot.fill(undefined); }

      let draws = (near ? near.end() : 0) + (dine ? dine.end(b) : 0);
      if (dine) used += dine.triangles;
      for (let l = 0; l < all.length; l++) { flush(all[l]!); if (all[l]!.n) draws++; }
      if (reuse) { if (kept.n) draws++; } else { flush(kept); if (kept.n) draws++; }
      flush(caster);
      blobGeo.instanceCount = nb; blobs.visible = nb > 0;
      if (nb) { blobAttr.clearUpdateRanges(); blobAttr.addUpdateRange(0, nb * 8); blobAttr.needsUpdate = true; draws++; }
      for (let l = 0; l < LODS; l++) stats.perLod[l] = perLod[l]!;
      stats.visible = slot; stats.draws = draws; stats.triangles = used + fading;
      const ms = performance.now() - t0;
      cpuMs = frameNo < 3 ? ms : cpuMs * 0.95 + ms * 0.05;
    },
  };
  let gpuBytes = bank.atlas.byteLength + lookData.byteLength + gen.detail.byteLength * 1.33;
  for (const mm of gen.meshes) gpuBytes += mm.data.byteLength + mm.index.byteLength;
  for (const bt of all) gpuBytes += bt.data.byteLength;

  // Warm up programs.
  try {
    const tmp: THREE.Mesh[] = [];
    for (const bt of [batches[0]!, batches[3]!, caster, soft[0]!]) { bt.geo.instanceCount = 1; const t = new THREE.Mesh(bt.geo, bt.mesh.material); t.receiveShadow = bt.mesh.receiveShadow; t.castShadow = bt.mesh.castShadow; tmp.push(t); }
    const holder = new THREE.Group(); for (const t of tmp) holder.add(t);
    // Compile against an offscreen target when a post pipeline renders the scene into one.
    const prev = R.getRenderTarget(), rt = ctx.services?.get<any>('render')?.pipeline?.post ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) : null;
    try { if (rt) R.setRenderTarget(rt); R.compile(holder, ctx.camera, ctx.scene); } finally { if (rt) { R.setRenderTarget(prev); rt.dispose(); } }
    for (const bt of [batches[0]!, batches[3]!, caster]) bt.geo.instanceCount = 0;
  } catch (err) { console.warn('[crowds] precompile skipped', err); }
  return self;
}

const table = (pairs: [number, number][]) => { const t = new Float32Array(CLIPS.length); for (const [c, v] of pairs) t[c] = v; return t; };
const ones = (...c: number[]) => table(c.map((x) => [x, 1]));
const C = CLIP;
const FAN_STYLE = STYLES.indexOf('spectator');
const GLANCE = table([[C.stand, 1], [C.wait, 1], [C.queue, 0.7], [C.sit, 1], [C.lean, 1], [C.ride, 1], [C.hold, 1], [C.walk, 0.3], [C.watch, 0.5], [C.clap, 0.6], [C.cheer, 0.5]]);
const PHONE_OK = ones(C.walk, C.stairsUp, C.stairsDown, C.stand, C.ride, C.queue);
const LOCKABLE = ones(C.walk, C.stairsUp, C.stairsDown, C.stand, C.queue, C.wait, C.phone, C.photo, C.selfie, C.look, C.talk, C.work, C.clap, C.browse, C.hold, C.drinkStand, C.watch);
const RAISED = ones(C.cheer, C.clap, C.photo, C.selfie, C.phone, C.wait, C.work, C.browse, C.talk, C.drinkStand);
const CALM_ARMS = ones(C.walk, C.run, C.stairsUp, C.stairsDown, C.stand, C.queue, C.ride, C.phone, C.browse, C.talk, C.drinkStand, C.hold, C.look);

function flush(b: Batch) {
  b.geo.instanceCount = b.n; b.mesh.visible = b.n > 0;
  if (b.n) { b.attr.clearUpdateRanges(); b.attr.addUpdateRange(0, b.n * IA); b.attr.needsUpdate = true; }
}
