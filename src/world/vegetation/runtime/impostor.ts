/** Multi-view impostors baked at load and relit through the shared foliage lighting. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, GLSL3, Matrix4, Mesh, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, Vector3, WebGLRenderTarget } from 'three';
import type { IUniform, Texture, WebGLRenderer } from 'three';
import { VEG_GLSL } from '../core/env';
import { COMMON, LOD_PARS, STATE_GLSL, WIND } from './glsl';
import { GRADE_GLSL, ATLAS_GLSL, DITHER, litMaterial, rtUniforms } from './material';
import { GRADE_LAYERS, GREEN_GLSL } from './grade';
import type { MergedLod, PreparedModel } from './merge';

/** Views per model in an 8×3 grid. */
export const IMP_C = 8, IMP_R = 3;
/** Mip levels kept below the base; tiles are multiples of 16 so packed cells stay aligned. */
export const IMP_LEVELS = 4;

// Views on elevation rings: [elevation°, first slot, count].
const RINGS = [[4, 0, 8], [24, 8, 7], [46, 15, 5], [68, 20, 3], [89, 23, 1]] as const;
const rad = Math.PI / 180;
function viewDir(slot: number): Vector3 {
  const [e, f, n] = [...RINGS].reverse().find((r) => slot >= r[1])!;
  const a = ((slot - f) / n) * Math.PI * 2, c = Math.cos(e * rad);
  return new Vector3(Math.sin(a) * c, Math.sin(e * rad), Math.cos(a) * c);
}

const rightOf = (d: Vector3) => new Vector3(d.z, 0, -d.x).normalize(); // cross(Y, d)

export interface ImpFrame { c: [number, number, number]; hw: number; hh: number }

/** Tight rectangle that holds the model from every baked direction. */
export function frameFor(m: PreparedModel, g: MergedLod): ImpFrame {
  const c: [number, number, number] = [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2];
  let hw = 0.1, hh = 0.1;
  const p = g.position;
  for (let s = 0; s < IMP_C * IMP_R; s++) {
    const d = viewDir(s), r = rightOf(d), u = new Vector3().crossVectors(d, r);
    const step = 3 * Math.max(1, Math.floor(p.length / 12000));
    for (let k = 0; k < p.length; k += step) {
      const x = p[k] - c[0], y = p[k + 1] - c[1], z = p[k + 2] - c[2];
      hw = Math.max(hw, Math.abs(x * r.x + z * r.z));
      hh = Math.max(hh, Math.abs(x * u.x + y * u.y + z * u.z));
    }
  }
  return { c, hw: hw * 1.04, hh: hh * 1.04 };
}

/** Memory of one array layer: full-size albedo plus half-size normals. */
export const layerMB = (tile: number) => (IMP_C * IMP_R * tile * tile * 5 * 1.34) / 1048576;

/**
 * Share impostor memory by importance. A layer holds one model at `tile` or four at half size.
 * Returns per model a code (layer*8 + quadrant, 0 = whole layer) or -1 when it must borrow another's.
 */
export function planImpostors(weights: number[], maxTile: number, budgetMB: number) {
  const order = weights.map((_, i) => i).sort((a, b) => weights[b] - weights[a]);
  let tile = maxTile;
  const floor = Math.max(64, Math.round((maxTile * 0.75) / 32) * 32);
  while (tile > floor && Math.ceil(weights.length / 4) * layerMB(tile) > budgetMB * 0.5) tile -= 32;
  const cap = Math.max(1, Math.floor(budgetMB / layerMB(tile)));
  const n = Math.min(weights.length, cap * 4);
  const big = Math.min(n, Math.floor((cap * 4 - n) / 3));
  const code = new Array<number>(weights.length).fill(-1);
  for (let k = 0; k < n; k++) code[order[k]] = k < big ? k * 8 : (big + ((k - big) >> 2)) * 8 + 1 + ((k - big) & 3);
  return { tile, code, layers: big + Math.ceil((n - big) / 4) };
}

const OCT = /* glsl */ `
vec2 vegOctEnc(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.xz;
  if (n.y < 0.0) e = (1.0 - abs(e.yx)) * vec2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}
vec3 vegOctDec(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  float t = max(-n.y, 0.0);
  n.x += n.x >= 0.0 ? -t : t; n.z += n.z >= 0.0 ? -t : t;
  return normalize(n);
}
`;

