// Runtime side of the sculpt extension. Patches the shared atlas shader; adds no sampler or draw call.
import type * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared/shader';
import { SLOT_TEXELS } from '../format';
import type { SculptHeader } from './api';

const VARY = 'flat varying vec4 vK0; flat varying vec4 vK1; flat varying vec4 vK2; flat varying vec4 vK3;';
const VERT = `vK3 = vec4(0.0); vK0 = vec4(0.0, 0.0, 1.0, 1.0); vK1 = vec4(1.0, 1.0, 0.0, 0.0); vK2 = vec4(-1.0, 0.0, 0.0, 0.0);
if (vS0.w < 199.5) { float kd = vS3.w > 0.5 ? vS4.w : hF(hs, 5).x; if (kd > 0.5) { int ki = int(hSculptBase + kd - 0.5); vK0 = hF(ki, 0); vK1 = hF(ki, 1); vK2 = hF(ki, 2); vK3 = hF(ki, 3); } }
else { vK2.w = floor(vS5.w / 16384.0); vS5.w = mod(vS5.w, 16384.0); vK2.z = floor(vS4.w / 16384.0); vS4.w = mod(vS4.w, 16384.0);
  float kr = floor(vS1.w / 256.0); vS1.w -= kr * 256.0; vK1.xy = vec2(mod(kr, 64.0), floor(kr / 64.0)) * 0.05; }`;
const PARS = `${VARY}
float kSun = 1.0, kRec = 1.0; vec3 kGain = vec3(1.0); float kBounce = 0.0, kSteady = 0.0;
float kHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float kN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kHash(i), kHash(i + vec2(1, 0)), f.x), mix(kHash(i + vec2(0, 1)), kHash(i + 1.0), f.x), f.y); }
float kF(vec2 p) { return kN(p) * 0.55 + kN(p * 2.3 + 7.1) * 0.3 + kN(p * 5.1 + 3.7) * 0.15; }
// shadow thrown on the back of a recess by its side walls and head; p and size in metres
float kRecess(vec2 p, vec2 size, vec2 dep, vec3 T, vec3 B, vec3 N, vec3 L, float px) {
  if (dep.x + dep.y <= 0.0) return 1.0;
  // out of the sun the open sky still falls off beside the side walls
  float ndl = dot(L, N); vec2 l = ndl > 0.02 ? vec2(dot(L, T), dot(L, B)) / max(ndl, 0.15) : vec2(0.35, 0.6);
  l.x = (l.x < 0.0 ? -1.0 : 1.0) * clamp(abs(l.x), 0.45, 1.2);
  float side = (l.x > 0.0 ? size.x - p.x : p.x) - abs(l.x) * dep.x, head = (size.y - p.y) - max(l.y, 0.0) * dep.y;
  float e = max(px, 0.03);
  float s = min(dep.x > 0.0 ? side : 1e3, dep.y > 0.0 ? head : 1e3);
  return smoothstep(-e, e, s);
}
bvec2 kRep = bvec2(false);
vec2 kUV(vec2 q, float wrap) { vec2 w = fract(q); q = wrap > 0.5 ? w : clamp(q, 0.0, 1.0); if (kRep.x) q.x = w.x; if (kRep.y) q.y = w.y; vec2 r = mix(vK0.xy, vK0.zw, q); return vec2(r.x, 1.0 - r.y); }`;

