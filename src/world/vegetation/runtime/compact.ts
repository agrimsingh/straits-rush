/**
 * Compact lighting for instanced foliage. The response the full path evaluates
 * per pixel runs once per vertex and reaches the pixels as a few multipliers. Local lights come from
 * a small volume around the camera instead of a loop per vertex or pixel.
 * Used only when the scene is lit the way the render kernel lights it; callers fall back otherwise.
 */
import { BufferAttribute, BufferGeometry, GLSL3, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, ShaderChunk, Vector4, WebGLRenderTarget } from 'three';
import type { IUniform, WebGLProgramParametersWithUniforms, WebGLRenderer } from 'three';
import { kernel } from './bridge';
import { ALBEDO_GLSL, FRAG_STATE, LIGHTING, TONE_GLSL } from './glsl';
import { BIG_LAYER, GRADE_LAYERS, GREEN_GLSL } from './grade';
import { INDOOR_GLSL } from './indoor';
import { UPLIGHT_GLSL } from './uplights';
import { BARK_GLSL } from './weathering';

const chunks = ShaderChunk as unknown as Record<string, string>;

function between(src: string, a: string, b: string) {
  const i = src.indexOf(a);
  if (i < 0) return null;
  const j = src.indexOf(b, i + a.length);
  return j < 0 ? null : src.slice(i, j + b.length);
}

