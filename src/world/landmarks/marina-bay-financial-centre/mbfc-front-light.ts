// Daylight on the street frontage: lobbies and their glass, canopies and forecourt pieces.
// One generated atlas holds the street the glass mirrors and the halls behind it. Runs inside the landmark's
// existing shaders and leaves the night look alone.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import type { Vec2 } from '../_kit/kit';
import { F1, F2, F3, ORIGIN, T1, T2, T3, type TowerFrame } from './layout';
import { along, sides, slice, type Side } from './shape';
import { exposed, roomDepth } from './site';

const blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
export const FL_UNIFORMS = { uFlTex: { value: blank as THREE.Texture } };

/** Without the atlas the earlier frontage stays. */
async function loadFront() {
  // The material lives on the main thread and keeps its own texture, also when a worker builds the towers.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead('landmarks/marina-bay-financial-centre/mbfc-front-light.webp');
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    // A canvas lets the kit block-compress the atlas.
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    img.close();
    const t = new THREE.CanvasTexture(c);
    t.name = 'mbfc-front-light';
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8; t.needsUpdate = true;
    FL_UNIFORMS.uFlTex.value = t;
  } catch (e) { console.warn('mbfc frontage atlas unavailable', e); }
}
moduleLoad(loadFront());

/** Tags for exterior finishes, carried in lmU1.x: soffit, fascia, posts, sign fins, totems, steel, stone. */
const TAGS: Record<number, number> = {
  0xa4a29c: 1, 0x8e9192: 2, 0x9c9e9e: 3, 0xa8a8a4: 4, 0xc8702a: 5, 0xd09a3a: 6, 0x8a8e92: 7,
  0x7a766f: 8, 0x8c877e: 8, 0x77767a: 8, 0x626160: 8,
};
export const flTag = (color: number | undefined, p: number[] = []) => {
  const t = color === undefined ? 0 : TAGS[color] ?? 0;
  return t ? [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 0, t] : p;
};
export const flThin = (color: number | undefined) => { const p = flTag(color); return p.length ? { params: p } : {}; };

const f = (v: number) => v.toFixed(3);

// ---- The modelled lobby runs, found the same way towers.ts lays them out ----
interface Run { a: [number, number]; dir: [number, number]; len: number }
function runs(): Run[] {
  const out: Run[] = [];
  const add = (F: TowerFrame, bot: readonly Vec2[], top: readonly Vec2[], y1: number | ((s: number, t: number) => number), keep: (d: Side) => boolean = () => true) => {
    for (const d of sides(bot, top, -3, y1)) {
      if (!keep(d) || d.len < 4) continue;
      const lob = slice(d, -3, 9), v: Side = { ...lob, a1: lob.a, b1: lob.b }, A = along(v);
      for (const [a, c] of exposed(F, v, 3, 4)) {
        const space = roomDepth(F, v, a, c, 17) - 0.5;
        if (space < 5) continue;
        const W = (u: number): [number, number] => { const w = A.at(u, 0, -0.5), l = F.at(w[0], w[2]); return [l[0] + ORIGIN[0], l[1] + ORIGIN[2]]; };
        const s = W(a), e = W(c), len = c - a;
        out.push({ a: s, dir: [(e[0] - s[0]) / len, (e[1] - s[1]) / len], len });
      }
    }
  };
  add(F1, T1.core, T1.core, T1.deck);
  add(F1, T1.annex(0), T1.annex(1), T1.annexRoof, (d) => !((Math.abs(d.a[0] - 42.3) < 0.01 && Math.abs(d.b[0] - 42.3) < 0.01) || (Math.abs(d.a[1] - 4.7) < 0.01 && Math.abs(d.b[1] - 4.7) < 0.01)));
  add(F2, T2.core, T2.core, T2.roof);
  const inside = (p: Vec2) => p[0] > 0.1 && p[1] > 0.1;
  add(F2, T2.upper(0), T2.upper(1), T2.upperRoof, (d) => !(inside(d.a) && inside(d.b)));
  add(F2, T2.lower(0), T2.lower(1), T2.lowerRoof, (d) => d.n[0] < -0.7 || d.n[1] > 0.7 || d.n[0] > 0.7 || (d.n[1] < -0.7 && d.b[0] < -5));
  const outer = (d: Side) => d.n[1] < -0.7 || d.n[0] < -0.7 || d.n[0] > 0.7 || d.n[1] > 0.9;
  add(F3, T3.wingA(0), T3.wingA(1), T3.roofA, outer); add(F3, T3.wingB(0), T3.wingB(1), T3.roofB, outer);
  add(F3, T3.infillNE, T3.infillNE, T3.launchY); add(F3, T3.infillSW, T3.infillSW, T3.infillSWRoof);
  return out;
}
const RUNS = runs();
const arr = (name: string, v: string[]) => `const vec4 ${name}[${v.length}] = vec4[${v.length}](${v.join(', ')});`;

