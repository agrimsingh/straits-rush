import * as THREE from 'three';
import { FIT } from './fit';
import { frameTargets, hasRenderSky, injectChunk, liveEnv, patchMaterial, renderKernel } from './renderBridge';
import { FOOT_HX, FOOT_HZ, FOOT_IN, FOOT_N, FOOT_REACH, bakeFootprint, type Footprint } from './shadowFootprint';
import { RoadMeter, dimFor, toneShape } from './shadowMeter';
import type { KartAnchors } from './types';

/** Half extents of the occluded region in metres. */
const HX = 1.7, HZ = 1.9;
/** Road meshes may sit this far above the sim ground and still take the shadow. */
const TOLERANCE = 0.07;
/** Footprints held in the shared atlas. */
const COLS = 4, SLOTS = COLS * COLS;
/** How many times brighter the open road shows than the core under a kart in diffuse daylight. */
export const DAY_RATIO = 3.4;
const off = typeof location !== 'undefined' && new URLSearchParams(location.search).get('shadowfix') === '0';
/** Whether karts cast into the sun's shadow maps. Dusk and night keep the earlier shadows; `?shadowfix=0` keeps them always. */
export const dayShadowsOn = (e: { night: number; sunDir: { y: number } }) => !off && e.night < 0.01 && e.sunDir.y >= 0.2;

const f = (v: number) => v.toFixed(4);

const VARYINGS = /* glsl */ `
varying vec2 vCs;
flat varying vec4 vCsA; // strength, air, unused, front wheel angle
flat varying vec4 vCsW; // front half track, front z, rear half track, rear z
flat varying vec4 vCsB; // unused x, y; atlas slot x, y
flat varying vec4 vCsT; // tyre half widths front, rear; radii front, rear
`;

const VERT_PARS = /* glsl */ `
attribute vec4 aCsA; attribute vec4 aCsW; attribute vec4 aCsB; attribute vec4 aCsT;
${VARYINGS}`;

const VERT = /* glsl */ `
vCs = position.xz * vec2(${f(HX)}, ${f(HZ)});
transformed = vec3(vCs.x, 0.0, vCs.y);
vCsA = aCsA; vCsW = aCsW; vCsB = aCsB; vCsT = aCsT;`;

// Test depth a little nearer the camera so a road mesh above the sim ground keeps the shadow.
const VERT_DEPTH = /* glsl */ `
{
  vec3 csV = -mvPosition.xyz;
  float csD = max(length(csV), 1e-3);
  float csPull = min(${f(TOLERANCE)} / max(dot(csV / csD, normalize(transformedNormal)), 0.25), csD * 0.5);
  gl_Position = projectionMatrix * vec4(mvPosition.xyz + csV / csD * csPull, 1.0);
}`;

