// One lit program for the small opaque road props: the furniture kit, its boards and the road signs.
// Each keeps its own material and name; a uniform picks the branch, so the shared lighting compiles once.
import * as THREE from 'three';
import type { LayerHost } from '../kit/layer';
import { FINISHES, FINISH_NAMES } from '../furniture/kit-finish';
import { sharedScans } from '../signals/hero/scans';
import { rich } from '../signals/stretch';
import { inject } from './hooks';

const KINDS = ['kit', 'board', 'sign'] as const;
export type PropKind = (typeof KINDS)[number];

const flat = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; };
/** Scanned detail of the furniture kit, bound by every member. */
export const kitTextures: Record<'fkDetail' | 'fkNormal', THREE.IUniform> = { fkDetail: { value: flat() }, fkNormal: { value: flat() } };

const f = (v: number) => v.toFixed(3);
const TABLE = 'void fkFinish(float id, out vec4 a, out vec2 b) {\n  int i = int(id + 0.5);\n  a = vec4(-1.0, 0.5, 0.0, 1.0); b = vec2(0.0);\n' +
  FINISH_NAMES.map((n, i) => { const q = FINISHES[n]; return `  if (i == ${i}) { a = vec4(${f(q.cell)}, ${f(q.rough)}, ${f(q.metal)}, ${f(q.scale)}); b = vec2(${f(q.bump)}, ${f(q.grime)}); }`; }).join('\n') + '\n}\n';

/**
 * After dark a lamp's own column takes only a share of the light beside it. The shaft stays mid-grey
 * under the head and falls off toward its foot.
 */
const COLUMN = /* glsl */ `if (vFk.y < 0.0 && rpNight > 0.0) {
  float fkUp = clamp(vFk.w / -vFk.y, 0.0, 1.0);
  float fkCap = mix(0.3, 0.9, fkUp * fkUp);
  vec3 fkAlb = max(material.diffuseContribution, vec3(0.02)) * RECIPROCAL_PI;
  float fkE = max(dot(reflectedLight.directDiffuse / fkAlb, vec3(0.333)), 0.0);
  float fkKeep = fkCap / (fkCap + fkE);
  float fkN8 = smoothstep(0.2, 0.7, rpNight);
  reflectedLight.directDiffuse *= mix(1.0, fkKeep, fkN8);
  reflectedLight.directSpecular *= mix(1.0, fkKeep * 0.5, fkN8);
}`;

const VERT_PARS = /* glsl */ `
uniform int rpKind;
attribute vec2 surf; attribute vec4 color;
attribute float sgnG; attribute vec4 sgnL;
varying vec4 vRpA; varying vec4 vRpB; varying vec4 vRpC; varying vec3 vRpD;`;
const VERT = (R: boolean) => /* glsl */ `
vRpA = vec4(0.0); vRpB = vec4(0.0); vRpC = vec4(0.0); vRpD = vec3(0.0);
if (rpKind == 0) { vRpA = vec4(surf, uv); vRpB = color; vRpC = vec4(position, 0.0); vRpD = normal; }
else if (rpKind == 1) vRpA = vec4(0.0, surf.y, uv);
else { vRpA = vec4(uv, sgnG, 0.0); vRpB = sgnL; ${R ? 'vRpC = sgnM;' : ''} }`;

// Values carried between stages live at file scope, so each stage can branch on its own.
const FRAG_PARS = /* glsl */ `
uniform int rpKind; uniform float rpNight; uniform float rpGain;
uniform sampler2D rpAtlas; uniform sampler2D fkDetail; uniform sampler2D fkNormal;
varying vec4 vRpA; varying vec4 vRpB; varying vec4 vRpC; varying vec3 vRpD;
#define vFk vRpA
#define fkCol vRpB
#define vFkP vRpC.xyz
#define vFkN vRpD
#define vFnGlow vRpA.y
#define vSgn vRpA.xyz
#define vSgnL vRpB
#define vSgnM vRpC
vec4 fkA; vec2 fkB; vec3 fkT; vec3 fkU; vec3 fkS; float fkAo; float fkRough; float fkMetal;
vec3 sgnC; vec3 sgnN; float sgnWhite; bool sgnLit; bool sgnHero;
${TABLE}vec2 fkCell(float c, vec2 uv) { return (vec2(mod(c, 2.0), floor(c / 2.0)) + 0.0625 + fract(uv) * 0.875) * 0.5; }
vec3 fkTex(sampler2D s, float c, vec2 uv, vec2 dx, vec2 dy) { return textureGrad(s, fkCell(c, uv), clamp(dx, -0.02, 0.02) * 0.4375, clamp(dy, -0.02, 0.02) * 0.4375).rgb; }
`;

