import { Vector2, Vector3, Vector4 } from 'three';
import type { Texture, WebGLRenderTarget, WebGLRenderer } from 'three';
import { DOME_GLSL, Pass, domeTarget } from './gpu';
import type { CloudNoise } from './noise';

/**
 * Raymarched cloud dome. The cache stores lighting-independent terms so that a fast time sweep
 * relights every pixel immediately:
 *   R sun light reaching the eye, G sky ambient, B lower (ground/city) ambient, A opacity.
 */
const MARCH = /* glsl */ `
precision highp float;
precision highp sampler3D;
in vec2 vUv; out vec4 o;
uniform sampler3D uVol;
uniform sampler2D uMap, uBlue;
uniform vec3 uLight;
uniform vec3 uOrigin;   // xz offset in km, y altitude km
uniform vec4 uParams;   // cover, overcast, rain, towers
uniform vec2 uSteps;    // view steps, light steps
uniform vec3 uEvolve;   // xy drift of the shape noise, z convection 0..1
uniform float uLod, uPhase;
${DOME_GLSL}
const float R = 6371.0;
const float MAP_KM = 64.0;
const float FAR = 34.0;
float base, cov, ovc, thrC;

vec4 weather(vec2 xz, float lod) { return textureLod(uMap, (xz + uOrigin.xz) / MAP_KM, lod); }

// x coverage, y cumulus depth km, z tower coverage, w tower depth km
vec4 column(vec2 xz, float lod) {
  vec4 m = weather(xz, lod);
  float d = length(xz);
  // keep the heaviest masses off the zenith
  float c = clamp((m.r - thrC - 0.15 * (1.0 - smoothstep(1.0, 4.5, d))) / 0.45, 0.0, 1.0);
  float depth = mix(0.55, 1.25, c) * (0.7 + 0.6 * m.b) * (0.8 + 0.5 * uEvolve.z);
  c = mix(c, 0.62 + 0.38 * clamp(m.r + m.a * 0.5, 0.0, 1.0), ovc);
  depth = mix(depth, 1.6 + m.b, ovc);
  float tower = m.g * uParams.w * smoothstep(6.0, 11.0, d);
  return vec4(c, depth, clamp(tower * 1.8, 0.0, 1.0), 4.6 * tower * (0.75 + 0.3 * uEvolve.z));
}

float density(vec2 xz, float h, vec4 col, int detail) {
  float hgt = h - base;
  bool inC = col.x > 0.02 && hgt < col.y, inT = col.z > 0.02 && hgt < col.w;
  if (hgt < 0.0 || !(inC || inT)) return 0.0;
  float hc = hgt / col.y, ht = hgt / max(col.w, 0.1);
  // envelopes: flat base, steep flanks, domed top
  float envC = inC ? mix(col.x, sqrt(col.x), 0.5) - hc * mix(0.45 + 0.5 * hc, hc, ovc) * 0.95 : -1.0;
  float envT = inT ? col.z - ht * ht * ht * 0.95 - 0.1 * ht : -1.0;
  float env = max(envC, envT);
  if (env < -0.1) return 0.0;
  float isT = smoothstep(-0.2, 0.2, envT - envC);
  float hn = mix(min(hc, 1.0), min(ht, 1.0), isT);
  vec3 q = vec3(xz.x + uOrigin.x + uEvolve.x, h + uEvolve.y, xz.y + uOrigin.z);
  vec4 n = textureLod(uVol, q / 2.8, 0.0);
  float billow = clamp(n.r * 0.8 + n.g * 0.3 - 0.05, 0.0, 1.0);
  if (col.z > 0.02) billow = mix(billow, textureLod(uVol, q / 6.0, 0.0).r * 0.7 + n.r * 0.4 - 0.05, smoothstep(0.0, 0.5, col.z));
  float lift = smoothstep(0.0, 0.6, hn);
  float carve = (1.0 - billow) * mix(0.65, 0.95, lift) * mix(1.0, 0.55, ovc);
  float s = (env - carve + 0.27) * mix(2.4, 1.6, ovc);
  if (s <= 0.0) return 0.0;
  s = min(s, 1.0);
  if (detail > 0) {
    vec4 e = textureLod(uVol, q / 1.1 + 0.37, 0.0);
    float er = (1.0 - e.r) * 0.6 + (1.0 - e.g) * 0.4;
    // calm underside, round lobes above
    er = mix(0.45, er, smoothstep(0.0, 0.25, hn));
    s = clamp((s - er * mix(0.6, 0.35, ovc) * mix(0.8, 1.0, lift)) * 2.4, 0.0, 1.0);
  } else if (detail < 0) return step(0.02, s);
  else s = clamp((s - 0.25) * 1.2, 0.0, 1.0);
  // crisp flat base
  return min(s, 1.0) * smoothstep(0.0, mix(0.06, 0.12, ovc), hn);
}

float sphereHit(float y0, float dy, float alt) {
  float b = (R + y0) * dy;
  return -b + sqrt(max(b * b - (y0 - alt) * (2.0 * R + y0 + alt), 0.0));
}
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
float heightAt(vec3 p, float y0) { return y0 + p.y + dot(p.xz, p.xz) / (2.0 * R); }

void main() {
  cov = uParams.x; ovc = uParams.y;
  // Clear weather keeps only a few high wisps.
  thrC = mix(1.45, 0.9 - 0.82 * cov - 0.3 * smoothstep(0.75, 1.0, cov), smoothstep(0.14, 0.28, cov));
  base = mix(1.1, 0.75, max(ovc * 0.6, uParams.z));
  float topH = base + (uParams.w > 0.01 ? 5.3 : mix(2.3, 2.7, ovc));
  vec3 dir = srDomeDir(vUv);
  float y0 = min(uOrigin.y, base - 0.1);
  ivec2 ip = ivec2(gl_FragCoord.xy) & 63;
  float jit = fract(texelFetch(uBlue, ip, 0).r + uPhase * 0.618034);
  float mu = dot(dir, uLight);
  float ph0 = min(mix(hg(mu, 0.65), hg(mu, -0.3), 0.45), 2.6);
  float ph1 = mix(hg(mu, 0.3), 1.0, 0.6);
  float sigma = mix(22.0, 12.0, ovc);
  vec3 acc = vec3(0.0);
  float T = 1.0, Tv = 1.0;

  float t = sphereHit(y0, dir.y, base);
  float tEnd = min(sphereHit(y0, dir.y, topH), FAR + 6.0);
  float scale = 96.0 / uSteps.x;
  t += (0.1 + t * 0.016) * scale * jit;
  int maxS = int(uSteps.x);
  bool fine = false; int empty = 0;
  bool heapless = cov <= 0.14 && ovc <= 0.0;
  if (heapless) maxS = 0;
  for (int i = 0; i < maxS; i++) {
    if (t > tEnd || T < 0.015) break;
    float coarse = (0.07 + t * 0.02) * scale * (1.0 + 1.5 * smoothstep(0.6, 1.0, float(i) / uSteps.x));
    float ds = fine ? coarse * mix(0.18, 0.3, smoothstep(2.0, 8.0, t)) : coarse;
    vec3 p = dir * t;
    float h = heightAt(p, y0);
    if (!fine && h - base > 2.4 && ovc < 0.5) ds = coarse * 2.0;
    float lod = max(log2(t / 6.0), 0.0) + uLod;
    vec4 col = column(p.xz, lod);
    if (!fine) {
      if (density(p.xz, h, col, -1) > 0.0) { fine = true; empty = 0; t = max(t - ds, 0.0) + ds * 0.3 * jit; continue; }
      t += ds; continue;
    }
    float d = density(p.xz, h, col, 1);
    if (d > 0.01 || (empty == 0 && t < 12.0)) {
      // Two extra density taps along the segment settle thin silhouettes.
      for (int k = 1; k < 3; k++) {
        vec3 q = dir * (t + ds * (float(k) / 3.0));
        d += density(q.xz, h + dir.y * ds * (float(k) / 3.0), col, 1);
      }
      d /= 3.0;
    }
    if (d > 0.01) {
      empty = 0;
      float od = 0.0, ls = 0.04, seg = 0.07 + t * 0.004;
      for (int k = 0; k < int(uSteps.y); k++) {
        vec3 q = p + uLight * (ls + seg * 0.5);
        float hq = h + uLight.y * (ls + seg * 0.5);
        if (hq < base) break;
        vec4 cq = column(q.xz, lod + float(k) * 0.5);
        od += (k == 0 ? mix(density(q.xz, hq, cq, 0), density(q.xz, hq, cq, 1), 0.4) : density(q.xz, hq, cq, 0)) * seg;
        ls += seg; seg *= 2.0;
      }
      od *= mix(31.0, 12.5, ovc);
      float powder = mix(1.0, 0.5 + 0.6 * (1.0 - exp(-od * 0.8 - 0.3)), 1.0 - max(mu, 0.0));
      float sun = exp(-od) * ph0 * powder + exp(-od * 0.25) * 0.32 * ph1 + exp(-od * 0.07) * 0.12;
      float hgt = h - base;
      float cdep = max(col.z > 0.1 ? max(col.y, col.w * 0.6) : col.y, 0.3);
      float hn = clamp(hgt / cdep, 0.0, 1.0);
      float occ = density(p.xz, h + 0.3 * cdep, col, 0);
      float amb = mix(0.28, 1.15, pow(hn, 0.7)) * (1.0 - 0.5 * occ) * (1.0 + 0.5 * (1.0 - max(col.x, col.z)) * 0.6);
      float bot = 1.0 - smoothstep(0.0, 0.9, hn);
      bot = bot * (0.75 + 0.25 * (1.0 - occ)) * 0.95 + 0.08;
      if (ovc > 0.0) {
        vec4 rm = weather(p.xz, lod);
        vec3 w = vec3(p.x + uOrigin.x, 0.5, p.z + uOrigin.z);
        float relief = textureLod(uVol, w / 7.0, 0.0).r * 0.6 + textureLod(uVol, w / 2.3, 0.0).g * 0.4 - 0.5;
        float deck = clamp(1.5 - rm.r * 0.8 + (rm.b - 0.5) * 1.0 + relief * 1.5, 0.35, 1.8);
        bot = mix(bot, 0.8 * deck, ovc); amb = mix(amb, 0.6 * deck, ovc);
      }
      float a = 1.0 - exp(-d * sigma * ds);
      // hand over to the cheap far layer
      float w8 = 1.0 - smoothstep(FAR * 0.65, FAR, t);
      acc += T * a * w8 * vec3(sun, amb, bot);
      Tv -= T * a * w8;
      T -= T * a;
    } else {
      // linger briefly after a near miss, then speed up so the march always completes
      empty++;
      ds *= empty > 8 ? 2.5 : 1.3;
      if (empty > 4 && density(p.xz, h, col, -1) <= 0.0) fine = false;
      if (empty > 16) fine = false;
    }
    t += ds;
  }

  // Cheap far layer: a coarse march through the bare column field out toward the horizon.
  // Reduced planet curvature keeps the field visible down into the haze.
  if (dir.y < 0.16 && Tv > 0.02 && !heapless) {
    const float RF = 12000.0;
    float b = RF * dir.y;
    #define FHIT(alt) (-b + sqrt(max(b * b + (alt - y0) * 2.0 * RF, 0.0)))
    float f0 = max(FHIT(base), FAR * 0.65), f1 = min(FHIT(base + 3.0), 200.0);
    float free = Tv;
    const int FN = 20;
    for (int k = 0; k < FN; k++) {
      if (free < 0.03 || f1 <= f0) break;
      float u0 = (float(k) + jit) / float(FN);
      float span = f1 - f0;
      float tf = f0 + span * u0 * (0.5 + 0.5 * u0);
      float dfs = span * (0.5 + u0) / float(FN);
      vec3 p = dir * tf;
      float hh = y0 + p.y + dot(p.xz, p.xz) / (2.0 * RF) - base;
      float lod = clamp(log2(tf / 10.0), 0.0, 5.0) + uLod;
      vec4 c4 = column(p.xz, lod);
      vec2 c = c4.w > c4.y ? c4.zw : c4.xy;
      float hn = hh / max(c.y, 0.2);
      if (c.x < 0.02 || hn > 1.0 || hn < 0.0) continue;
      float dens = clamp((c.x - hn * hn) * 2.5 - 0.2, 0.0, 1.0);
      float on = smoothstep(FAR * 0.65, FAR, tf) * (1.0 - smoothstep(120.0, 200.0, tf));
      float ahead = column(p.xz + uLight.xz * 0.6, lod + 1.0).x;
      float lit = clamp(0.5 + (c.x - ahead) * 1.2, 0.0, 1.2) * (0.3 + 0.7 * hn);
      vec3 s = vec3((0.1 + 0.6 * lit) * mix(1.0, ph1, 0.5), mix(0.3, 1.0, hn), mix(1.0, 0.3, hn));
      s = mix(s, vec3(0.1, 0.6, 0.8), ovc);
      float a = free * (1.0 - exp(-dens * dfs * 1.5)) * on;
      acc += a * s;
      free -= a;
    }
    Tv = free;
  }
  float alpha = 1.0 - Tv;
  // Sparse, soft wisps in clear weather: stretched patches sheared along the wind aloft.
  float clearW = (1.0 - smoothstep(0.16, 0.28, cov)) * smoothstep(0.0, 0.06, cov) * (1.0 - ovc);
  if (clearW > 0.0 && dir.y > 0.04 && dir.y < 0.65) {
    float hw = sphereHit(y0, dir.y, 6.0);
    vec2 w = dir.xz * hw + uOrigin.xz * 1.6;
    const vec2 ax = vec2(0.45, 0.89);
    vec2 r = vec2(dot(w, ax), dot(w, vec2(-ax.y, ax.x)));
    float ml = clamp(log2(hw / 16.0), 0.0, 4.0) + uLod;
    vec2 s = r + (vec2(textureLod(uMap, w / 160.0 + 0.21, ml + 2.0).b, textureLod(uMap, w / 160.0 + 0.63, ml + 2.0).b) - 0.5) * vec2(6.0, 2.0);
    float field = textureLod(uMap, s / vec2(120.0, 50.0) + 0.13, ml).b;
    float body = textureLod(uMap, s / vec2(90.0, 20.0) + 0.4, ml + 1.0).b;
    float fib = textureLod(uMap, s / vec2(70.0, 9.0) + 0.7, ml + 1.5).b;
    float dens = (field - 0.67) * 2.2 + (body - 0.5) * 1.3;
    float wisp = smoothstep(0.0, 0.55, dens) * clamp(0.7 + (fib - 0.5) * 1.4, 0.3, 1.1);
    // Ribbons sit above the skyline; straight overhead stays open.
    float band = smoothstep(0.04, 0.12, dir.y) * (1.0 - smoothstep(0.35, 0.65, dir.y));
    wisp = min(wisp, 1.0) * 0.45 * clearW * band;
    acc += Tv * wisp * vec3(0.45 * mix(1.0, min(ph1, 1.6), 0.5), 1.3 + 0.5 * body, 0.9);
    Tv *= 1.0 - wisp;
    alpha = 1.0 - Tv;
  }
  // thin high cirrus
  float hc = sphereHit(y0, dir.y, 11.0);
  vec2 cxz = dir.xz * hc + uOrigin.xz * 1.3 + uEvolve.xx * 3.0;
  vec4 cm = textureLod(uMap, vec2(cxz.x * 0.5 + cxz.y * 0.2, cxz.y) / 70.0, 1.0 + clamp(log2(hc / 25.0), 0.0, 5.0));
  float cir = smoothstep(0.62, 0.95, cm.a * 0.5 + cm.b * 0.7) * 0.08 * smoothstep(0.05, 0.3, cov) * (1.0 - ovc) * exp(-hc / 100.0);
  acc += Tv * cir * vec3(0.8 * mix(1.0, min(ph1, 2.5), 0.6), 0.8, 0.2);
  o = vec4(acc, alpha + Tv * cir);
}`;