// Atlas rows, top to bottom, each padded by 8 texels: street, two halls, office floor.
const row = (y: number, h: number) => `vec2(${((y + 8) / 2048).toFixed(6)}, ${((h - 16) / 2048).toFixed(6)})`;
const Y0 = f(ORIGIN[1]);

/** Shared by the opaque and glass materials. */
const FL_COMMON = /* glsl */`
uniform highp sampler2D uFlTex;
float flL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 flSat(vec3 c, float k) { return max(mix(vec3(flL(c)), c, k), 0.0); }
float flEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.8;
#else
  return 0.8;
#endif
}
// Display-linear colour to scene radiance and back, fitted to the daylight tone curve.
vec3 flScene(vec3 c) {
  vec3 y = max(c - 0.004, 0.0) / 0.996;
  y = mix(y, 0.72 + 0.2 * (1.0 - exp(-(y - 0.72) / 0.2)), step(0.72, y));
  return pow(y / (1.0 - y), vec3(0.641)) / 3.0 * flEx();
}
vec3 flShow(vec3 s) {
  vec3 x = pow(max(s, 0.0) / flEx() * 3.0, vec3(1.56));
  return x / (1.0 + x) * 0.996 + 0.004;
}
// Toward sunrise and sunset the authored light dims and follows the live sky.
vec3 flHour() {
#ifdef SR_LIT
  if (srBound) {
    vec3 r = (srSkyColor + srHorizonColor) * srExposure / vec3(0.778, 0.925, 1.228);
    vec3 h = mix(vec3(1.0), clamp(pow(max(r, vec3(0.01)), vec3(0.8)), 0.3, 1.0), 1.0 - smoothstep(0.25, 0.4, srSunDir.y));
    return h * mix(0.6, 1.0, smoothstep(0.2, 0.5, srSunDir.y));
  }
#endif
  return vec3(1.0);
}
float flOn() { return textureSize(uFlTex, 0).x > 1 ? (1.0 - smoothstep(0.1, 0.5, uLmNight)) : 0.0; }
`;