const KIT_COLOR = /* glsl */ `
diffuseColor.rgb *= fkCol.rgb;
fkFinish(vFk.x, fkA, fkB);
vec3 fkN = normalize(vFkN), fkW = abs(fkN);
fkT = fkW.y > 0.7 ? vec3(1, 0, 0) : (fkW.x > fkW.z ? vec3(0, 0, 1) : vec3(1, 0, 0));
fkU = fkW.y > 0.7 ? vec3(0, 0, -1) : vec3(0, 1, 0);
vec2 fkUv = vec2(dot(vFkP, fkT), -dot(vFkP, fkU)) / fkA.w;
vec2 fkDx = dFdx(fkUv), fkDy = dFdy(fkUv);
fkS = vec3(0.5);
fkAo = fkCol.a; fkRough = fkA.y; fkMetal = fkA.z;
if (fkA.x >= 0.0) {
  // broad variation from a second, rotated lookup breaks up repetition
  vec2 mUv = mat2(0.8, 0.6, -0.6, 0.8) * fkUv * fkA.w * 0.21;
  float macro = fkTex(fkDetail, 2.0, mUv, fkDx * 0.3, fkDy * 0.3).b;
  vec3 d = fkTex(fkDetail, fkA.x, fkUv, fkDx, fkDy).rgb;
  fkS = fkTex(fkNormal, fkA.x, fkUv, fkDx, fkDy).rgb;
  vec2 rUv = vec2(fkUv.x, fkUv.y * 0.6) * fkA.w;
  float rust = fkTex(fkDetail, 3.0, rUv, fkDx * fkA.w, fkDy * fkA.w).g;
  float fkK = fkA.x > 0.5 && fkA.x < 1.5 ? 0.4 : 0.8;
  diffuseColor.rgb *= mix(1.0, d.r * 2.0, fkK) * mix(1.0, 0.8 + macro * 0.4, fkB.y * fkK);
  fkRough += (fkS.b - 0.5) * 0.4;
  // splash from the road and dirt held in crevices
  float low = 1.0 - smoothstep(0.0, 0.55 + rust * 0.4, vFk.w);
  float dirt = clamp((low * 0.75 + (1.0 - fkAo) * 0.6) * fkB.y * (0.6 + rust * 0.8), 0.0, 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.56, 0.47) + vec3(0.012, 0.01, 0.007), dirt);
  fkRough = mix(fkRough, 0.85, dirt); fkMetal *= 1.0 - dirt * 0.7;
  if (fkA.x < 1.5) {
    // chipped paint on exposed edges, with a little rust
    float chip = smoothstep(0.68, 0.78, vFk.z * 0.45 + d.g * 0.55 + (macro - 0.5) * 0.3);
    vec3 bare = mix(vec3(0.32, 0.32, 0.31), vec3(0.16, 0.07, 0.03), smoothstep(0.45, 0.7, rust));
    diffuseColor.rgb = mix(diffuseColor.rgb, bare, chip * 0.8);
    fkMetal = mix(fkMetal, 0.5, chip);
  }
}`;
const KIT_NORMAL = /* glsl */ `if (fkA.x >= 0.0) { vec2 q = (fkS.rg * 2.0 - 1.0) * fkB.x; normal = normalize(normal + mat3(viewMatrix) * (fkT * q.x + fkU * q.y)); }`;
const KIT_EMIT = /* glsl */ `
totalEmissiveRadiance += fkCol.rgb * max(vFk.y, 0.0) * smoothstep(0.2, 0.7, rpNight);
#ifdef SR_BAKE_API
srAO = fkAo;
#endif`;
const KIT_AO = /* glsl */ `
#ifndef SR_BAKE_API
reflectedLight.indirectDiffuse *= fkAo; reflectedLight.indirectSpecular *= fkAo;
#endif
reflectedLight.directDiffuse *= mix(1.0, fkAo, 0.4);
${COLUMN}`;

const BOARD_EMIT = /* glsl */ `totalEmissiveRadiance += diffuseColor.rgb * 1.6 * vFnGlow * max(smoothstep(0.2, 0.7, rpNight), vFnGlow > 1.0 ? 0.12 : 0.0);`;