// Averages fresh samples into history and lightly smooths residual sampling noise
// without crossing cloud edges.
const RESOLVE = /* glsl */ `
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uFresh, uHist;
uniform float uKeep, uSmooth;
void main() {
  ivec2 sz = textureSize(uFresh, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uFresh, p, 0);
  if (uSmooth > 0.0) {
    vec4 sum = c; float ws = 1.0;
    // With little history to lean on, lean harder on the neighbours.
    int rad = uSmooth > 1.0 ? 2 : 1;
    for (int y = -rad; y <= rad; y++) for (int x = -rad; x <= rad; x++) {
      if (x == 0 && y == 0) continue;
      ivec2 q = ivec2((p.x + x + sz.x) % sz.x, clamp(p.y + y, 0, sz.y - 1));
      vec4 n = texelFetch(uFresh, q, 0);
      vec4 df = abs(n - c);
      float w = exp(-(df.a * mix(2.5, 5.0, c.a * c.a) + df.r * 1.2 + df.g * 3.0) / uSmooth)
        * (rad > 1 ? exp(-0.4 * float(x * x + y * y)) : (x != 0 && y != 0 ? 0.5 : 1.0) * uSmooth);
      sum += n * w; ws += w;
    }
    c = sum / ws;
  }
  if (uKeep > 0.0) c = mix(c, texelFetch(uHist, p, 0), uKeep);
  o = c;
}`;