export const FL_PARS = FL_COMMON + /* glsl */`
const vec2 FL_ST = ${row(0, 576)}, FL_HA = ${row(576, 512)}, FL_HB = ${row(1088, 512)}, FL_OF = ${row(1600, 448)};
// v runs up the strip. gx, gy: change of (u, v) per pixel.
vec3 flTex(vec2 r, vec2 q, vec2 gx, vec2 gy) {
  float m = min(0.02, 0.004 + 0.5 * (abs(gx.y) + abs(gy.y)));
  vec2 s = vec2(1.0, -r.y);
  return textureGrad(uFlTex, vec2(q.x, r.x + (1.0 - clamp(q.y, m, 1.0 - m)) * r.y), gx * s, gy * s).rgb;
}
vec3 flLod(vec2 r, vec2 q, float lod) {
  lod = clamp(lod, 0.0, 6.0);
  float m = min(0.25, exp2(lod) / 2048.0 / r.y);
  return textureLod(uFlTex, vec2(q.x, r.x + (1.0 - clamp(q.y, m, 1.0 - m)) * r.y), lod).rgb;
}
vec3 flRoll(vec3 c, float k) { float l = max(flL(c), 1e-4); return l < k ? c : c * ((k + (l - k) / (1.0 + (l - k) * 3.0)) / l); }
// The street seen along ray r from p, standing 'dist' metres off a wall whose outward normal is n.
vec3 flStreet(vec3 p, vec3 r, vec2 n, float dist) {
  float hl = max(length(r.xz), 1e-3);
  vec2 h = r.xz / hl, t = vec2(-n.y, n.x);
  float c = max(dot(h, n), 0.0);
  // A backdrop that bends round, so grazing views do not smear it.
  float s = dist / (0.7 + 0.3 * c);
  const float W = 110.0, H = 29.7;
  float y = p.y - ${Y0} + r.y / hl * s;
  float x = dot(p.xz, t) + dot(h, t) * s;
  float lod = log2(max(0.0016 * (s + length(p - cameraPosition)) * 2048.0 / W, 1.0)) + 0.3;
  float v = 0.12 + y / H;
  vec3 e = flLod(FL_ST, vec2(x / W, v), lod);
  return flRoll(flSat(e * pow(max(flL(e), 1e-3) / 0.2, 0.1), 0.8), 0.5);
}
float flFres(float ndv) { return min((0.12 + 0.78 * pow(1.0 - ndv, 3.0)) * 0.9, 0.75); }
// Hall seen through a point x, y (0..1 up) of its glazing. par: sideways and upward run per metre of depth.
vec3 flHall(float x, float y, vec2 par, float seed, vec2 gx, vec2 gy, float H) {
  vec2 pp = vec2(par.x / (1.0 + abs(par.x) * 0.35), clamp(par.y, -1.5, 1.5));
  vec2 sc = vec2(1.0 / 44.0, 1.0);
  vec2 q = vec2(x + pp.x * 3.5 + seed * 13.7, y + pp.y * 3.5 * 0.25 / H) * sc;
  float which = mod(floor(seed * 0.37 + 0.5), 2.0);
  vec3 c = flTex(which < 0.5 ? FL_HA : FL_HB, q, gx * sc, gy * sc);
  c = flRoll(c * pow(max(flL(c), 1e-3) / 0.07, 0.05) * 0.8, 0.22) + vec3(0.0054, 0.006, 0.0066);
  return c * vec3(1.02, 0.998, 0.975);
}
${arr('FLR', RUNS.map((r) => `vec4(${f(r.a[0])}, ${f(r.a[1])}, ${r.dir[0].toFixed(5)}, ${r.dir[1].toFixed(5)})`))}
${arr('FLS', RUNS.map((r, i) => `vec4(${f(r.len)}, 0.0, ${f(i + 1)}, 0.0)`))}
float flBounce = 1.0;
vec3 flDx = vec3(0.0), flDy = vec3(0.0);
// The hall and the reflection of its glass along the view ray to vLmWorld, or -1 off the modelled runs.
vec3 flLobby() {
  vec3 ro = cameraPosition, rd = vLmWorld - ro;
  float dist = length(rd); rd /= dist;
  vec3 res = vec3(-1.0);
  int best = -1; float bt = -1.0;
  for (int i = 0; i < ${RUNS.length}; i++) {
    vec4 R = FLR[i];
    vec2 inw = vec2(R.w, -R.z);
    float zo = dot(ro.xz - R.xy, inw), zf = dot(vLmWorld.xz - R.xy, inw);
    if (zo < -0.2 && zf > -0.3) {
      float k = zo / (zo - zf);
      float x = dot(ro.xz + (vLmWorld.xz - ro.xz) * k - R.xy, R.zw);
      float xf = dot(vLmWorld.xz - R.xy, R.zw), L = FLS[i].x;
      // The surface must lie inside this run's own room.
      if (x > -0.6 && x < L + 0.6 && xf > -0.3 && xf < L + 0.3 && zf < 16.0 && k > bt) { bt = k; best = i; }
    }
  }
  if (best >= 0) {
    vec4 R = FLR[best], S = FLS[best];
    vec2 inw = vec2(R.w, -R.z);
    vec3 e = ro + rd * dist * bt;
    float x = dot(e.xz - R.xy, R.zw), y = e.y - ${Y0};
    float dz = max(dot(rd.xz, inw), 0.03);
    vec2 par = vec2(dot(rd.xz, R.zw), rd.y) / dz;
    const float H = 8.8;
    // Footprint on the glass, from the view rays so that edges inside the room leave no seams.
    vec3 r1x = rd + flDx, r1y = rd + flDy;
    float z0 = dot(rd.xz, inw);
    vec3 ex = r1x * (dist * bt * z0 / max(dot(r1x.xz, inw), 0.01)) - rd * dist * bt, ey = r1y * (dist * bt * z0 / max(dot(r1y.xz, inw), 0.01)) - rd * dist * bt;
    vec2 gx = vec2(dot(ex.xz, R.zw), ex.y / H), gy = vec2(dot(ey.xz, R.zw), ey.y / H);
    vec3 c = flHall(x, y / H, par, S.z, gx, gy, H);
    c *= 1.0 - 0.4 * smoothstep(7.6, 8.8, y);
    vec3 n = vec3(-inw.x, 0.0, -inw.y), tg = vec3(R.z, 0.0, R.w);
    vec2 pid = vec2(floor(x / 1.5), floor(y / 5.4)) + S.z * 7.0;
    float r1 = lmH(pid), r2 = lmH(pid + 11.0);
    vec2 pf = fract(vec2(x / 1.5, y / 5.4)) - 0.5;
    vec3 nn = normalize(n + (tg * ((r1 - 0.5) * 0.012 + pf.x * 0.006) + vec3(0.0, (r2 - 0.5) * 0.012, 0.0)) * 0.5);
    vec3 env = flStreet(e, reflect(rd, nn), n.xz, 60.0) * vec3(0.782, 0.867, 0.884);
    float F = clamp(flFres(dz) * (0.9 + 0.2 * r1), 0.0, 0.93);
    res = c * 0.9 * (1.0 - F) + env * F;
  }
  return res;
}
// The renderer's daylight bounce lifts and warms low walls afterwards; take part of that back out.
vec3 flPre() {
  float k = 0.0;
#ifdef SR_LIT
  if (srBound) k = flBounce * smoothstep(0.1, 0.3, srSunDir.y) * (1.0 - smoothstep(0.15, 0.7, srOvercast));
#endif
  return mix(vec3(1.0), vec3(0.958, 1.0, 1.066) * 0.55, k);
}
vec3 flC = vec3(0.0);
// x blend, y mode: 0 replace, 1 retone
vec2 flK = vec2(0.0);
// retone: rgb hue, w target level
vec4 flX = vec4(0.0);
vec2 flY = vec2(1.0);
`;