/** The pieces of the shared lighting this path borrows, or null when they aren't in the expected shape. */
function sharedPieces() {
  const begin = chunks.lights_fragment_begin ?? '', end = chunks.lights_fragment_end ?? '', pars = chunks.clipping_planes_pars_fragment ?? '';
  const lp = chunks.lights_pars_begin ?? '', sm = chunks.shadowmap_pars_fragment ?? '';
  const shared = between(lp, '#ifndef SR_SHARED', '#endif');
  const city = between(pars, '#ifndef SR_CITY\n', '\n#endif');
  const fill = /vec4 srFill = (srEnv\[\d+\])/.exec(end)?.[1];
  const grid = /SRC_GRID\.z \/ ([\d.]+)/.exec(begin)?.[1];
  const slot = /#define SRC_GRID srEnv\[(\d+)\]/.exec(city ?? '')?.[1];
  if (!shared || !city || !city.includes('srCityBeam(vec4 C') || !fill || !grid || !slot || !begin.includes('{ // citylight')) return null;
  // Any other hook that changes lighting would be lost here.
  const ids = [...(begin + end + (chunks.opaque_fragment ?? '')).matchAll(/\{ \/\/ ([\w-]+)/g)].map((m) => m[1]);
  // Probes only touch reflections, which this path approximates anyway.
  if (ids.some((i) => !['citylight', 'sun-fill', 'enclosure', 'weather', 'probes', 'gi-bake', 'gi-bake-karts', 'fx-rich-lights'].includes(i))) return null;
  const fx = ids.includes('fx-rich-lights') ? effectLights(pars, end) : '';
  if (fx === null) return null;
  let gi: { pars: string; body: string } | null = null;
  if (ids.includes('gi-bake')) {
    const g = '#if !defined(SR_NO_SURFACE) && !defined(SR_LOCAL_ENV) && !defined(SR_NO_GI) && !defined(SR_NO_INDIRECT)';
    const i = pars.indexOf('#define SRB0'), a = pars.lastIndexOf(g, i), b = pars.indexOf('#endif', i);
    const body = /\{ \/\/ gi-bake\n[\s\S]*?\n\}\n#endif\n(?=\n#ifndef SR_NO_INDIRECT|\{ \/\/|#ifndef SR_NO_INDIRECT|#if)/.exec(end)?.[0];
    if (i < 0 || a < 0 || b < 0 || !body) return null;
    gi = { pars: pars.slice(a, b + 6), body: body.slice(0, -7).replace(/#if defined\(SR_BAKE_LEAF\) && defined\(STANDARD\)/g, '#if 1').replace(/#ifdef STANDARD/g, '#if 0') };
  }
  const tex = (between(lp, '#ifndef SR_TEX', '#endif') ?? '').split('\n').filter((l) => /srCity(Data|Pools);/.test(l)).join('\n');
  if (!tex.includes('srCityData') || !tex.includes('srCityPools')) return null;
  if (!sm.includes('#define SUN_LIGHT_CASCADES 4') || !sm.includes('srSunPcf')) return null;
  return { shared, city, fill, tex, grid, slot: +slot, gi, fx };
}

/**
 * Kart lamps and effect lights of the upper tiers, as `vec3 vegFxLight(vec3 p, vec3 N)` giving
 * irradiance. Keeps the diffuse response of the shared hook; null when its shape has changed.
 */
export function effectLights(pars: string, end: string): string | null {
  const fns = /uniform vec4 uFxRich\[(\d+)\];[\s\S]*?vec4 fxRichAt\([\s\S]*?\n\}\n/.exec(pars);
  const body = between(end, '{ // fx-rich-lights', '\n}\n#endif');
  const nl = body && /float nl = [^;]+;/.exec(body)?.[0];
  const gain = body && /reflectedLight\.directDiffuse \+= accD \* alb \* RECIPROCAL_PI ([^;]+);/.exec(body)?.[1];
  if (!fns || !nl || !gain || !fns[0].includes('bool fxRichNear(')) return null;
  return `${fns[0]}
vec3 vegFxLight(vec3 p, vec3 N) {
  vec3 acc = vec3(0.0);
  if (!fxRichNear(p)) return acc;
  int n = int(uFxRich[0].x);
  for (int i = 0; i < ${Math.floor((+fns[1] - 2) / 3)}; i++) {
    if (i >= n) break;
    vec3 L;
    vec4 E = fxRichAt(i, p, L);
    if (E.w <= 0.0) continue;
    float kind = uFxRich[3 + i * 3].w, NoL = dot(N, L);
    ${nl}
    acc += E.rgb * max(nl, 0.0);
  }
  float al = 0.06;
  return acc ${gain};
}
`;
}
type Shared = NonNullable<ReturnType<typeof sharedPieces>>;

/** True when the scene has exactly the lights this path handles. */
export function canLean(s: WebGLProgramParametersWithUniforms) {
  const p = s as unknown as Record<string, number | boolean | null>;
  return p.numSunLights === 1 && !!p.envMapPMREM && typeof p.envMapMaxLod === 'number' && !p.toneMapping && !!p.fog
    && !p.numDirLights && !p.numPointLights && !p.numSpotLights && !p.numRectAreaLights && !p.numHemiLights && !p.numLightProbeGrids
    && (!p.shadowMapEnabled || p.shadowMapType === 1) && !!kernel?.fogGlsl && !!sharedPieces();
}

// ---------- local light volume ----------

const VN = 40, VL = 8, VCELL = 3.5, VSTEP = 3.2;
const VOL_GLSL = 'uniform vec4 vegVolBox; // origin xyz, 1 when lit\n';

/** Local light gathered on a coarse grid around the camera: colour in one target, mean direction in the other. */
export class LightVolume {
  readonly box = new Vector4();
  readonly uniforms: Record<string, IUniform>;
  private rt = new WebGLRenderTarget(VN * 4, VN * 2, { type: HalfFloatType, count: 2, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
  private scene = new Scene();
  private cam = new OrthographicCamera();
  private mat: RawShaderMaterial | null = null;
  private frame = 0;
  private sh: Shared | null = null;

  constructor() {
    this.uniforms = { vegVolBox: { value: this.box }, vegVolC: { value: this.rt.textures[0] }, vegVolD: { value: this.rt.textures[1] } };
  }

  private build(sh: Shared) {
    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const uniforms: Record<string, IUniform> = { vegVolBox: this.uniforms.vegVolBox };
    kernel?.bindSharedUniforms?.(uniforms);
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, blending: NoBlending, depthTest: false, depthWrite: false, uniforms,
      vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position, 1.0); }',
      fragmentShader: `precision highp float; precision highp int;
#define saturate(a) clamp(a, 0.0, 1.0)
#define PI 3.141592653589793
${sh.shared}
${sh.tex}
${sh.city}
${VOL_GLSL}
layout(location=0) out vec4 oC; layout(location=1) out vec4 oD;
void main() {
  ivec2 f = ivec2(gl_FragCoord.xy), t = f / ${VN}, c = f - t * ${VN};
  vec3 p = vegVolBox.xyz + vec3(float(c.x) * ${VCELL}, float(t.y * 4 + t.x) * ${VSTEP}, float(c.y) * ${VCELL});
  vec3 sum = vec3(0.0), dir = vec3(0.0); float wsum = 0.0;
  float nearW = srCityNear(p);
  if (nearW > 0.0) {
    int base = srCityCell(p);
    for (int k = 0; k < 2; k++) {
      vec4 list = srCityFetch(base + k);
      if (list.x < 0.5) break;
      vec4 hi = floor(list / 4096.0), lo = list - hi * 4096.0;
      for (int i = 0; i < 8; i++) {
        float idf = (i & 1) == 0 ? lo[i >> 1] : hi[i >> 1];
        if (idf < 0.5) break;
        int id = int(idf) * 4;
        vec4 A = srCityFetch(id);
        vec3 d = A.xyz - p;
        float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
        if (q >= 1.0) continue;
        vec3 L = d * inversesqrt(d2);
        vec4 B = srCityFetch(id + 1);
        float win = 1.0 - q * q;
        // A slightly wider core keeps a grid this coarse from spiking on a lamp.
        vec4 K = srCityFetch(id + 3);
        // Broad sources such as shopfronts spill a little further into nearby planting.
        vec3 rad = B.rgb * ((K.w == 1.0 ? 1.6 : win) * win * srCityBeam(srCityFetch(id + 2), K, L) / (d2 + B.w + 1.0));
        float w = dot(rad, vec3(0.3, 0.6, 0.1));
        sum += rad; dir += L * w; wsum += w;
      }
      if (hi.w < 0.5) break;
    }
    if (SRC_MISC.x > 0.5) {
      vec4 o = srCityPool((p.xz - SRC_GRID.xy) * (SRC_GRID.z / ${sh.grid}), 1.0);
      sum += o.rgb * (srCityRecv(o.a, p.y, vec3(0.0)) * 1.8);
    }
    sum *= nearW; dir *= nearW; wsum *= nearW;
  }
  if (nearW < 1.0 && SRC_FAR.w > 0.0) {
    vec4 o = srCityFar(p.xz);
    sum += o.rgb * (srCityRecv(o.a, p.y, vec3(0.0)) * 1.8 * (1.0 - nearW));
  }
${chunks.clipping_planes_pars_fragment.includes('#define SR_FIELD') ? '  { vec4 fe; vec3 fl; float fh; srFieldAt(p, fe, fl, fh); fe.rgb = srFieldFoliage(fe.rgb, p) * 0.8 * fe.a; float fw = dot(fe.rgb, vec3(0.3, 0.6, 0.1)); sum += fe.rgb; dir += fl * fw; wsum += fw; }' : ''}
  oC = vec4(sum, 1.0); oD = vec4(dir / max(wsum, 1e-5), 1.0);
}`,
    });
    const m = new Mesh(tri, this.mat);
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** Refresh around (x, z). `y0` is the lowest ground in view. */
  update(r: WebGLRenderer, x: number, y0: number, z: number, every: number) {
    this.sh ??= sharedPieces();
    const data = kernel?.sharedSlotData?.();
    // By day only a few always-on fittings are live; foliage goes without them.
    if (!this.sh || !data || data[this.sh.slot * 4 + 3] < 0.5 || data[1] < 0.02) { this.box.w = 0; return; }
    const snap = VCELL * 4, half = (VN * VCELL) / 2;
    const bx = Math.round(x / snap) * snap - half, bz = Math.round(z / snap) * snap - half, by = Math.floor(y0 / 2) * 2 + 0.8;
    const moved = bx !== this.box.x || by !== this.box.y || bz !== this.box.z || !this.box.w;
    // Lights stream in over the frames after a jump.
    if (moved) this.frame = -6;
    else if (++this.frame > 0 && this.frame % every) return;
    if (!this.mat) this.build(this.sh);
    this.box.set(bx, by, bz, 1);
    const prev = r.getRenderTarget(), auto = r.autoClear, xr = r.xr.enabled;
    r.autoClear = false; r.xr.enabled = false;
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
    r.autoClear = auto; r.xr.enabled = xr;
  }

  dispose() { this.rt.dispose(); this.mat?.dispose(); (this.scene.children[0] as Mesh | undefined)?.geometry.dispose(); }
}

const VOL_READ = /* glsl */ `
${VOL_GLSL}
uniform highp sampler2D vegVolC, vegVolD;
vec2 vegVolUv(vec2 c, float l) { return (vec2(mod(l, 4.0), floor(l / 4.0)) * ${VN}.0 + c + 0.5) / vec2(${VN * 4}.0, ${VN * 2}.0); }
// Foliage response to local light: wide wrap, with close hot spots rolled off.
vec3 vegLocal(vec3 p, vec3 N, float leaf, float vis, float low) {
  if (vegVolBox.w < 0.5) return vec3(0.0);
  vec3 g = (p - vegVolBox.xyz) / vec3(${VCELL}, ${VSTEP}, ${VCELL});
  vec3 acc, dir = vec3(0.0);
  if (all(greaterThan(g.xz, vec2(0.0))) && all(lessThan(g.xz, vec2(${VN - 1}.0)))) {
    float y = clamp(g.y, 0.0, ${VL - 1}.0), l = min(floor(y), ${VL - 2}.0), f = y - l;
    vec2 a = vegVolUv(g.xz, l), b = vegVolUv(g.xz, l + 1.0);
    acc = mix(textureLod(vegVolC, a, 0.0).rgb, textureLod(vegVolC, b, 0.0).rgb, f) * (1.0 - smoothstep(${VL - 1}.0, ${VL + 1}.0, g.y));
    if (acc.r + acc.g + acc.b < 1e-4) return vec3(0.0);
    dir = textureLod(vegVolD, f < 0.5 ? a : b, 0.0).xyz;
  } else {
    if (SRC_FAR.w <= 0.0) return vec3(0.0);
    vec4 o = srCityFar(p.xz + N.xz * 5.0);
    acc = o.rgb * (srCityRecv(o.a, p.y, N) * 1.8);
  }
  float nl = dot(N, dir);
  if (leaf < 0.5) return acc * (saturate(nl + 0.25 * (1.0 - length(dir))) * 0.95);
  acc *= (0.1 + 0.6 * saturate(nl * 0.6 + 0.4)) * 0.95 * mix(0.55, 1.15, vis);
  // Low planting beside a lamp takes more of its light than the crowns above.
  float m = max(acc.r, max(acc.g, acc.b)), near = low * smoothstep(0.15, 0.6, m);
  return acc * mix(1.1, 2.3, near) / (1.0 + m * mix(1.0, 0.6, near));
}
`;

// ---------- per-vertex response ----------

const IO = /* glsl */ `
varying vec4 vVegA; // ambient multiplier, mute
varying vec4 vVegB; // sun multiplier, petal dimming
varying vec4 vVegC; // added light, fade
varying vec3 vVegTc;
`;

/** Baked sun masks, when the sun system provides them. */
function maskGlsl() {
  const m = /#ifndef SR_SUN_MASK[\s\S]*?return vis;\n\}\n#endif/.exec(chunks.shadowmap_pars_fragment ?? '');
  return m ? m[0] : '';
}

/** First cascade that holds the point, without blending between cascades. */
const SHADOW = (rich: boolean) => /* glsl */ `
float vegShadow(vec3 wp) {
  SunLightShadow L = sunLightShadows[0];
  for (int i = 0; i < 4; i++) {
    vec3 p = (sunShadowMatrix[i] * vec4(wp, 1.0)).xyz;
    vec2 q = abs(p.xy - (vec2(float(i & 1), float(i >> 1)) * 0.5 + 0.25));
    if (max(q.x, q.y) < 0.235 && p.z > 0.0 && p.z < 1.0) {
      #ifdef USE_REVERSED_DEPTH_BUFFER
      p.z += sunShadowCascade[i].w * L.shadowBias;
      #else
      p.z -= sunShadowCascade[i].w * L.shadowBias;
      #endif
      vec2 o = L.shadowRadius * 0.5 / L.shadowMapSize;
      ${rich ? `o *= 1.6;
      float s = 0.25 * (texture(sunShadowMap[0], vec3(p.xy + o, p.z)) + texture(sunShadowMap[0], vec3(p.xy - o, p.z)) + texture(sunShadowMap[0], vec3(p.xy + vec2(o.x, -o.y), p.z)) + texture(sunShadowMap[0], vec3(p.xy + vec2(-o.x, o.y), p.z)));`
    : 'float s = 0.5 * (texture(sunShadowMap[0], vec3(p.xy + o, p.z)) + texture(sunShadowMap[0], vec3(p.xy - o, p.z)));'}
      return mix(1.0, s, L.shadowIntensity);
    }
  }
  return 1.0;
}
`;

/** The vertex pass assumes a green leaf; grading that depends on each texel's hue happens per pixel. */
export function vertexPrep(prep: string) {
  const swap = (src: string, a: string, b: string) => { if (!src.includes(a)) throw new Error(`compact lighting: missing ${a}`); return src.replace(a, b); };
  return swap(swap(prep.replace(/#ifdef SR_LIT[\s\S]*?#endif/, ''), 'vegGreenK = vegGreen(diffuseColor.rgb) * vegLeaf;', 'vegGreenK = vegLeaf;'),
    'diffuseColor.rgb = vegAlbedo(diffuseColor.rgb);', 'vegMuteV = vegMute(); vegFarV = vegFarK();');
}

/**
 * Splits the shared fog into added light and transmittance in one evaluation. Fog of an unexpected
 * shape is probed with black and white instead.
 */
export function fogSplit(src: string) {
  const head = 'vec3 srApplyFog(vec3 color, vec3 worldPos) {', none = 'if (F.w <= 0.0) return color;', out = 'return mix(color, fogCol, amount * srFogOpen(dist));';
  const i = src.indexOf(head);
  const body = i < 0 ? '' : src.slice(i, src.indexOf('\n}', i) + 2);
  if (!body.includes(none) || !body.includes(out) || body.split('color').length !== 4) return 'void vegFog(vec3 p, out vec3 C, out vec3 T) { C = srApplyFog(vec3(0.0), p); T = srApplyFog(vec3(1.0), p) - C; }';
  return body.replace(head, 'void vegFog(vec3 worldPos, out vec3 C, out vec3 T) {').replace(none, 'if (F.w <= 0.0) { C = vec3(0.0); T = vec3(1.0); return; }')
    .replace(out, 'float f = amount * srFogOpen(dist); C = fogCol * f; T = vec3(1.0 - f);');
}

/** Upper tiers keep per-pixel relief: the normal map tilts each texel toward or away from the sun. */
const RICH_DETAIL = /* glsl */ `vec4 sf = vegTap(leaf, true, tc, dx, dy);
  c *= mix(mix(0.6, 0.5, hero), 1.04, sf.b) / mix(0.9, 0.88, hero);
  {
    vec3 wp = -vViewPosition, q0 = dFdx(wp), q1 = dFdy(wp), Nc = cross(q0, q1);
    vec3 N = Nc * inversesqrt(max(dot(Nc, Nc), 1e-30));
    vec3 p1 = cross(q1, N), p0 = cross(N, q0);
    vec3 T = p1 * dx.x + p0 * dy.x, B = p1 * dx.y + p0 * dy.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-30));
    vec2 nx = sf.rg * 2.0 - 1.0;
    vec3 bump = (T * nx.x + B * nx.y) * inv;
    float tilt = dot(bump, sunLights[0].direction);
    S *= clamp(1.0 + tilt * (leaf ? 1.0 : 1.4), 0.4, 1.6) * (leaf ? 0.92 + 0.14 * sf.a : 1.0);
    // Sky light from above keeps relief readable in shade.
    c *= clamp(1.0 + dot(bump, viewMatrix[1].xyz) * (leaf ? 0.35 : 0.5), 0.7, 1.3);
  }`;

/** Code a derived material adds to the compact path. `detail` replaces the per-pixel relief; `shade` follows the shadow lookup and `grade` the tone grade. */
export interface LeanExtra { pre: string; detail: string; grade: string; shade: string }
export interface LeanParts { prep: string; post: string; atlas: string; grade: string; near: boolean; rich?: boolean; gi?: (src: string) => string; extra?: LeanExtra }

/**
 * Install the compact path. The vertex body must leave `wn`, `leaf`, `hero`, `tall`, `iPart`, `iTint`
 * and `transformed` in scope at the marker `//VEG_LEAN`.
 */
export function patchLean(s: WebGLProgramParametersWithUniforms, p: LeanParts) {
  const sh = sharedPieces()!;
  const lod = (s as unknown as { envMapMaxLod: number }).envMapMaxLod;
  const direct = LIGHTING.replace(/#undef RE_Direct[\s\S]*$/, '');
  const prep = vertexPrep(p.prep);
  const big = p.atlas.includes('#define VEG_BIG') ? '#define VEG_BIG\n' : '';
  const vpars = `${p.rich ? '#define VEG_RICH\n' : ''}#undef USE_FOG\n${kernel!.fogGlsl!()}
${fogSplit(kernel!.fogGlsl!())}\n#define USE_FOG\n${sh.city}\n${sh.fx}\n${sh.gi?.pars ?? ''}\n${VOL_READ}${IO}${big}${GREEN_GLSL}${p.grade}
#ifdef VEG_BIG
uniform vec4 vegLooks[${GRADE_LAYERS}];
#endif
uniform float envMapIntensity; uniform mat3 envMapRotation; uniform samplerCube envMap;
#define VEG_LEAN_PATH
${FRAG_STATE}${ALBEDO_GLSL}${UPLIGHT_GLSL}${INDOOR_GLSL}
struct PhysicalMaterial { vec3 diffuseColor; vec3 diffuseContribution; float roughness; vec3 specularColor; };
${direct}
vec3 vegFogT = vec3(1.0);
// Uplight picks out exposed leaves and passes through them.
vec3 vegLampLight(vec3 lamp) {
  lamp *= mix(1.0, mix(0.2, 1.4, vegVis), vegLeaf);
  lamp /= 1.0 + max(lamp.r, max(lamp.g, lamp.b)) * 0.1;
  // Night photos show lit leaves close to neutral. Matches the reference colours in vegRespond.
  return lamp * mix(vec3(1.0), vec3(1.08, 0.96, 1.2) + vec3(0.716, 0.780, 0.326), vegLeaf) * (RECIPROCAL_PI * vegFogT);
}
void vegRespond(vec3 wp, vec3 wn, float rough) {
  vec3 toCam = cameraPosition - wp;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-3);
  vegFar = mix(smoothstep(60.0, 300.0, dist), smoothstep(35.0, 140.0, dist), vegHero) * (1.0 - vegLow);
  vegAbove = vegAboveOf(V.y, vegFar);
  vegMid = smoothstep(25.0, 90.0, dist) * (1.0 - vegLow);
  vec3 normal = mat3(viewMatrix) * wn;
  vec3 R0 = vegLeaf > 0.5 ? vec3(0.06, 0.08, 0.04) : vec3(0.1);
  vec4 diffuseColor = vec4(R0, 1.0);
  float roughnessFactor = rough, vegMuteV = 0.0;
  vec3 vegFarV = vec3(1.0);
  ${prep}
  PhysicalMaterial material = PhysicalMaterial(diffuseColor.rgb, diffuseColor.rgb, max(roughnessFactor, 0.045), vec3(0.04 * mix(1.0, mix(0.4, 0.75, saturate(vegWet)) * vegLook.w, vegLeaf)));
  ReflectedLight reflectedLight = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  vegDirect(IncidentLight(vegLightCol * vegLightI, vegLightDir, true), vec3(0.0), wn, V, wn, material, reflectedLight);
  vec3 sunOut = reflectedLight.directDiffuse + reflectedLight.directSpecular;
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
  vec4 fillK = ${sh.fill};
  vec3 amb = textureLod(envMap, envMapRotation * wn, ${lod}.0).rgb * (envMapIntensity * (fillK.w > 0.5 ? fillK.x : 1.0));
  ${sh.gi ? `{
    vec3 irradiance = amb * PI, srWorld = wp;
    float srBakeMix = 1.0, srIndoorMix = 0.0, srOwnFixtures = 0.0, srSkyVis = 1.0, srAO = 1.0;
    ${p.gi ? p.gi(sh.gi.body) : sh.gi.body}
    amb = irradiance * (srSkyVis * srAO * RECIPROCAL_PI);
  }` : ''}
  reflectedLight.indirectDiffuse = amb * material.diffuseContribution * 0.93;
  reflectedLight.indirectSpecular = amb * material.specularColor * 1.1;
  ${sh.fx ? 'reflectedLight.directDiffuse += vegFxLight(wp, wn) * material.diffuseContribution * RECIPROCAL_PI;' : ''}
  ${p.post}
  vec3 k = vegFarV / R0;
  vec3 A = (reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular + reflectedLight.directDiffuse) * k + vegLocal(wp, wn, vegLeaf, vegVis, vegLow) * (RECIPROCAL_PI * 1.1) * k * diffuseColor.rgb;
  vec3 S = sunOut * k;
  vec3 C = vec3(0.0);
  if (srBound) { vec3 T; vegFog(wp, C, T); A *= T; S *= T; vegFogT = T; }
  vVegA = vec4(A, vegMuteV);
  vVegB = vec4(S, vegLeaf * vegDay * 0.2 * (1.0 - vegVis));
  vVegC.rgb = C;
}
`;
  s.vertexShader = s.vertexShader
    .replace('varying vec4 vVegPart;', 'vec4 vVegPart;').replace('varying vec3 vVegG;', 'vec3 vVegG;').replace('varying vec2 vVegFade;', 'vec2 vVegFade;')
    .replace('varying vec4 vVegTint;', 'vec4 vVegTint;').replace('varying vec2 vVegUv;', 'vec2 vVegUv;')
    .replace('#include <common>', `#include <common>\n${vpars}`)
    .replace('//VEG_LEAN', `
  vVegC = vec4(0.0, 0.0, 0.0, vVegFade.x > 0.0 ? -vVegFade.x : vVegFade.y);
  vVegTc = vec3(vVegUv, iPart.x + (leaf > 0.5 ? 0.0 : iPart.z > 0.5 ? 512.0 : 256.0) + (hero ? 1024.0 : 0.0));
  if (vVegFade.x < vVegFade.y) {
    vegVar = vVegG.x; vegLeaf = leaf; vegHero = hero ? 1.0 : 0.0; vegLow = hero && !tall ? 1.0 : 0.0;
    vegVis = iTint.a; vegSelf = vVegPart.w;
    vegTransW = 0.6 * leaf; vegMicro = hero ? 0.88 : 0.9;
    #ifdef VEG_BIG
    if (hero && leaf > 0.5 && iPart.x > ${BIG_LAYER - 0.5}) { int li = int(iPart.x - ${BIG_LAYER - 0.5}); vegLook = vegLooks[li]; vegLookWrap = vegLooks[${GRADE_LAYERS / 2} + li].x; }
    #endif
    ${p.extra?.pre ?? ''}
    vegRespond(transformed, wn, leaf > 0.5 ? max(iPart.y, hero ? 0.4 : 0.5) : 0.9);
    // Impostors carry no uplight, so it fades out before they take over.
    if (upl > 0.0 && vegVolBox.w > 0.5) vVegA.rgb += vegLampLight(vegUplight(rel, wn, upl / 7.0 * (1.0 - smoothstep(90.0, 150.0, dist)), leaf, tall, iMdl.z * sc, seed));
    if (room > 0.0) vVegA.rgb = max(vVegA.rgb, vegIndoor(room, wn.y, vegVis) * vegFogT);
    vec3 tint = vVegTint.rgb * mix(vec3(1.0), vegGradeOf(iPart.x), leaf);
    vVegA.rgb *= tint; vVegB.rgb *= tint;
    // The tree's tone rides above the mute amount, which stays below one.
    if (vVegA.w > 0.0) vVegA.w += vVegG.y;
    // Bark has no petal dimming; that channel carries its weathering.
    if (leaf < 0.5) vVegB.w = max(vVegG.y, 0.0) + (vVegG.z > 0.0 ? 2.0 + floor(vVegG.z * 8.0) * 2.0 : 0.0);
  }`);

  const f = s.fragmentShader;
  const head = f.slice(0, f.indexOf('void main()'));
  const tail = f.slice(f.indexOf('#include <opaque_fragment>')).replace('#include <fog_fragment>', '');
  s.fragmentShader = `#define SRD_COMPACT\n#define SR_NO_SURFACE\n#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n${head}
${IO}${p.atlas}${GREEN_GLSL}${TONE_GLSL}${p.near && !p.extra ? BARK_GLSL : ''}
#if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
${SHADOW(!!p.rich && p.near)}
${maskGlsl()}
#endif
#ifdef VEG_UNUSED
#include <lights_fragment_begin>
#endif
void main() {
  float code = floor(vVegTc.z + 0.5), hero = step(1000.0, code);
  code -= hero * 1024.0;
  bool leaf = code < 250.0;
  float layer = leaf ? code : mod(code, 256.0);
  vec3 tc = vec3(code > 500.0 || leaf ? clamp(vVegTc.xy, 0.001, 0.999) : vVegTc.xy, layer);
  float soft = mix(${p.near ? '1.35' : '1.15'}, 0.8, hero);
  vec2 dx = dFdx(vVegTc.xy) * soft, dy = dFdy(vVegTc.xy) * soft;
  vec4 a = vegTap(leaf, false, tc, dx, dy);
  ${p.near ? 'if (!leaf && !gl_FrontFacing) discard;' : ''}
  if (leaf && a.a < 0.5) discard;
  float fd = vVegC.w;
  if (fd < 0.999) {
    float nz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (fd < 0.0 ? nz < -fd : nz >= fd) discard;
  }
  vec3 c = a.rgb, S = vVegB.rgb;
  float g = 0.0, tree = 0.0;
  if (leaf && vVegA.w > 0.0) {
    g = vegGreen(c);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    tree = floor(vVegA.w + 0.001);
    float mute = mix(vVegB.w * 0.9 + 0.12, vVegA.w - tree, g);
    c = mix(c, l * mix(vec3(1.0), vec3(1.06, 1.0, 0.72), g), mute) * (1.0 - vVegB.w * (1.0 - g));
    // The sun term was warmed for green leaves.
    if (hero > 0.5) S *= mix(vec3(0.97, 0.97, 1.05), vec3(1.0), g);
  }
  ${p.near && !p.extra ? `if (!leaf && vVegB.w > 1.5) {
    float lq = floor(vVegB.w / 2.0 + 0.01);
    c = vegBark(c, cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, vec2(saturate(vVegB.w - lq * 2.0), (lq - 1.0) / 8.0), length(vViewPosition));
  }` : ''}
  ${p.extra ? p.extra.detail : p.rich ? RICH_DETAIL : p.near ? `vec4 sf = vegTap(leaf, true, tc, dx, dy);
  c *= mix(mix(0.6, 0.5, hero), 1.04, sf.b) / mix(0.9, 0.88, hero);
  S *= 1.0 + (sf.r + sf.g - 1.0) * 0.7;` : ''}
  float sh = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_SUN_LIGHT_SHADOWS > 0
  if (receiveShadow) sh = vegShadow(vSunShadowWorldPosition.xyz);
  #ifdef SR_SUN_MASK
  if (receiveShadow) sh *= srSunMask(vSunShadowWorldPosition.xyz);
  #endif
  #endif
  ${p.extra?.shade ?? ''}
  vec4 diffuseColor = vec4(1.0);
  // The post-process occlusion mask reads these.
  vec3 totalEmissiveRadiance = vec3(0.0);
  PhysicalMaterial material; material.roughness = 0.6;
  ReflectedLight reflectedLight = ReflectedLight(c * S * sh, vec3(0.0), c * vVegA.rgb, vec3(0.0));
  if (g > 0.0) {
    vec3 sum = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, k = vegTone(sum, g * (1.0 - 0.7 * smoothstep(0.02, 0.16, (vec4(normalize(vViewPosition), 0.0) * viewMatrix).y) * smoothstep(60.0, 140.0, length(vViewPosition))), saturate(reflectedLight.directDiffuse.g / max(sum.g, 1e-5)), vegUnpackTone(tree)) / max(sum, vec3(1e-5));
    reflectedLight.directDiffuse *= k; reflectedLight.indirectDiffuse *= k;
  }
  ${p.extra?.grade ?? ''}
  vec3 outgoingLight = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse + vVegC.rgb;
${tail}`;
}