const MAP = `vec2 auv = vec2(vHUv.x, 1.0 - vHUv.y), adx = dx * vec2(1.0, -1.0), ady = dy * vec2(1.0, -1.0);
  int kf = int(vK1.w + 0.5); bool kOn = am > 0 && vS4.w > 0.5;
  if (kOn) {
    float wrap = (kf & 1) != 0 ? 1.0 : 0.0; vec2 rs = vK0.zw - vK0.xy;
    vec2 q = (vHUv - vK0.xy) / rs, qx = dx / rs, qy = dy / rs;
    kRep = bvec2((kf & 4) != 0, (kf & 8) != 0);
    if (wrap > 0.5) {
      // world projection keeps courses continuous across separate faces
      Tu = T; Bv = B;
      q = vec2(dot(vHWorld, T), dot(vHWorld, B) - hBld.x * B.y) / vK1.xy;
      qx = vec2(dot(dpx, T), dot(dpx, B)) / vK1.xy; qy = vec2(dot(dpy, T), dot(dpy, B)) / vK1.xy;
    }
    adx = qx * rs * vec2(1.0, -1.0); ady = qy * rs * vec2(1.0, -1.0);
    float gl = max(length(adx), length(ady)); if (gl > 0.006) { adx *= 0.006 / gl; ady *= 0.006 / gl; }
    float dep = vK1.z, px = max(length(qx * vK1.xy), length(qy * vK1.xy));
    float rk = dep > 0.0 ? 1.0 - smoothstep(0.2, 0.7, px / dep) : 0.0;
    if (rk > 0.0) {
      vec2 perM = 1.0 / vK1.xy;
      vec3 vt = vec3(dot(V, Tu), dot(V, Bv), max(dot(V, N), 0.3));
      vec2 span = -vt.xy / vt.z * dep * rk * perM;
      float st = 0.1, z = 0.0, hz = 1.0 - textureGrad(hAtO, kUV(q, wrap), adx, ady).b, prev = hz;
      for (int i = 0; i < 10; i++) { if (z >= hz) break; prev = hz - z; z += st; hz = 1.0 - textureGrad(hAtO, kUV(q + span * z, wrap), adx, ady).b; }
      if (z > 0.0) { float aft = hz - z; z -= st * clamp(aft / min(aft - prev, -1e-4), 0.0, 1.0); }
      q += span * z;
      float ndl = dot(bSun, N);
      if (ndl > 0.02 && night < 0.9) {
        vec2 ls = vec2(dot(bSun, Tu), dot(bSun, Bv)) / max(ndl, 0.2) * dep * perM;
        float h0 = textureGrad(hAtO, kUV(q, wrap), adx, ady).b, sh = 0.0;
        for (int i = 1; i <= 8; i++) { float t = float(i) / 8.0 * (1.0 - h0); sh = max(sh, (textureGrad(hAtO, kUV(q + ls * t, wrap), adx, ady).b - h0 - t) * 6.0); }
        kSun = 1.0 - clamp(sh, 0.0, 1.0) * 0.7 * rk;
      }
    }
    if (wrap < 0.5 && (kf & 12) == 0) { kRec = kRecess((vHUv - vK0.xy) / rs * vK1.xy, vK1.xy, vK3.xy, T, B, N, bSun, px); kSun *= kRec; }
    auv = kUV(q, wrap);
  }`;

const POST = `if (kOn) {
    float kao = clamp(mix(1.0, ao3.r, vS5.z), 0.0, 1.0);
    if (vK2.x >= 0.0) ho.rough = vK2.x;
    hgt = ao3.b;
    // cavities lose some direct light, which the coarse shadow proxy cannot cast
    kSun *= mix(1.0, kao, 0.4);
    if ((kf & 2) != 0) ho.emit = vS2.rgb * vS1.z * 1.2 * ao3.g * on * es;
    if ((kf & 16) != 0) ho.emit *= ao3.g;
    local *= mix(0.4, 1.0, kao);
  }
  if (vK2.z > 0.0) {
    // large-scale drift hides tile repeats; grime gathers low on walls and in sheltered corners
    float ag = vK2.z * (1.0 - indoor * 0.6), fine = 1.0 - smoothstep(0.03, 0.2, foot);
    float big = kF(wp * 0.11 + 3.0), mid = kF(wp * 0.9 + 11.0), sm = mix(0.5, kN(wp * 7.0), fine);
    ho.alb *= 1.0 + ((big - 0.5) * 0.16 + (mid - 0.5) * 0.08 + (sm - 0.5) * 0.04) * ag;
    float gr;
    if (horiz) gr = smoothstep(0.5, 0.85, mid * 0.6 + big * 0.4) * 0.5;
    else {
      float up = vHWorld.y - hBld.x, st = kN(vec2(wp.x * 2.6, wp.y * 0.22)) * 0.65 + kN(vec2(wp.x * 9.0, wp.y * 0.6)) * 0.35;
      gr = smoothstep(0.55, 0.85, st) * smoothstep(0.35, 0.7, big) * 0.4 + (1.0 - smoothstep(0.0, 1.2 + mid * 3.0, up)) * 0.45;
    }
    gr = clamp((gr + (1.0 - vHLight.a) * 0.5 + (kOn ? (1.0 - ao3.r) * 0.4 : 0.0)) * ag, 0.0, 0.7);
    ho.alb = mix(ho.alb, ho.alb * vec3(0.62, 0.6, 0.55), gr);
    ho.rough = clamp(ho.rough + ((mid - 0.5) * 0.3 + (sm - 0.5) * 0.12) * ag + gr * 0.2, 0.08, 1.0);
  }
  // sky from above and a little from one side keep relief readable in shade
  if (vK2.w > 0.0) kBounce = vK2.w * (1.0 - night) * ho.ao * clamp(1.0 + 0.3 * ho.n.y + 0.6 * dot(ho.n - N, B) + 0.4 * dot(ho.n - N, T), 0.4, 1.5);
  if (vK2.y > 0.0) local += vec3(1.0, 0.98, 0.95) * vK2.y * (1.0 - night) * mix(0.5, 1.0, ho.ao) * (0.8 + 0.2 * ho.n.y);
  indoor = encl;`;

