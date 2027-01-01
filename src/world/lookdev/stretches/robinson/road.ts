import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { beamGain, movingLoop, withLoop } from '../../stretch/light';
import type { V } from '../../stretch/dress/geo';
import type { LightField, Route } from '../../stretch/dress/site';
import { BAY, LANES, MCC, ROB, STOP } from './plan';

const SPAN = 12;
const f = (n: number) => n.toFixed(2);

/** Baked lamp irradiance over the carriageway, with shadows thrown by trunks beside it. */
export function bakeLight(R: Route, field: LightField, trunks: V[], lamps: V[]) {
  const W = 512, H = 48, L = R.s1 - R.s0, data = new Uint8Array(W * H * 4), o: V = [0, 0, 0];
  const casters = trunks.map((t) => ({ t, l: lamps.filter((l) => Math.hypot(l[0] - t[0], l[2] - t[2]) < 14) })).filter((c) => c.l.length);
  const heads = lamps.map((l) => R.loc(l[0], l[2]));
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    const s = R.s0 + ((i + 0.5) / W) * L, d = (((j + 0.5) / H) * 2 - 1) * SPAN, p = R.p(s, d, 0.05);
    field.eval(p[0], p[1], p[2], 0, 1, 0, o);
    let sh = 1;
    for (const c of casters) {
      if (Math.abs(c.t[0] - p[0]) > 6 || Math.abs(c.t[2] - p[2]) > 6) continue;
      for (const l of c.l) {
        const ax = c.t[0] - l[0], az = c.t[2] - l[2], n = Math.hypot(ax, az) || 1;
        const bx = p[0] - c.t[0], bz = p[2] - c.t[2], al = (bx * ax + bz * az) / n, ac = Math.abs(bx * az - bz * ax) / n;
        if (al > 0 && al < 4) sh = Math.min(sh, 1 - 0.45 * Math.max(0, 1 - ac / (0.35 + al * 0.12)) * (1 - al / 4));
      }
    }
    const k = (j * W + i) * 4;
    for (let c = 0; c < 3; c++) data[k + c] = Math.min(255, (o[c] * sh / 4) * 255);
    // Satin streak of each head, laid out along the road toward the approaching driver.
    let g = 0;
    for (const h of heads) { const a = h.s - s; if (a > -4 && a < 40) g += Math.exp(-(((d - h.offset) / 1.1) ** 2) - ((a - 12) / 11) ** 2); }
    data[k + 3] = Math.min(255, g * sh * 200);
  }
  const t = new THREE.DataTexture(data, W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { tex: t, span: new THREE.Vector4(R.s0, 1 / L, SPAN, R.s1) };
}

const PARS = /* glsl */ `
uniform sampler2D rNoise, rGrain, rLight;
uniform vec4 rEnv, rSpan, rTune;
varying vec2 vR; varying vec4 vRS;
float rSq(float x) { return x * x; }
float rH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rL(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float rInt(float t, float p, float d) { float q = t / p, fl = floor(q); return fl * d + min((q - fl) * p, d); }
float rDash(float t, float p, float d, float fw) { return clamp((rInt(t + fw * 0.5, p, d) - rInt(t - fw * 0.5, p, d)) / fw, 0.0, 1.0); }
float rIn(float t, float a, float b, float fw) { return clamp((min(t - a, b - t)) / fw + 0.5, 0.0, 1.0); }
float rArrow(vec2 a, float fx, float fy) {
  float shaft = rL(a.x, 0.07 + 0.04 * (2.0 - a.y) / 5.0, fx) * rIn(a.y, -3.0, 1.3, fy);
  float head = clamp(((3.0 - a.y) * 0.17 - abs(a.x)) / fx + 0.5, 0.0, 1.0) * rIn(a.y, 1.2, 3.0, fy);
  return max(shaft, head);
}
// Block letters for the BUS legend; q in 0..1 across and along one glyph.
float rBox(vec2 q, vec2 a, vec2 b) { vec2 c = step(a, q) * step(q, b); return c.x * c.y; }
float rGlyph(int g, vec2 q) {
  float l = rBox(q, vec2(0.0, 0.0), vec2(0.28, 1.0)), r = rBox(q, vec2(0.72, 0.0), vec2(1.0, 1.0));
  float b = rBox(q, vec2(0.0, 0.0), vec2(1.0, 0.16)), m = rBox(q, vec2(0.0, 0.42), vec2(1.0, 0.58)), t = rBox(q, vec2(0.0, 0.84), vec2(1.0, 1.0));
  if (g == 0) return max(max(l, r), max(max(b, m), t));
  if (g == 1) return max(max(l, r), b);
  return max(max(max(b, m), t), max(rBox(q, vec2(0.0, 0.5), vec2(0.28, 1.0)), rBox(q, vec2(0.72, 0.0), vec2(1.0, 0.5))));
}
`;

