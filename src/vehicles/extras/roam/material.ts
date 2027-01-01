/** One lit material for every free-roam prop. Signs, flags and postcards are drawn in the shader. */
import * as THREE from 'three';
import type { MaterialService } from '../../../core/world-types';
import { noiseTexture } from '../../../render/fx/lib';
import { adoptMaterial, injectChunk, patchMaterial } from '../../core/renderBridge';

export const roamUniforms = {
  rTime: { value: 0 },
  /** x emission gain, y night. */
  rLook: { value: new THREE.Vector2(1, 0) },
  rNoise: { value: null as THREE.Texture | null },
};

const VPARS = /* glsl */ `
attribute vec4 rCol; attribute vec4 rPbr; attribute vec4 rPiv; attribute vec4 rPar;
uniform float rTime;
`;
const VDEF = /* glsl */ `
void rDeform(inout vec3 p, inout vec3 n) {
  int a = int(rPbr.w + 0.5);
  if (a == 0) return;
  float w = rPiv.w, ph = rPiv.x * 0.37 + rPiv.z * 0.61;
  if (a == 1) {
    float t = rTime * 5.0 + ph - w * 5.0 + p.y * 1.3;
    float s = sin(t) + 0.4 * sin(t * 1.9 + 1.0);
    p += rPiv.xyz * s * w * 0.16;
    n = normalize(n + rPiv.xyz * cos(t) * w * 0.5);
  } else {
    vec3 q = p - rPiv.xyz;
    // Swaying cards keep their face toward the viewer.
    vec2 to = cameraPosition.xz - rPiv.xz;
    float ang = a == 2 ? rTime * 1.3 + ph : atan(to.x, to.y) + sin(rTime * 0.9 + ph) * 0.45;
    float c = cos(ang), s = sin(ang);
    mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    p = rPiv.xyz + R * q + vec3(0.0, sin(rTime * 1.8 + ph) * 0.1, 0.0);
    n = R * n;
  }
}
`;

const FPARS = /* glsl */ `
varying vec4 vRC; varying vec4 vRP; varying vec2 vRU; varying vec4 vRA;
uniform sampler2D rNoise; uniform float rTime; uniform vec2 rLook;
float rH(float n) { return fract(sin(n * 91.7) * 43758.5453); }
float rFill(float d) { float w = max(fwidth(d), 1e-4); return 1.0 - smoothstep(-w, w, d); }
float rSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
float rBox(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
// Errand pictograms in a -1..1 square.
float rIcon(int k, vec2 p) {
  float d = 1.0;
  if (k == 0) { // reach: map pin
    vec2 q = p - vec2(0.0, 0.22);
    d = min(length(q) - 0.52, max(abs(q.x) * 0.86 - (q.y + 1.0) * 0.5, q.y + 0.1));
    d = max(d, 0.2 - length(q));
  } else if (k == 1) { // collect: parcel
    d = rBox(p, vec2(0.62, 0.55)) - 0.06;
    d = max(d, 0.09 - abs(p.x)); d = max(d, 0.06 - abs(p.y - 0.22));
  } else if (k == 2) { // gates: arch with arrow
    d = min(rSeg(vec2(abs(p.x), p.y), vec2(0.68, -0.75), vec2(0.68, 0.65)), rSeg(p, vec2(-0.68, 0.65), vec2(0.68, 0.65))) - 0.12;
    vec2 q = vec2(abs(p.x), p.y);
    d = min(d, min(rSeg(q, vec2(0.0, 0.2), vec2(0.3, -0.12)), rSeg(q, vec2(0.0, 0.2), vec2(0.0, -0.7))) - 0.11);
  } else if (k == 3) { // chase: double chevron
    vec2 q = vec2(abs(p.x), p.y);
    d = min(rSeg(q, vec2(0.0, 0.65), vec2(0.6, 0.1)), rSeg(q, vec2(0.0, 0.0), vec2(0.6, -0.55))) - 0.15;
  } else if (k == 4) { // stunts: loop
    d = abs(length(p - vec2(0.0, 0.1)) - 0.52) - 0.13;
    d = max(d, -rBox(p - vec2(0.45, -0.35), vec2(0.2)));
    d = min(d, rSeg(p, vec2(-0.8, -0.42), vec2(0.0, -0.42)) - 0.13);
    d = min(d, min(rSeg(p, vec2(0.52, -0.2), vec2(0.25, 0.05)), rSeg(p, vec2(0.52, -0.2), vec2(0.8, 0.05))) - 0.12);
  } else if (k == 5) { // shadow: two rings
    d = min(abs(length(p - vec2(0.0, 0.35)) - 0.36) - 0.12, abs(length(p + vec2(0.0, 0.45)) - 0.3) - 0.1);
  } else if (k == 6) { // claim: flag
    d = min(rSeg(p, vec2(-0.5, -0.8), vec2(-0.5, 0.8)) - 0.1, rBox(p - vec2(0.05, 0.4), vec2(0.55, 0.36)));
  } else d = abs(length(p) - 0.55) - 0.14;
  return d;
}
float rCrest(vec2 p) { // wave-shaped crest
  float y = p.y - 0.22 * sin(p.x * 3.2);
  return max(abs(y) - 0.2 * (1.0 - abs(p.x) * 0.6), abs(p.x) - 1.0);
}
float rEmblem(vec2 p) { // two banks split by an S channel
  float o = max(abs(p.x + p.y * 0.2) - 0.8, abs(p.y) - 0.8);
  o = max(o, (p.x + p.y) - 1.15); o = max(o, -(p.x + p.y) - 1.15);
  return max(o, 0.17 - abs(p.x - 0.32 * sin(p.y * 3.6)));
}
`;