const BARS = `float kbw = floor(vK2.z / 16.0 + 0.01) * 0.005;
  if (kbw > 0.0 && vS4.x > 0.0) {
    vec2 nb = max(vS4.xy, vec2(1.0)), mq = oq * nb, md = abs(fract(mq + 0.5) - 0.5) * os / nb;
    // widen sub-pixel bars and fade them by coverage
    vec2 kf = max(fw * S * open, vec2(1e-4)), kw = max(vec2(kbw), kf * 0.5);
    vec2 kc = clamp((kw - md) / kf + 0.5, 0.0, 1.0) * kbw / kw;
    kc *= step(vec2(0.5), mq) * step(mq, nb - 0.5);
    bar = max(kc.x, kc.y);
  }
  vec2 pid = id +`;
const WIN = `local = vec3(0.0);
  kRec = kSun = kRecess(vHUv * S, S, vK1.xy, T, B, N, bSun, pw);
  if (vK1.x + vK1.y > 0.0) kGain *= mix(0.6, 1.0, kSun);
  kSteady = mod(floor(vK2.z + 0.5), 16.0) / 15.0;
  if (kSteady > 0.0) { ho.tilt *= 1.0 - kSteady; ho.n = normalize(mix(ho.n, N, kSteady * ho.glass)); }
  if (kbw > 0.0 && wall > 0.0) kBounce = wall * (1.0 - night) * 0.6;
  if (vK2.w > 0.5) {
    float gq = floor(vK2.w + 0.5), gain = mod(gq, 64.0) / 32.0, ch = floor(gq / 64.0) / 15.0;
    vec3 hue2 = hasT ? tint / max(max(tint.r, max(tint.g, tint.b)), 0.02) : vec3(1.0);
    kGain = min(mix(vec3(1.0), mix(vec3(1.0), hue2 / max(hLum(hue2), 0.3), ch) * gain, ho.glass), vec3(2.5));
    ho.alb *= mix(vec3(1.0), kGain, 1.0 - on);
    // blinds behind graded glass share the daylight bounce of the wall around them
    if (bc > 0.0) kBounce = max(kBounce, bc * (1.0 - wall) * (1.0 - farK) * (1.0 - night) * 1.2);
  }
}`;

const BOUNCE = `if (kBounce > 0.0) {
    vec3 kdc = material.diffuseContribution;
    float ksun = kSun * clamp(dd.g / max(kdc.g * bSunCol().g * 0.35, 1e-4), 0.0, 1.0);
    reflectedLight.indirectDiffuse += kdc * vec3(0.98, 1.0, 1.02) * (kBounce * 0.3183 * (1.0 - ksun));
  }
  // bounced light is also weaker in the corner the sun misses
  reflectedLight.indirectDiffuse *= mix(1.0, mix(0.4, 1.0, kRec), 1.0 - hEnv.x);
  reflectedLight.directDiffuse = dd * sunK * kSun;`;