const SHAPE = /* glsl */ `
${VARYINGS}
uniform sampler2D uCsFoot;
uniform vec4 uCsK; // unused, exponent from displayed to scene value, unused, share of fill in sunlit road
// Where the core under the chassis ends and how far its edge fades, in metres from the outline.
const float CS_IN = 0.0; const float CS_FADE = 0.32; const float CS_TAIL = 0.08;
const float CS_DAY = ${f(1 / DAY_RATIO)};

float csBox(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
vec2 csRot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float csJoin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float csOval(vec2 q, vec2 r) { float k = length(q / r); return k < 1e-3 ? -min(r.x, r.y) : k * (k - 1.0) / length(q / (r * r)); }

vec4 csFoot(vec2 p) {
  vec2 q = clamp(p / vec2(${f(FOOT_HX)}, ${f(FOOT_HZ)}) * 0.5 + 0.5, ${f(0.5 / FOOT_N)}, ${f(1 - 0.5 / FOOT_N)});
  return textureLod(uCsFoot, (vCsB.zw + q) / ${f(COLS)}, 0.0);
}

// Offset from the nearest tyre in that tyre's frame, then its half width and radius.
vec4 csTyre(vec2 p) {
  bool front = p.y < 0.5 * (vCsW.y + vCsW.w);
  vec2 c = front ? vCsW.xy : vCsW.zw;
  vec2 d = p - vec2(p.x < 0.0 ? -c.x : c.x, c.y);
  if (front) d = csRot(d, vCsA.w);
  return vec4(d, front ? vCsT.xz : vCsT.yw);
}

// Signed distance to one rounded outline around chassis and tyres.
float csOutline(vec2 p, vec4 fp, vec4 t) {
  float body = fp.b * ${f(FOOT_IN + FOOT_REACH)} - ${f(FOOT_IN)} + CS_TAIL * smoothstep(vCsW.w - 0.1, vCsW.w + 0.3, p.y);
  float half_ = mix(vCsW.x, vCsW.z, smoothstep(vCsW.y, vCsW.w, p.y));
  float bed = csBox(p - vec2(0.0, 0.5 * (vCsW.y + vCsW.w)), vec2(half_ - 0.02, 0.5 * (vCsW.w - vCsW.y) + 0.1), 0.3);
  // Each tyre shades an oval around its contact patch, longer along the tread.
  float wheel = csOval(t.xy, vec2(t.z + 0.03, t.w * 0.85));
  return csJoin(csJoin(body, bed, 0.2), wheel, 0.15);
}

// x: share of the light the kart hides. y: the thin dark strip where tread meets road.
vec2 csOcclusion(vec2 p) {
  float air = vCsA.y, ground = 1.0 - smoothstep(0.0, 0.6, air);
  vec4 t = csTyre(p);
  float e = clamp((csOutline(p, csFoot(p), t) - CS_IN) / (CS_FADE - CS_IN), 0.0, 1.0);
  float occ = (1.0 - e) * (1.0 - e) * (1.0 + e);
  occ *= ground;
  if (air > 0.02) {
    // Rising spreads and weakens the footprint.
    float r = min(air, 1.5) * 0.4;
    float o = 0.25 * (csFoot(p + vec2(r, 0.4 * r)).g + csFoot(p - vec2(r, 0.4 * r)).g + csFoot(p + vec2(-0.4 * r, r)).g + csFoot(p - vec2(-0.4 * r, r)).g);
    occ = max(occ, clamp(o * 0.9, 0.0, 1.0) * smoothstep(0.02, 0.4, air) * (1.0 - smoothstep(0.1, 1.6, air)));
  }
  // A thin capsule across the tread where it meets the road.
  vec2 g = vec2(max(abs(t.x) - t.z * 0.7, 0.0) / 0.07, t.y / 0.13);
  float touch = exp(-dot(g, g) * 1.5) * (1.0 - smoothstep(0.0, 0.12, air));
  return vec2(occ, touch);
}
`;

const FRAG_PRE = /* glsl */ `
vec3 csSun = vec3(0.0), csSunFull = vec3(0.0), csSunCol = vec3(0.0);
vec2 csEdge2 = vec2(${f(HX)}, ${f(HZ)}) - abs(vCs);
float csEdge = smoothstep(0.0, 0.2, min(csEdge2.x, csEdge2.y)) * vCsA.x;
vec2 csO = csOcclusion(vCs) * csEdge;
// Region in which this decal owns the occlusion and screen-space AO steps back.
float csOwn = (1.0 - smoothstep(0.2, 0.7, csBox(vCs, vec2(0.7, 1.0), 0.3))) * csEdge * (1.0 - smoothstep(0.6, 1.6, vCsA.y));
if (max(max(csO.x, csO.y), csOwn) < 0.003) discard;
#ifdef SR_LIT
srWetMask = 0.0; srPuddleMask = 0.0;
srIndoorMix = srIndoor;
#endif
`;