export interface CloudInput {
  light: [number, number, number];
  offset: [number, number];
  evolve: [number, number, number];
  cover: number; overcast: number; rain: number;
}

const clone = (i: CloudInput): CloudInput => ({ ...i, light: [...i.light], offset: [...i.offset], evolve: [...i.evolve] });
const dist = (a: number[], b: number[]) => a.reduce((s, v, k) => s + Math.abs(v - b[k]!), 0);

/**
 * `work` is filled one strip per frame with frozen inputs and a new jitter phase. When done it
 * is resolved with history into a new key; the composite crossfades between the last two keys.
 */
export class CloudDome {
  private march;
  private resolveP;
  private from: WebGLRenderTarget;
  private to: WebGLRenderTarget;
  private work: WebGLRenderTarget;
  private strip = 0;
  private phase = 0;
  private last: CloudInput | null = null;
  private settled = false;
  private idle = 0;
  private keep = 0;
  private rate = 1;
  private skip = 0;
  private batch = 1;
  blend = 1;

  constructor(private r: WebGLRenderer, noise: CloudNoise, w: number, h: number, private strips: number, steps: [number, number], private stillSamples = 4) {
    this.from = domeTarget(w, h); this.to = domeTarget(w, h); this.work = domeTarget(w, h);
    this.march = new Pass(MARCH, {
      uVol: { value: noise.volume.texture as Texture }, uMap: { value: noise.map.texture }, uBlue: { value: noise.blue },
      uLight: { value: new Vector3() }, uOrigin: { value: new Vector3() }, uEvolve: { value: new Vector3() },
      uParams: { value: new Vector4() }, uSteps: { value: new Vector2(steps[0], steps[1]) },
      uLod: { value: Math.max(0, Math.log2(2048 / w)) }, uPhase: { value: 0 },
    });
    this.resolveP = new Pass(RESOLVE, {
      uFresh: { value: this.work.texture }, uHist: { value: this.work.texture }, uKeep: { value: 0 }, uSmooth: { value: 1 },
    });
  }

