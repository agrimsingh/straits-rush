/** Shading for supporters: staggered reactions and team trim on the grandstand bodies, and the flags they hold. */
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import { massMaterial } from '../stands/material';
import { TONE_GLSL } from '../stands/tone';
import { dye, TEAMS } from './fans';

type Team = (typeof TEAMS)[number];
function swap(src: string, a: string, b: string) {
  if (!src.includes(a)) throw new Error(`grandstand shader changed: ${a}`);
  return src.replace(a, () => b);
}
const v3 = (c: number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(', ')})`;
const table = (name: string, f: (t: Team) => number[]) =>
  `vec3 ${name}(int i) { ${TEAMS.slice(0, -1).map((t, i) => `if (i == ${i}) return ${v3(f(t))};`).join(' ')} return ${v3(f(TEAMS[TEAMS.length - 1]!))}; }`;

const REACT = /* glsl */ `
uniform vec4 fnKart;  // kart x z, direction of travel x z
uniform vec4 fnReact; // lead in metres, hold in metres, share who react, lift from a race moment
uniform vec4 fnMove;  // lean, bob, arm swing, trim
// How far into their reaction one person is. Each starts at their own distance ahead of the kart and keeps going for their own while.
float fnReaction(vec2 at, int tag, float seed, float t) {
  float delay = float((tag >> 3) & 31) / 31.0, zeal = float((tag >> 8) & 31) / 31.0;
  vec2 o = at - fnKart.xy;
  float ahead = dot(o, fnKart.zw), side = abs(o.x * fnKart.w - o.y * fnKart.z);
  float start = fnReact.x * (1.3 - delay), end = -fnReact.y * (0.4 + 1.2 * fract(seed * 13.7));
  float e = (1.0 - smoothstep(start - 14.0, start, ahead)) * smoothstep(end - 16.0, end, ahead) * (1.0 - smoothstep(70.0, 110.0, side));
  e *= smoothstep(0.92 - fnReact.z, 1.08 - fnReact.z, zeal + fnReact.w);
  // Short spells of excitement that pass through a few neighbours on their own.
  float T = 11.0, x = t + delay * 40.0, k = floor(x / T), u = x - k * T;
  float spell = step(fract(sin(k * 12.9898 + floor(delay * 20.0) * 78.233) * 43758.5453), 0.1 + 0.3 * zeal + fnReact.w);
  return max(e, spell * smoothstep(0.0, 0.8, u) * (1.0 - smoothstep(3.0, 4.5, u)) * 0.8);
}
float fnLean(float fr, float seed, float t, float r, float ph) {
  return fnMove.x * fr * (0.5 + fract(seed * 3.9)) + 0.03 * sin(t * 5.0 * r + ph) * fr * fnMove.y;
}
float fnBob(float fr, float t, float r, float ph, float hot) {
  return 0.035 * fnMove.y * fr * max(sin(t * 6.0 * r + ph), 0.0) * (0.4 + hot);
}
`;

/** A copy of the grandstand material that adds reactions and team trim. If the crowd's shader no longer fits, the copy stays plain and `fail` hears why. */
export function fanMaterial(map: THREE.Texture, U: Record<string, THREE.IUniform>, fail: (why: string) => void) {
  const m = massMaterial(map, U);
  m.name = 'standrig-fans';
  const vary = 'varying vec3 vFan;\n';
  extendMaterial(m, {
    id: 'characters-standrig-fans', order: 60,
    apply(sh) {
      try {
        let v = swap(sh.vertexShader, 'void stBody() {', `${vary}${REACT}void stBody() {\n  vFan = vec3(0.0);`);
        v = swap(v, 'int mo = int(hip.w + 0.5);', `int mo = int(hip.w + 0.5);
    int tag = int(floor(aDye.w * 0.5));
    float fr = fnReaction(aPos.xz, tag, seed, t);
    e = mix(e * 0.7, max(e, 0.8 * stFar2.w) + fnMove.z, fr);
    vFan = vec3(p.x, p.y - hip.y, float((tag & 7) + ((tag >> 13) & 1) * 8));`);
        v = swap(v, '+ 0.045 * sin(t * 4.5 * r + ph) * e * hot;', '+ 0.045 * sin(t * 4.5 * r + ph) * e * hot + fnLean(fr, seed, t, r, ph);');
        v = swap(v, 'float side = sign(aYaw.z);', 'p.y += fnBob(fr, t, r, ph, hot) * w.x;\n  float side = sign(aYaw.z);');
        v = swap(v, 'vDye = aDye;', 'vDye = vec4(aDye.rgb, aDye.w - 2.0 * float(tag));');
        let f = swap(sh.fragmentShader, 'void main()', `${vary}uniform vec4 fnMove; uniform sampler2D fnKitMap;
  ${table('fnTrim', (t) => dye(t.b))}
  float fnKit(int i, vec2 q, float w) {
    int k = ${TEAMS.map((t, i) => `i == ${i} ? ${t.kit} : `).join('')}0;
    if (k == 0) return 1.0 - smoothstep(0.035, 0.035 + w, abs(q.y - 0.3));
    if (k == 1) return smoothstep(0.36 - w, 0.36, q.y);
    if (k == 2) return 1.0 - smoothstep(0.04, 0.04 + w, abs(q.y - 0.24 - q.x * 0.7));
    return 1.0 - smoothstep(0.018, 0.018 + w, abs(abs(q.y - 0.3) - 0.04));
  }
  void main()`);
        f = swap(f, 'c = mix(c, vDye.rgb * exp2(cl.g * 4.0 - 2.5), cl.r * vDye.a);', `vec3 fnD = vDye.rgb;
    int fk = int(vFan.z + 0.5);
    float fw = max(0.01, fwidth(vFan.y));
    if (fk > 0) cl.rg = texture2D(fnKitMap, vMapUv, stFar.x).rg;
    if (fk > 8) fnD = mix(fnD, fnTrim(fk - 9), fnKit(fk - 9, vFan.xy, fw) * fnMove.w);
    c = mix(c, fnD * exp2(cl.g * 4.0 - 2.5), cl.r * vDye.a);`);
        sh.vertexShader = v; sh.fragmentShader = f;
      } catch (e) { fail(String(e)); }
    },
  });
  return m;
}

/** Floats per flag. */
export const HA = 24;
export const HATTR = ['hPos', 'hYaw', 'hLit', 'hHand', 'hKind', 'hGrp'];

const HV = 'varying vec4 hA; varying vec4 hB; varying vec3 hN; varying vec2 hW;\n';
const HVERT = HV + REACT + /* glsl */ `
uniform vec4 stTime, stKart, stLook, stKey, stTurn, stFar, stFar2, stFit;
uniform vec4 fnCloth; // gain, wave, size
attribute vec4 hPos;  // holder position, scale
attribute vec4 hYaw;  // yaw, seed, side, photographed length
attribute vec4 hLit;  // gain, warmth, keen, motion
attribute vec4 hHand; // hand in body space, tag, design and team
attribute vec4 hKind; // hip height, size, pole, seed
attribute vec4 hGrp;  // place in the holder's group
mat2 hR(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 gP;
float hE, hF, hT, hPh, hRate;
// The holder's own motion, so the flag stays in the hand.
vec3 hBody(vec2 q, float z) {
  int mo = int(hLit.w + 0.5);
  float hip = hKind.x, neck = hip + 0.5, mv = max(smoothstep(0.14, 0.28, q.x) * smoothstep(hip + 0.1, hip + 0.25, q.y), smoothstep(neck + 0.2, neck + 0.35, q.y));
  float w = smoothstep(hip - 0.05, hip + 0.25, q.y);
  vec2 pv = vec2(0.1, hip + 0.35), hp = vec2(0.0, hip);
  if (mo > 0) q = pv + hR((mo == 7 ? 0.22 : 0.07) * sin(hT * (mo == 7 ? 6.5 : 11.0) * hRate + hPh) * hE * mv) * (q - pv);
  float hot = mo == 7 ? 1.0 : mo == 6 ? 0.5 : 0.15;
  float lean = 0.02 * sin(hT * 0.9 * hRate + hPh) * stTime.y + 0.045 * sin(hT * 4.5 * hRate + hPh) * hE * hot + fnLean(hF, hYaw.y, hT, hRate, hPh);
  q = hp + hR(-lean * w) * (q - hp);
  q.y += ((mo == 7 ? 0.03 : 0.0) * max(sin(hT * 6.5 * hRate + hPh), 0.0) * hE + fnBob(hF, hT, hRate, hPh, hot)) * w;
  return vec3(q.x * hYaw.z * stFar2.z, q.y, z) * hPos.w;
}
void hPose() {
  float seed = hYaw.y, size = hKind.y * fnCloth.z, s = hKind.w;
  hT = stTime.x; hPh = seed * 61.0; hRate = 0.85 + 0.4 * fract(seed * 7.31);
  float near = 1.0 - smoothstep(stKart.w * 0.3, stKart.w, length(stKart.xz - hPos.xz));
  float e = stFar2.w * clamp(max(stTime.z, near) * (0.5 + hLit.z) + 0.2 * hLit.z, 0.0, 1.3) * stTime.y;
  hF = fnReaction(hPos.xz, int(hHand.z + 0.5), seed, hT);
  hE = mix(e * 0.7, max(e, 0.8 * stFar2.w) + fnMove.z, hF);

  // Where the crowd's shader puts the holder inside their group.
  float side = sign(hYaw.z);
  vec2 row = side * vec2(cos(hYaw.x), -sin(hYaw.x));
  vec2 mid = hPos.xz - row * hGrp.x, toC = cameraPosition.xz - mid;
  float rel = (mod(atan(toC.x, toC.y) - hYaw.x + PI, 2.0 * PI) - PI) * -side;
  float face = hYaw.x - side * (stTurn.x + clamp((rel - stTurn.x) * stTurn.y, -stTurn.w, stTurn.w));
  float co = cos(face), si = sin(face);
  vec2 across = side * vec2(co, -si), toward = vec2(si, co);
  float seen = max(dot(row, across), 0.12), deep = dot(row, toward);
  float pitch = hGrp.w * hPos.w, room = hGrp.z * seen, whole = hYaw.w * hPos.w;
  float fit = clamp(2.0 * room / (whole + pitch), stFit.y, stFit.z);
  float shown = clamp(2.0 * room / fit - pitch * (1.0 - stFit.w), 0.0, whole), mine = hGrp.y * hPos.w;
  float lat = (min(mine, shown + pitch * 0.3) - shown * 0.5) * fit;
  vec2 at = mix(hPos.xz, mid + across * lat + toward * (clamp(lat / seen, -hGrp.z, hGrp.z) * deep * stTurn.z), stFit.x);

  vec2 a = position.xy; bool pole = position.z > 0.5;
  float ph = s * 50.0;
  vec3 p = vec3(0.0), n = vec3(0.0, 0.0, 1.0);
  float shade = 1.0;
  vec3 hand = hBody(hHand.xy, 0.1);
  float L = hKind.z * fnCloth.z, W = size, H = size * 0.64;
  float sw = sin(hT * (3.2 + 1.5 * s) + ph) * (0.06 + 0.3 * hF) * fnCloth.y + (s - 0.5) * 0.5;
  vec3 up = normalize(vec3(sin(sw), cos(sw), 0.12 * sin(hT * 2.3 + ph)));
  if (pole) p = hand + up * mix(-0.25, L, a.y) + vec3((a.x - 0.5) * 0.025, 0.0, 0.0);
  else {
    float dir = fract(s * 5.3) < 0.7 ? -side : side, ang = (fract(s * 7.31) - 0.5) * 1.1;
    vec3 ax = vec3(cos(ang) * dir, 0.0, sin(ang)), nz = vec3(-sin(ang) * dir, 0.0, cos(ang));
    float droop = mix(0.5, 0.12, hF) * (0.5 + 0.9 * fract(s * 3.1));
    float x = a.x, bend = x * x, lag = (1.0 - a.y) * x;
    float wv = x * 8.0 - hT * 7.0 + ph + a.y * 2.6, wv2 = x * 15.0 - hT * 10.0 + ph * 1.7 - a.y * 3.0;
    float amp = (0.16 + 0.12 * hF) * W * pow(max(x, 1e-4), 0.7) * fnCloth.y;
    // The cloth snakes along its length, the fly end twists and sags, and the lower corner lags behind the upper.
    float along = x * W * (1.0 - 0.45 * droop) * (1.0 - 0.15 * bend) - lag * 0.16 * W - 0.05 * W * (0.5 + 0.5 * sin(wv)) * x;
    float down = (1.0 - a.y) * H * (1.0 - 0.35 * droop * x - 0.12 * bend * (0.5 + 0.5 * sin(wv + 1.0))) + droop * (0.35 * x + 0.65 * bend) * W + 0.1 * W * sin(wv * 0.8) * x;
    float twist = (a.y - 0.5) * H * bend * (fract(s * 9.1) - 0.5) * 1.6;
    p = hand + up * (L - down) + ax * along + nz * (sin(wv) * amp + sin(wv2) * amp * 0.35 + twist);
    n = normalize(nz - ax * cos(wv) * 1.1 * sqrt(x) + vec3(0.0, 0.3 + 0.3 * sin(wv2), 0.0));
    shade = mix(0.72, 1.08, a.y);
  }
  float far = smoothstep(stFar.z, stFar.z * 3.0, length(cameraPosition - hPos.xyz));
  float key = clamp(dot(n, normalize(vec3(stKey.x * side, stKey.yz))) * 0.7 + 0.35, 0.0, 1.0);
  float lit = mix(1.0, stFar2.x, far) * (stKey.w * 0.9 + stLook.y * key * 0.95) * hLit.x * stLook.x * fnCloth.x * shade;
  hA = vec4(a, pole ? 1.0 : 0.0, hHand.w);
  hB = vec4(lit, hLit.y, hF, s);
  hW = vec2(hT * 7.0, far);
  hN = vec3(n.x * co + n.z * si, n.y, -n.x * si + n.z * co);
  gP = vec3(at.x, hPos.y, at.y) + vec3(p.x * co + p.z * si, p.y, -p.x * si + p.z * co);
  // The same squeeze along the view ray as the holder's body.
  vec3 ray = gP - cameraPosition; float dist = length(ray);
  float d0 = length(vec3(at.x, hPos.y + 0.7, at.y) - cameraPosition);
  gP = cameraPosition + ray * ((d0 + (dist - d0) * 0.5) / dist);
}
`;

const HFRAG = HV + TONE_GLSL + /* glsl */ `
uniform vec4 stGrade; uniform vec3 stTint; uniform vec4 stFar; uniform vec4 stFar2;
${table('hC0', (t) => dye(t.a, 0.85))}
${table('hC1', (t) => dye(t.b, 0.75))}
float hBand(float d, float w, float f) { return 1.0 - smoothstep(w - f, w + f, abs(d)); }
float hHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float hNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hHash(i), hHash(i + vec2(1, 0)), f.x), mix(hHash(i + vec2(0, 1)), hHash(i + vec2(1, 1)), f.x), f.y); }
// Invented club designs, each with a small emblem.
float hDesign(int d, vec2 f, float w) {
  vec2 g = (f - 0.5) * vec2(1.56, 1.0);
  float ring = hBand(length(g - vec2(-0.3, 0.12)) - 0.15, 0.045, w);
  if (d == 0) return max(max(hBand(f.x - 0.55 - abs(f.y - 0.5) * 0.55, 0.08, w), hBand(f.x - 0.75 - abs(f.y - 0.5) * 0.55, 0.035, w)), ring);
  if (d == 1) return max(smoothstep(0.66 - w, 0.66 + w, f.x * 0.8 + f.y * 0.45) * (1.0 - hBand(f.x * 0.8 + f.y * 0.45 - 0.78, 0.03, w)), 1.0 - smoothstep(0.13 - w, 0.13 + w, length(g - vec2(-0.35, -0.15))));
  if (d == 2) return max(hBand(g.x * 0.55 + g.y, 0.12, w), hBand(abs(g.x * 0.55 + g.y) - 0.22, 0.035, w));
  if (d == 3) return max(max(1.0 - smoothstep(0.18 - w, 0.18 + w, f.x), hBand(f.y - 0.32, 0.06, w)), hBand(length(g - vec2(0.15, 0.15)) - 0.14, 0.04, w));
  if (d == 4) return hBand(abs(g.x) * 0.8 + abs(g.y) - 0.3, 0.08, w);
  return max(hBand(fract(f.x * 2.5 + 0.1) - 0.5, 0.2, min(w * 2.5, 0.3)), 1.0 - smoothstep(0.15 - w, 0.15 + w, f.y));
}
`;

const HMAIN = /* glsl */ `
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(hN);
vec2 hf = hA.xy; bool hPole = hA.z > 0.5; int hd = int(hA.w + 0.5), hdz = hd & 7, htm = hd >> 3;
float w = clamp(fwidth(hf.x) * 1.3, 0.015, 0.2);
vec3 c;
if (hPole) c = vec3(0.12);
else if (hdz == 6) {
  vec2 q = hf * vec2(6.0, 4.0);
  c = vec3(mix(mix(0.04, 0.4, mod(floor(q.x) + floor(q.y), 2.0)), 0.22, smoothstep(0.04, 0.12, w)));
} else c = mix(hC0(htm), hC1(htm), hDesign(hdz, hf, w) * 0.9);
if (!hPole) {
  // Folds running through the cloth, and the uneven fade of printed fabric.
  float ph = hB.w * 50.0, wv = hf.x * 8.0 - hW.x + ph + hf.y * 2.6, wv2 = hf.x * 15.0 - hW.x * 1.43 + ph * 1.7 - hf.y * 3.0;
  float crease = hNoise(hf * vec2(7.0, 3.0) + ph + vec2(-hW.x * 0.4, 0.0));
  float fine = sin(hf.x * 21.0 + hf.y * 6.0 + ph + crease * 5.0);
  float folds = (cos(wv) * 0.42 + cos(wv2) * 0.16) * (0.35 + 0.65 * hf.x) + fine * 0.14;
  c *= max(0.35, 1.0 + folds * (1.0 - 0.6 * smoothstep(0.05, 0.15, w))) * (0.8 + 0.35 * crease);
  c *= 0.85 + 0.15 * smoothstep(0.0, 0.12, min(hf.x, 1.0 - hf.x) + 0.05);
}
float y = dot(c, PS_W);
c = max(mix(vec3(y), c, stGrade.x * 0.9 * mix(1.0, stFar2.y, hW.y)), 0.0);
c *= hB.x * stTint * vec3(1.0 + 0.08 * hB.y, 1.0 + 0.02 * hB.y, 1.0 - 0.14 * hB.y);
c = 0.1 * pow(max(c, vec3(1e-5)) / 0.1, vec3(stGrade.y + stFar.y * hW.y));
float top = max(c.r, max(c.g, c.b)), over = max(top - stGrade.z, 0.0);
c *= (min(top, stGrade.z) + over / (1.0 + over * 3.0)) / max(top, 1e-5);
vec3 e = psUntone(c) * psToneD.y;
reflectedLight.indirectDiffuse = e * 0.35; reflectedLight.directDiffuse = e * 0.65;
#include <aomap_fragment>`;

export function clothMaterial(U: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  m.name = 'standrig-cloth';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  extendMaterial(m, {
    id: 'characters-standrig-cloth', order: 50, uniforms: U,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', HVERT);
      v = inject(v, 'beginnormal_vertex', 'hPose(); objectNormal = hN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = gP;');
      const f = inject(sh.fragmentShader, 'common', HFRAG);
      sh.fragmentShader = '#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n#define SR_NO_OUTPUT\n#define SR_NO_SURFACE\n#define SR_NO_SHADE_FILL\n#define SRD_OFF\n' +
        f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => HMAIN);
    },
  });
  return m;
}

/** A grid of cloth and a strip for the pole. */
export function clothGeometry(nx: number, ny: number) {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(i / nx, j / ny, 0);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const o = pos.length / 3; pos.push(0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  return { pos, idx };
}