export class ImpostorBaker {
  private rts = new Map<number, [WebGLRenderTarget, WebGLRenderTarget, WebGLRenderTarget]>();
  private scene = new Scene();
  private cam = new OrthographicCamera();
  private mesh: Mesh;
  private resolveScene = new Scene();
  private resolve: Mesh<BufferGeometry, RawShaderMaterial>;
  constructor(private r: WebGLRenderer, atlases: Record<string, IUniform>) {
    const mat = new RawShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, blending: NoBlending,
      uniforms: atlases,
      vertexShader: `precision highp float; uniform mat4 projectionMatrix, modelViewMatrix;
in vec3 position; in vec3 normal; in vec2 uv; in vec4 vegTint; in vec4 vegPart;
out vec2 vUv; out vec3 vN; out vec4 vT; flat out vec4 vP;
void main(){ vUv=uv; vN=normal; vT=vegTint; vP=vegPart; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `precision highp float; precision highp sampler2DArray;
${atlases.vegBigAlb ? '#define VEG_BIG\n' : ''}${ATLAS_GLSL}${GREEN_GLSL}${GRADE_GLSL}
in vec2 vUv; in vec3 vN; in vec4 vT; flat in vec4 vP;
layout(location=0) out vec4 oA; layout(location=1) out vec4 oB;
${OCT}
void main(){
  float leaf = step(1.5, vP.z);
  vec3 c = vec3(vUv, vP.x);
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  vec4 a = vegTap(leaf > 0.5, false, c, dx, dy), s = vegTap(leaf > 0.5, true, c, dx, dy);
  if (leaf > 0.5 && a.a < 0.5) discard;
  float hero = step(31.5, vP.w);
  float micro = mix(mix(0.65, 0.55, hero), 1.0, s.b);
  if (hero > 0.5 && leaf < 0.5) micro = 1.0;
  vec3 col = clamp((leaf > 0.5 ? vegGraded(a.rgb, vP.x) : a.rgb) * vT.rgb * 2.0 * micro, 0.0, 1.0);
  oA = vec4(mix(col * 12.92, 1.055 * pow(col, vec3(1.0/2.4)) - 0.055, step(0.0031308, col)), 1.0);
  oB = vec4(vegOctEnc(normalize(vN)), vT.a, leaf * (hero > 0.5 ? 0.25 + 0.75 * s.a : clamp(s.a, 0.06, 1.0)));
}`,
    });
    this.mesh = new Mesh(new BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    // Average the 2×2 supersamples on the GPU, so only resolved texels are read back.
    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.resolve = new Mesh(tri, new RawShaderMaterial({
      glslVersion: GLSL3, blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: { srcA: { value: null }, srcB: { value: null }, n: { value: 2 } },
      vertexShader: 'in vec3 position; void main(){ gl_Position = vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform highp sampler2D srcA, srcB; uniform int n; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy) * n;
  vec3 s = vec3(0.0); vec4 t = vec4(0.0); float c = 0.0;
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) {
    vec4 a = texelFetch(srcA, p + ivec2(i, j), 0);
    if (a.a < 0.5) continue;
    if (n == 2) s += a.rgb; else t += texelFetch(srcB, p + ivec2(i, j), 0);
    c += 1.0;
  }
  if (c == 0.0) o = vec4(0.0);
  else o = n == 2 ? vec4(s / c, c / 4.0) : vec4(t.rgb / c, t.a / c);
}`,
    }));
    this.resolve.frustumCulled = false;
    this.resolveScene.add(this.resolve);
  }

  bake(g: BufferGeometry, f: ImpFrame, tile: number): Promise<[Uint8Array, Uint8Array]> {
    const r = this.r, T = tile * 2, W = IMP_C * T, H = IMP_R * T;
    let set = this.rts.get(tile);
    if (!set) {
      set = [new WebGLRenderTarget(W, H, { count: 2, depthBuffer: true }), new WebGLRenderTarget(W / 2, H / 2, { depthBuffer: false }), new WebGLRenderTarget(W / 4, H / 4, { depthBuffer: false })];
      set[0].scissorTest = true; this.rts.set(tile, set);
    }
    const [rt, ra, rb] = set;
    const prev = r.getRenderTarget(), prevCol = r.getClearColor(new Color()), prevA = r.getClearAlpha(), auto = r.autoClear;
    const sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false; r.autoClear = false;
    this.mesh.geometry = g;
    rt.viewport.set(0, 0, W, H); rt.scissor.set(0, 0, W, H);
    r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(true, true, false);
    const c = new Vector3(...f.c), D = Math.max(f.hw, f.hh) * 2;
    Object.assign(this.cam, { left: -f.hw, right: f.hw, top: f.hh, bottom: -f.hh, near: 0.01, far: D * 2 });
    this.cam.updateProjectionMatrix();
    const m = new Matrix4();
    for (let j = 0; j < IMP_R; j++) for (let i = 0; i < IMP_C; i++) {
      const d = viewDir(j * IMP_C + i), rt3 = rightOf(d), up = new Vector3().crossVectors(d, rt3);
      m.makeBasis(rt3, up, d); this.cam.quaternion.setFromRotationMatrix(m);
      this.cam.position.copy(c).addScaledVector(d, D); this.cam.updateMatrixWorld(true);
      rt.viewport.set(i * T, j * T, T, T); rt.scissor.set(i * T, j * T, T, T);
      r.setRenderTarget(rt); r.render(this.scene, this.cam);
    }
    const u = this.resolve.material.uniforms;
    u.srcA.value = rt.textures[0]; u.srcB.value = rt.textures[1];
    u.n.value = 2; r.setRenderTarget(ra); r.render(this.resolveScene, this.cam);
    u.n.value = 4; r.setRenderTarget(rb); r.render(this.resolveScene, this.cam);
    r.setRenderTarget(prev); r.setClearColor(prevCol, prevA); r.autoClear = auto; r.shadowMap.autoUpdate = sh;
    const A = new Uint8Array(ra.width * ra.height * 4), B = new Uint8Array(rb.width * rb.height * 4);
    return Promise.all([r.readRenderTargetPixelsAsync(ra, 0, 0, ra.width, ra.height, A), r.readRenderTargetPixelsAsync(rb, 0, 0, rb.width, rb.height, B)]).then(() => [A, B]);
  }
  dispose() {
    for (const s of this.rts.values()) for (const t of s) t.dispose();
    (this.mesh.material as RawShaderMaterial).dispose();
    this.resolve.geometry.dispose(); this.resolve.material.dispose();
  }
}