const SIGN_COLOR = /* glsl */ `
sgnC = texture2D(rpAtlas, vSgn.xy).rgb;
float sgnY = dot(sgnC, vec3(0.2126, 0.7152, 0.0722));
// At night the coloured ground of a sign goes dark and muted while white lettering keeps its contrast.
sgnWhite = smoothstep(0.25, 0.7, sgnY);
sgnN = mix(mix(vec3(sgnY), sgnC, 0.55) * 0.36, sgnC, sgnWhite);
sgnLit = vSgn.z > 1.5;
diffuseColor.rgb = sgnLit ? sgnC * 0.25 : mix(sgnC, sgnN, rpNight) * 0.78;
sgnHero = vSgnL.z > 1.5;`;
// retroreflective sheeting: a fine prismatic grain and a sheen that strengthens head-on
const SIGN_ROUGH = /* glsl */ `
if (sgnHero) {
  vec2 sg = vSgn.xy * 2048.0;
  float grain = fract(sin(dot(floor(sg * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
  float fade = 1.0 - smoothstep(0.6, 2.0, fwidth(sg.x));
  roughnessFactor = 0.36 + 0.12 * (grain - 0.5) * fade + 0.1 * (1.0 - vSgnL.y);
}`;
// vSgnL: x across the face, y up it, z = 2 on detailed faces, w street light at this corner
const SIGN_EMIT = /* glsl */ `
float sgnD = length(vViewPosition);
// Unlit sheeting takes its light from the scene. This adds only the spill of nearby street lamps,
// which the scene does not always carry, and a faint return from the viewer's own lamps.
float sgnNear = 1.0 - smoothstep(15.0, 110.0, sgnD);
float sgnSpill = 0.1 + vSgnL.w * 0.8 + sgnNear * 0.3 * mix(0.5, 1.0, sgnWhite);
vec3 sgnWarm = sgnN * vec3(1.0, 0.93, 0.82);
totalEmissiveRadiance += sgnLit ? sgnC * rpGain * mix(3.0, 1.6, rpNight) : sgnWarm * sgnSpill * rpNight * rpGain * min(vSgn.z, 0.35) * mix(1.0, 0.5, smoothstep(90.0, 400.0, sgnD));`;

// High tiers: vSgnM is the position on the face in metres (xy) and the face size (zw).
const RICH_PARS = /* glsl */ `
vec2 sgnM; vec2 sgnDx; vec2 sgnDy; vec2 sgnTilt; float sgnFp; float sgnDirt;
float sgnHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sgnNoise(vec2 p) { vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t); return mix(mix(sgnHash(i), sgnHash(i + vec2(1, 0)), t.x), mix(sgnHash(i + vec2(0, 1)), sgnHash(i + 1.0), t.x), t.y); }
`;
const RICH_SURFACE = /* glsl */ `
sgnM = vSgnM.xy; sgnDx = dFdx(sgnM); sgnDy = dFdy(sgnM);
sgnFp = max(length(sgnDx), length(sgnDy));
sgnTilt = vec2(0.0);
sgnDirt = 0.0;
if (!sgnLit) {
  vec2 o = sgnM + fract(vSgnM.zw * 7.31) * 40.0;
  // rain streaks from the top edge and grime along the bottom
  float fromTop = vSgnM.w - sgnM.y;
  float streak = smoothstep(0.55, 0.9, sgnNoise(vec2(o.x * 9.0, o.y * 0.8))) * (1.0 - smoothstep(0.0, vSgnM.w * 0.7, fromTop));
  float blot = sgnNoise(o * 2.3) * 0.6 + sgnNoise(o * 7.0) * 0.4;
  sgnDirt = clamp(streak * 0.5 + (1.0 - smoothstep(0.0, 0.12 + 0.25 * blot, sgnM.y / max(1.0, vSgnM.w * 0.6))) * 0.5 + smoothstep(0.6, 0.9, blot) * 0.3, 0.0, 1.0);
  #ifdef PBR_API
  if (pbrReady() > 0.0) {
    sgnDirt = clamp(mix(sgnDirt, pbrWear(o * 2.0, sgnDx * 2.0, sgnDy * 2.0, sgnM.y * 2.5), 0.6) + streak * 0.2, 0.0, 1.0);
    PbrSample ps = pbrSample(PBR_PAINT, o, sgnDx, sgnDy);
    sgnTilt = ps.normal * 0.5;
    roughnessFactor += ps.dRough * 0.6;
  }
  #endif
  // gentle waviness of the sheet, so reflections break up across a panel
  sgnTilt += (vec2(sgnNoise(o * 1.7), sgnNoise(o * 1.7 + 31.0)) - 0.5) * 0.05;
  // seams between the extrusions of large panels
  float seam = vSgnM.z > 3.0 ? (1.0 - smoothstep(0.004, 0.012 + sgnFp, abs(fract(sgnM.y / 0.4 + 0.5) - 0.5) * 0.4)) * (1.0 - smoothstep(0.02, 0.08, sgnFp)) : 0.0;
  // hexagonal prism cells of the sheeting, visible only up close
  vec2 cell = abs(fract(vec2(sgnM.x + sgnM.y, sgnM.x - sgnM.y) * 60.0) - 0.5);
  float prism = (1.0 - smoothstep(0.002, 0.006, sgnFp)) * (max(cell.x, cell.y) - 0.35);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.58, 0.52), sgnDirt * 0.7) * (1.0 - seam * 0.35) * (1.0 + prism * 0.25);
  roughnessFactor = clamp(0.3 + sgnDirt * 0.35 + prism * 0.3, 0.2, 0.9);
}
`;
const RICH_NORMAL = /* glsl */ `
{
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec3 p2 = cross(dp2, normal), p1 = cross(normal, dp1);
  vec3 T = p2 * sgnDx.x + p1 * sgnDy.x, B = p2 * sgnDx.y + p1 * sgnDy.y;
  float det = max(dot(T, T), dot(B, B));
  if (det > 1e-20) normal = normalize(normal + (T * sgnTilt.x + B * sgnTilt.y) * inversesqrt(det));
}
`;
const RICH_LIGHT = /* glsl */ `
if (!sgnLit) {
  // headlamp return: sheeting throws light back toward a viewer looking straight at it
  float head = pow(max(dot(normalize(vViewPosition), normal), 0.0), 8.0);
  float reach = 1.0 - smoothstep(10.0, 90.0, sgnD);
  float retro = head * reach * (1.0 - sgnDirt * 0.6) * mix(0.3, 1.0, sgnWhite);
  totalEmissiveRadiance += sgnC * retro * rpNight * rpGain * 0.3;
  totalEmissiveRadiance *= 1.0 - sgnDirt * 0.4;
} else {
  // LED matrix on displays
  vec2 led = fract(sgnM * 40.0) - 0.5;
  float k = 1.0 - smoothstep(0.006, 0.016, sgnFp);
  totalEmissiveRadiance *= mix(1.0, 0.3 + 1.3 * (1.0 - smoothstep(0.2, 0.5, length(led))), k);
}
`;