  get texA(): Texture { return this.from.texture; }
  get texB(): Texture { return this.to.texture; }

  private freeze(i: CloudInput) {
    const u = this.march.uniforms;
    u.uLight.value.set(...i.light);
    u.uOrigin.value.set(i.offset[0], 0.01, i.offset[1]);
    u.uEvolve.value.set(...i.evolve);
    const deck = Math.min(1, Math.max(0, (i.overcast - 0.2) / 0.55));
    const towers = Math.min(1, Math.max(0, (i.cover - 0.15) / 0.2)) * (1 - deck);
    u.uParams.value.set(i.cover, deck, i.rain, towers);
    this.last = clone(i);
  }

  private changed(i: CloudInput): boolean {
    const l = this.last;
    if (!l) return true;
    return Math.abs(l.cover - i.cover) + Math.abs(l.overcast - i.overcast) + Math.abs(l.rain - i.rain)
      + dist(l.offset, i.offset) + dist(l.light, i.light) + dist(l.evolve, i.evolve) > 1e-4;
  }

  private jumped(i: CloudInput): boolean {
    const l = this.last;
    return !l || Math.abs(l.cover - i.cover) > 0.2 || Math.abs(l.overcast - i.overcast) > 0.2
      || dist(l.offset, i.offset) > 3 || dist(l.evolve, i.evolve) > 3;
  }