const FRAG_OUT = /* glsl */ `
{
  const vec3 csLum = vec3(0.2126, 0.7152, 0.0722);
  // By day the shadow map casts the sun shadow. Here the kart only hides fill light.
  float csF = max(dot(reflectedLight.directDiffuse + reflectedLight.directSpecular + reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular - csSun, csLum), 1e-6);
  float csS = dot(csSunFull, csLum);
  float share = uCsK.w > 0.0 && csS > 1e-5 ? uCsK.w : csF / (csF + csS);
  float seen = csS > 1e-5 ? clamp(dot(csSun, csLum) / csS, 0.0, 1.0) : 0.0;
  float sun = (1.0 - share) * seen;
  float fill = pow(mix(1.0, CS_DAY, csO.x) * (1.0 - 0.4 * csO.y), uCsK.y);
  vec3 cool = mix(vec3(1.0), vec3(0.94, 1.0, 1.12), csO.x);
  vec3 day = (sun * (1.0 - 0.6 * csO.y) + share * fill * cool) / (sun + share);
  vec3 csMul = clamp(day, 0.0, 1.0);
  float csT = 1.0;
  #ifdef CS_FOG
  csT = clamp(srFogTransmittance(vSrFogPos), 0.0, 1.0);
  #endif
  float csMask = csOwn * 0.95;
  #ifdef CS_GI
  if (CS_GI_ON) {
    // Move the receiver toward the direct band, which keeps most of the bounce light.
    float band = 0.3 + 0.7 * share / (sun + share);
    csMask = csOwn * (1.0 - min(0.3, band) / band);
  }
  #endif
  gl_FragColor = vec4(mix(vec3(1.0), csMul, csT) * 0.5, csMask);
}`;

/** Separate the sun from the other direct lights and keep its unshadowed value. */
export function splitSun(src: string): string {
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const wrap = `{ vec3 cs0 = reflectedLight.directDiffuse + reflectedLight.directSpecular; vec3 csLit = directLight.color; directLight.color = csSunCol; ${call}
    csSunFull = reflectedLight.directDiffuse + reflectedLight.directSpecular - cs0; csSun += csSunFull * (csLit / max(csSunCol, vec3(1e-6)));
    reflectedLight.directDiffuse = cs0 + csSun; reflectedLight.directSpecular = vec3(0.0); directLight.color = csLit; }`;
  for (const info of ['getSunLightInfo(', 'getDirectionalLightInfo(']) {
    const a = src.indexOf(info), b = a < 0 ? -1 : src.indexOf(call, a);
    if (b < 0) continue;
    const e = src.indexOf(';', a) + 1, mid = src.slice(e, b);
    const pre = 'csSunCol = directLight.color;' + (mid.includes('*= srSunVis;') ? ' csSunCol *= srSunVis;' : '');
    src = src.slice(0, e) + pre + mid + wrap + src.slice(b + call.length);
  }
  return src;
}

interface SunShadow { intensity: number; autoUpdate: boolean }
export interface PostLike { getOptions?(): { contrast?: number; grading?: boolean } }
export interface ShadowPipeline { post?: PostLike | null }

/** What the shadow needs to know about one vehicle. */
export interface ShadowCaster {
  root: THREE.Object3D;
  anchors: KartAnchors;
  racer: { object: THREE.Object3D } | null;
  state: { steer: number; speed01: number };
  kartId?: string;
  kart?: { object: THREE.Object3D };
}
interface Foot { slot: number; tyres: Footprint['tyres'] }

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const smooth = THREE.MathUtils.smoothstep;
const DEFAULT_ANCHORS = {
  wheelRadius: FIT.wheelRadius,
  wheels: [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [(x * FIT.trackWidth) / 2, 0, (z * FIT.wheelbase) / 2]),
} as unknown as KartAnchors;

/** Footprints of the kart models seen so far; slot 0 is a generic one. */
let atlas: { tex: THREE.DataTexture; slots: Map<string, Foot> } | null = null;
function store(key: string, fp: Footprint): Foot {
  const A = atlas!, slot = A.slots.size, ox = (slot % COLS) * FOOT_N, oy = Math.floor(slot / COLS) * FOOT_N;
  const dst = A.tex.image.data as Uint8Array;
  for (let j = 0; j < FOOT_N; j++) dst.set(fp.data.subarray(j * FOOT_N * 4, (j + 1) * FOOT_N * 4), ((oy + j) * FOOT_N * COLS + ox) * 4);
  A.tex.needsUpdate = true;
  const e = { slot, tyres: fp.tyres };
  A.slots.set(key, e);
  return e;
}
function footprintAtlas() {
  if (!atlas) {
    const size = FOOT_N * COLS;
    const tex = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size, THREE.RGBAFormat);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.userData.shared = true;
    atlas = { tex, slots: new Map() };
    store('', bakeFootprint(null, DEFAULT_ANCHORS));
  }
  return atlas;
}