const FSURF = /* glsl */ `
vec3 rAlb = vRC.rgb, rEm = vRC.rgb;
float rR = vRC.a, rM = vRP.x, rE = vRP.y;
int rs = int(vRP.z + 0.5);
vec2 q = vRU;
vec4 nz = texture2D(rNoise, q * 0.9);
float fine = texture2D(rNoise, q * 6.0).a;
const vec3 INK = vec3(0.012, 0.02, 0.026), SAIL = vec3(0.78, 0.74, 0.66), GOLD = vec3(1.0, 0.68, 0.22);
if (rs <= 3 || rs == 11) {
  rAlb *= 0.9 + 0.2 * nz.r; rR += (nz.g - 0.5) * 0.16 + (fine - 0.5) * 0.08;
  if (rs == 2) { rAlb *= 0.88 + 0.24 * texture2D(rNoise, q * vec2(1.0, 5.0)).r; rAlb *= 0.93 + 0.14 * fine; }
  if (rs == 3) { rAlb *= 0.75 + 0.5 * fine; }
  if (rs == 11) rR += (texture2D(rNoise, q * vec2(0.5, 12.0)).r - 0.5) * 0.2;
} else if (rs == 4) { // kiosk sign, 1:1.6. par: kind, pips, state (0 new, 1 found, 2 pass, 3 gold), seed
  vec2 p = vec2(q.x - 0.5, q.y - 0.5) * vec2(1.0, 1.6);
  int st = int(vRA.z + 0.5);
  bool inv = st == 0 || st == 3;
  vec3 bg = inv ? vec3(0.03, 0.05, 0.06) : vRC.rgb;
  vec3 fg = inv ? vRC.rgb : INK;
  float ic = rFill(rIcon(st == 0 ? 9 : int(vRA.x + 0.5), (p - vec2(0.0, 0.2)) / 0.36));
  float pips = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 c = (p - vec2((float(i) - 1.0) * 0.24, -0.36));
    float dd = (abs(c.x) + abs(c.y)) * 0.707 - 0.065;
    pips = max(pips, rFill(dd) * (float(i) < vRA.y - 0.5 ? 1.0 : 0.25));
  }
  if (st == 0) pips = 0.0;
  vec3 col = mix(bg, fg, max(ic, pips));
  float bar = rFill(p.y + 0.52);
  vec3 barc = INK;
  if (st == 2) barc = mix(INK, SAIL, rFill(rCrest((p - vec2(0.0, -0.66)) / vec2(0.26, 0.3))));
  if (st == 3) { float cr = 0.0; for (int i = 0; i < 3; i++) cr = max(cr, rFill(rCrest((p - vec2((float(i) - 1.0) * 0.28, -0.66)) / vec2(0.12, 0.25)))); barc = mix(INK, GOLD, cr); }
  if (st < 2) barc = mix(INK, vRC.rgb * 0.8, rFill(abs(p.y + 0.66) - 0.025));
  col = mix(col, barc, bar);
  if (st == 3) col = mix(col, GOLD, 1.0 - rFill(rBox(p, vec2(0.45, 0.75))));
  rEm = col; rAlb = col * 0.35; rR = 0.18;
} else if (rs == 5) { // postcard front, 3:2
  vec2 p = (q - 0.5) * vec2(1.5, 1.0);
  float sd = vRA.w * 10.0;
  float inside = rFill(rBox(p, vec2(0.68, 0.43)));
  float h = q.y;
  vec3 sky = mix(vec3(0.95, 0.5, 0.2), vec3(0.08, 0.3, 0.55), smoothstep(0.3, 0.95, h));
  sky = mix(sky, vec3(1.0, 0.85, 0.55), rFill(length(p - vec2(0.3 - 0.6 * vRA.w, 0.02)) - 0.13));
  float cx = floor(q.x * 16.0), bh = 0.36 + 0.3 * rH(cx + sd) * smoothstep(0.0, 0.5, 1.0 - abs(q.x - 0.5));
  vec3 city = mix(vec3(0.05, 0.1, 0.16), vec3(0.12, 0.2, 0.28), rH(cx * 3.0 + sd));
  city += vec3(0.5, 0.35, 0.15) * step(0.72, rH(floor(q.x * 64.0) + floor(q.y * 48.0) * 7.0)) * 0.5;
  vec3 pic = mix(sky, city, rFill(h - bh));
  vec3 sea = mix(vec3(0.02, 0.16, 0.24), vec3(0.1, 0.4, 0.45), smoothstep(0.05, 0.34, h));
  sea += vec3(0.6, 0.4, 0.2) * smoothstep(0.55, 0.8, texture2D(rNoise, vec2(q.x * 0.8, q.y * 8.0)).r) * smoothstep(0.35, 0.0, abs(p.x - (0.3 - 0.6 * vRA.w)));
  pic = mix(pic, sea, rFill(h - 0.34));
  vec3 col = mix(SAIL, pic, inside);
  rAlb = col; rEm = col; rR = mix(0.7, 0.3, inside);
} else if (rs == 7) { // gantry banner. par.x aspect, par.y mode (0 emblem, 1 finish)
  float asp = vRA.x; vec2 p = vec2((q.x - 0.5) * asp, q.y - 0.5) * 2.0;
  float ax = abs(p.x);
  float em = rFill(rEmblem(p / 0.85));
  float ch = fract((ax + abs(p.y) * 0.8) / 1.6 - (vRA.y > 0.5 ? 0.0 : rTime * 0.6));
  float chev = rFill(abs(ch - 0.5) - 0.2) * step(1.4, ax) * step(abs(p.y), 0.62);
  if (vRA.y > 0.5) {
    // Finish: two long waves running out from the emblem.
    float wv = p.y - 0.22 * sin(ax * 1.6 - rTime * 3.0);
    chev = max(rFill(abs(wv - 0.25) - 0.13), rFill(abs(wv + 0.25) - 0.13)) * step(1.4, ax);
  }
  float rim = rFill(0.86 - abs(p.y));
  vec3 col = mix(INK, vRC.rgb, max(chev, rim));
  col = mix(col, SAIL, em);
  rAlb = col * (0.9 + 0.15 * nz.r); rEm = col; rR = 0.6;
} else if (rs == 8) { // lamp
  rAlb = vRC.rgb * 0.5;
} else if (rs == 9) { // flag cloth: u across from the pole, v up
  float band = rFill(abs(fract(q.y * 3.0 + q.x * 0.5 - 0.2) - 0.5) - 0.12);
  vec3 col = mix(vRC.rgb, vRA.y > 0.5 ? SAIL : INK, band * 0.85);
  col = mix(col, INK, rFill(q.x - 0.07));
  col *= 0.9 + 0.2 * nz.r + (fine - 0.5) * 0.08;
  rAlb = col; rEm = col; rR = 0.85;
} else if (rs == 10) { // hazard-free diagonal trim
  float b = rFill(abs(fract((q.x + q.y) * 2.5) - 0.5) - 0.25);
  rAlb = mix(vRC.rgb, INK, b);
}
diffuseColor.rgb = clamp(rAlb, 0.0, 0.85 + 0.15 * rM);
roughnessFactor = clamp(rR, 0.05, 1.0);
metalnessFactor = rM;
`;
const FEM = /* glsl */ `
totalEmissiveRadiance += rEm * rE * rLook.x;
// A little fill after dark keeps props legible away from street lamps.
totalEmissiveRadiance += diffuseColor.rgb * rLook.y * 0.07 * rLook.x;
`;
const FAO = /* glsl */ `
if (rs == 9 || rs == 1 || rs == 7) reflectedLight.indirectDiffuse += diffuseColor.rgb * (reflectedLight.indirectDiffuse + 0.02 * rLook.x) * 0.8;
`;

