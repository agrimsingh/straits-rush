// Surfaces and night light of the rebuilt Bayfront frontage, link bridge and plant house. Runs inside the
// podium shader. Night colours are display-referred, on the same scale as the street-level lighting around them.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { canvasTexture } from '../_kit/kit';
import { bayLit } from './baylook';
import { BOX_TOP, CAN_Y, isExpo, LEDGE0, LEDGE1, RALL, U0, UP } from './mbs-race-rebuild-plan';
import { LINK_A, LINK_B, LINK_Y, ORIGIN, PLANT_FRONT } from './podium-plan';

/** Pattern id of every rebuilt surface; lmU0.x picks the finish. */
export const RB_KIND = 40;
export const RB = { clad: 0, soffit: 1, pave: 2, trim: 3, canopy: 4, tiles: 5, louvre: 6, wall: 8, ceil: 9, floor: 10, obj: 11, lamp: 12, pane: 13, poster: 14, artUp: 15, artLow: 16, bridgeGlass: 17, bridge: 18, screen: 19, plant: 20, foot: 21 };
/** Interior wall finishes. */
export const WF = { photo: 0, stone: 1, slats: 2, shelves: 3, stack: 4, onyx: 5, deck: 6, bar: 7 };
/** Ceiling finishes. */
export const CF = { dots: 0, strips: 1, coffer: 2, deck: 3, spots: 4, cove: 5 };

const BASE = {
  gain: 1, amb: 0.12, wash: 1.05, spill: 1.0,
  room: 1.35, upper: 0.7, canopy: 0.85, uplight: 1.05,
  poster: 1.0, art: 1.0, bridge: 0.8, plant: 1.0,
  contrast: 1.35, knee: 0.9, warm: 0.68, photo: 0.9,
  bake: 0.12, sat: 0.9, tiles: 0.9, head: 1.0,
  sign: 1.0, soffit: 0.95, refl: 1.2, foot: 1.0,
  upon: 0.18, dim: 0.11, pins: 1.2, clad: 0.97,
};
const KEYS = Object.keys(BASE) as (keyof typeof BASE)[];
const L = BASE;
const u = Array.from({ length: KEYS.length / 4 }, (_, i) => new THREE.Vector4(L[KEYS[i * 4]], L[KEYS[i * 4 + 1]], L[KEYS[i * 4 + 2]], L[KEYS[i * 4 + 3]]));

const AW = 2048, AH = 2048;
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
export const rbUniforms = { uRb: { value: u }, uRbTex: { value: blank as THREE.Texture } };

async function load() {
  // The extension is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead('landmarks/marina-bay-sands/mbs-race-rebuild-front.webp');
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    const t = canvasTexture(img.width, img.height, (g) => g.drawImage(img, 0, 0));
    img.close();
    if (!t) return;
    t.name = 'mbs-race-rebuild'; t.anisotropy = 16;
    rbUniforms.uRbTex.value = t;
  } catch (e) { console.warn('marina-bay-sands: frontage atlas unavailable', e); }
}
moduleLoad(load());

/** Atlas rectangles in pixels from the top left: x, y, w, h. */
export type Rect = [number, number, number, number];
export const posterRect = (i: number): Rect => [(i % 6) * 340, 0, 340, 512];
export const graphicRect = (i: number): Rect => [((i % 6) % 4) * 512, 512 + Math.floor((i % 6) / 4) * 256, 512, 256];
export const bannerRect = (i: number): Rect => [1024 + (i % 4) * 256, 768, 170, 256];
export const signRect = (i: number): Rect => [((i % 16) % 4) * 512, 1024 + Math.floor((i % 16) / 4) * 64, 512, 64];

/** Per-vertex tag: bay (63 = none) and an auxiliary number. */
export const tag = (bay: number, aux = 0) => bay + 64 * aux;
/** Auxiliary number of an interior surface. */
export const roomAux = (plate: number, style: number, warm: number, seed: number) =>
  (plate & 15) + 16 * (style & 7) + 128 * Math.max(0, Math.min(7, Math.round(warm * 7))) + 1024 * (seed & 15);
/** Room-local coordinates with the room's size folded in. */
export const packU = (x: number, w: number) => x + 32 + 128 * Math.round(w * 2);
export const packV = (y: number, h: number) => y + 16 + 64 * Math.round(h * 4);

const f = (n: number) => n.toFixed(3);
const v4 = (c: readonly number[]) => `vec4(${c.map(f).join(', ')})`;
const arr = (name: string, xs: string[]) => `const vec4 ${name}[${xs.length}] = vec4[${xs.length}](${xs.join(', ')});`;
const MEANS = [0.198, 0.215, 0.136, 0.145, 0.18, 0.169, 0.193, 0.172, 0.174, 0.191, 0.188, 0.1];
const glazedUp = (up: number) => (up === UP.expo || up === UP.glass || up === UP.corner ? 1 : up === UP.bands || up === UP.course || up === UP.teal ? 0.5 : 0);
const LU = (() => { const x = LINK_B[0] - LINK_A[0], z = LINK_B[1] - LINK_A[1], l = Math.hypot(x, z); return [x / l, z / l]; })();

export const RB_PARS = /* glsl */`
uniform vec4 uRb[${u.length}];
uniform sampler2D uRbTex;
${KEYS.map((k, i) => `#define RB_${k.toUpperCase()} uRb[${i >> 2}].${'xyzw'[i & 3]}`).join('\n')}
vec3 rbC = vec3(0.0);
float rbK = 0.0;
bool rbDone = false;
${arr('rbA', RALL.map((q) => v4([q.o[0], q.o[1], q.u[0], q.u[1]])))}
${arr('rbB', RALL.map((q) => v4([q.x0, q.x1, q.gz, q.top])))}
${arr('rbD', RALL.map((q) => v4([q.up, q.low, q.lev, q.canopy ? 1 : 0])))}
${arr('rbE', RALL.map((q) => v4([q.p0, q.p1, q.t0, q.w])))}
${arr('rbF', RALL.map((q) => v4([q.ceil, q.warm, Math.min(q.ulev, 2) * glazedUp(q.up), (isExpo(q) ? 1 : 0) + q.r * 0.9])))}
const float rbMean[12] = float[12](${MEANS.map(f).join(', ')});
const vec4 RB_BR = ${v4([LINK_A[0], LINK_A[1], LU[0], LU[1]])};
const float RB_PLEN = ${f(PLANT_FRONT.len)};

