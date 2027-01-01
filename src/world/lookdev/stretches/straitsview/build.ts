// Straits View on skyline-glide: rows of trees and hedges, and a resurfaced three-lane street.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { bindSharedUniforms, env, extendMaterial, fogGlsl, sharedSlotData, slotIndex, type RenderSystem } from '../../../../render/lighting/shared';
import { rampHeight, type Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import type { Roads } from '../../../roads/sim/api';
import { citySite } from '../../../trackside/host';
import { hostWall } from '../../../trackside/it/boulevard-wall/host';
import { carried as modules, rideHandover, stock as moduleStock } from '../../../trackside/it/stunts2/flag';
import type { Trackside, TracksideCut } from '../../../trackside/types';
import { prepareBaked } from '../../../roads/iterate/central-bake/build';
import { handover } from '../../../roads/iterate/central-fit/plan';
import { addClearance } from '../../../vegetation/core/api';
import type { Stretch } from '../../stretch/build';
import { G, mergeBufs, type Rect, type V } from '../../stretch/dress/geo';
import { dressMaterial, grainTexture, type Kit } from '../../stretch/dress/material';
import { LightField as DressField, Route, Site } from '../../stretch/dress/site';
import { placeSpectators } from '../../stretch/realism';
import type { SunSystem } from '../../../../render/lighting/sun';
import { sunPosition } from '../../../../render/sky/astro';
import { pbrGlsl, pbrUniforms } from '../../../../render/materials/pbr';
import { FIELD_ADOPT } from '../../../../render/lighting/step/night-field/api';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import { beamGain } from '../../stretch/light';
import { LightField, buildFoliage } from './foliage';
import { ARROWS, ASSETS, AT, CENTRAL, FADE, LANES, MARGIN, OWN0, OWN1, R0, R1, SYSTEM, buildStreet, underRoad } from './street';

const W = 1024, H = 1280;

/** Event boards and banners. All names are invented. */
function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {};
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (t: string, x: number, y: number, px: number, col: string, max: number, style = 'italic 800') => {
    c.fillStyle = col; c.font = `${style} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y, max);
  };
  const cell = (name: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };
  const boards: [string, string, string][] = [['KESTRIL', '#b8322a', '#f2f0ea'], ['ORVANE', '#1f3f78', '#f2f0ea'], ['HALCYRA', '#e6e4de', '#1c2a3a'], ['MERIDEX', '#1e5a48', '#f2f0ea'], ['STRAITS CUP', '#23262b', '#e8b030']];
  boards.forEach(([t, bg, fg], i) => cell('board', (i % 2) * 512, Math.floor(i / 2) * 112, 512, 112, (w, h) => {
    fill(bg, 0, 0, w, h); fill(fg, 0, h - 14, w, 5); text(t, w / 2, h / 2 - 4, 62, fg, w - 90);
  }));
  cell('chev', 512, 224, 512, 112, (w, h) => {
    fill('#d9a514', 0, 0, w, h); c.fillStyle = '#161616';
    for (let i = 0; i < 4; i++) { const x = 40 + i * 120; c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 40, 14); c.lineTo(x + 80, h / 2); c.lineTo(x + 40, h - 14); c.lineTo(x, h - 14); c.lineTo(x + 40, h / 2); c.fill(); }
  });
  ['150', '100', '50'].forEach((t, i) => cell('dist', i * 160, 336, 160, 120, (w, h) => { fill('#e8e8e4', 0, 0, w, h); text(t, w / 2, h / 2 + 2, 78, '#151515', w - 24, '800'); }));
  [['#a82c26', 'STRAITS CUP'], ['#1f3f78', 'SKYLINE LEAP']].forEach(([bg, t], i) => cell('flag', 768 + i * 128, 336, 128, 384, (w, h) => {
    fill(bg!, 0, 0, w, h); fill('#e8e4da', 0, h - 50, w, 10);
    c.save(); c.translate(w / 2, h / 2 - 20); c.rotate(-Math.PI / 2); text(t!, 0, 0, 50, '#f2f0ea', h - 110); c.restore();
  }));
  // Larger boards for the riding wall.
  ([['KESTRIL', 'RACING TYRES', '#a8322a', '#f0ece4'], ['ORVANE', 'MARINE POWER', '#e2dfd6', '#1f3a6c'], ['STRAITS CUP', 'ROUND 7', '#262a30', '#e2ac30']] as const).forEach(([t, sub, bg, fg], i) => cell('hoard', (i % 2) * 512, 768 + Math.floor(i / 2) * 224, 512, 224, (w, h) => {
    fill(bg, 0, 0, w, h);
    c.fillStyle = fg; c.globalAlpha = 0.9;
    for (let k = 0; k < 3; k++) { const x = w - 70 + k * 26 - (i === 1 ? 470 : 0); c.beginPath(); c.moveTo(x + 40, 0); c.lineTo(x + 54, 0); c.lineTo(x + 14, h); c.lineTo(x, h); c.fill(); }
    c.globalAlpha = 1;
    const cx = i === 1 ? w / 2 + 30 : w / 2 - 30;
    text(t, cx, h * 0.42, 84, fg, w - 150); text(sub, cx, h * 0.72, 30, fg, w - 180, '700');
    fill(fg, 0, h - 16, w, 6);
  }));
  // Chevrons point along the ride, which runs right to left across this face.
  cell('guide', 512, 992, 512, 224, (w, h) => {
    fill('#3a4558', 0, 0, w, h); fill('#d8d2e8', 0, 10, w, 6); fill('#d8d2e8', 0, h - 16, w, 6);
    for (let i = 0; i < 3; i++) { const x = 200 + i * 130; c.beginPath(); c.moveTo(x, 40); c.lineTo(x - 50, 40); c.lineTo(x - 120, h / 2); c.lineTo(x - 50, h - 40); c.lineTo(x, h - 40); c.lineTo(x - 70, h / 2); c.fill(); }
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { t, rects };
}

export async function loadStreetKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture(64);
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(0, 0.5, 0, 0.05) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: W * H * 5.33 + 400000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}

// Weathering on the riding wall, whose faces carry a negative parameter holding the ledge above them.
const WEATHER = /* glsl */ `
if (par < -0.5) {
  float wy = vDW.y - wFloor, below = max(-par - 1.0 - wy, 0.0);
  vec2 wd = normalize(vec2(N.z, -N.x) + 1e-5), wm = vec2(dot(vDW.xz, wd), wy), wx = vec2(dot(px.xz, wd), px.y), wq2 = vec2(dot(py.xz, wd), py.y);
  vec4 broad = textureGrad(dNoise, wm / 9.0, wx / 9.0, wq2 / 9.0);
  vec2 rs = vec2(1.0 / 7.0, 1.0 / 14.0);
  float run = textureGrad(dNoise, wm * rs, wx * rs, wq2 * rs).g, run2 = textureGrad(dNoise, wm * rs * 2.3 + 0.4, wx * rs * 2.3, wq2 * rs * 2.3).g;
  float fine = textureGrad(dNoise, wm / 1.7, wx / 1.7, wq2 / 1.7).a;
  float k = id == 43 ? 0.45 : 1.0;
  // Rain runs down from each ledge; road dirt splashes up from the foot.
  float drip = smoothstep(0.52, 0.78, run * 0.6 + run2 * 0.4) * (1.0 - smoothstep(0.1, 0.8 + 3.0 * broad.b, below + (fine - 0.5) * 0.8));
  float foot = 1.0 - smoothstep(0.1, 0.9 + 1.3 * broad.r, wy + (fine - 0.5) * 0.5);
  float blot = smoothstep(0.55, 0.8, broad.b * 0.75 + fine * 0.25);
  // Rubber scuffs where karts ride.
  vec2 ss2 = vec2(1.0 / 7.0, 1.0 / 3.0);
  float scuff = smoothstep(0.66, 0.85, textureGrad(dNoise, (wm * ss2).yx, (wx * ss2).yx, (wq2 * ss2).yx).g) * smoothstep(0.3, 1.0, wy) * (1.0 - smoothstep(2.5, 4.5, wy)) * smoothstep(0.35, 0.6, broad.r);
  float g = clamp(drip * 0.5 + foot * 0.6 + blot * 0.35, 0.0, 0.8) * k;
  alb *= 1.0 + ((broad.r - 0.5) * 0.4 + (fine - 0.5) * 0.16) * k;
  alb = mix(alb, alb * vec3(0.5, 0.46, 0.4), g);
  alb = mix(alb, vec3(0.035), scuff * 0.4 * k);
  rough = clamp(rough + g * 0.3 - scuff * 0.2, 0.1, 1.0);
  dAO *= mix(0.55, 1.0, smoothstep(0.0, 0.35, below));
}
`;

function weatherWall(m: THREE.Material, floor: number) {
  return extendMaterial(m, {
    id: 'straitsview-weather', order: 20, uniforms: { wFloor: { value: floor } },
    apply(s) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float wFloor;').replace('if (em > 0.0) {', WEATHER + 'if (em > 0.0) {');
    },
  });
}

/** Gains that carry the engine's light onto the foliage. */
const TUNE = { leafSky: 2.6, leafSun: 1.6 };

export interface Light { dir: THREE.Vector3; sun: THREE.Vector3; sky: THREE.Vector3; dispose(): void }

/** Direction toward the sun the foliage is baked for: the race's own by day, else the track's default hour. */
export function bakeSun(hour: number): [number, number, number] {
  const d = env.sunDir;
  if (d.y > 0.2) { const v = d.clone().normalize(); return [v.x, v.y, v.z]; }
  const s = sunPosition(hour, env.dayOfYear);
  return [s.x, s.y, s.z];
}

/** Reads the engine's sun and sky each frame, after every other system has set them. */
export function attachLight(pipe: Pipeline, each: (l: Light) => void): Light {
  const sun = pipe.systems.find((s): s is SunSystem => s.name === 'sun');
  const o = slotIndex('lighting', 0) * 4, data = sharedSlotData();
  const L: Light = { dir: new THREE.Vector3(0, 1, 0), sun: new THREE.Vector3(), sky: new THREE.Vector3(), dispose };
  const sys: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
    preRender(c) {
      if (!sun) return;
      const l = sun.light;
      L.dir.copy(l.position).normalize();
      L.sun.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * TUNE.leafSun);
      const f = Math.PI * data[o]! * c.scene.environmentIntensity * TUNE.leafSky;
      // Half the sky's blue, as leaves also take light bounced off the street.
      const k = env.skyColor, m = (k.r + k.g + k.b) / 3;
      L.sky.set(k.r + m, k.g + m, k.b + m).multiplyScalar(f / 2);
      each(L);
    },
  };
  pipe.systems.push(sys);
  function dispose() { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); }
  return L;
}

const f = (n: number) => n.toFixed(2);
/** `sky` gives the sky visibility under the crowns at a point. */
export function roadGeometry(R: Route, sky: (p: [number, number, number]) => number, lift = 0.05) {
  const P: number[] = [], A: number[] = [], B: number[] = [], I: number[] = [], n = 12;
  let row = 0;
  for (let s = R0; s <= R1 + 0.01; s += 2, row++) {
    const hw = R.hw(s), a = R.p(s, 0), b = R.p(s + 1, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let i = 0; i <= n; i++) {
      const d = -hw - 0.15 + ((2 * hw + 0.3) * i) / n, p = R.p(s, d, lift);
      P.push(p[0], p[1], p[2]); A.push(d, s - R0, hw, sky(p)); B.push((b[0] - a[0]) / l, (b[2] - a[2]) / l);
      if (row && i) { const q = row * (n + 1) + i, o = q - n - 1; I.push(o - 1, q - 1, q, o - 1, q, o); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 2));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}

const at = (s: number) => f(s - R0);
const PARS = /* glsl */ `
uniform sampler2D rNoise; uniform vec4 rTune, rTune2; uniform vec4 rKart[4];
varying vec4 vA; varying vec2 vB; varying vec3 vW;
float rH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rL(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float rInt(float t, float p, float d) { float q = t / p, fl = floor(q); return fl * d + min((q - fl) * p, d); }
float rDash(float t, float p, float d, float fw) { return clamp((rInt(t + fw * 0.5, p, d) - rInt(t - fw * 0.5, p, d)) / fw, 0.0, 1.0); }
float rIn(float t, float a, float b, float fw) { return clamp(min(t - a, b - t) / fw + 0.5, 0.0, 1.0); }
float rSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
// Lane arrow; x to the right, y ahead.
float rHead(vec2 p, vec2 tip, vec2 dir, float fw) {
  vec2 q = p - tip; float u = -dot(q, dir), v = abs(dot(q, vec2(dir.y, -dir.x)));
  return clamp(min(min(u, 1.3 - u), u * 0.3 - v) / fw + 0.5, 0.0, 1.0);
}
// turn: -1 left, 0 none, 1 right.
float rArrow(vec2 p, float straight, float turn, float fw) {
  p.x *= turn < 0.0 ? -1.0 : 1.0;
  bool both = turn != 0.0 && straight > 0.5;
  float o = turn == 0.0 ? 0.0 : both ? -0.35 : -0.15;
  float m = rL(rSeg(p, vec2(o, -2.6), vec2(o, straight > 0.5 ? 1.4 : 0.2)), 0.08, fw);
  if (straight > 0.5) m = max(m, rHead(p, vec2(o, 2.6), vec2(0.0, 1.0), fw));
  if (turn == 0.0) return m;
  // Beside a straight head the turn branch stands clear of it, so the two read apart.
  vec2 dir = normalize(vec2(both ? 0.55 : 0.45, 1.0)), tip = both ? vec2(0.8, 1.5) : vec2(0.45, 1.6);
  m = max(m, rL(rSeg(p, vec2(o, -0.4), tip - dir * 1.1), 0.08, fw));
  return max(m, rHead(p, tip, dir, fw));
}
`;

const arrows = ARROWS.map((a) => {
  const kind = a < AT.box0 ? '1.0, li < 0.5 ? -1.0 : 0.0' : 'li < 0.5 ? 1.0 : 0.0, 1.0';
  return `if (abs(s - ${at(a)}) < 3.2) W = max(W, rArrow(vec2(lc, s - ${at(a)}), ${kind}, max(fx, fy * 0.5)));`;
}).join('\n');

const MAIN = /* glsl */ `
float rContact = 0.0;
{
  float d = vA.x, s = vA.y, hw = vA.z, lw = 2.0 * (hw - ${f(MARGIN)}) / ${f(LANES)};
  vec2 uv = vA.xy, dx = dFdx(uv), dy = dFdy(uv);
  float fx = max(abs(dx.x), abs(dy.x)) + 0.002, fy = max(abs(dx.y), abs(dy.y)) + 0.002, fw = max(fx, fy);
  vec4 n1 = textureGrad(rNoise, uv / 43.0, dx / 43.0, dy / 43.0), n2 = textureGrad(rNoise, uv / 6.1 + 0.3, dx / 6.1, dy / 6.1);
  // Dissolve into the track's own surface at the far end.
  float endK = (${f(R1 - R0)} - s) / ${f(FADE)};
  if (endK < 1.0 && endK < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.7 + n2.r * 0.3) discard;

  float x = d, edge = hw - abs(d);
  float street = max(rIn(s, ${at(AT.paint0)}, ${at(AT.box0)}, fy), rIn(s, ${at(AT.box1)}, ${at(AT.stop)}, fy));
  vec3 alb; float rough = 0.86, metal = 0.0, ao = 1.0; vec2 bn = vec2(0.0);

  {
    PbrSample g = pbrSample(PBR_ASPHALT_WORN, uv * 1.3, dx * 1.3, dy * 1.3);
    float grain = clamp(1.0 + (dot(g.rel, vec3(0.333)) - 1.0) * rTune2.x, 0.5, 1.6);
    float streak = textureGrad(rNoise, vec2(x * 0.45, s / 70.0), dx * vec2(0.45, 0.014), dy * vec2(0.45, 0.014)).g;
    alb = vec3(rTune.x) * vec3(0.98, 1.0, 1.02) * grain * (0.88 + 0.24 * n1.r) * (0.94 + 0.12 * streak);
    rough = 0.88 + g.dRough * 0.5; bn = g.normal * 0.35;
    float u = (hw - ${f(MARGIN)} - x) / lw, li = clamp(floor(u), 0.0, ${f(LANES - 1)}), lc = (u - li - 0.5) * lw;
    // Tyre tracks and the oily middle of each lane.
    float tyre = exp(-pow((abs(lc) - 0.9) / 0.4, 2.0)) * street, mid = exp(-pow(lc / 0.4, 2.0)) * street;
    alb *= 1.0 - 0.14 * tyre * (0.5 + streak) - 0.1 * mid * n1.g;
    rough -= 0.06 * tyre;
    // Rubber laid down through the bend.
    float bend = rIn(s, ${at(AT.turn0 - 10)}, ${at(R1 + 5)}, 12.0);
    if (bend > 0.0) alb *= 1.0 - 0.22 * bend * exp(-pow((d + 5.0) / 2.6, 2.0)) * (0.4 + streak);
    // Paving passes and repairs.
    alb *= 1.0 + (rH(vec2(li, floor((s + li * 31.0) / 70.0))) - 0.5) * 0.08 * street;
    vec2 pc = vec2(floor(x / 3.0), floor(s / 13.0)), pf = fract(vec2(x / 3.0, s / 13.0)); float ph = rH(pc + 4.1);
    float pm = step(0.78, ph) * rIn(pf.x, 0.1, 0.5 + 0.4 * fract(ph * 7.0), fx / 3.0) * rIn(pf.y, 0.15, 0.35 + 0.3 * fract(ph * 13.0), fy / 13.0);
    alb *= 1.0 - 0.22 * pm; rough -= 0.05 * pm;
    vec3 rnd; vec2 q = pbrScatter(uv, vec2(6.0, 9.0), vec2(2.0, 2.6), 0.35, 5.0, rnd);
    pbrApplyDecal(pbrDecal(rnd.y < 0.6 ? PBRD_CRACK : PBRD_OIL, q, dx / 2.2, dy / 2.2), 0.5, alb, rough);

    float W = 0.0, Y = 0.0;
    if (street > 0.0) {
      float b = clamp(floor(u + 0.5), 1.0, ${f(LANES - 1)});
      float near = step(${at(AT.approach)}, s);
      W = rL((u - b) * lw, 0.06, fx) * mix(rDash(s, 9.0, 3.0, fy), rDash(s, 3.0, 2.0, fy), near);
      ${arrows}
      // Double yellow zigzags along both kerbs.
      float zz = abs(fract(s / 5.0) - 0.5) * 2.0, zo = 0.35 + 0.4 * zz, zf = fx + fy * 0.16;
      Y = max(rL(edge - zo, 0.05, zf), rL(edge - zo - 0.2, 0.05, zf));
      W *= street; Y *= street;
    }
    W = max(W, rL(s - ${at(AT.stop)}, 0.15, fy));
    // Crossing at the mouth of the street and Marina Boulevard's lanes before it.
    W = max(W, max(rL(s - ${at(3928.5)}, 0.1, fy), rL(s - ${at(3931.5)}, 0.1, fy)) * rDash(d, 1.2, 0.6, fx));
    if (s < ${at(3920)}) {
      float k = clamp(floor((s - ${at(3908.5)}) / 3.8 + 0.5), 0.0, 2.0);
      W = max(W, rL(s - ${at(3908.5)} - k * 3.8, 0.06, fy) * rDash(d, 9.0, 3.0, fx));
      Y = max(Y, rL(s - ${at(3905)}, 0.06, fy));
    }
    // Yellow box in front of the drop-off.
    if (s > ${at(AT.box0 - 1)} && s < ${at(AT.box1 + 1)}) {
      vec2 q = vec2(d, s - ${at((AT.box0 + AT.box1) / 2)}), e = vec2(hw - 0.6, ${f((AT.box1 - AT.box0) / 2)}) - abs(q);
      float inside = clamp(min(e.x, e.y) / fw + 0.5, 0.0, 1.0);
      float hatch = max(rL((fract((q.x + q.y) / 4.5) - 0.5) * 3.18, 0.06, fw), rL((fract((q.x - q.y) / 4.5) - 0.5) * 3.18, 0.06, fw));
      Y = max(Y, max(hatch * inside, rL(min(e.x, e.y), 0.08, fw)) * 0.85);
    }
    // Central Boulevard's lanes where the route joins it.
    if (s > ${at(4105)}) {
      vec2 cd = vec2(${CENTRAL.dir[0]}, ${CENTRAL.dir[1]}), r = vW.xz - vec2(${f(CENTRAL.o[0])}, ${f(CENTRAL.o[1])});
      float al = dot(r, cd), la = dot(r, vec2(cd.y, -cd.x)), k = clamp(floor(la / ${f(CENTRAL.pitch)} + 0.5), 0.0, 3.0);
      float line = rL(la - k * ${f(CENTRAL.pitch)}, 0.06, fw) * rDash(al, 9.0, 3.0, fw);
      W = max(W, line * step(k > 2.5 ? 25.0 : 0.0, al));
    }
    // Covers and gutter grates.
    float mc = floor(s / 31.0); vec2 mq = vec2(x - (rH(vec2(mc, 1.0)) - 0.5) * 7.0, s - (mc + 0.5) * 31.0);
    float cover = step(rH(vec2(mc, 7.0)), 0.6) * clamp((0.33 - length(mq)) / fw + 0.5, 0.0, 1.0);
    float grate = rL(edge - 0.16, 0.13, fx) * rL(mod(s + (x > 0.0 ? 0.0 : 11.0), 22.0) - 11.0, 0.4, fy) * street;
    float iron = max(cover, grate);
    alb = mix(alb, vec3(0.05, 0.048, 0.045) * (0.75 + 0.5 * step(0.5, fract(s * 12.0 + x * 3.0)) * (1.0 - smoothstep(0.01, 0.04, fw))), iron);
    // Concrete channel and grime at the kerb.
    float chan = rIn(edge, -1.0, 0.3, fx) * street;
    alb = mix(alb, vec3(0.17, 0.168, 0.16) * grain, chan * 0.8 * (1.0 - iron));
    alb *= mix(0.7, 1.0, smoothstep(0.0, 0.9, edge + (n2.r - 0.5) * 0.4));
    float keep = (0.62 + 0.33 * smoothstep(0.25, 0.65, n2.a * 0.6 + n1.b * 0.4)) * (1.0 - iron) * (1.0 - 0.3 * tyre);
    alb = mix(alb, vec3(0.5, 0.5, 0.49), W * keep);
    alb = mix(alb, vec3(0.55, 0.36, 0.08), Y * keep);
    float paint = max(W, Y) * keep; rough = mix(rough, 0.65, paint); bn *= 1.0 - paint;
    ao = mix(0.75, 1.0, smoothstep(0.0, 0.6, edge));
  }

  for (int i = 0; i < 4; i++) {
    vec4 k = rKart[i]; if (k.w <= 0.0) continue;
    vec2 q = vW.xz - k.xy; float cs = cos(k.z), sn = sin(k.z);
    q = abs(vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs)) - vec2(0.55, 0.85);
    rContact = max(rContact, k.w * (1.0 - smoothstep(-0.15, 0.5, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0))));
  }
  vec2 fwd = normalize(vB), lft = vec2(fwd.y, -fwd.x), off = lft * bn.x + fwd * bn.y;
  normal = normalize((viewMatrix * vec4(normalize(vec3(off.x, 1.0, off.y)), 0.0)).xyz);
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.3, 1.0); metalnessFactor = metal;
  #ifdef SR_LIT
  srAO = ao * (1.0 - 0.75 * rContact);
  srSkyVis = mix(1.0, vA.w, rTune2.y); srWetMask = 0.5; srPuddleMask = 0.0;
  srLocalIrradiance = vec3(1.0, 0.9, 0.78) * 0.25 * srNight / max(srExposure, 0.2);
  #endif
}
`;

export interface RoadLook { material: THREE.MeshStandardMaterial; tune: THREE.Vector4; tune2: THREE.Vector4; karts: THREE.Vector4[] }

export function roadMaterial(noise: THREE.Texture): RoadLook {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'straitsview-road'; m.userData.pbr = 'own';
  // x albedo, y fill, z sun, w specular. The sun gain puts sunlit asphalt above the radiance at which the
  // daytime camera (`render/lighting/step/camera`) tells sun from shade.
  const tune = new THREE.Vector4(0.08, 1.2, 2.4, 0.3), tune2 = new THREE.Vector4(0.6, 1, 0, 0);
  const karts = Array.from({ length: 4 }, () => new THREE.Vector4());
  extendMaterial(m, {
    id: 'straitsview-road-1',
    uniforms: { ...pbrUniforms, rNoise: { value: noise }, rTune: { value: tune }, rTune2: { value: tune2 }, rKart: { value: karts } },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aA; attribute vec2 aB; varying vec4 vA; varying vec2 vB; varying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vB = aB; vW = position;');
      s.fragmentShader = beamGain(s.fragmentShader.replace('#include <common>', '#include <common>\n' + pbrGlsl + PARS)
        .replace('#include <lights_physical_fragment>', MAIN + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', `float rDay = 1.0;
