import * as THREE from 'three';
import type { SurfaceKind } from '../../../sim/kart/types';
import { rng } from './geom';

export const KIND: Record<SurfaceKind, number> = { road: 0, kerb: 1, grass: 2, dirt: 3, sand: 4, water: 5, boostPad: 6, glidePad: 7 };
export const KIND_RAMP = 8;
export const KIND_HAZARD = 9;

/** Tileable noise: r broad fbm, g medium fbm, b fine grain, a fibrous streaks. */
function noiseData(N: number): Uint8Array {
  const R = rng(1337);
  const data = new Uint8Array(N * N * 4);
  const lattice = (p: number) => Float32Array.from({ length: p * p }, () => R());
  const chan = new Float32Array(N * N);
  const sample = (L: Float32Array, p: number, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = xi % p, x1 = (xi + 1) % p, y0 = yi % p, y1 = (yi + 1) % p;
    const a = L[y0 * p + x0], b = L[y0 * p + x1], c = L[y1 * p + x0], d = L[y1 * p + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const bases = [4, 8, 64, 16];
  const octs = [5, 5, 3, 4];
  for (let ch = 0; ch < 4; ch++) {
    chan.fill(0);
    let amp = 1;
    for (let o = 0; o < octs[ch]; o++) {
      const p = bases[ch] << o;
      const L = lattice(p);
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) chan[y * N + x] += amp * sample(L, p, (x / N) * p, ch === 3 ? (y / N) * p * 2 : (y / N) * p);
      amp *= 0.55;
    }
    if (ch === 2) for (let i = 0; i < N * N; i++) chan[i] += (R() - 0.5) * 0.9;
    // normalise around mean with fixed spread
    let m = 0;
    for (let i = 0; i < N * N; i++) m += chan[i];
    m /= N * N;
    let sd = 0;
    for (let i = 0; i < N * N; i++) sd += (chan[i] - m) ** 2;
    sd = Math.sqrt(sd / (N * N)) || 1;
    for (let i = 0; i < N * N; i++) {
      const v = 0.5 + (chan[i] - m) / (sd * 5.5);
      data[i * 4 + ch] = Math.max(0, Math.min(255, Math.round(v * 255)));
    }
  }
  return data;
}

let cachedNoise: { N: number; data: Uint8Array } | null = null;

export function makeNoise(N = 512): THREE.DataTexture {
  if (!cachedNoise || cachedNoise.N !== N) cachedNoise = { N, data: noiseData(N) };
  const t = new THREE.DataTexture(cachedNoise.data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export interface SurfaceUniforms {
  uNoise: { value: THREE.Texture };
  uTime: { value: number };
  /** x start s (relative, in marker coords), y half width, z loop length */
  uStart: { value: THREE.Vector4 };
  uGrid: { value: THREE.Vector4[] };
  uGridN: { value: number };
  uGridBox: { value: THREE.Vector4 };
}
export const MAX_GRID = 16;

const COMMON = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
varying vec3 vWPos;
varying vec4 vA;
varying vec4 vB;
varying vec4 vC;
varying vec3 vWNrm;
float aaLine(float d, float w, float aa) { return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
float aaStep(float e, float x, float aa) { return smoothstep(e - aa, e + aa, x); }
// Filtered square wave, 50% duty, period 1.
float stripe(float x) {
  float w = max(fwidth(x), 1e-4);
  vec2 a = fract((x + vec2(-0.5, 0.5) * w)) ;
  vec2 b = floor(x + vec2(-0.5, 0.5) * w) * 0.5 + min(a, 0.5);
  return (b.y - b.x) / w;
}
float checker(vec2 p) {
  vec2 w = max(fwidth(p), vec2(1e-4));
  vec2 i = 2.0 * (abs(fract((p - 0.5 * w) * 0.5) - 0.5) - abs(fract((p + 0.5 * w) * 0.5) - 0.5)) / w;
  return 0.5 - 0.5 * i.x * i.y;
}
vec3 bumpN(vec3 n, float h) {
  vec3 dx = dFdx(vWPos), dy = dFdy(vWPos);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
`;

const VERT_PARS = `attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; varying vec4 vC; varying vec4 vA; varying vec4 vB; varying vec3 vWPos; varying vec3 vWNrm;`;

function patch(mat: THREE.MeshStandardMaterial, key: string, uniforms: Record<string, THREE.IUniform>, pars: string, body: string): THREE.MeshStandardMaterial {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vA = aA; vB = aB; vC = aC; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sRough = roughness; float sH = 0.0; vec3 sEmis = vec3(0.0); float sMetal = 0.0;
        { ${body} }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(metalness, sMetal);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(bumpN(normalize(vWNrm), sH), 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sEmis;');
  };
  return mat;
}

/**
 * aA = (lateral m, along m, half width, kind + 16 * layer) layer 0 shoulder/plain, 1 side road, 2 main road.
 * aB = (kerb left, kerb right, racing line, unused); ramps: aB.x = length.
 * aC = (open left edge, open right edge, |lateral| of outer edge, distance to gap lip).
 */
export function surfaceMaterial(u: SurfaceUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: false });
  return patch(mat, 'gb-surface', u as unknown as Record<string, THREE.IUniform>, /* glsl */ `
uniform vec4 uStart;
uniform vec4 uGrid[${MAX_GRID}];
uniform int uGridN;
uniform vec4 uGridBox;`, /* glsl */ `
  float code = floor(vA.w + 0.5);
  float fl = floor(code / 16.0);
  float kind = code - fl * 16.0;
  float lat = vA.x, s = vA.y, hw = vA.z;
  vec2 wp = vWPos.xz;
  vec4 n1 = texture2D(uNoise, wp * 0.021);
  vec4 n2 = texture2D(uNoise, wp * 0.137 + 0.31);
  vec4 n3 = texture2D(uNoise, wp * 0.71);
    float aa = max(fwidth(lat), 1e-3);
  float aas = max(fwidth(s), 1e-3);
  float dist = length(vViewPosition);
  float nearF = 1.0 - smoothstep(15.0, 60.0, dist);
  vec4 n4 = texture2D(uNoise, wp * 2.3 + 0.7);
  vec3 col; 
  float paint = 0.0;
  vec3 pcol = vec3(0.62, 0.61, 0.58);
  float grain = (n3.b - 0.5) * 0.6 + (n4.b - 0.5) * 0.6;

  if (kind < 0.5) {
    // asphalt
    float wear = 0.0;
    if (fl > 0.5) {
      float wander = vB.z; // racing line lateral
      float wq = (lat - wander) / max(hw * 0.35, 1.5);
      wear = exp(-wq * wq);
    }
    col = vec3(0.068, 0.066, 0.064);
    col *= 0.82 + 0.36 * n1.r + 0.24 * (n2.g - 0.5);
    col *= 1.0 + grain * 0.9;
    // paving seams and repair patches
    float seam = aaLine(fract(lat / 4.7 + 0.13) - 0.5, 0.004, aa / 4.7) * step(0.5, abs(lat));
    vec2 pc = vec2(lat / 2.3, s / 7.0);
    vec2 pid = floor(pc);
    float ph = fract(sin(dot(pid, vec2(12.9898, 78.233))) * 43758.5453);
    vec2 pf = abs(fract(pc) - 0.5);
    float patchM = step(0.93, ph) * (1.0 - aaStep(0.36 + (ph - 0.93), max(pf.x, pf.y) + (n2.g - 0.5) * 0.06, 0.01));
    col *= 1.0 - 0.22 * patchM;
    col *= 1.0 - 0.2 * seam;
    float trackN = n3.g;
    col *= 1.0 - wear * (0.16 + 0.1 * trackN);
    float edgeDust = smoothstep(hw - 2.5, hw, abs(lat)) * step(0.5, fl);
    col = mix(col, col * vec3(1.5, 1.35, 1.2), edgeDust * (0.4 + 0.6 * n2.r));
    sRough = 0.9 + 0.12 * (n1.g - 0.5) + 0.1 * (n2.r - 0.5) - wear * (0.08 + 0.05 * trackN) - patchM * 0.04 + grain * 0.1;
    sH = (n4.b + n3.b * 0.7) * 0.004 * nearF;

    if (fl > 0.5 && fl < 2.5) {
      float edge = aaLine(abs(lat) - (hw - 0.55), 0.14, aa);
      // dashed lane lines on wide roads, a single centre line otherwise
      float lanes = aaLine(abs(lat) - hw * 0.34, 0.08, aa);
      float wide = step(7.0, hw);
      float lane = mix(aaLine(lat, 0.08, aa), lanes, wide) * stripe(s / 12.0);
      float mask = 1.0;
      if (fl > 1.5) {
        float ds = s - uStart.x;
        ds = mod(ds + uStart.z * 0.5, uStart.z) - uStart.z * 0.5;
        // grid
        if (ds > uGridBox.x && ds < uGridBox.y) {
          mask = 0.0;
          for (int i = 0; i < ${MAX_GRID}; i++) {
            if (i >= uGridN) break;
            vec2 g = vec2(lat - uGrid[i].y, ds - uGrid[i].x);
            float inW = aaLine(g.x, 1.25, aa);
            float front = aaLine(g.y - 1.5, 0.09, aas) * inW;
            float sides = aaLine(abs(g.x) - 1.16, 0.09, aa) * aaLine(g.y - 0.75, 0.84, aas);
            paint = max(paint, max(front, sides));
          }
        }
        float startM = aaLine(ds, 0.9, aas) * step(abs(lat), hw - 0.7);
        if (startM > 0.0) {
          float c = checker(vec2(lat, ds) / 0.6);
          col = mix(col, mix(vec3(0.02), pcol, c), startM * 0.95);
          sRough = mix(sRough, 0.6, startM);
        }
      }
      paint = max(paint, max(edge, lane * mask * 0.8));
    }
    float pw = paint * (0.7 + 0.3 * smoothstep(0.3, 0.6, n2.g + grain * 0.5)) * (1.0 - wear * 0.2);
    col = mix(col, pcol * (0.9 + grain * 0.4), pw);
    sRough = mix(sRough, 0.62, pw);

    // kerbs
    float k = lat > 0.0 ? vB.x : vB.y;
    if (k > 0.001 && fl > 0.5) {
      float kw = 1.5 * k;
      float km = aaStep(hw - kw, abs(lat), aa);
      float st = stripe(s / 4.0);
      float inner = (abs(lat) - (hw - kw)) / max(kw, 0.01);
      vec3 kc = mix(vec3(0.55, 0.54, 0.51), vec3(0.42, 0.045, 0.03), st) * (0.85 + grain * 0.5 + (n2.g - 0.5) * 0.3);
      float rib = sin(s * 9.0) * 0.5 + 0.5;
      kc *= mix(1.0, 0.88 + 0.16 * rib, nearF) * mix(0.75, 1.0, smoothstep(0.0, 0.12, inner));
      col = mix(col, kc, km);
      sRough = mix(sRough, 0.58, km);
      sH = mix(sH, rib * 0.012 * nearF, km);
    }
  } else if (kind < 1.5) {
    float st = stripe((s + lat * 0.5) / 3.0);
    col = mix(vec3(0.52, 0.51, 0.48), vec3(0.4, 0.045, 0.03), st) * (0.9 + grain * 0.5);
    sRough = 0.6;
  } else if (kind < 2.5) {
    // grass
    float fib = texture2D(uNoise, wp * 1.7).a + n4.r - 1.0;
    vec3 g1 = vec3(0.040, 0.085, 0.020), g2 = vec3(0.085, 0.125, 0.030), dry = vec3(0.14, 0.12, 0.05);
    col = mix(g1, g2, smoothstep(0.3, 0.7, n1.r * 0.6 + n2.g * 0.4));
    col = mix(col, dry, smoothstep(0.6, 0.85, n1.g) * 0.6);
    float mow = stripe(s / 10.0);
    col *= 0.92 + 0.14 * mow;
    col *= 1.0 + fib * 0.8 + grain * 0.9;
    sRough = 0.95; sH = (fib + grain) * 0.02 * nearF;
  } else if (kind < 3.5) {
    // dirt
    float ruts = texture2D(uNoise, vec2(s * 0.012, lat * 0.4)).a;
    col = mix(vec3(0.13, 0.075, 0.042), vec3(0.21, 0.135, 0.08), smoothstep(0.25, 0.75, n1.g * 0.5 + n2.r * 0.5));
    col *= 0.8 + 0.4 * ruts;
    float pebble = smoothstep(0.66, 0.72, n3.b) * smoothstep(0.4, 0.6, n2.g);
    col = mix(col, vec3(0.26, 0.23, 0.2), pebble * 0.6);
    col *= 1.0 + grain * 0.8;
    sRough = 0.97 - 0.1 * ruts; sH = (ruts * 0.08 + n2.g * 0.08 + n3.b * 0.02) * nearF;
  } else if (kind < 4.5) {
    // sand
    float rake = sin((lat + (n1.r - 0.5) * 1.5) * 14.0) * (1.0 - smoothstep(0.08, 0.25, aa));
    col = mix(vec3(0.40, 0.31, 0.20), vec3(0.50, 0.41, 0.28), smoothstep(0.3, 0.7, n1.r));
    col *= 0.93 + 0.14 * n2.g + rake * 0.06;
    col *= 1.0 + grain * 0.45;
    col = mix(col, col * 0.75, smoothstep(0.62, 0.8, n3.r * 0.5 + n2.r * 0.5));
    sRough = 1.0; sH = (rake * 0.006 + n2.g * 0.1 + grain * 0.004) * nearF;
  } else if (kind < 7.5) {
    vec3 c = kind > 6.5 ? vec3(0.05, 0.6, 1.0) : vec3(1.0, 0.42, 0.04);
    float ch = stripe((s + abs(lat) * 0.4 - uTime * 8.0) / 1.5);
    col = mix(vec3(0.03), c * 0.4, ch);
    sEmis = c * ch;
  } else if (kind < 8.5) {
    // ramp: bold chevrons. vB.x = ramp length
    float rep = max(1.0, floor(hw * 2.0 / 7.0 + 0.5));
    float cw = 2.0 * hw / rep;
    float lx = (fract((lat / hw * 0.5 + 0.5) * rep) - 0.5) * cw;
    float per = clamp(vB.x / 4.0, 2.0, 4.0);
    float ch = stripe((s + abs(lx) * 0.8) / per);
    col = mix(vec3(0.03, 0.06, 0.11), vec3(0.72, 0.55, 0.08), ch) * (0.92 + grain * 0.3 + (n2.g - 0.5) * 0.2);
    float border = max(aaStep(hw - 0.4, abs(lat), aa), aaStep(vB.x - 0.5, s, aas));
    col = mix(col, vec3(0.6, 0.6, 0.58), border);
    sEmis = vec3(0.72, 0.5, 0.06) * ch * 0.1;
    sRough = 0.8;
  } else if (kind > 9.5) {
    // concrete apron
    vec2 pj = abs(fract(vec2(lat, s) / 4.0) - 0.5);
    float joint = max(aaStep(0.49, pj.x, aa / 4.0), aaStep(0.49, pj.y, aas / 4.0));
    col = vec3(0.17, 0.165, 0.16) * (0.9 + 0.2 * n1.r + 0.12 * (n2.g - 0.5) + grain * 0.5) * (1.0 - 0.4 * joint);
    float stripeE = aaLine(abs(lat) - hw - 0.6, 0.3, aa) * stripe((s + abs(lat)) / 2.0);
    col = mix(col, vec3(0.5, 0.36, 0.05), stripeE * 0.8);
    sRough = 0.85;
  } else {
    vec2 hp = abs(vWNrm.y) > 0.7 ? vec2(lat, s) : vec2(lat + s, vWPos.y);
    col = mix(vec3(0.03), vec3(0.62, 0.36, 0.02), stripe((hp.x + hp.y) / 1.6)) * (0.9 + grain * 0.4);
    sRough = 0.6;
  }
  // vC = (open edge left, open edge right, distance from road edge ratio 0..1 on shoulders, dist to gap lip)
  if (kind < 4.5) {
    float open = lat > 0.0 ? vC.x : vC.y;
    float toEdge = vC.z - abs(lat);
    if (fl < 0.5) {
      col *= mix(0.62, 1.0, smoothstep(0.0, 1.8, toEdge));
      col *= mix(0.8, 1.0, smoothstep(0.0, 0.5, abs(lat) - hw));
    }
    vec3 hz = vec3(0.62, 0.35, 0.02) * (0.9 + grain * 0.4);
    if (open > 0.01) {
      float m = (1.0 - aaStep(1.3, toEdge, aa)) * open;
      col = mix(col, mix(vec3(0.025), hz, stripe((s + toEdge) / 2.4)), m);
      sRough = mix(sRough, 0.65, m);
    }
    if (vC.w < 4.0) {
      float m = 1.0 - aaStep(3.0, vC.w, aas);
      col = mix(col, mix(vec3(0.025), hz, stripe((lat + s) / 2.4)), m);
    }
  }
  diffuseColor.rgb = col;`);
}

/** Vertex-coloured concrete/paint with world-space grime. aA.x = panel joint strength. */
export function structureMaterial(u: SurfaceUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, vertexColors: true });
  return patch(mat, 'gb-struct', { uNoise: u.uNoise, uTime: u.uTime }, '', /* glsl */ `
    vec3 n = abs(normalize(vWNrm));
    vec2 p = n.y > 0.7 ? vWPos.xz : (n.x > n.z ? vWPos.zy : vWPos.xy);
    vec4 a = texture2D(uNoise, p * 0.045);
    vec4 b = texture2D(uNoise, p * 0.31);
    float streak = texture2D(uNoise, vec2(p.y * 0.02, p.x * 0.3)).a;
    diffuseColor.rgb *= 0.86 + 0.28 * a.r + 0.16 * (b.g - 0.5) + 0.2 * (b.b - 0.5);
    if (vA.x > 0.0) {
      vec2 j = abs(fract(p / vec2(4.0, 2.0)) - 0.5);
      float aa = max(fwidth(p.x), 1e-3) * 0.25;
      float joint = max(aaStep(0.49, j.x, aa), aaStep(0.48, j.y, aa * 2.0));
      diffuseColor.rgb *= 1.0 - 0.35 * joint * vA.x;
      diffuseColor.rgb *= mix(1.0, 0.75 + 0.4 * streak, vA.x * (1.0 - step(0.7, n.y)));
    }
    sRough = vA.y > 0.0 ? vA.y : 0.85;
    sMetal = vA.z;
    sEmis = diffuseColor.rgb * vA.w;`);
}

/** See-through catch netting. */
export function fenceMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.7, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <color_fragment>', `
      vec2 q = vec2(vF.x + vF.y, vF.x - vF.y) * 2.5;
      vec2 fw = fwidth(q);
      vec2 g = abs(fract(q) - 0.5);
      vec2 wire = smoothstep(0.44 - fw, 0.44 + fw, g);
      float cov = mix(max(wire.x, wire.y), 0.22, smoothstep(0.15, 0.5, max(fw.x, fw.y)));
      float cable = 1.0 - smoothstep(0.0, 0.03 + fw.x * 0.4, abs(fract(vF.y * 1.4) - 0.5) / 1.4);
      float top = 1.0 - smoothstep(0.05, 0.07 + fw.x * 0.4, -vF.y);
      diffuseColor.a = clamp(max(cov * 0.3 + cable * 0.4, top), 0.0, 0.85);
      if (length(vViewPosition) > 400.0) discard;`);
  };
  return m;
}