float rbSq(float x) { return x * x; }
float rbCov(float x, float c, float h, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - c + h) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * h + min(fract(s), 2.0 * h);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rbBox(float x, float a, float b, float w) { w = max(w, 1e-4); return clamp((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w, 0.0, 1.0); }
float rbRect(vec2 p, vec2 a, vec2 b, float w) { return rbBox(p.x, a.x, b.x, w) * rbBox(p.y, a.y, b.y, w); }
vec3 rbN1(vec3 c) { return c / max(bayL(c), 1e-4); }
vec3 rbTemp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = vec3(0.96, 0.98, 1.0), b = vec3(1.0, 0.78, 0.54), c = vec3(1.0, 0.58, 0.28);
  return rbN1(t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0));
}
vec3 rbOut(vec3 c) { return bayCap(c * RB_GAIN, RB_KNEE, RB_KNEE * 1.7); }
vec3 rbDeep(vec3 c) { float l = max(bayL(c), 1e-4); return c * (pow(l / 0.5, RB_CONTRAST) * 0.5 / l); }
vec3 rbSat(vec3 c, float s) { return mix(vec3(bayL(c)), c, s); }
float rbScallop(float u, float pitch, float d, float reach) {
  d = max(d, 0.0);
  float q = (fract(u / pitch) - 0.5) * pitch;
  return exp(-rbSq(q / (0.25 + d * 0.45))) * exp(-d / reach);
}
float rbDots(vec2 p, vec2 pitch, float r, float w) {
  vec2 q = (fract(p / pitch) - 0.5) * pitch;
  float avg = min(1.0, 3.14 * r * r / (pitch.x * pitch.y));
  return mix(1.0 - smoothstep(r - w, r + w, length(q)), avg, smoothstep(0.1, 0.5, w / min(pitch.x, pitch.y)));
}
float rbPool(vec2 p, vec2 pitch, float k) { vec2 q = (fract(p / pitch) - 0.5) * pitch; return exp(-dot(q, q) / k); }
// Jointed panels. Returns the albedo multiplier; e = offset from the panel centre in metres.
float rbPanels(vec2 p, vec2 cs, vec2 w, float stagger, float vary, float seam, out vec2 e, out float r) {
  vec2 g = p / cs;
  g.x += stagger * mod(floor(g.y), 2.0);
  vec2 gw = w / cs;
  e = (fract(g) - 0.5) * cs;
  r = lmH(floor(g) + 7.0);
  float s = max(rbCov(g.x, 0.0, 0.025 / cs.x, gw.x), rbCov(g.y, 0.0, 0.035 / cs.y, gw.y));
  float res = 1.0 - smoothstep(0.2, 0.7, max(gw.x, gw.y));
  return (1.0 + (r - 0.5) * vary * res) * (1.0 - seam * s);
}
float rbOn() { return textureSize(uRbTex, 0).x > 1 ? 1.0 : 0.0; }
vec3 rbTex(vec4 rect, vec2 p, vec2 g) {
  vec2 full = vec2(${AW}.0, ${AH}.0), s = rect.zw / full, pad = 3.0 / rect.zw;
  g = clamp(g, vec2(0.0), vec2(0.1)) * s;
  p = clamp(p, pad, 1.0 - pad);
  return textureGrad(uRbTex, vec2(rect.x, full.y - rect.y - rect.w) / full + p * s, vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
// Interior plate at unit mean, pulled toward the lamp colour. Ids from 12 on read the shared night atlas.
vec3 rbPlate(float id, vec2 p, vec2 size, float w, vec3 lamp, float tint) {
  vec3 c;
  if (id > 11.5) {
    if (phOn() < 0.5) return lamp * 0.8;
    vec2 g = vec2(w) / size;
    c = phPlate(id - 12.0, p, vec2(g.x, 0.0), vec2(0.0, g.y)) / 0.27;
  } else {
    if (rbOn() < 0.5) return lamp * 0.8;
    c = rbTex(vec4(mod(id, 4.0) * 512.0, 1280.0 + floor(id / 4.0) * 256.0, 512.0, 256.0), p, vec2(w) / size) / rbMean[int(id)];
  }
  float l = max(bayL(c), 1e-3);
  return mix(min(c / l, vec3(3.0)), lamp, tint) * pow(l, 1.2);
}
// Maps the packed plate number to a plate.
float rbId(float id) {
  if (id < 11.5) return id == 5.0 ? 24.0 : id == 11.0 ? 17.0 : id == 4.0 ? 12.0 : id;
  return id < 12.5 ? 20.0 : id < 13.5 ? 19.0 : id < 14.5 ? 23.0 : 22.0;
}
vec4 rbRoom(vec2 o, vec3 d, vec3 size) {
  vec3 p = vec3(clamp(o, vec2(0.0), size.xy), 0.0);
  vec3 r = vec3(abs(d.x) < 1e-3 ? 1e-3 : d.x, abs(d.y) < 1e-3 ? 1e-3 : d.y, max(d.z, 0.08));
  vec3 t = (vec3(r.x > 0.0 ? size.x : 0.0, r.y > 0.0 ? size.y : 0.0, size.z) - p) / r;
  float tm = min(t.x, min(t.y, t.z));
  return vec4(p + r * tm, tm == t.z ? 0.0 : tm == t.y ? (r.y > 0.0 ? 1.0 : 2.0) : 3.0);
}
vec3 rbEase(vec3 d, float k) { float z = max(d.z, 0.15); return vec3(d.x / (1.0 + abs(d.x / z) * k), d.y / (1.0 + abs(d.y / z) * k * 0.6), max(d.z, 0.2)); }
vec3 rbGlass(vec3 D, vec3 N, vec2 cell) {
  float ndv = clamp(-dot(D, N), 0.0, 1.0);
  float F = 0.04 + 0.6 * pow(1.0 - ndv, 4.0);
  float r = lmH(floor(cell) + 3.3);
  vec3 R = reflect(D, N);
  float band = 0.5 + lmN(vec2(atan(R.z, R.x) * 6.0 + r, R.y * 5.0));
  return (vec3(0.012, 0.014, 0.02) + vec3(0.10, 0.10, 0.11) * F * band * (0.6 + 0.8 * r)) * RB_REFL;
}

// ---------- interiors ----------
// Neutral rooms take less of the amber in the plates.
float rbTint(vec3 lamp) { return mix(0.5, 0.8, smoothstep(0.6, 0.9, lamp.b / lamp.r)); }
vec3 rbStone(vec2 p, float H, float w, vec3 lamp) {
  vec2 e; float r;
  float t = rbPanels(p, vec2(1.5, 3.0), vec2(w), 0.0, 0.12, 0.5, e, r);
  float k = 0.22 + 0.3 * smoothstep(0.0, H, p.y) + 1.6 * rbScallop(p.x, 2.4, H - p.y, 3.0);
  return lamp * k * t * 0.85;
}
// A run of framed openings between washed piers, each showing a further room under a lit cove.
vec3 rbFramed(vec2 p, vec2 S, float w, float id, float seed, vec3 lamp) {
  float H = S.y;
  float n = max(1.0, floor(S.x / max(4.0, H * 1.15) + 0.5)), pw = S.x / n;
  float cell = floor(p.x / pw), x = p.x - cell * pw;
  float r = lmH(vec2(cell + seed * 5.0, id + 1.0));
  float pier = min(0.45, pw * 0.1), head = H - min(0.7, H * 0.14);
  vec2 o = vec2((x - pier) / (pw - 2.0 * pier), p.y / head);
  if (r > 0.5) o.x = 1.0 - o.x;
  float span = clamp((pw - 2.0 * pier) / (head * 1.8), 0.45, 0.9);
  float off = 0.05 + (0.9 - span) * fract(r * 7.0);
  vec3 ph = rbPlate(id, vec2(off + span * clamp(o.x, 0.0, 1.0), 0.1 + 0.78 * clamp(o.y, 0.0, 1.0)), vec2((pw - 2.0 * pier) / span, head / 0.78), w, lamp, rbTint(lamp));
  ph *= (0.75 + 0.5 * fract(r * 13.0)) * (0.8 + 0.35 * o.y);
  float inner = rbRect(vec2(x, p.y), vec2(pier, -1.0), vec2(pw - pier, head), w);
  float k = 0.3 + 0.9 * exp(-(H - p.y) / 2.2) + 0.25 * smoothstep(0.0, pier, min(x, pw - x));
  vec3 frame = lamp * k;
  vec3 c = mix(frame, ph, inner);
  // shadow under the head and a bright cove line
  c *= 1.0 - 0.45 * inner * exp(-max(head - p.y, 0.0) / 0.25);
  c += rbTemp(0.3) * 1.3 * rbBox(p.y, H - 0.22, H - 0.1, w);
  return c;
}
vec3 rbWall(int st, vec2 p, vec2 S, float w, float id, float seed, vec3 lamp) {
  float H = S.y, hy = clamp(p.y / H, 0.0, 1.0);
  vec3 c;
  if (st == 0) {
    c = mix(rbStone(p, H, w, lamp), rbFramed(p, S, w, id, seed, lamp), RB_PHOTO);
  } else if (st == 1) {
    c = rbStone(p, H, w, lamp);
  } else if (st == 2) {
    float slat = 1.0 - 0.45 * rbCov(p.x / 0.3, 0.0, 0.14, w / 0.3);
    float k = 0.18 + 0.25 * hy + 2.0 * rbScallop(p.x, 1.8, H - p.y, 2.6);
    c = rbN1(vec3(1.0, 0.7, 0.48)) * 0.8 * lamp * k * slat;
  } else if (st == 3) {
    // Lit shelving under a plain bulkhead.
    c = rbStone(p, H, w, lamp) * 0.9;
    vec2 cs = vec2(1.6, 0.5), g = p / cs, o = fract(g);
    float zone = rbBox(p.y, 0.4, min(3.2, H - 0.8), w) * rbCov(g.x, 0.5, 0.46, w / cs.x);
    float it = p.x / 0.32, ir = lmH(vec2(floor(it), floor(g.y) + seed));
    float obj = rbCov(it, 0.5, 0.22 + 0.2 * fract(ir * 7.0), w / 0.32) * step(o.y, 0.4 + 0.4 * fract(ir * 3.0)) * step(0.2, ir);
    vec3 goods = mix(vec3(0.12, 0.1, 0.09), mix(vec3(0.9, 0.55, 0.3), vec3(0.4, 0.55, 0.75), fract(ir * 11.0)), step(0.35, fract(ir * 5.0)));
    vec3 sh = mix(lamp * (0.8 + 0.8 * o.y), goods * lamp * 0.9, obj);
    sh = mix(sh, lamp * 0.8, smoothstep(0.08, 0.3, w));
    c = mix(c, sh, zone);
  } else if (st == 4) {
    // Storeys of galleries between pale columns.
    float rows = max(1.0, floor(H / 5.2 + 0.5)), sh = H / rows;
    float fl = floor(p.y / sh), y = p.y - fl * sh;
    float cols = max(1.0, floor(S.x / 7.0 + 0.5)), cw = S.x / cols;
    float ci = floor(p.x / cw), x = p.x - ci * cw;
    float r = lmH(vec2(ci + seed * 7.0, fl));
    float pid = fl < 0.5 ? (r < 0.6 ? id : 21.0) : (r < 0.4 ? 0.0 : r < 0.75 ? 24.0 : 18.0);
    vec2 q = vec2(x / cw, y / sh);
    if (r > 0.5) q.x = 1.0 - q.x;
    float storey = fl < 0.5 ? 1.25 : 0.5 + 0.6 * step(0.45, fract(r * 9.0));
    c = mix(lamp * (0.4 + 0.8 * q.y), rbPlate(pid, vec2(0.1 + 0.8 * q.x, 0.1 + 0.8 * q.y), vec2(cw, sh) / 0.8, w, lamp, rbTint(lamp)), 0.85) * (0.7 + 0.6 * r) * storey;
    float slab = rbBox(y, -1.0, 0.8, w) * step(0.5, fl);
    float rail = rbBox(y, 0.8, 1.9, w) * step(0.5, fl) * 0.25;
    c = mix(c * (1.0 - rail), lamp * (0.35 + 0.35 * y), slab);
    c += lamp * 1.2 * storey * rbBox(y, sh - 0.3, sh - 0.18, w);
    c = mix(c, lamp * 0.5, rbCov(p.x / cw, 0.0, 0.4 / cw, w / cw));
  } else if (st == 5) {
    vec2 e; float r;
    float t = rbPanels(p, vec2(1.2, 2.4), vec2(w), 0.0, 0.25, 0.6, e, r);
    float vein = 0.65 + 0.7 * lmN(p * vec2(1.4, 2.2) + r * 9.0);
    c = rbTemp(0.75) * 1.15 * vein * t;
  } else if (st == 6) {
    float k = 0.25 + 0.9 * rbScallop(p.x, 5.0, H - p.y, 2.0);
    c = lamp * k * (1.0 - 0.6 * rbCov(p.x / 8.0, 0.0, 0.05, w / 8.0));
  } else {
    // Back bar: bottles against a glowing panel.
    c = rbStone(p, H, w, lamp) * 0.5;
    float zone = rbBox(p.y, 1.1, 3.1, w) * rbCov(p.x / 3.0, 0.5, 0.45, w / 3.0);
    float row = p.y / 0.5, b = p.x / 0.14, br = lmH(vec2(floor(b), floor(row) + seed));
    float bottle = mix(rbCov(b, 0.5, 0.3, w / 0.14) * step(fract(row), 0.5 + 0.35 * br), 0.4, smoothstep(0.03, 0.12, w));
    c = mix(c, rbTemp(0.8) * (1.6 - 0.7 * fract(row)) * (1.0 - 0.6 * bottle), zone);
  }
  return c * (0.65 + 0.35 * smoothstep(0.0, 0.5, p.y));
}
vec3 rbCeil(int st, vec2 p, float w, vec3 lamp) {
  vec3 hot = rbTemp(0.2);
  if (st == 1) return lamp * (0.35 + 0.7 * rbCov(p.y / 2.0, 0.5, 0.16, 0.25)) + hot * rbCov(p.y / 2.0, 0.5, 0.05, w / 2.0) * 2.6;
  if (st == 2) {
    vec2 q = abs(fract(p / 3.6) - 0.5) * 3.6;
    float e = 1.8 - max(q.x, q.y);
    float k = e < 0.3 ? 0.28 : 0.5 + 1.4 * exp(-(e - 0.3) / 0.45);
    return lamp * mix(k, 0.75, smoothstep(0.3, 1.2, w)) + hot * rbDots(p, vec2(3.6), 0.2, w) * 2.5;
  }
  if (st == 3) {
    vec2 q = (fract(p / vec2(5.0, 3.0)) - 0.5) * vec2(5.0, 3.0);
    return lamp * (0.25 + 0.5 * exp(-dot(q, q) / 2.0)) + hot * rbRect(q, vec2(-0.9, -0.1), vec2(0.9, 0.1), w) * 2.5;
  }
  if (st == 4) return lamp * (0.3 + 0.6 * rbPool(p, vec2(1.8), 0.6)) + rbTemp(0.45) * rbDots(p, vec2(1.8), 0.14, w) * 3.5;
  if (st == 5) {
    // Long coffers between cross beams, washed from coves along the beams.
    float e = (0.5 - abs(fract(p.x / 4.5) - 0.5)) * 4.5;
    float k = mix(0.4 + 1.3 * exp(-max(e - 0.3, 0.0) / 0.7), 0.25, 1.0 - rbBox(e, 0.3, 9.0, w));
    return lamp * mix(k, 0.7, smoothstep(0.4, 1.2, w)) + hot * rbDots(p, vec2(4.5, 2.2), 0.16, w) * 3.0;
  }
  return lamp * (0.5 + 0.6 * rbPool(p, vec2(2.2), 0.8)) * (1.0 - 0.35 * rbCov(p.x / 4.4, 0.0, 0.012, w / 4.4)) + hot * rbDots(p, vec2(2.2), 0.15, w) * 3.0;
}
vec3 rbFloor(vec2 p, float ndv, float w, vec3 lamp) {
  vec2 e; float r;
  float F = 0.1 + 0.6 * pow(1.0 - clamp(ndv, 0.0, 1.0), 3.0);
  float t = rbPanels(p, vec2(1.2), vec2(w), 0.0, 0.12, 0.4, e, r);
  return lamp * (0.45 + 0.3 * rbPool(p, vec2(2.2), 1.5) + F * lmN(vec2(p.x * 1.2, p.y * 0.2)) * 1.3) * t;
}
// Whole room behind opaque glazing.
vec3 rbPane(int st, vec2 o, vec2 S, float D, vec3 d, float w, float id, float seed, vec3 lamp) {
  vec3 e = rbEase(d, 1.1);
  vec4 h = rbRoom(o, e, vec3(S, D));
  int cs = st == 6 ? 3 : st == 7 || st == 2 ? 4 : st == 4 || st == 5 ? 2 : (mod(seed, 3.0) < 0.5 ? 1 : mod(seed, 3.0) < 1.5 ? 5 : 2);
  vec3 c;
  if (h.w == 1.0) c = rbCeil(cs, h.xz, w * 1.5, lamp);
  else if (h.w == 2.0) c = rbFloor(h.xz, -d.y, w * 2.0, lamp);
  else if (h.w == 0.0) c = rbWall(st, h.xy, S, w, id, seed, lamp);
  else c = rbWall(st, h.zy, vec2(D, S.y), w, id, seed + 1.0, lamp) * 0.75;
  c *= mix(1.0, 0.85, h.z / D);
  // A nearer layer of columns and furniture gives the room depth.
  float zm = D * 0.4;
  if (h.z > zm && st != 6) {
    vec2 m = o + e.xy / max(e.z, 0.2) * zm;
    float pitch = 4.5, ci = floor(m.x / pitch + seed), cx = (fract(m.x / pitch + seed) - 0.5) * pitch;
    float r = lmH(vec2(ci, seed + 3.0));
    float colm = rbBox(cx, -0.3, 0.3, w) * step(0.55, r);
    c = mix(c, lamp * (0.4 + 0.5 * smoothstep(-0.3, 0.3, cx)), colm);
    float furn = rbBox(cx, -1.6, 1.2, w) * rbBox(m.y, -1.0, 0.8 + 0.5 * fract(r * 7.0), w) * step(r, 0.4);
    c = mix(c, lamp * 0.14, furn * 0.9);
    float pend = rbBox(cx, -0.2, 0.2, w) * rbBox(m.y, S.y * 0.55, S.y * 0.55 + 0.35, w) * step(0.4, r) * step(r, 0.55);
    c = mix(c, rbTemp(0.4) * 2.2, pend);
  }
  return c;
}

// Upper storeys after hours: dark rooms behind the glass with a scatter of small fittings left on,
// and now and then one room still in use.
vec3 rbUpper(vec2 o, vec2 S, float D, vec3 d, float w, float id, float seed, vec3 lamp, float share) {
  float n = max(1.0, floor(S.x / 7.0 + 0.5)), cw = S.x / n;
  float ci = clamp(floor(o.x / cw), 0.0, n - 1.0);
  float r = lmH(vec2(ci + seed * 3.7, S.y + 1.3)), r2 = fract(r * 17.0);
  float on = share > 5.0 ? step(ci, 0.1) : step(r, RB_UPON * share);
  vec2 q = vec2(o.x - ci * cw, o.y), C = vec2(cw, S.y);
  vec3 e = rbEase(d, 1.0);
  vec4 h = rbRoom(q, e, vec3(C, D));
  vec3 c;
  float pin = 0.0;
  if (h.w == 1.0) {
    vec2 pitch = vec2(2.4, 2.2), cell = floor(h.xz / pitch);
    float keep = step(0.55, lmH(cell + ci * 7.0 + seed));
    pin = rbDots(h.xz, pitch, 0.13, w * 1.5) * keep;
    c = on > 0.5 ? rbCeil(mod(ci + seed, 2.0) < 0.5 ? 5 : 0, h.xz, w * 1.5, lamp) : lamp * (0.5 + 0.8 * rbPool(h.xz, pitch, 0.5) * keep);
  } else if (h.w == 2.0) c = lamp * 0.5;
  else {
    vec2 s = h.w == 0.0 ? h.xy : h.zy, T = h.w == 0.0 ? C : vec2(D, S.y);
    if (on > 0.5) c = rbWall(0, s, T, w, id, seed + ci, lamp) * (h.w == 0.0 ? 1.0 : 0.75);
    else {
      // faint structure: columns, a far doorway and the glow of the few fittings
      float hy = clamp(s.y / T.y, 0.0, 1.0);
      float k = 0.4 + 0.9 * hy * hy + 0.6 * rbCov(s.x / 3.5, 0.0, 0.07, w / 3.5);
      k *= 0.6 + 0.4 * rbBox(s.y, 1.0, T.y + 1.0, w);
      vec3 ph = rbPlate(id, vec2(0.1 + 0.8 * clamp(s.x / T.x, 0.0, 1.0), 0.1 + 0.8 * hy), T / 0.8, w, lamp, 0.7);
      c = mix(lamp * k, ph * 1.2, 0.6);
      vec2 g = vec2(s.x / 1.8, (T.y - s.y) / 1.2);
      float pr = lmH(floor(g) + seed * 5.0 + ci);
      vec2 pq = (fract(g) - 0.5) * vec2(1.8, 1.2);
      pin = (1.0 - smoothstep(0.08, 0.14 + w, length(pq))) * step(0.8, pr) * step(g.y, 2.0) * min(1.0, 0.3 / max(w, 0.1));
      pin += 0.25 * rbRect(s, vec2(T.x * 0.6, 0.0), vec2(T.x * 0.6 + 1.1, 2.2), w) * step(0.6, r2) * step(h.w, 0.5);
    }
  }
  c *= mix(1.0, 0.8, h.z / D);
  vec3 lit = on > 0.5 ? rbDeep(c) * RB_UPPER * (0.7 + 0.6 * r2) : c * RB_DIM * (0.7 + 0.6 * r2) + rbTemp(0.25) * pin * 1.6 * RB_PINS;
  return lit * (0.4 + 0.6 * rbBox(q.x, 0.12, cw - 0.12, w));
}

// ---------- exterior light ----------
vec3 rbFix() { return rbTemp(RB_WARM * 0.7); }
vec3 rbAmb() { return rbN1(vec3(1.0, 0.92, 0.84)); }

// Irradiance on an exterior point of bay i. l = (along, out), n = normal in the bay frame.
vec3 rbLight(int i, vec2 l, float y, vec3 n, float w, float ao, float washK, bool lamps) {
  vec4 B = rbB[i], Q = rbD[i], R = rbE[i], G = rbF[i];
  int up = int(Q.x + 0.5), low = int(Q.y + 0.5);
  float fi = float(i), top = B.w, W = B.y - B.x, bw = R.w, along = R.z + l.x;
  bool expo = G.w >= 1.0, art = low == 5, portal = up == 6, box = up == 0;
  float rnd = fract(G.w);
  vec3 fix = rbFix(), lamp = rbTemp(G.y);
  float face = n.y > 0.5 ? 1.15 : n.y < -0.5 ? 0.5 : 0.55 + 0.65 * max(n.z, 0.0) + 0.2 * n.x;
  vec3 E = rbAmb() * RB_AMB * face * ao;
  vec3 spillC = art ? vec3(0.3, 0.42, 1.5) : lamp;
  float out_ = max(l.y - B.z, 0.0);
  float toward = n.y > 0.5 ? 0.9 : n.y < -0.5 ? 1.0 : 0.2 + 0.8 * max(abs(n.x), max(-n.z, 0.0));
  float gTop = G.x, glev = art ? 0.8 : Q.z * RB_ROOM;
  float sp = exp(-out_ / (portal || expo ? 5.0 : 3.5)) * toward * (1.0 - smoothstep(gTop - 0.3, gTop + 2.0, y)) * glev;
  E += spillC * 0.75 * sp * RB_SPILL;

  bool canopy = Q.w > 0.5, left = abs(l.x - R.x) < abs(l.x - R.y);
  float px = left ? l.x - R.x : l.x - R.y;
  bool pier = abs(px) < 0.85 && l.y > -1.7 && l.y < 0.6 && y < top + 0.2;
  float under = canopy ? (1.0 - smoothstep(-1.5, 1.0, l.y)) * RB_CANOPY : 0.0;
  if (canopy && y < ${f(CAN_Y + 0.35)}) {
    vec2 cp = vec2(l.x, l.y + 8.0), pitch = vec2(bw / 4.0, 3.0);
    float pool = rbPool(cp, pitch, 1.6);
    if (n.y < -0.5) E += fix * (0.1 + 0.4 * pool) * under;
    else if (n.y > 0.5) E += fix * (0.2 + 0.8 * pool) * under;
    else E += fix * (0.08 + 0.3 * exp(-max(${f(CAN_Y)} - y, 0.0) / 2.5)) * under * (0.5 + 0.7 * pool);
  }
  float h0 = expo ? ${f(LEDGE1)} : ${f(U0)};
  float vary = 0.7 + 0.6 * fract(rnd * 11.3);
  if (pier && !(box && y > ${f(LEDGE0 - 0.1)})) {
    float h = max(y - 0.9, 0.0), on = 0.6 + 0.7 * lmH(vec2(left ? fi : fi + 1.0, 8.0));
    if (n.z > 0.7) E += fix * RB_UPLIGHT * on * 1.6 * exp(-rbSq(px / (0.2 + h * 0.12))) * exp(-h / 7.0) * step(0.9, y);
    else {
      E += fix * 0.08 * RB_WASH;
      E += (art ? mix(fix, spillC, 0.5) : fix) * RB_UPLIGHT * 1.0 * on * exp(-rbSq((l.y + 0.55) / (0.28 + h * 0.13))) * exp(-h / 7.5) * step(0.9, y);
      if (canopy) E += fix * 0.35 * exp(-abs(y - ${f(CAN_Y)}) / 2.0) * RB_CANOPY;
    }
    E *= 1.0 - 0.35 * smoothstep(top - 4.0, top, y);
  } else if (box && y > ${f(LEDGE0 - 0.1)}) {
    // Tiled boxes: grazed from fittings along their foot and from the crown.
    float h = max(y - ${f(LEDGE1)}, 0.0);
    if (n.y < -0.5) {
      vec2 cp = vec2(l.x, l.y + 8.0), pitch = vec2(bw / 4.0, 4.0);
      E += fix * (0.2 + 1.0 * rbPool(cp, pitch, 2.5)) * RB_SOFFIT;
      if (lamps) E += rbTemp(0.2) * rbDots(cp, pitch, 0.18, w) * 6.0;
    } else {
      float u = abs(n.z) > 0.7 ? along : l.y;
      float k = 2.0 * rbScallop(u, 4.8, h, 5.0) + 0.15 * exp(-h / 5.0) + 0.4 * rbScallop(u + 2.4, 4.8, ${f(BOX_TOP)} - y, 2.5) + 0.03;
      E += fix * k * RB_WASH * RB_TILES * washK * (n.y > 0.5 ? 0.5 : 1.0);
    }
  } else if (y > ${f(CAN_Y + 0.3)} && y < top + 0.05) {
    float h = max(y - h0, 0.0);
    if (n.y > -0.5 && l.y < -1.6) {
      bool solid = G.z < 0.6;
      // Soft, broad washes rising from the canopy line, strongest beside the inner columns.
      float k = (solid ? 1.3 : 0.7) * rbScallop(l.x - B.x, W / 2.0, h, 5.0) + 0.5 * rbScallop(l.x - B.x, W / 2.0, top - y, 3.5) + (solid ? 0.22 : 0.1) * exp(-h / 6.0);
      if (expo && y < h0) k = 0.3;
      vec3 wc = up == 4 ? vec3(0.55, 0.62, 1.4) : fix;
      E += wc * k * vary * RB_WASH * washK * (n.y > 0.5 ? 0.5 : 1.0);
      E += lamp * G.z * (RB_UPPER * RB_UPON + RB_DIM) * 0.6 * exp(-out_ / 3.0) * toward;
    }
    if (n.y < -0.5) {
      if (y > top - 1.8) {
        vec2 cp = vec2(l.x, l.y + 8.0), pitch = vec2(bw * 0.5, 4.0);
        E += fix * (0.1 + 1.0 * rbPool(cp, pitch, 3.5) * vary) * RB_SOFFIT;
        if (lamps) E += rbTemp(0.2) * rbDots(cp, pitch, 0.22, w) * 6.0;
        if (portal) E += lamp * 0.5 * exp(-out_ / 5.0);
      } else if (expo) {
        vec2 cp = vec2(l.x, l.y + 8.0), pitch = vec2(bw / 4.0, 2.5);
        E += fix * (0.2 + 1.0 * rbPool(cp, pitch, 1.8)) * RB_SOFFIT;
        if (lamps) E += rbTemp(0.2) * rbDots(cp, pitch, 0.17, w) * 6.0;
      } else E += fix * 0.35;
    }
  } else if (y >= top) {
    E += fix * (n.y < -0.5 ? 0.3 : (0.08 + 0.4 * exp(-rbSq(px / 3.0)) * exp(-(y - top) / 2.0)) * RB_HEAD);
  }
  if (up == 10 && !pier && y < top) E += rbTemp(0.3) * 0.2;
  if (n.y > 0.5 && y < 1.0) E += fix * 0.12;
  return E;
}
float rbFacing(vec3 N) { return N.y > 0.5 ? 1.1 : N.y < -0.5 ? 0.55 : 0.7 + 0.35 * dot(N.xz, normalize(vec2(0.5, 0.85))); }
`;

/** Spliced into the podium shader's chain of pattern branches. */
export const RB_CODE = /* glsl */`
  } else if (kind == ${RB_KIND}) {
    int sub = int(lmU0.x + 0.5);
    vec3 P = vLmWorld - vec3(${ORIGIN.map(f).join(', ')});
    vec3 D = normalize(vLmWorld - cameraPosition), N = lmWorldN;
    float dist = distance(vLmWorld, cameraPosition);
    float w = max(min(length(dFdx(vLmWorld)), length(dFdy(vLmWorld))), 2e-3);
    float tg = floor(vLmInfo.z + 0.5);
    int bi = int(mod(tg, 64.0));
    float aux = floor(tg / 64.0);
    vec3 alb = vLmColor.rgb, grey = mix(vec3(bayL(alb)), alb, 0.55);
    vec3 c = vec3(0.0);
    int farKind = 1;
    float dayK = 0.0, insideK = 0.0;
    rbK = 1.0 - smoothstep(260.0, 420.0, dist);

    vec2 l = vec2(0.0); vec3 n = N, d = rv; vec3 nb = N;
    if (bi < ${RALL.length}) {
      vec4 A = rbA[bi]; vec2 nn = vec2(-A.w, A.z), q = P.xz - A.xy;
      l = vec2(dot(q, A.zw), dot(q, nn));
      n = vec3(dot(N.xz, A.zw), N.y, dot(N.xz, nn));
      d = vec3(dot(D.xz, A.zw), D.y, -dot(D.xz, nn));
      nb = vec3(nn.x, 0.0, nn.y);
    }
    float sky = mix(1.0, lmBakeSky, lmBakeOn);
    float ao = mix(mix(0.45, 1.0, smoothstep(0.1, 0.9, sky)), 1.0, 1.0 - lmBakeOn) * vLmColor.a;

    if (sub <= 6) {
      // Exterior finishes lit by the fittings of their bay.
      float along = bi < ${RALL.length} ? rbE[bi].z + l.x : uv.x;
      vec2 s = abs(n.y) > 0.5 ? vec2(along, l.y) : vec2(abs(n.z) > 0.7 ? along : l.y, P.y);
      float tex = 1.0;
      vec2 e; float r;
      float grain = 1.0;
      if (lmS0.x > 0.5) {
        LmScan sc = lmScanGrad(int(lmS0.x + 0.5) - 1, s * lmS0.y, vec2(w * lmS0.y, 0.0), vec2(0.0, w * lmS0.y), lmS0.z * 1.5, vec4(0.0));
        grain = clamp(sc.albedo, 0.7, 1.3);
      }
      float washK = lmU0.w;
      if (sub == 0) {
        if (t1.x > 0.01) {
          tex = rbPanels(s, t1.xy, vec2(w), lmU0.y, lmU1.x, lmU0.z, e, r);
          // Each panel catches the grazing light a little differently, with a lit lower lip.
          float res = 1.0 - smoothstep(0.15, 0.6, w);
          tex *= 1.0 + res * (0.10 * (-e.y / t1.y) + 0.06 * (fract(r * 7.0) - 0.5));
          rough += (r - 0.5) * 0.12;
          vec2 d2e = t1.xy * 0.5 - abs(e);
          float bev = (1.0 - smoothstep(0.0, 0.04, min(d2e.x, d2e.y))) * fine;
          bump = (d2e.x < d2e.y ? vec2(sign(e.x), 0.0) : vec2(0.0, sign(e.y))) * bev * 0.4;
        }
      } else if (sub == 1) {
        tex = rbPanels(s, vec2(3.0, 1.6), vec2(w), 0.0, 0.06, 0.35, e, r);
        farKind = 10;
      } else if (sub == 2) {
        tex = rbPanels(s, vec2(1.2, 0.6), vec2(w), 0.5, 0.16, 0.5, e, r);
        tex *= 1.0 - 0.35 * rbCov(l.x / 6.5, 0.0, 0.05, w / 6.5);
        rough += (r - 0.5) * 0.15;
        farKind = 15;
      } else if (sub == 5) {
        // Staggered tiles of the expo boxes with narrow recessed slots.
        vec2 cs = vec2(2.4, (21.1 - 11.0) / 8.0);
        vec2 ts = vec2(s.x, s.y - 11.0);
        if (lmU0.y > 0.5) {
          tex = rbPanels(ts, cs, vec2(w), 0.5, 0.3, 0.6, e, r) * (1.0 - 0.6 * rbBox(e.x, 0.8, 1.2, w));
          tex *= 0.8 + 0.4 * (0.5 - e.y / cs.y);
        } else {
          float fy = fract(ts.y / cs.y);
          tex = abs(n.y) > 0.5 ? (n.y < 0.0 ? 2.2 : 0.6) : abs(n.x) > 0.5 && abs(n.z) > 0.5 ? 1.0 : 0.7 + 0.6 * (1.0 - fy);
        }
      } else if (sub == 6) {
        float g = P.y / 0.3;
        tex = mix(0.55 + 0.7 * fract(g), 0.9, smoothstep(0.08, 0.3, w)) * (1.0 - 0.5 * rbCov(g, 0.0, 0.1, w / 0.3));
      }
      tex *= (0.94 + 0.12 * lmN(s * 0.5)) * (1.0 - 0.12 * smoothstep(0.55, 0.95, lmN(vec2(s.x * 2.5, s.y * 0.2))) * lmVert * lmU1.y);
      col *= tex;
      if (sub == 4) {
        // Glazed canopy seen from afar: a dark grid of panes between pale ribs.
        float bw = bi < ${RALL.length} ? rbE[bi].w : 13.0;
        vec4 Q = rbD[min(bi, ${RALL.length - 1})], G = rbF[min(bi, ${RALL.length - 1})];
        vec3 sp = int(Q.y + 0.5) == 5 ? vec3(0.4, 0.5, 1.4) : rbTemp(G.y);
        vec2 pitch = vec2(bw / 8.0, 1.2), cp = vec2(l.x, l.y + 8.0);
        float rib = max(rbCov(cp.x / pitch.x, 0.0, 0.08 / pitch.x, w / pitch.x), rbCov(cp.y / pitch.y, 0.0, 0.06 / pitch.y, w / pitch.y));
        float o = max(l.y + 8.0, 0.0);
        vec3 pane = sp * 0.1 * exp(-o / 2.5) + rbFix() * 0.05;
        c = rbOut(mix(pane, rbFix() * 0.28, rib) * RB_CANOPY);
        col = mix(vec3(0.2), vec3(0.6), rib);
        rough = mix(0.3, 0.5, rib); metal = 0.1;
        farKind = 10;
      } else {
        vec3 E = bi < ${RALL.length} ? rbLight(bi, l, P.y, n, w, ao, washK, sub == 1) : rbAmb() * RB_AMB * rbFacing(N) + rbFix() * 0.3;
        E += rbFix() * lmU1.z;
        E += lmBakeLight * RB_BAKE * lmBakeOn;
        E *= mix(1.0, ao, 0.5);
        float met = t0.y;
        c = grey * tex * grain * E * 1.7 * RB_CLAD * gain * (1.0 - 0.4 * met);
        if (met > 0.3) c += vec3(0.02, 0.02, 0.022) + rbFix() * 0.08 * grey * (0.5 + 0.5 * n.y + 0.5 * n.z);
        c = rbOut(c);
      }
      emit = bayScene(c);
    } else if (sub <= 13) {
      farKind = 16;
      float id = rbId(mod(aux, 16.0)); int st = int(mod(floor(aux / 16.0), 8.0));
      float warm = mod(floor(aux / 128.0), 8.0) / 7.0, seed = floor(aux / 1024.0);
      vec3 lamp = rbTemp(warm);
      vec2 cell = floor(uv / vec2(128.0, 64.0));
      vec2 S = vec2(cell.x * 0.5, cell.y * 0.25), p = uv - cell * vec2(128.0, 64.0) - vec2(32.0, 16.0);
      float lev = gain * RB_ROOM;
      float trans = bi < ${RALL.length} ? 1.0 - 0.25 * pow(1.0 - clamp(d.z, 0.0, 1.0), 4.0) : 0.95;
      vec3 refl = rbGlass(D, nb, vec2(l.x / 2.4, P.y / 1.4));
      if (sub == 12) {
        c = rbOut(rbN1(max(t3.rgb, vec3(1e-3))) * gain);
        col = vec3(0.5); dayK = lmU0.z; insideK = 1.0; farKind = 17;
      } else {
        if (sub == 8) {
          c = rbWall(st, p, S, w, id, seed, lamp);
          c *= 0.6 + 0.4 * smoothstep(0.0, 1.5, min(p.x, S.x - p.x));
        } else if (sub == 9) c = rbCeil(st, p, w, lamp);
        else if (sub == 10) c = rbFloor(p, -D.y, w, lamp) * (0.6 + 0.4 * smoothstep(0.0, 1.2, min(min(p.x, S.x - p.x), S.y - p.y))) * alb * 2.0;
        else if (sub == 11) {
          float k = 0.45 + 0.6 * max(n.y, 0.0) + 0.3 * n.z - 0.25 * n.x - 0.2 * max(-n.y, 0.0);
          c = alb * lamp * k * (0.75 + 0.5 * rbPool(vec2(l.x, l.y), vec2(2.4), 2.5)) * 1.4 * vLmColor.a;
        } else if (lmU0.y < 0.5) {
          c = rbPane(st, p, S, lmU0.z, d, w, id, seed, lamp);
        }
        if (lmU0.y > 0.5) c = rbOut(rbUpper(p, S, lmU0.z, d, w, id, seed, lamp, gain) * t2.rgb) * trans;
        else c = rbOut(rbDeep(c) * lev * t2.rgb) * trans;
        if (sub == 13) {
          float mun = 0.0;
          if (lmU0.w > 0.0) mun = rbCov(p.x / lmU0.w, 0.0, 0.05 / lmU0.w, w / lmU0.w);
          if (lmU1.x > 0.0) mun = max(mun, rbCov(p.y / lmU1.x, 0.0, 0.06 / lmU1.x, w / lmU1.x));
          if (lmU0.y > 0.5) {
            // Each pane of dark glazing mirrors the street a little differently.
            vec2 pg = floor(p / vec2(2.4, 1.6));
            refl = (refl + vec3(0.012, 0.015, 0.02) * RB_REFL * (0.5 + lmN(vec2(p.x * 0.3 + float(bi), p.y * 0.8)))) * t2.rgb * (0.7 + 0.6 * lmH(pg + seed));
          }
          c = (c + refl * 0.7 * lmU1.y) * (1.0 - 0.85 * mun) + vec3(0.03) * mun;
          glassK = 1.0 - mun;
          col = mix(vec3(0.25), col, glassK);
          rough = mix(0.5, 0.1, glassK);
          vec2 pg = floor(p / vec2(2.0, 1.5));
          bump = (vec2(lmH(pg), lmH(pg + 4.0)) - 0.5) * 0.01 * mid;
          inside = lmU0.y > 0.5 ? vec3(0.2) : c * 0.6; dayK = lmU1.z; insideK = 2.0;
        } else {
          c += refl * 0.4 * lmU1.y;
          dayK = lmU1.z; insideK = 1.0;
        }
      }
    } else if (sub == 14) {
      // Backlit poster or sign. uv in atlas pixels, v up from the bottom.
      vec2 full = vec2(${AW}.0, ${AH}.0);
      vec3 t = rbOn() > 0.5 ? textureGrad(uRbTex, uv / full, clamp(lmDu1, -24.0, 24.0) / full, clamp(lmDu2, -24.0, 24.0) / full).rgb : vec3(0.3);
      bool sign_ = lmU0.y > 0.5;
      c = rbSat(t, sign_ ? 1.0 : RB_SAT) * gain * (sign_ ? 2.2 * RB_SIGN : 1.25 * RB_POSTER);
      c = bayCap(c * RB_GAIN, 1.1, 1.8);
      col = t * 0.7; rough = 0.35; metal = 0.0;
      dayK = 0.12; insideK = 3.0; farKind = 13;
    } else if (sub == 15) {
      // Upper Artwall: staggered glass and steel fins washed from the foot. uv = (across 0..1 + 2 * seed, metres up).
      float sd = floor(uv.x / 2.0 + 0.001), a = clamp(uv.x - sd * 2.0, 0.0, 1.0);
      float r = lmH(vec2(sd, 3.0)), r2 = lmH(vec2(sd, 9.0));
      float hy = clamp(uv.y / 10.8, 0.0, 1.0);
      vec3 blue = vec3(0.12, 0.22, 1.0), white = vec3(0.8, 0.86, 1.0);
      float drift = lmN(vec2(sd / 14.0, 2.0));
      float tier = fract(uv.y / 3.6);
      float wash = (0.2 + 1.5 * exp(-hy * 2.6)) * (0.65 + 0.7 * drift);
      float k = wash * (0.35 + 1.2 * r * r + 0.2) * (0.65 + 0.7 * exp(-tier * 2.2));
      vec3 tint = mix(blue * 1.6, white, clamp(0.12 + 0.3 * r2 + 0.25 * hy, 0.0, 1.0));
      if (lmU0.y < 0.5) {
        // panel face: a bright line rising from its fitting, darker toward the far edge
        float s = r2 > 0.5 ? a : 1.0 - a;
        float edge = 0.35 + 1.1 * exp(-s * 3.0);
        c = tint * k * edge * 0.75;
        c += white * 1.8 * exp(-uv.y / 0.6) * exp(-rbSq((a - 0.5) * 3.0));
        c *= 0.2 + 0.8 * rbBox(a, 0.05, 0.95, 0.03);
      } else if (lmU0.y < 1.5) {
        // fin flank, brightest at its outer edge
        c = mix(tint, white, 0.12) * k * (0.2 + 0.7 * a + 1.1 * smoothstep(0.7, 1.0, a)) * 0.8;
      } else c = tint * wash * 0.18;
      c = rbOut(c * RB_ART * gain);
      dayK = 0.0; insideK = 3.0; farKind = 14;
    } else if (sub == 16) {
      // Lower Artwall: tall light boxes. uv = (metres along, metres up).
      float g = uv.x / 0.9, fx = fract(g), gw = w / 0.9;
      float r = lmH(vec2(floor(g), 4.0)), drift = lmN(vec2(uv.x / 9.0, 1.0));
      float hy = clamp(uv.y / 5.0, 0.0, 1.0);
      vec3 blue = vec3(0.12, 0.22, 1.0), white = vec3(0.75, 0.82, 1.0);
      float edge = 1.0 - smoothstep(0.0, 0.35 + 0.3 * drift, fx);
      c = mix(blue * (1.1 - 0.6 * fx) * (0.7 + 0.5 * r) * 1.5, white * 1.15, edge * 0.8) * (0.8 + 0.3 * (1.0 - hy));
      c *= 1.0 - 0.85 * rbCov(g, 0.0, 0.05, gw);
      c = mix(c, mix(blue * 1.2, white, 0.25) * 0.9, smoothstep(0.4, 1.0, gw)) * RB_ART;
      col = mix(vec3(0.03, 0.05, 0.4), c * 0.5, 0.5);
      dayK = 0.08; insideK = 3.0; farKind = 14;
    } else if (sub == 17 || sub == 18) {
      vec2 bq = P.xz - RB_BR.xy, b = vec2(dot(bq, RB_BR.zw), dot(bq, vec2(-RB_BR.w, RB_BR.z)));
      vec3 lamp = rbTemp(RB_WARM * 0.55);
      if (sub == 17) {
        // Long walkway: bright floor, pale columns, planters and the far glazing.
        vec3 e = rbEase(rv, 0.8);
        float y = clamp(uv.y / 3.4, 0.0, 1.0), sl = e.x / e.z;
        float far = uv.x + sl * 6.0, mid = uv.x + sl * 3.0;
        float seg = lmH(vec2(floor(far / 4.0), 3.0));
        float k = 0.15 + 0.3 * seg + 0.9 * exp(-y * 4.0) + 0.4 * rbScallop(far, 4.0, (1.0 - y) * 3.4, 1.6);
        k *= 1.0 - 0.6 * rbCov(far / 2.0, 0.0, 0.04, 0.03);
        k += 1.6 * rbBox(y, 0.84, 0.92, 0.03) * rbCov(far / 4.0, 0.5, 0.3, 0.03);
        k = mix(k, 1.2, rbBox(y, -1.0, 0.12, 0.04));
        k = mix(k, 0.6 + 0.4 * (1.0 - y), rbCov(mid / 6.0, 0.5, 0.045, 0.015));
        float pl = lmH(vec2(floor(mid / 6.0), 9.0));
        k = mix(k, 0.08, rbCov(mid / 6.0, 0.15, 0.035, 0.01) * rbBox(y, -1.0, 0.25 + 0.2 * pl, 0.03) * step(0.4, pl));
        k *= 0.85 + 0.3 * lmN(vec2(uv.x / 14.0, 2.0));
        float fr = rbCov(uv.x / 2.0, 0.0, 0.03, w / 2.0);
        c = rbOut(lamp * k * 1.05 * RB_BRIDGE) * (1.0 - 0.8 * fr) + vec3(0.02) * fr + rbGlass(D, N, uv / 2.0);
        glassK = 1.0 - fr; rough = 0.1; inside = c * 0.6; dayK = 0.12; insideK = 2.0; farKind = 8;
      } else {
        vec3 E = rbAmb() * RB_AMB * 1.2 * rbFacing(N);
        float y0 = ${f(LINK_Y)};
        vec2 e; float r;
        float tex = 1.0;
        if (P.y < y0 - 2.4) {
          float rnd = 0.35 + 0.9 * clamp(0.5 + 0.6 * dot(N.xz, normalize(vec2(-0.4, 0.9))), 0.0, 1.0);
          E = (rbAmb() * RB_AMB + lamp * (0.3 + 0.6 * exp(-max(P.y, 0.0) / 6.0) + 0.4 * exp(-max(y0 - 2.0 - P.y, 0.0) / 2.5))) * rnd;
          tex = 1.0 - 0.4 * rbCov(P.y / 3.0, 0.0, 0.01, w / 3.0);
        } else if (P.y < y0 - 1.2 && abs(b.y) < 3.5) {
          // Coffered soffit with a fitting in each bay.
          vec2 cp = vec2(b.x, b.y + 3.6), pitch = vec2(3.0, 3.6);
          float pool = rbPool(cp, pitch, 0.9);
          E += lamp * (N.y < -0.5 ? (lmU0.y > 0.5 ? 0.08 + 0.75 * pool : 0.12) : 0.1 + 0.4 * pool);
          if (N.y < -0.5 && lmU0.y > 0.5) {
            vec2 q = (fract(cp / pitch) - 0.5) * pitch;
            E += rbTemp(0.2) * rbRect(q, vec2(-0.5, -0.1), vec2(0.5, 0.1), w) * 4.0;
          }
          farKind = 10;
        } else {
          E += lamp * (P.y > y0 + 3.9 ? 0.25 * exp(-max(P.y - y0 - 4.0, 0.0) / 1.2) + 0.08 : 0.3 * exp(-max(y0 + 0.75 - P.y, 0.0) / 1.0) + 0.1);
          if (N.y < -0.5) E += lamp * 0.35;
          tex = rbPanels(vec2(b.x, P.y), vec2(3.0, 1.1), vec2(w), 0.0, 0.08, 0.5, e, r);
        }
        col *= tex;
        c = rbOut(grey * tex * E * 1.7 * gain * (1.0 - 0.4 * t0.y));
        emit = bayScene(c);
      }
    } else if (sub == 19 || sub == 20) {
      vec3 fix = rbFix();
      float h = max(P.y, 0.0);
      // The raking band climbs toward the south end.
      float band = 3.0 + 11.0 * clamp(uv.x / RB_PLEN, 0.0, 1.0);
      if (sub == 19) {
        // Perforated mesh panels in a pale frame, with cross bracing showing faintly through.
        vec2 cs = vec2(2.25, 2.25), g = vec2(uv.x, h) / cs;
        float r = lmH(floor(g) + 3.0);
        vec2 o = fract(g);
        float rail = max(rbCov(g.y, 0.0, 0.03, w / cs.y), rbCov(g.x, 0.0, 0.03, w / cs.x));
        float fine2 = 1.0 - 0.25 * rbCov(uv.x / 0.25, 0.0, 0.2, w / 0.25);
        vec3 e = rbEase(rv, 0.8);
        vec2 m = vec2(uv.x, h) + e.xy / max(e.z, 0.2) * 1.5;
        vec2 q = fract(m / 4.5);
        float brace = max(1.0 - smoothstep(0.02, 0.06 + w / 4.5, abs(q.x - q.y)), 1.0 - smoothstep(0.02, 0.06 + w / 4.5, abs(q.x + q.y - 1.0)));
        brace *= step(0.5, lmH(floor(m / 4.5) + 1.0));
        // Broad, soft light from the street lamps, a little stronger low down.
        float street = 0.65 + 0.7 * lmN(vec2(uv.x / 18.0, 1.0));
        float k = (0.17 + 0.3 * exp(-h / 7.0) + 0.95 * rbScallop(uv.x, 9.0, h - 0.8, 7.5) * RB_WASH) * street;
        if (lmU0.y > 0.5) k *= 1.0 - 0.35 * exp(-max(band - h, 0.0) / 1.2) * step(h, band);
        vec3 tone = rbTemp(0.4);
        vec3 mesh = tone * k * (0.75 + 0.5 * r) * (0.8 + 0.4 * (1.0 - o.y)) * fine2 * (1.0 + 0.6 * brace);
        c = mix(mesh, tone * k * 1.5, rail);
        if (lmU0.y > 1.5) {
          // Dark open gallery under the roof.
          float gk = 0.07 + 0.05 * lmH(vec2(floor(uv.x / 4.5), 1.0));
          c = rbTemp(0.3) * gk * (1.0 - 0.4 * rbCov(h / 0.4, 0.0, 0.15, w / 0.4)) * (1.0 + 0.8 * rbCov(uv.x / 4.5, 0.0, 0.05, w / 4.5));
        }
        c = rbOut(c * RB_PLANT * gain);
        col *= mix(0.75 + 0.25 * fine2 + 0.15 * brace, 1.1, rail);
        farKind = 9;
        emit = bayScene(c);
      } else {
        vec2 e; float r;
        float face = rbFacing(N);
        vec3 E = rbAmb() * RB_AMB * face;
        float tex = t1.x > 0.01 ? rbPanels(uv, t1.xy, vec2(w), 0.0, 0.12, 0.55, e, r) : 1.0;
        float street = 0.75 + 0.5 * lmN(vec2(uv.x / 18.0, 1.0));
        if (N.y < -0.5) E += fix * 0.2;
        else if (N.y < 0.5) {
          E += fix * (0.8 * rbScallop(uv.x, 9.0, h, 7.0) * RB_WASH + 0.2 * street + 0.2 * exp(-h / 8.0)) * face;
          if (lmU0.z > 0.5) E += fix * 0.2;
          if (h > 18.0) E *= 0.6;
        } else E += fix * 0.12;
        E += fix * lmU0.y;
        col *= tex;
        c = rbOut(max(grey, vec3(0.08)) * tex * E * 1.7 * gain * RB_PLANT * (1.0 - 0.3 * t0.y));
        emit = bayScene(c);
      }
    } else {
      // Walkway canopy along the tower feet. uv in metres; lmU0.y picks soffit or fascia.
      vec3 gold = rbN1(vec3(1.0, 0.62, 0.14));
      vec3 E;
      if (lmU0.y < 0.5) {
        // Soffit washed gold around each fitting.
        float fx = (fract(uv.x / 4.0) - 0.5) * 4.0;
        E = gold * (0.3 + 0.9 * exp(-rbSq(fx / 1.2)) * exp(-rbSq((uv.y - 0.9) / 1.1)));
        farKind = 10;
      } else E = rbAmb() * RB_AMB * 1.2 + gold * (N.y > 0.5 ? 0.08 : 0.3 * exp(-max(uv.y, 0.0) / 0.25) + 0.08);
      c = rbOut(grey * E * 1.7 * gain * RB_FOOT);
      emit = bayScene(c);
    }

    rbC = c;
    if (insideK == 1.0) {
      totalEmissiveRadiance = mix(c * dayK, bayScene(c) * uLmGlow, uLmNight);
      col *= mix(0.35, 0.2, uLmNight);
      #ifdef SR_LIT
      srWetMask = 0.0; srSkyVis *= 0.5;
      #endif
    } else if (insideK == 2.0) {
      float refl = clamp(t2.w + 0.45 * fres, 0.0, 1.0);
      metal = mix(0.25, refl, glassK);
      totalEmissiveRadiance = mix(inside * glassK * dayK * (1.0 - 0.55 * fres), bayScene(c) * uLmGlow, uLmNight);
    } else if (insideK == 3.0) {
      totalEmissiveRadiance = mix(c * dayK, bayScene(c) * uLmGlow, uLmNight);
    } else totalEmissiveRadiance = emit * night;
    glassK = 0.0;
    // Beyond the street the shared night look takes over under the nearest of its own kinds.
    kind = farKind;
    rbDone = true;
`;

export const RB_OUT = /* glsl */`
  if (rbDone) {
  } else`;

const bodyOf = (old: string) => {
  const k = 'vec3 c = bayShow(src);';
  return old.slice(old.indexOf(k) + k.length, old.indexOf('totalEmissiveRadiance = mix(src'));
};
/** Rebuilt surfaces keep their own light near the camera and hand back to the shared look with distance. */
export const rbLit = (old: string) => /* glsl */`
if (rbDone) {${bayLit(/* glsl */`
    if (rbK < 1.0) { ${bodyOf(old)} }
    c = mix(c, rbC, rbK);
`)} } else`;