const pickBy = (i: number, conv: (v: number) => number = (v) => v) =>
  RINGS.slice(0, -1).map((r, k) => `r < ${k}.5 ? ${conv(r[i]).toFixed(4)} : `).join('') + conv(RINGS[RINGS.length - 1][i]).toFixed(4);
const GRID = `vec2(${IMP_C}.0, ${IMP_R}.0)`;
const FRAME_FN = /* glsl */ `
float vegRingE(float r) { return ${pickBy(0, (v) => v * rad)}; }
float vegRingF(float r) { return ${pickBy(1)}; }
float vegRingN(float r) { return ${pickBy(2)}; }
vec3 vegViewDir(float r, float k) { float e = vegRingE(r), a = k / vegRingN(r) * 6.2831853; return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)); }
vec2 vegCell(float r, float k) { float s = vegRingF(r) + k; return vec2(mod(s, ${IMP_C}.0), floor(s / ${IMP_C}.0 + 0.01)); }
vec2 vegFrameUv(vec3 d, vec3 p, vec2 ext) {
  vec3 r = normalize(vec3(d.z, 0.0, -d.x)), u = cross(d, r);
  return vec2(dot(p, r), dot(p, u)) / ext * 0.5 + 0.5;
}
`;

const IO = 'varying vec2 vVegFade; varying vec4 vImpUv0; varying vec4 vImpUv1; varying vec3 vImpW; varying vec3 vImpTint; varying vec3 vImpRot; varying vec3 vImpFar;\n';
const IMP_VERT_PARS = '#define VEG_CHEAP\n' + VEG_GLSL + LOD_PARS + STATE_GLSL + COMMON + WIND + FRAME_FN + /* glsl */ `
attribute vec4 vegI0; attribute vec4 vegI1; attribute vec4 vegI2; attribute vec4 vegI3;
${IO}`;
// vegI0 xyz scale | vegI1 cos sin spread (atlas code + seed) | vegI2 centre, hw (negative for hero, plus 1000 per look) | vegI3 hh, instance id, lod centre, sway
const IMP_VERT = /* glsl */ `
{
  vec3 root = vegI0.xyz;
  float sc = vegI0.w, seed = fract(vegI1.w), code = floor(vegI1.w);
  vec3 sc3 = vec3(sc * vegI1.z, sc, sc * vegI1.z);
  float dist = distance(root + vec3(0.0, vegI3.z * sc, 0.0), vegCam);
  vec4 st = vegStateOf(vegI3.y);
  if (vegCfg.y > 0.5) vVegFade = vec2(0.0, 1.0);
  else if (dist < vegCfg.w) vVegFade = vegFadeRange(st, 3);
  else vVegFade = vec2(vegEdge(dist, vegLod[0].w), 1.0);
  bool hero = vegI2.w < 0.0;
  bool vary = vegI3.w < 0.0;
  vec4 shape = !hero ? vegShape(seed) : vary ? vegHeroShape(seed) : vec4(0.0);
  sc3.xz *= 1.0 + shape.xy;
  // Seen from above at distance, neighbouring crowns close up into one canopy.
  float above = smoothstep(0.15, 0.6, (vegCam.y - root.y) / max(dist, 1.0)) * (vegCfg.y > 0.5 ? 0.0 : 1.0);
  sc3.xz *= 1.0 + 0.22 * above * smoothstep(150.0, 600.0, dist);
  float quad = mod(code, 8.0);
  vec3 cellK = quad < 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(mod(quad - 1.0, 2.0), floor((quad - 1.0) / 2.0 + 0.01), 2.0);
  vec3 cw = root + vegRotY(vegI2.xyz * sc3, vegI1.xy);
  // View direction in model space (undo rotation, then the non-uniform scale).
  vec3 wl = (vegCam - cw) / sc3;
  vec3 vd = normalize(vegUnrotY(wl, vegI1.xy));
  vec3 fd = normalize(vec3(vd.x, max(vd.y, 0.07), vd.z) + vec3(0.0, 0.0, 1e-4));
  vec3 r = normalize(vec3(fd.z, 0.0, -fd.x)), u = cross(fd, r);
  float look = floor(abs(vegI2.w) / 1000.0);
  vImpFar = vec3(look, hero ? smoothstep(35.0, 140.0, dist) : smoothstep(60.0, 300.0, dist), vegToneOf(st) + 128.0 * vegIndoorOf(st));
  vec2 ext = vec2(abs(vegI2.w) - look * 1000.0, vegI3.x);
  vec3 p = r * position.x * ext.x + u * position.y * ext.y;
  float el = asin(clamp(fd.y, 0.0, 1.0)), az = fract(atan(fd.x, fd.z) / 6.2831853 + 1.0);
  float ra = el < vegRingE(1.0) ? 0.0 : el < vegRingE(2.0) ? 1.0 : el < vegRingE(3.0) ? 2.0 : 3.0;
  float te = clamp((el - vegRingE(ra)) / (vegRingE(ra + 1.0) - vegRingE(ra)), 0.0, 1.0);
  // Narrow blends keep single frames crisp.
  te = smoothstep(0.4, 0.6, te);
  float ka, rb = ra, kb, wb;
  if (te > 0.0 && te < 1.0) {
    // Between rings: nearest view of each.
    rb = ra + 1.0;
    ka = mod(floor(az * vegRingN(ra) + 0.5), vegRingN(ra));
    kb = mod(floor(az * vegRingN(rb) + 0.5), vegRingN(rb));
    wb = te;
  } else {
    if (te >= 1.0) ra += 1.0;
    rb = ra;
    float n = vegRingN(ra), g = az * n;
    ka = mod(floor(g), n); kb = mod(ka + 1.0, n);
    wb = smoothstep(0.38, 0.62, fract(g));
  }
  if (wb > 0.5) { float t = ra; ra = rb; rb = t; t = ka; ka = kb; kb = t; wb = 1.0 - wb; }
  vImpW = vec3(wb, floor(code / 8.0 + 0.01), 1.0 / cellK.z);
  vImpUv0 = vec4(vegFrameUv(vegViewDir(ra, ka), p, ext), vegFrameUv(vegViewDir(rb, kb), p, ext));
  vImpUv1 = (vec4(vegCell(ra, ka), vegCell(rb, kb)) + (cellK.xy * ${GRID}).xyxy) / cellK.z;
  vec3 rel = vegRotY((vegI2.xyz + p) * sc3, vegI1.xy);
  rel.xz += max(rel.y, 0.0) * shape.zw;
  rel += vegWindOffset(root, rel, vec3(0.0, 1.0, 0.0), vec4(clamp(position.y * 0.5 + 0.45, 0.0, 1.0), 0.0, 0.0, 0.0), vec2(abs(vegI3.w) * sc, 0.0), seed, 0.0);
  transformed = root + rel;
  if (vVegFade.x >= vVegFade.y) transformed = vec3(0.0, -1e5, 0.0);
  vNormal = vec3(0.0, 0.0, 1.0);
  vImpTint = (!hero ? vegInstTint(seed) : vary ? vegHeroTint(seed) : vegFixedTint(seed)) * mix(1.0, 0.74, above);
  vImpRot = vec3(vegI1.xy, hero ? -vegI1.z : vegI1.z);
}
`;