#ifdef SR_LIT
rDay = 1.0 - srNight;
#endif
reflectedLight.indirectDiffuse *= mix(1.0, rTune.y, rDay); reflectedLight.directDiffuse *= mix(1.0, rTune.z, rDay) * (1.0 - 0.4 * rContact);
reflectedLight.indirectSpecular *= rTune.w; reflectedLight.directSpecular *= rTune.w;\n#include <aomap_fragment>`), '0.4');
      s.fragmentShader = FIELD_ADOPT + s.fragmentShader;
    },
  });
  return { material: m, tune, tune2, karts };
}

const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

export async function buildStraitsView(ctx: WorldContext, race: RaceSession, t: Track): Promise<Stretch | null> {
  const t0 = performance.now();
  const ts = ctx.services.get<Trackside>('trackside');
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts?.cut || !pipe || !(await assetIO.has(ASSETS + 'kit.json').catch(() => false))) return null;
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic';
  const [kit, city] = await Promise.all([loadStreetKit(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t)]);
  const undo: (() => void)[] = [() => kit.dispose()];
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const R = new Route(t, R0, R1), site = new Site(R, kit.rects, hi), y0 = R.p(4000, 0)[1];
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'lookdev';

  const box = new THREE.Box3();
  for (let s = R0; s <= R1; s += 5) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(25);
  const inBox = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
  const within = (x: number, z: number, reach: number, a = R0, b = R1) => {
    if (!inBox(x, z)) return null;
    const l = R.loc(x, z, 4020);
    return l.s >= a && l.s <= b && l.outside < reach ? l : null;
  };
  const ring = (a: number, b: number, left: number, right: number): [number, number][] => {
    const A: [number, number][] = [], B: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 5)) { const p = R.out(s, 1, left), q = R.out(s, -1, right); A.push([p[0], p[2]]); B.push([q[0], q[2]]); if (s >= b) break; }
    return [...A, ...B.reverse()];
  };

  // ---- Surroundings.
  const hit = (x: number, z: number) => { const h = roads?.surfaceAt(x, z, y0); return h && Math.abs(h.y - y0) < 2 ? h : null; };
  const ground = (x: number, z: number) => hit(x, z)?.y ?? ctx.world.groundHeight(x, z);
  const solid = (x: number, z: number, r = 0) => !!city?.inBuilding?.(x, z, r);
  const cache = new Map<number, number>();
  const free = (s: number, side: number) => {
    const q = Math.round(s / 2) * 2, k = q * 2 + (side > 0 ? 1 : 0); let v = cache.get(k);
    if (v === undefined) {
      v = 14;
      for (let e = 0.5; e < 14; e += 0.5) { const p = R.out(q, side, e); if (solid(p[0], p[2])) { v = e; break; } }
      cache.set(k, v);
    }
    return v;
  };
  const branch = t.data.paths.findIndex((p) => p.id === 'lawn-cut');
  const onBranch = (x: number, z: number, r: number) => branch > 0 && t.locateOn(branch, x, y0, z).outside < r;
  const busy = (x: number, z: number, r: number) => solid(x, z, r) || onBranch(x, z, r) || !!roads?.isOnRoad(x, z, y0, r * 0.5);
  const walls = t.data.walls.filter((w) => w.path === 0 && w.s1 > R0 && w.s0 < R1);
  const wall = t.data.wallRides.find((w) => w.path === 0 && w.s0 > R0 && w.s1 < R1);
  const ramp = wall && t.data.ramps.find((m) => m.path === 0 && Math.abs(m.s - wall.s0) < 2);

  const hand = rideHandover(t.data.id, wall?.id), rideChunks: Site['chunks'] = new Map();
  const apart = (draw: () => void) => {
    if (hand === 'drop') return;
    const own = [...site.chunks]; site.chunks.clear(); draw();
    for (const [k, c] of site.chunks) rideChunks.set(k, c);
    site.chunks.clear(); for (const [k, c] of own) site.chunks.set(k, c);
  };
  const swap = hand === 'own' ? null : hostWall(R, wall), faceChunks: Site['chunks'] = new Map();
  const faceApart = (draw: () => void) => {
    if (!swap?.keep) return;
    const own = [...site.chunks]; site.chunks.clear(); draw();
    for (const [k, c] of site.chunks) faceChunks.set(k, c);
    site.chunks.clear(); for (const [k, c] of own) site.chunks.set(k, c);
  };
  const bakedStreet = await prepareBaked(ctx, race, R, { ground, solid, branch: onBranch, wall });
  const D = buildStreet(site, {
    free, ground, busy, leftEnd: handover(ctx.params.raw) ?? R1, baked: !!bakedStreet, apart: hand === 'own' ? undefined : apart, faceApart: swap ? faceApart : undefined,
    walled: (s, side) => walls.some((w) => w.side === side && s >= w.s0 && s <= w.s1),
    wall: wall ? { s0: wall.s0, s1: wall.s1, h: wall.height } : null,
    ramp: ramp ? { s0: ramp.s - ramp.length, s1: ramp.s, d: ramp.offset, hw: ramp.width / 2, bl: ramp.bevelL ?? 0, br: ramp.bevelR ?? 0, at: (u, x) => rampHeight(ramp, u, x) } : null,
  });

  bakedStreet?.dress(D);

  // ---- Light through the crowns and past the towers.
  const K: V = bakeSun(t.data.timeOfDay), live = !!ctx.quality.shadows;
  const roofs = new Map<number, number>();
  const roof = (x: number, z: number) => {
    const i = Math.floor(x / 4), j = Math.floor(z / 4), k = (i + 4096) * 8192 + j + 4096; let v = roofs.get(k);
    if (v === undefined) roofs.set(k, (v = city?.roofAt?.(i * 4 + 2, j * 4 + 2) ?? 0));
    return v;
  };
  const opens = new Map<number, [number, number]>();
  const open = (x: number, y: number, z: number): [number, number] => {
    const i = Math.floor(x / 3), j = Math.floor(y / 3), k = Math.floor(z / 3), id = ((i + 2048) * 4096 + k + 2048) * 64 + j;
    let v = opens.get(id);
    if (!v) {
      const px = i * 3 + 1.5, py = j * 3 + 1.5 - y0, pz = k * 3 + 1.5;
      let sun = 1, sky = 0;
      // With shadow maps on, towers shade the foliage through them.
      if (!live) for (let d = 4; d < 260; d += 4) if (roof(px + K[0] * d, pz + K[2] * d) > py + K[1] * d) { sun = 0; break; }
      for (let a = 0; a < 8; a++) {
        let top = 0;
        for (const d of [8, 20, 45]) top = Math.max(top, (roof(px + Math.cos(a * 0.785) * d, pz + Math.sin(a * 0.785) * d) - py) / d);
        sky += 1 / (1 + top * top * 0.5) / 8;
      }
      opens.set(id, (v = [sun, 0.55 + 0.45 * sky]));
    }
    return v;
  };
  const field = new LightField(D.trees, K, open);
  const fog = fogGlsl();
  const foliage = await buildFoliage(ASSETS, {
    tier: top ? 'ultra' : hi ? 'high' : 'medium', trees: D.trees, beds: D.beds, extra: swap?.extra, sunDir: K, live,
    glsl: fog + `\nvec3 bakedOut(vec3 c, vec3 p) { return srApplyFog(${fog.includes('srFogSurface') ? 'srFogSurface(c, p)' : 'c'}, p); }\n`, uniforms: bindSharedUniforms({}),
  }, field);
  if (!live) for (const c of [...foliage.root.children]) if (c.castShadow) c.removeFromParent();
  for (const x of foliage.extra) for (const c of [...x.children]) { if (!live && c.castShadow) c.removeFromParent(); else if (c.type === 'Group') { c.userData.extra = x; foliage.root.add(c); } }
  root.add(foliage.root); undo.push(() => foliage.dispose());
  const street = bakedStreet?.install(foliage.root);
  // The extra hedges are clipped with the rest, then return to their own groups.
  for (const c of [...foliage.root.children]) if (c.userData.extra) { (c.userData.extra as THREE.Group).add(c); delete c.userData.extra; }
  if (street) undo.push(() => street.dispose());

  // ---- Retire what this replaces.
  const cuts: TracksideCut[] = [];
  // Leave the branch's own dressing.
  const mine = (x: number, z: number, reach: number) => { const l = within(x, z, reach); return l && !(l.outside > 1.5 && l.offset < 0 && onBranch(x, z, 4)) ? l : null; };
  cuts.push({ layers: ['solid', 'detail', 'sign', 'fence', 'fx', 'shade'], box, hit: (x, _y, z) => { const l = mine(x, z, 8); return !!l; } });
  cuts.push({ layers: ['road', 'overlay', 'decal'], box, hit: (x, y, z) => inBox(x, z) && underRoad(R.loc(x, z, 4020), y) });
  if (wall) cuts.push({ layers: ['feature'], box, hit: (x, _y, z) => { const l = within(x, z, 8, wall.s0 - (ramp?.length ?? 0) - 1, wall.s1 + 1); return !!l && l.offset < 0; } });
  cuts.push({ layers: ['feature'], box, hit: (x, _y, z) => { const l = within(x, z, 1.5, 4044, 4062); return !!l && l.offset < 0; } });
  for (const c of cuts) undo.push(ts.cut(c));
  const main = t.data.paths[0]!.id;
  ts.dropSpectators?.((a) => a.path === main && a.s0 >= R0 && a.s1 <= R1);

  const band = { minY: y0 - 3, maxY: y0 + 14 };
  ctx.exclusions.addMask(SYSTEM, { ring: ring(R0 + 1, R1 - 1, 0.2, 0.2), appliesTo: ['cover', 'paint'], ...band });
  ctx.exclusions.addMask(SYSTEM, { ring: ring(AT.street0, 4094, 6, -8), appliesTo: ['paint', 'furniture', 'signs', 'lamps'], ...band });
  ctx.exclusions.addMask(SYSTEM, { ring: ring(AT.street0, OWN1, -8, 5), appliesTo: ['furniture', 'signs', 'lamps'], ...band });
  undo.push(() => ctx.exclusions.removeOwner(SYSTEM));
  for (const c of [addClearance({ polygon: ring(AT.street0, 4112, 13, 16), affects: 'trees' }), addClearance({ polygon: ring(AT.street0, OWN1, 7, 5), affects: 'understory', clearGrass: true })]) undo.push(() => c.remove());

  // ---- Assemble.
  const df = new DressField(site.lamps, [0.05, 0.05, 0.055]);
  const mat = weatherWall(dressMaterial(kit, !hi, false), y0); undo.push(() => mat.dispose());
  const parts: THREE.Mesh[] = [];
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean) => {
    const me = new THREE.Mesh(g, m); me.name = name; me.matrixAutoUpdate = false; me.receiveShadow = true; me.castShadow = cast && !!ctx.quality.shadows;
    me.userData.shadowCascades = hi ? 2 : 1; me.userData.noReflection = true;
    root.add(me); parts.push(me); undo.push(() => g.dispose()); return me;
  };
  let chunks = [...site.chunks.values()].filter((c) => c.g.b.tris), tris = 0;
  if (!hi) {
    const all = (keep: (l: string) => boolean) => new G(mergeBufs(chunks.filter((c) => keep(c.layer)).map((c) => c.g.b)));
    chunks = [{ layer: 'facade', g: all((l) => l === 'facade') }, { layer: 'barrier', g: all((l) => l !== 'facade') }];
  }
  for (const { layer, g } of chunks) {
    if (!g.b.tris) continue;
    df.bake(g.b); tris += g.b.tris;
    mesh(g.b.geometry(), mat, `straitsview-${layer}`, layer === 'facade' || (hi && layer === 'barrier'));
  }
  if (hand !== 'own') { modules.dressed(true); undo.push(() => modules.dressed(false)); }
  for (const { g } of rideChunks.values()) { df.bake(g.b); moduleStock.push(mesh(g.b.geometry(), mat, 'straitsview-ride', true)); }
  if (swap) {
    for (const { g } of faceChunks.values()) { df.bake(g.b); swap.faces.push(mesh(g.b.geometry(), mat, 'straitsview-facade', true)); }
    undo.push(swap.attach(foliage.extra, live));
  }
  const road = roadMaterial(kit.noise);
  // Crowns stay out of the road's sky light: karts, people and barriers under them couldn't share it.
  mesh(roadGeometry(R, (p) => Math.min(1, 0.4 + 0.6 * field.openSky([p[0], p[1] + 0.5, p[2]]))), road.material, 'straitsview-road', false);
  undo.push(() => road.material.dispose());

  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds) {
    undo.push(crowds.suppress(SYSTEM, { ring: ring(OWN0, OWN1, 10, 6), ...band }));
    undo.push(placeSpectators(crowds, SYSTEM + ':fans', D.fans));
  }
  race.root.add(root);

  // ---- Light.
  const baked = new THREE.Vector3(...K).normalize();
  const light = attachLight(pipe, (l) => {
    // Crown shading was worked out for the sun at load; once the sun has moved on, the shadow map takes over.
    foliage.u.fSh.value.w = ss(l.dir.dot(baked), 0.94, 0.985);
    foliage.u.fSunDir.value.copy(l.dir); foliage.u.fSun.value.copy(l.sun); foliage.u.fSky.value.copy(l.sky);
  });
  undo.push(() => light.dispose());

  const stats: Record<string, unknown> = { tier, tris, meshes: parts.length, trees: D.trees.length, beds: D.beds.length, fans: D.fans.length, sun: K.map((v) => +v.toFixed(3)), foliage: foliage.stats, buildMs: Math.round(performance.now() - t0) };
  const update = (cam: THREE.Camera) => {
    street?.update(cam);
    const c = cam.position, close = box.distanceToPoint(c) < 450;
    root.visible = close;
    if (!root.visible) return;
    kit.env.value.set(ss(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.03);
    road.karts.forEach((k4, i) => {
      const id = i === 0 ? race.focus : i <= race.focus ? i - 1 : i, k = race.sim.karts[id];
      if (!k) { k4.w = 0; return; }
      const p = race.pose(id);
      k4.set(p.pos.x, p.pos.z, p.heading, k.mode === 'ground' || k.airborne ? 1 - ss(p.pos.y - k.groundY, 0.05, 1.2) : 0);
    });
    foliage.update(cam);
  };
  update(ctx.camera);
  return { stats, update, dispose() { root.removeFromParent(); for (const u of undo.splice(0).reverse()) u(); } };
}