  private resolve(keep: number, smoothAmt: number) {
    const u = this.resolveP.uniforms;
    [this.from, this.to] = [this.to, this.from];
    u.uHist.value = this.from.texture; u.uKeep.value = keep; u.uSmooth.value = smoothAmt;
    this.resolveP.render(this.r, this.to);
  }

  /** Render the whole dome now, averaging several jitter phases. */
  rebuild(i: CloudInput, samples = this.stillSamples): void {
    this.freeze(i);
    this.work.scissorTest = false;
    for (let k = 0; k < samples; k++) {
      this.march.uniforms.uPhase.value = k;
      this.march.render(this.r, this.work);
      this.resolve(k / (k + 1), 1.0);
    }
    this.phase = samples;
    this.blend = 1; this.strip = 0; this.skip = 0; this.settled = true; this.idle = samples >= this.stillSamples ? 99 : samples;
  }

  /** Returns true when the visible result changed. */
  update(i: CloudInput, snap: boolean): boolean {
    if (!this.last) { this.rebuild(i); return true; }
    if (snap) {
      if (!this.settled || this.changed(i)) { this.rebuild(i); return true; }
      return false;
    }
    if (this.jumped(i)) { this.rebuild(i, 2); this.settled = false; return true; }
    if (this.strip === 0 && this.skip === 0) {
      const moving = this.changed(i);
      if (!moving && this.idle > 8) { if (this.blend < 1) { this.blend = 1; return true; } return false; }
      this.idle = moving ? 0 : this.idle + 1;
      const l = this.last!;
      const motion = dist(l.offset, i.offset) * 8 + dist(l.evolve, i.evolve) * 6 + dist(l.light, i.light) * 8 + Math.abs(l.cover - i.cover) * 30;
      // Refresh faster while clouds move quickly, so crossfades don't ghost.
      const perFrame = (motion * this.rate) / this.strips;
      this.rate = perFrame > 0.01 ? 2 : 1;
      // At a calm pace, march a wider band every fourth frame; tiled GPUs pay per pass.
      this.batch = perFrame > 0.002 ? 1 : 4;
      this.skip = 0;
      this.keep = 0.75 * Math.max(0, 1 - motion);
      this.freeze(i);
      this.march.uniforms.uPhase.value = this.phase++ % 64;
      this.settled = false;
    }
    if (++this.skip < this.batch) return false;
    this.skip = 0;
    const n = this.rate * this.batch;
    const w = this.work;
    const rows = Math.ceil(w.height / this.strips);
    w.scissor.set(0, this.strip * rows, w.width, rows * n);
    w.scissorTest = true;
    if (this.strip * rows < w.height) this.march.render(this.r, w);
    this.strip = Math.min(this.strips, this.strip + n);
    const fading = this.blend < 1;
    this.blend = Math.min(1, this.strip / this.strips);
    if (this.strip >= this.strips) {
      this.resolve(this.keep, this.keep < 0.5 ? 2.0 : 1.0);
      this.strip = 0; this.blend = 0;
      return true;
    }
    // Calm crossfades advance in four imperceptible steps.
    return fading && (this.batch === 1 || this.strip % 12 === 0);
  }

  /** Free the dome targets while something else covers them. The next update rebuilds. */
  park(): void {
    if (!this.last) return;
    this.from.dispose(); this.to.dispose(); this.work.dispose();
    this.last = null; this.settled = false;
  }

  dispose(): void { this.from.dispose(); this.to.dispose(); this.work.dispose(); this.march.dispose(); this.resolveP.dispose(); }
}