/** Exponent that turns a factor on displayed value into one on scene light. */
const exponent = (m: number, ratio: number) => Math.log(m) / Math.log(1 / ratio);

/**
 * Contact shadows under every kart by day, in one instanced draw. Karts and drivers cast their sun
 * shadow into the scene's shadow maps and this decal only takes fill light from under them.
 */
export class DayShadows {
  readonly mesh: THREE.InstancedMesh;
  private a: THREE.InstancedBufferAttribute;
  private w: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private t: THREE.InstancedBufferAttribute;
  private u = { uCsK: { value: new THREE.Vector4(0, 1.4, 1.4, 0) }, uCsFoot: { value: null as THREE.Texture | null } };
  private feet: (Foot | undefined)[] = [];
  private meter = new RoadMeter();
  private sun: SunShadow | null = null;
  private look = 0;
  private live = false;
  private near = -1;
  private nearD = Infinity;
  private exposure = 1;

  /** Without `scene` the shadow is a plain dark overlay, which also works over a transparent background. */
  constructor(n: number, private o: { level?: number; scene?: THREE.Object3D; pipe?: ShadowPipeline | null } = {}) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const attr = (name: string) => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, at);
      return at;
    };
    this.a = attr('aCsA'); this.w = attr('aCsW'); this.b = attr('aCsB'); this.t = attr('aCsT');
    const A = footprintAtlas(), gen = A.slots.get('')!;
    this.u.uCsFoot.value = A.tex;
    const x = FIT.trackWidth / 2, z = FIT.wheelbase / 2;
    for (let i = 0; i < n; i++) { this.w.setXYZW(i, x, -z, x, z); this.t.setXYZW(i, ...gen.tyres); }

    let mat: THREE.Material;
    if (!o.scene) {
      mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: false });
      patchMaterial(mat, { id: 'veh-contact-plain3', uniforms: this.u, apply: (sh) => {
        sh.vertexShader = injectChunk(injectChunk(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
        sh.fragmentShader = injectChunk(injectChunk(sh.fragmentShader, 'common', SHAPE), 'color_fragment',
          '{ vec2 o = csOcclusion(vCs); diffuseColor = vec4(0.0, 0.0, 0.0, (1.0 - (1.0 - 0.8 * o.x) * (1.0 - 0.6 * o.y)) * vCsA.x); }');
      } });
    } else {
      const m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0.12, 0.12, 0.12), roughness: 0.9, metalness: 0,
        transparent: true, depthWrite: false, toneMapped: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
        blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      });
      m.defines = { ...m.defines, SR_NO_SURFACE: '', SR_NO_PROBES: '', ...((o.level ?? 1) >= 2 ? {} : { SRC_CHEAP: '' }) };
      const gi = renderKernel?.slotIndex ? `#ifdef SR_LIT\n#define CS_GI\n#define CS_GI_ON (srEnv[${renderKernel.slotIndex('post', 1)}].x > 0.5)\n#endif\n` : '';
      patchMaterial(m, { id: 'veh-contact-7', order: 200, uniforms: this.u, apply: (sh) => {
        const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
        const v = injectChunk(injectChunk(sh.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT);
        sh.vertexShader = injectChunk(v, 'project_vertex', VERT_DEPTH);
        let s = injectChunk(sh.fragmentShader, 'common', SHAPE);
        s = s.replace('#include <lights_fragment_begin>', `${FRAG_PRE}\n${splitSun(chunks.lights_fragment_begin)}`);
        const fog = chunks.fog_pars_fragment.includes('srFogTransmittance') && chunks.fog_pars_fragment.includes('vSrFogPos');
        s = s.replace('#include <fog_fragment>', '').replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
        sh.fragmentShader = gi + (fog ? '#ifdef USE_FOG\n#define CS_FOG\n#endif\n' : '') + injectChunk(s, 'dithering_fragment', FRAG_OUT);
      } });
      mat = m;
    }
    mat.name = 'veh-contact';

    this.mesh = new THREE.InstancedMesh(g, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = !!o.scene;
    this.mesh.renderOrder = o.scene ? 1.5 : 1;
    this.mesh.name = 'contactshadow-day';
    this.mesh.userData.perfLayer = 'vehicles';
    this.mesh.userData.noReflection = true;
    if (o.scene) this.mesh.onBeforeRender = (r, _s, cam) => {
      if (this.near < 0 || !this.live) return;
      const e = this.mesh.instanceMatrix.array, i = this.near * 16;
      if (e[i + 5] === 0) return;
      this.meter.sample(r, cam, e[i + 12], e[i + 13], e[i + 14], !!liveEnv()?.capture);
      this.tone();
    };
  }

  private footOf(i: number, v: ShadowCaster): Foot {
    let e = this.feet[i];
    if (e) return e;
    const obj = v.kart?.object, A = footprintAtlas();
    const key = obj ? v.kartId ?? obj.name : '';
    e = A.slots.get(key) ?? (A.slots.size < SLOTS ? store(key, bakeFootprint(obj ?? null, v.anchors, v.racer?.object ?? null)) : A.slots.get('')!);
    this.t.setXYZW(i, ...e.tyres);
    return (this.feet[i] = e);
  }

  /** Read the time of day once per frame, before `set`. */
  frame() {
    const e = hasRenderSky() ? liveEnv() : null;
    if (e && !this.sun && this.o.scene && this.look-- <= 0) {
      this.look = 120;
      this.sun = ((this.o.scene.getObjectByName('sr-sun') as THREE.DirectionalLight | undefined)?.shadow as unknown as SunShadow) ?? null;
    }
    this.near = -1; this.nearD = Infinity;
    this.live = !!e && !!this.sun;
    if (!e || !this.live) return;
    const ft = frameTargets();
    this.exposure = ft && ft.exposure && ft.exposure !== 1 ? ft.exposure : e.baseExposure || 1;
  }

  /** Fit the core's depth to the road's measured light and the grade in use. */
  private tone() {
    const e = liveEnv();
    if (!e) return;
    const K = this.u.uCsK.value, L = this.meter.light, po = this.o.pipe?.post?.getOptions?.();
    const grade = po?.grading === false ? 0 : 1 - (e.indoor ?? 0), murk = Math.min(1, Math.max(e.overcast || 0, e.rain || 0));
    const c = grade ? THREE.MathUtils.clamp(po?.contrast ?? 1, 0.5, 1.6) : 1, shape = toneShape(e.sunDir?.y ?? 0.8, grade, grade * (1 - 0.6 * murk));
    const at = (v: number) => THREE.MathUtils.clamp(v > 0 ? v * this.exposure : 0.15, 0.02, 1.5);
    K.y = exponent(dimFor(at(this.meter.valid ? L.fill : L.road), DAY_RATIO, c, shape), DAY_RATIO); K.w = this.meter.valid && L.share > 0 ? L.share : 0;
  }

  /** `air` is the height of the tyres above the ground. `dist` is the distance to the camera. */
  set(i: number, m: THREE.Matrix4, air: number, on: boolean, v?: ShadowCaster, dist = 0) {
    const k = on ? 1 - smooth(dist, 110, 150) : 0;
    const shown = k > 0.005 && air < 1.6;
    if (shown && air < 1 && dist < this.nearD) { this.nearD = dist; this.near = i; }
    this.mesh.setMatrixAt(i, shown ? m : ZERO);
    let steer = 0;
    if (v && this.o.scene) {
      const foot = this.footOf(i, v);
      steer = v.state.steer * 0.33 * (1 - 0.4 * Math.min(1, Math.max(0, v.state.speed01)));
      const [fl, , rl] = v.anchors.wheels;
      this.w.setXYZW(i, Math.abs(fl[0]), fl[2], Math.abs(rl[0]), rl[2]);
      this.b.setXYZW(i, 0, 0, foot.slot % COLS, Math.floor(foot.slot / COLS));
    }
    this.a.setXYZW(i, k, Math.min(air, 4), 0, steer);
  }

  flush() { for (const at of [this.mesh.instanceMatrix, this.a, this.w, this.b, this.t]) at.needsUpdate = true; }

  dispose() {
    this.meter.dispose();
    this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose();
  }
}