export const FL_PRE = /* glsl */`
{ vec3 d = normalize(vLmWorld - cameraPosition); flDx = dFdx(d); flDy = dFdy(d); }
`;

/** Modelled lobby interiors, redrawn from where the view crosses the glass. */
export const FL_INSIDE = /* glsl */`
float flOnI = flOn();
if (flOnI > 0.0) {
  vec3 c = flLobby();
  if (c.x < 0.0) c = fin == 5 ? vec3(0.05) : vec3(flL(vLmColor.rgb) * 0.2);
  flC = c; flK = vec2(flOnI, 0.0);
}
`;

/** Painted halls: distant lobbies and podium shopfronts. */
export const FL_HALL = /* glsl */`
float flOnH = flOn();
if (flOnH > 0.0 && P2.x <= 12.0) {
  vec3 toEye = cameraPosition - vLmWorld; float dist = length(toEye); vec3 V = toEye / dist;
  vec3 n = normalize(vec3(lmWorldN.x, 0.0, lmWorldN.z) + 1e-5);
  vec3 tg = vec3(n.z, 0.0, -n.x);
  float cr = lmH(vec2(id.x, floor(y / 3.0)) + seed);
  vec3 R = reflect(-V, normalize(n + tg * (cr - 0.5) * 0.006));
  vec3 env = flStreet(vLmWorld, R, n.xz, 45.0) * vec3(0.782, 0.867, 0.884);
  vec2 gx = vec2(fw.x, 0.0), gy = vec2(0.0, fw.y / H);
  vec3 ins = H < 6.0 ? flTex(FL_OF, vec2(uv.x / 24.0 + par.x * 0.08, y / H), gx / 24.0, gy) * 0.4 : flHall(uv.x, y / H, par, seed, gx, gy, H);
  float F = flFres(facing);
  vec3 c = ins * 0.9 * (1.0 - F) + env * F;
  flC = mix(c, vec3(0.05, 0.055, 0.06), frameK); flK = vec2(flOnH, 0.0);
}
`;