function deform(v: string) {
  v = injectChunk(v, 'common', VPARS + VDEF);
  return injectChunk(v, 'begin_vertex', 'vec3 rN = normal; rDeform(transformed, rN);');
}

let solid: THREE.MeshStandardMaterial | null = null, depth: THREE.MeshDepthMaterial | null = null;
export function roamMaterial(svc?: MaterialService) {
  if (solid) return solid;
  roamUniforms.rNoise.value = noiseTexture();
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  m.name = 'roam-props';
  patchMaterial(m, { id: 'roam-props-1', uniforms: roamUniforms, apply: (sh) => {
    let v = injectChunk(sh.vertexShader, 'common', VPARS + 'varying vec4 vRC; varying vec4 vRP; varying vec2 vRU; varying vec4 vRA;\n' + VDEF);
    v = injectChunk(v, 'beginnormal_vertex', 'vec3 rPos = vec3(position); rDeform(rPos, objectNormal);');
    sh.vertexShader = injectChunk(v, 'begin_vertex', 'transformed = rPos; vRC = rCol; vRP = rPbr; vRU = uv; vRA = rPar;');
    let f = injectChunk(sh.fragmentShader, 'common', FPARS);
    f = injectChunk(f, 'metalnessmap_fragment', FSURF);
    f = injectChunk(f, 'emissivemap_fragment', FEM);
    sh.fragmentShader = injectChunk(f, 'aomap_fragment', FAO);
  } });
  return (solid = adoptMaterial(m, svc, { wettable: 0.5 }));
}
export function roamDepth() {
  if (depth) return depth;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.userData.shared = true;
  patchMaterial(m, { id: 'roam-depth-1', uniforms: { rTime: roamUniforms.rTime }, apply: (sh) => { sh.vertexShader = deform(sh.vertexShader); } });
  return (depth = m);
}