export function impostorMaterial(a: Texture, b: Texture, looks?: IUniform) {
  return litMaterial(looks ? 'veg-imp-hero' : 'veg-imp', { ...rtUniforms, vegImpA: { value: a }, vegImpB: { value: b }, ...(looks ? { vegLooks: looks } : {}) }, IMP_VERT_PARS, IMP_VERT, {
    lite: true,
    pars: `${looks ? `#define VEG_BIG\nuniform vec4 vegLooks[${GRADE_LAYERS}];\n` : ''}${OCT}
uniform highp sampler2DArray vegImpA, vegImpB;
${IO}`,
    surface: `
float ck = vImpW.z;
vec2 toA = ck * (vImpRot.z < 0.0 ? 0.7 : 0.85) / ${GRID}; // slight negative bias keeps minified crowns crisp
vec2 gdx = dFdx(vImpUv0.xy) * toA, gdy = dFdy(vImpUv0.xy) * toA;
vec2 inside = step(vec2(0.0), vImpUv0.xy) * step(vImpUv0.xy, vec2(1.0));
vec3 tc = vec3((vImpUv1.xy + clamp(vImpUv0.xy, 0.01, 0.99) * ck) / ${GRID}, floor(vImpW.y + 0.5));
vec3 tc2 = tc;
vec4 accA = textureGrad(vegImpA, tc, gdx, gdy);
accA.a *= inside.x * inside.y;
float bw = vImpW.x, k = 0.0;
if (bw > 0.01) {
  inside = step(vec2(0.0), vImpUv0.zw) * step(vImpUv0.zw, vec2(1.0));
  tc2.xy = (vImpUv1.zw + clamp(vImpUv0.zw, 0.01, 0.99) * ck) / ${GRID};
  vec4 A2 = textureGrad(vegImpA, tc2, gdx, gdy);
  A2.a *= inside.x * inside.y;
  float ka = (1.0 - bw) * (accA.a + 0.02), kb = bw * (A2.a + 0.02);
  k = kb / (ka + kb);
  // Blended coverage is softer than either frame; restore some of the lost area.
  accA = vec4(mix(accA.rgb, A2.rgb, k), mix(accA.a, A2.a, bw) * (1.0 + 0.3 * bw));
}
${DITHER}
if (accA.a < 0.5) discard;
vec4 accB = textureGrad(vegImpB, k > 0.5 ? tc2 : tc, gdx, gdy);
diffuseColor.rgb *= accA.rgb * vImpTint;
vegVis = accB.z; vegMicro = 1.0; vegLeaf = 1.0;
vegTransW = accB.w < 0.04 ? 0.0 : accB.w; vegSelf = 1.0;
vegHero = vImpRot.z < 0.0 ? 1.0 : 0.0;
vegFar = vImpFar.y; float vtone = floor(vImpFar.z + 0.5); vegRoom = floor(vtone / 128.0); vegTree = vegUnpackTone(vtone - vegRoom * 128.0);
vegMid = smoothstep(25.0, 90.0, length(vViewPosition));
vegAbove = vegAboveOf((vec4(normalize(vViewPosition), 0.0) * viewMatrix).y, vegFar);
#ifdef VEG_BIG
if (vegHero > 0.5) {
  vegLeaf = smoothstep(0.06, 0.22, accB.w);
  vegTransW = saturate((accB.w - 0.25) / 0.75) * vegLeaf;
  vegMicro = mix(1.0, 0.88, vegLeaf);
  // A bake keeps only the foremost, most exposed leaves; bring them back to the mix a mesh shows.
  diffuseColor.rgb *= mix(0.7, 0.86, vegLeaf) / vegMicro;
  vegVis = 0.62 + (vegVis - 0.68) * 1.3;
  int li = int(vImpFar.x + 0.5) - 1;
  if (li >= 0) { vegLook = mix(vec4(1.0), vegLooks[li], vegLeaf); vegLookWrap = vegLooks[${GRADE_LAYERS / 2} + li].x; }
}
#endif
float isp = 1.0 / abs(vImpRot.z);
vec3 impN = vegRotY(vegOctDec(accB.xy) * vec3(isp, 1.0, isp), vImpRot.xy);`,
    normal: `normal = normalize(mat3(viewMatrix) * normalize(impN)); roughnessFactor = 0.7;`,
  });
}