// one even sky tone in place of the horizon band, keeping a trace of the real reflection
const STEADY = `if (kSteady > 0.0 && ho.glass > 0.0) {
  vec3 kN0 = normalize(vHN), kV = normalize(cameraPosition - vHWorld);
  float kc = 1.0 - clamp(dot(kN0, kV), 0.0, 1.0);
  vec3 kF0 = ho.f0 + max(vec3(0.9) - ho.f0, 0.0) * kc * kc * kc * 0.3;
  vec3 ksky = max(bEnvAt(normalize(vec3(kN0.x, 0.6, kN0.z)), 0.8), 0.0) * 0.8;
  ksky = mix(vec3(hLum(ksky)), ksky, 0.7);
  vec3 kev = ksky * kF0 * mix(0.7, 1.0, vHLight.a) * (0.9 + 0.2 * smoothstep(0.0, 160.0, vHWorld.y - hBld.x));
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, kev, kSteady * ho.glass * (1.0 - hEnv.x));
}`;

function patch(src: string, edits: [string, string][]) {
  for (const [a, b] of edits) { if (!src.includes(a)) throw new Error(`hero sculpt shader: '${a}' missing`); src = src.replace(a, () => b); }
  return src;
}
export function patchSculpt(v: string, f: string) {
  // the `finish` variant overwrites reflections after the stock lighting, so grade them afterwards
  const fin = f.includes('vec3 fE = vec3(0.0);');
  const out = {
    v: patch(v, [['attribute vec2 hUv;', `uniform float hSculptBase; ${VARY}\nattribute vec2 hUv;`], ['vHUv = hUv;', `${VERT}\nvHUv = hUv;`]]),
    f: patch(f, [
      ['uniform sampler2D hAtA;', `${PARS}\nuniform sampler2D hAtA;`],
      ['vec2 auv = vec2(vHUv.x, 1.0 - vHUv.y), adx = dx * vec2(1.0, -1.0), ady = dy * vec2(1.0, -1.0);', MAP],
      ['indoor = encl;', POST],
      ['vec2 pid = id +', BARS],
      ['local = vec3(0.0);\n}', WIN],
      ['reflectedLight.directDiffuse = dd * sunK;', BOUNCE],
      ['reflectedLight.directSpecular = dsp /', 'dsp *= kSun;\n  reflectedLight.directSpecular = dsp /'],
      ...(fin ? [] : [['totalEmissiveRadiance *= mix(vec3(1.0), 1.0 - F * 0.6, ho.glass)', `${STEADY}\n    reflectedLight.indirectSpecular *= kGain;\n    totalEmissiveRadiance *= mix(vec3(1.0), 1.0 - F * 0.6, ho.glass)`] as [string, string]]),
    ]),
  };
  if (fin) {
    const end = 'reflectedLight.indirectDiffuse *= 1.0 - fMirror * ho.metal;\n  }\n}';
    out.f = patch(out.f, [[end, `${end}\n${STEADY}\nreflectedLight.indirectSpecular *= kGain;`]]);
  }
  return out;
}

/** Appends descriptors to the slot table and returns how to attach the shader variant. */
export function sculptSetup(table: Float32Array, h: SculptHeader | undefined) {
  if (!h) return { table, attach: (_g: THREE.Group) => {} };
  const F = SLOT_TEXELS * 4, base = table.length / F, out = new Float32Array(table.length + Math.max(1, h.desc.length) * F);
  out.set(table); h.desc.forEach((d, i) => out.set(d, (base + i) * F));
  return {
    table: out,
    attach(g: THREE.Group) {
      const mesh = g.children.find((c) => c.name === 'hero') as THREE.Mesh | undefined; if (!mesh) return;
      extendMaterial(mesh.material as THREE.Material, {
        id: 'hero-sculpt-3', order: -9, uniforms: { hSculptBase: { value: base } },
        apply: (s) => { const p = patchSculpt(s.vertexShader, s.fragmentShader); s.vertexShader = p.v; s.fragmentShader = p.f; },
      });
    },
  };
}