const MAIN = /* glsl */ `
vec3 rSpec = vec3(0.0); float rPaint = 0.0;
{
  float d = vR.x, s = vR.y, hw = vRS.x;
  vec2 dx = dFdx(vR), dy = dFdy(vR);
  float fx = max(abs(dx.x), abs(dy.x)) + 0.002, fy = max(abs(dx.y), abs(dy.y)) + 0.002;
  float on = rEnv.x, inv = rEnv.y;
  float eL = hw - d, eR = hw + d, edge = min(eL, eR);
  vec4 n1 = textureGrad(rNoise, vR / 41.0, dx / 41.0, dy / 41.0), n2 = textureGrad(rNoise, vR / 5.7 + 0.3, dx / 5.7, dy / 5.7);
  vec4 ga = textureGrad(rGrain, vR / 1.6, dx / 1.6, dy / 1.6), gb = textureGrad(rGrain, vR.yx / 3.9 + 0.37, dx.yx / 3.9, dy.yx / 3.9);
  float grain = 1.0 + (ga.r - 0.5) * 0.85 + (gb.r - 0.5) * 0.45;
  float streak = textureGrad(rNoise, vec2(d * 0.7, s / 55.0), dx * vec2(0.7, 0.018), dy * vec2(0.7, 0.018)).g;
  vec3 alb = vec3(0.1, 0.1, 0.1) * clamp(grain, 0.65, 1.45) * (0.86 + 0.28 * n1.r);
  float rough = 0.86 + (n2.a - 0.5) * 0.1, polish = 0.0;
  float W = 0.0, Y = 0.0, Rd = 0.0;

  float inRob = rIn(s, ${f(ROB[0])}, ${f(STOP)}, fy), inMc = rIn(s, ${f(MCC[0])}, ${f(MCC[1])}, fy);
  float lanes = s > 1835.0 ? ${f(LANES)} : 4.0;
  float lw = (2.0 * hw - 0.8) / lanes, u = (eL - 0.4) / lw, li = clamp(floor(u), 0.0, lanes - 1.0), lc = (u - li - 0.5) * lw;
  float bnd = floor(u + 0.5), bd = (u - bnd) * lw; // bd > 0 to the right of boundary bnd
  float inner = step(0.5, bnd) * step(bnd, lanes - 0.5);

  // Wheel tracks and oil down each lane.
  float wheel = exp(-rSq((abs(lc) - 0.8) / 0.38)) * max(inRob, inMc);
  float oil = exp(-rSq(lc / 0.45)) * smoothstep(0.4, 0.75, n1.g * 0.6 + n2.r * 0.4) * max(inRob, inMc);
  polish = wheel;
  alb *= (1.0 - 0.2 * wheel * (0.5 + streak)) * (1.0 - 0.25 * oil) * (0.9 + 0.2 * streak);
  // Each lane was laid separately.
  alb *= 0.95 + 0.1 * rH(vec2(li, floor((s + li * 17.0) / 70.0)));
  alb *= 1.0 - 0.25 * rL(bd - 0.35, 0.02, fx) * inner * max(inRob, inMc);

  if (s > 1835.0) {
    float bay = rIn(s, ${f(BAY[0])}, ${f(BAY[1])}, fy);
    // The bus lane is a browner, more worn surface.
    float bus = rIn(u, 0.0, 1.0, fx / lw) * inRob;
    alb = mix(alb, alb * vec3(1.12, 0.98, 0.88) * 1.05, bus * 0.8);
    // Double yellow along the left kerb, broken at the bus bay.
    Y = max(rL(eL - 0.32, 0.05, fx), rL(eL - 0.52, 0.05, fx)) * inRob * (1.0 - bay);
    // Full-day bus line: red on the kerb side, broad yellow beside it.
    float b1 = (u - 1.0) * lw;
    float dashed = rIn(s, 1856.0, 1884.0, fy), solidB = inRob * (1.0 - dashed) * (1.0 - rIn(s, ${f(BAY[0] - 4)}, ${f(BAY[1])}, fy));
    float dm = rDash(s, 2.0, 1.0, fy) * dashed;
    Rd = max(rL(b1 + 0.2, 0.07, fx) * solidB, max(rL(b1 + 0.2, 0.07, fx), rL(b1 - 0.55, 0.05, fx)) * dm);
    Y = max(Y, max(rL(b1 - 0.06, 0.13, fx) * solidB, max(rL(b1 - 0.06, 0.13, fx), rL(b1 - 0.7, 0.05, fx)) * dm));
    Y = max(Y, rL(b1 + 0.1, 0.06, fx) * rIn(s, ${f(BAY[0] - 4)}, ${f(BAY[0])}, fy));
    // Bus bay box.
    float bx = (u - 0.82) * lw;
    Y = max(Y, max(rL(bx, 0.07, fx), rL(eL - 0.4, 0.07, fx)) * bay);
    Y = max(Y, max(rL(s - ${f(BAY[0] + 0.3)}, 0.3, fy), rL(s - ${f(BAY[1] - 0.3)}, 0.3, fy)) * rIn(eL, 0.4, 0.4 + 0.82 * lw, fx));
    // Ticks and the BUS legend.
    if (li < 0.5) {
      Y = max(Y, rL(mod(s - 1866.0, 24.0) - 12.0, 0.08, fy) * rL(lc, 0.45, fx) * inRob * (1.0 - bay));
      vec2 q = vec2((lc + 1.05) / 0.7, (s - 1870.0) / 2.4);
      if (q.x > 0.0 && q.x < 3.0 && q.y > 0.0 && q.y < 1.0) Y = max(Y, rGlyph(int(q.x), vec2(fract(q.x) * 1.25, q.y)));
    }
    // Lane lines turn solid before the stop line.
    float nearStop = rIn(s, ${f(STOP - 18)}, ${f(STOP)}, fy);
    float other = inner * step(1.5, bnd);
    W = max(rL(bd, 0.055, fx) * rDash(s, 6.0, 2.0, fy) * (1.0 - nearStop), rL(bd, 0.07, fx) * nearStop) * other * inRob;
    if (li > 0.5) W = max(W, max(rArrow(vec2(lc, s - ${f(STOP - 9)}), fx, fy), rArrow(vec2(lc, s - 1952.0), fx, fy)));
    // Right kerb: single yellow, zigzag at the taxi stop.
    float zig = rIn(s, 1926.0, 1956.0, fy), zz = (abs(fract(s / 3.0) * 2.0 - 1.0) - 0.5) * 0.3;
    Y = max(Y, max(rL(eR - 0.4, 0.06, fx) * (1.0 - zig), rL(eR - 0.55 - zz, 0.055, fx + fy * 0.2) * zig) * inRob);
    // Stop line and the dotted crossing beyond it.
    W = max(W, rL(s - ${f(STOP + 0.2)}, 0.15, fy) * step(0.3, edge));
    W = max(W, max(rL(s - ${f(STOP + 1.8)}, 0.12, fy), rL(s - ${f(STOP + 5)}, 0.12, fy)) * rDash(d, 1.0, 0.5, fx) * step(0.3, edge));
  } else {
    // McCallum Street: traffic runs against the route, so the double yellow sits on our right.
    W = rL(bd, 0.055, fx) * rDash(s, 6.0, 2.0, fy) * inner * inMc;
    Y = max(rL(eR - 0.32, 0.05, fx), rL(eR - 0.52, 0.05, fx)) * inMc;
    Y = max(Y, rL(eL - 0.4, 0.06, fx) * inMc);
    if (li > 0.5 && li < 3.5) W = max(W, rArrow(vec2(-lc, 1790.0 - s), fx, fy));
    W = max(W, rL(s - ${f(MCC[0] - 0.2)}, 0.15, fy) * step(0.3, edge));
    // Crossings at both junctions.
    float cr = max(max(rL(s - ${f(MCC[0] - 2.5)}, 0.12, fy), rL(s - ${f(MCC[0] - 6.5)}, 0.12, fy)), max(rL(s - ${f(MCC[1] + 2)}, 0.12, fy), rL(s - ${f(MCC[1] + 6)}, 0.12, fy)));
    W = max(W, cr * rDash(d, 1.0, 0.5, fx) * step(0.3, edge));
    // Yellow box across the Robinson junction.
    vec2 jb = vec2(d, s - 1838.0);
    if (abs(jb.x) < 5.5 && abs(jb.y) < 6.5) {
      float rim = max(rL(abs(jb.x) - 5.4, 0.1, fx), rL(abs(jb.y) - 6.4, 0.1, fy));
      float x1 = rL((jb.x * 6.4 - jb.y * 5.4) / 8.37, 0.1, max(fx, fy * 0.6)), x2 = rL((jb.x * 6.4 + jb.y * 5.4) / 8.37, 0.1, max(fx, fy * 0.6));
      Y = max(Y, max(rim, max(x1, x2)));
    }
  }

  // Repairs, trench reinstatements and covers.
  vec2 pc = vec2(floor(d / 3.2), floor(s / 9.0)), pf = fract(vec2(d / 3.2, s / 9.0));
  float ph = rH(pc + 1.3);
  float pm = step(0.8, ph) * step(0.2, pf.x) * step(pf.x, 0.45 + 0.4 * fract(ph * 7.0)) * step(0.2, pf.y) * step(pf.y, 0.35 + 0.5 * fract(ph * 13.0));
  float trench = rIn(s, 1947.0, 1948.2, fy) * step(u, 1.0);
  alb *= (1.0 - 0.2 * pm) * (1.0 - 0.22 * trench);
  vec2 mc = vec2(floor(s / 19.0), 0.0), mp = vec2((rH(mc) - 0.5) * 11.0, (mc.x + 0.2 + 0.6 * rH(mc + 3.0)) * 19.0), mq = abs(vR - mp);
  float cover = step(max(mq.x, mq.y * 0.8), 0.32) * step(rH(mc + 9.0), 0.55);
  // Gutter grates.
  float gs = mod(s + (d > 0.0 ? 0.0 : 9.0), 18.0) - 9.0;
  float grate = rL(edge - 0.14, 0.12, fx) * rL(gs, 0.4, fy);
  float iron = max(cover, grate);
  alb = mix(alb, vec3(0.045, 0.043, 0.04) * (0.7 + 0.6 * step(0.5, fract(s * 10.0)) * (1.0 - smoothstep(0.02, 0.06, fy))), iron);
  W *= 1.0 - iron; Y *= 1.0 - iron; Rd *= 1.0 - iron;
  // Dirt in the gutter.
  alb *= mix(0.62, 1.0, smoothstep(0.0, 0.7, edge + (n2.r - 0.5) * 0.3));

  float keep = 0.58 + 0.36 * smoothstep(0.2, 0.65, n2.a * 0.55 + ga.g * 0.3 + n1.b * 0.15);
  alb = mix(alb, vec3(0.46, 0.46, 0.45), W * keep);
  alb = mix(alb, vec3(0.62, 0.36, 0.05), Y * keep);
  alb = mix(alb, vec3(0.4, 0.1, 0.09), Rd * keep);
  rPaint = max(W, max(Y, Rd)) * keep;
  rough = mix(rough, 0.62, rPaint);

  vec2 fwd = normalize(vRS.yz), lft = vec2(fwd.y, -fwd.x);
  vec2 bn = (ga.ba * 2.0 - 1.0) * 0.22 * (1.0 - rPaint);
  vec2 off = lft * bn.x + fwd * bn.y;
  normal = normalize((viewMatrix * vec4(normalize(vec3(off.x, 1.0, off.y)), 0.0)).xyz);
  diffuseColor.rgb = alb; roughnessFactor = rough; metalnessFactor = 0.0;

  vec4 LM = textureLod(rLight, vec2((s - rSpan.x) * rSpan.y, d / rSpan.z * 0.5 + 0.5), 0.0);
  vec3 L = LM.rgb * 4.0;
  float fade = smoothstep(0.0, 6.0, min(s - rSpan.x, rSpan.w - s));
  L = mix(vec3(0.35), L, fade);
  float graze = 1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
  float brk = 0.55 + 0.9 * (streak * 0.5 + n2.g * 0.5) + 0.5 * polish;
  rSpec = vec3(1.0, 0.95, 0.9) * LM.a * brk * (0.25 + graze * graze) * rTune.y * on * inv * (1.0 - 0.6 * rPaint);
  #ifdef SR_LIT
  srAO = mix(0.55, 1.0, smoothstep(0.0, 0.9, edge));
  srSkyVis = rTune.z; srWetMask = 0.4; srPuddleMask = 0.0; srSurfaceHeight = ga.g; 
  srLocalIrradiance = L * (1.0 + 0.3 * rPaint) * on * inv * rTune.x;
  #endif
}
`;