/** Exterior finishes around the entrances. */
export const FL_OUT = /* glsl */`
float flOnO = flOn();
int flT = int(lmU1.x + 0.5);
if (flOnO > 0.0 && flT > 0 && mbOn < 0.5 && vLmWorld.y < ${f(ORIGIN[1] + 40)}) {
  float hgt = vLmWorld.y - ${Y0};
  float turn = 0.8 + 0.3 * dot(lmWorldN, normalize(vec3(-0.6, 0.5, -0.6)));
  const vec3 cool = vec3(0.9, 1.01, 1.14);
  // flX: hue and target level; flY: reference level and how much of the scene's shading stays.
  flK = vec2(flOnO, 1.0);
  // Slim pieces take no bounce.
  if (flT > 1 && flT < 8) flBounce = 0.0;
  if (flT == 1) { flX = vec4(cool, 0.16 * (0.85 + 0.3 * lmN(vLmWorld.xz * 0.15))); flY = vec2(0.3, 0.6); }
  else if (flT == 2) { flX = vec4(cool, 0.2 * turn); flY = vec2(0.2, 0.6); }
  else if (flT == 3) { flX = vec4(cool, 0.2 * turn * (0.7 + 0.3 * smoothstep(0.0, 4.0, hgt))); flY = vec2(0.2, 0.6); }
  else if (flT == 4) { flX = vec4(1.0, 1.0, 1.02, 0.4 * turn * (0.8 + 0.25 * smoothstep(0.0, 5.0, hgt))); flY = vec2(0.25, 0.5); }
  else if (flT == 5) { flX = vec4(3.2, 0.45, 0.0, 0.13 * turn); flY = vec2(0.28, 0.4); }
  else if (flT == 6) { flX = vec4(2.4, 0.68, 0.0, 0.208 * turn); flY = vec2(0.3, 0.4); }
  else if (flT == 7) { flX = vec4(cool, 0.18 * turn); flY = vec2(0.15, 0.6); }
  else { flX = vec4(mix(vec3(1.0), cool, 0.6), 0.0); flY = vec2(1.0); flK.x *= 0.8; }
}
`;

/** Closes the lit pass. */
export const FL_LIT = /* glsl */`
if (flK.x > 0.0) {
  vec3 was = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
  vec3 sc;
  if (flK.y > 0.5) {
    vec3 c = flShow(was);
    float l = max(flL(c), 1e-3);
    sc = flX.w > 0.0 ? flScene(flX.rgb * flX.w * pow(clamp(l / flY.x, 0.1, 4.0), flY.y) * flHour()) * flPre() : flScene(mix(c, flX.rgb * l, 0.7));
  } else sc = flScene(flC * flHour()) * flPre();
  reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  totalEmissiveRadiance = mix(was, sc, flK.x);
}
`;

/** Clear lobby glass, whose reflection the hall behind it carries, and glass canopies. */
export const FL_GLASS = FL_COMMON + /* glsl */`
vec3 flG = vec3(0.0);
float flGK = 0.0;
`;
export const FL_GLASS_CODE = /* glsl */`
float flOnG = flOn();
if (flOnG > 0.0 && lmU0.x > 0.5 && vLmWorld.y < ${f(ORIGIN[1] + 20)}) {
  if (lmU0.y > 0.5) {
    if (gl_FrontFacing) {
      float dts = clamp((0.02 - abs(vLmUv.y - 1.1)) / max(fwidth(vLmUv.y), 1e-3) + 0.5, 0.0, 1.0) * min(1.0, 0.04 / max(fwidth(vLmUv.y), 1e-3));
      flG = flScene(vec3(0.35)); flGK = flOnG;
      diffuseColor.a = mix(diffuseColor.a, dts * 0.3, flOnG);
    }
  } else {
    vec2 q = vLmWorld.xz;
    float nse = lmN(q * 0.35) * 0.6 + lmN(q * 1.7) * 0.4;
    float a = clamp(0.55 + 0.35 * fres, 0.0, 0.92);
    vec3 c = vec3(0.11, 0.16, 0.17) * (0.8 + 0.4 * nse) * (0.8 + 0.6 * fres);
    flG = flScene(c * flHour()); flGK = flOnG;
    diffuseColor.a = mix(diffuseColor.a, a, flGK);
  }
}
`;
export const FL_GLASS_LIT = /* glsl */`
if (flGK > 0.0) {
  float k = 1.0 - flGK;
  reflectedLight.indirectSpecular *= k; reflectedLight.indirectDiffuse *= k;
  reflectedLight.directDiffuse *= k; reflectedLight.directSpecular *= k;
  totalEmissiveRadiance = totalEmissiveRadiance * k + flG * flGK;
}
`;