const pick = (kit = '', board = '', sign = '') => [kit, board, sign].map((c, i) => (c ? `if (rpKind == ${i}) {\n${c}\n}` : '')).filter(Boolean).join(' else ');

export interface PropInputs {
  night: THREE.IUniform;
  /** Atlas of the boards or the signs. */
  atlas?: THREE.IUniform;
  gain?: THREE.IUniform;
}

/** Gives a plain MeshStandardMaterial (no map, no vertex colours) the shared prop program. */
export function sharePropProgram(m: THREE.MeshStandardMaterial, kind: PropKind, host: Pick<LayerHost, 'quality' | 'renderer'>, u: PropInputs) {
  const R = rich(host.quality), scans = R ? sharedScans(host.renderer) : null;
  const own = { ...(scans?.pbrUniforms ?? {}), ...kitTextures, rpKind: { value: KINDS.indexOf(kind) }, rpNight: u.night, rpAtlas: u.atlas ?? kitTextures.fkDetail, rpGain: u.gain ?? { value: 1 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own);
    sh.vertexShader = inject(inject(sh.vertexShader, 'common', VERT_PARS + (R ? '\nattribute vec4 sgnM;' : '')), 'begin_vertex', VERT(R));
    let f = inject(sh.fragmentShader, 'common', (scans ? '#define PBR_ONE_SAMPLER\n' + scans.pbrGlsl + '\n' : '') + FRAG_PARS + (R ? RICH_PARS : ''));
    f = inject(f, 'color_fragment', pick(KIT_COLOR, 'diffuseColor *= texture2D(rpAtlas, vRpA.zw);', SIGN_COLOR));
    f = inject(f, 'roughnessmap_fragment', pick('roughnessFactor = clamp(fkRough, 0.05, 1.0);', '', SIGN_ROUGH + (R ? RICH_SURFACE : '')));
    f = inject(f, 'metalnessmap_fragment', pick('metalnessFactor = fkMetal;'));
    f = inject(f, 'normal_fragment_maps', pick(KIT_NORMAL, '', R ? RICH_NORMAL : ''));
    f = inject(f, 'emissivemap_fragment', pick(KIT_EMIT, BOARD_EMIT, SIGN_EMIT + (R ? RICH_LIGHT : '')));
    sh.fragmentShader = inject(f, 'aomap_fragment', pick(KIT_AO));
  };
  const key = 'roads-props-1' + (R ? ':r' : '') + (scans ? '-pbr' : '');
  m.customProgramCacheKey = () => key;
  if (scans) m.userData.pbr = 'own';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
}