export function streetMaterial(noise: THREE.Texture, grain: THREE.Texture, env: { value: THREE.Vector4 }, light: ReturnType<typeof bakeLight>) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'robinson-road'; m.userData.pbr = 'own';
  const tune = { value: new THREE.Vector4(2.0, 0.06, 0.85, 0) };
  return extendMaterial(m, {
    id: 'robinson-road-1',
    uniforms: { rNoise: { value: noise }, rGrain: { value: grain }, rLight: { value: light.tex }, rEnv: env, rSpan: { value: light.span }, rTune: tune },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 dUv; attribute vec4 dSurf; varying vec2 vR; varying vec4 vRS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = dUv; vRS = dSurf;');
      const fr = s.fragmentShader.replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <lights_physical_fragment>', MAIN + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= 0.35; reflectedLight.directSpecular = reflectedLight.directSpecular * 0.6 + rSpec; reflectedLight.indirectDiffuse *= mix(0.55, 0.9, 1.0 - rEnv.x);\n#include <aomap_fragment>');
      const chunk = withLoop(movingLoop('0.45', false));
      s.fragmentShader = beamGain(chunk ? fr.replace('#include <lights_fragment_begin>', () => chunk) : '#define SR_NO_DIRECT\n' + fr, '0.35');
    },
  });
}
