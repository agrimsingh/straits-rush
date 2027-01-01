import { FIELD_ADOPT } from '../../../../render/lighting/step/night-field/api';
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import { beamGain, movingLoop, withLoop } from '../../stretch/light';
import type { V } from '../../stretch/dress/geo';
import type { Field } from './light';
import { ASSETS, SPAN } from './plan';

/** Height of our surface over the route. The kit's own surface sits at 0.03 and is cut away beneath. */
export const LIFT = 0.03;
const HALF = 10;
export const KARTS = 4;

/** Packed scans: G relative albedo (sRGB of 0.25 = mean), B and R tangent normal. */
export async function loadScans(hi: boolean): Promise<THREE.DataArrayTexture> {
  const buf = await assetIO.read(`${ASSETS}scans-${hi ? 1024 : 512}.jpg`);
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const n = bmp.width, cv = document.createElement('canvas');
  cv.width = n; cv.height = bmp.height;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const px = new Uint8Array(g.getImageData(0, 0, n, bmp.height).data.buffer);
  bmp.close();
  const t = new THREE.DataArrayTexture(px, n, n, 4);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = hi ? 16 : 8; t.needsUpdate = true;
  return t;
}

export function roadGeometry(t: Track, step: number) {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], a: number[] = [], idx: number[] = [];
  const rows = Math.ceil((SPAN.s1 - SPAN.s0) / step), cols = 8, f = t.frameAt(0, SPAN.s0);
  for (let r = 0; r <= rows; r++) {
    const s = SPAN.s0 + ((SPAN.s1 - SPAN.s0) * r) / rows;
    t.frameAt(0, s, f);
    const q = t.sampleAt(0, s).normal, line = t.lineOffset(0, s);
    for (let c = 0; c <= cols; c++) {
      const d = f.hw + 0.1 - ((2 * f.hw + 0.2) * c) / cols;
      pos.push(f.x + f.fz * d, f.y + f.g * d + LIFT, f.z - f.fx * d);
      nrm.push(q.x, q.y, q.z); uv.push(d, s); a.push(f.hw, line, f.fx, f.fz);
    }
    if (r < rows) for (let c = 0; c < cols; c++) { const i = r * (cols + 1) + c, j = i + cols + 1; idx.push(i, i + 1, j + 1, i, j + 1, j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('eA', new THREE.Float32BufferAttribute(a, 4));
  g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** Baked irradiance in route space, stored as sqrt(e / 4). */
function bakeLight(t: Track, field: Field) {
  const W = 384, H = 40, data = new Uint8Array(W * H * 4), o: V = [0, 0, 0], f = t.frameAt(0, SPAN.s0);
  for (let i = 0; i < W; i++) {
    t.frameAt(0, SPAN.s0 + ((i + 0.5) / W) * (SPAN.s1 - SPAN.s0), f);
    for (let j = 0; j < H; j++) {
      const d = (((j + 0.5) / H) * 2 - 1) * HALF;
      field.eval(f.x + f.fz * d, f.y, f.z - f.fx * d, 0, 1, 0, o, 0);
      const k = (j * W + i) * 4;
      for (let c = 0; c < 3; c++) data[k + c] = Math.min(255, Math.sqrt(o[c] / 4) * 255);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return tex;
}

/** "BUS" stretched along the lane, as painted. */
function wordTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  g.font = 'bold 100px "Arial Narrow", Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const m = g.measureText('BUS'), h = m.actualBoundingBoxAscent || 72;
  g.translate(128, 240); g.scale(232 / m.width, 224 / h);
  g.fillStyle = '#fff'; g.fillText('BUS', 0, 0);
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
  return t;
}

const axis = (ax: number, az: number, bx: number, bz: number) => { const l = Math.hypot(bx - ax, bz - az); return new THREE.Vector4(ax, az, (bx - ax) / l, (bz - az) / l); };
const F = (v: number) => v.toFixed(1);

const HEAD = /* glsl */ `
uniform highp sampler2DArray eScan; uniform sampler2D eLight; uniform sampler2D eWord; uniform sampler2D eNoise;
uniform vec4 eAve, eDrv, ePad, eTune, eLook, eEnv;
uniform vec4 eKart[${KARTS}]; uniform vec4 eKartL[${KARTS}];
varying vec2 vE; varying vec4 vEA; varying vec3 vEW;
float eH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float eBand(float d, float hw, float aa) { return clamp((min(d + aa, hw) - max(d - aa, -hw)) / (2.0 * aa), 0.0, 1.0); }
float eSq(float x) { return x * x; }
// Dashes of length on every period metres, fading to their mean coverage.
float eDash(float s, float period, float on, float aa) {
  float c = eBand(mod(s, period) - on * 0.5, on * 0.5, aa);
  return mix(c, on / period, smoothstep(period * 0.15, period * 0.5, aa));
}
vec3 eS(float l, vec2 uv, vec2 gx, vec2 gy) { vec3 t = textureGrad(eScan, vec3(uv, l), gx, gy).rgb; return vec3(pow(t.g, 2.2) * 4.0 - 1.0, t.b * 2.0 - 1.0, t.r * 2.0 - 1.0); }
vec2 eAx(vec4 a, vec2 w) { vec2 e = w - a.xy; return vec2(dot(e, a.zw), dot(e, vec2(a.w, -a.z))); }
// Shadow a kart throws from a light in direction L (toward the light).
float eKartShadow(vec3 w, vec4 k, vec3 L) {
  vec2 rel = w.xz - k.xy;
  if (dot(rel, rel) > 30.0) return 0.0;
  vec2 fw = k.zw, rt = vec2(-fw.y, fw.x);
  vec2 o = vec2(dot(rel, rt), dot(rel, fw));
  vec2 l = vec2(dot(L.xz, rt), dot(L.xz, fw)) / max(L.y, 0.25);
  l *= min(1.0, 0.9 / max(length(l), 1e-3));
  // One soft capsule swept from the chassis up to the driver.
  vec2 sw = l * 0.8; float h = clamp(dot(o, sw) / max(dot(sw, sw), 1e-3), 0.0, 1.0);
  vec2 q = o - sw * h;
  float r = length(q / mix(vec2(0.8, 1.0), vec2(0.35, 0.4), h));
  float sh = (1.0 - smoothstep(0.45, 1.15 + 0.4 * h, r)) * (1.0 - 0.55 * h);
  return sh;
}
`;

const BODY = /* glsl */ `
float eOcc = 1.0, eSun = 1.0, eGloss = 0.0; vec3 eIrr = vec3(0.0), eEmit = vec3(0.0);
{
  vec2 p = vE; float d = p.x, s = p.y, hw = vEA.x;
  vec2 fwd = normalize(vEA.zw), lft = vec2(fwd.y, -fwd.x);
  vec2 gx = dFdx(p), gy = dFdy(p);
  vec2 aa = (abs(gx) + abs(gy)) * 0.6 + 0.002;
  float aam = max(aa.x, aa.y), nearK = 1.0 - smoothstep(0.015, 0.08, aa.x);
  float edge = hw - abs(d);
  vec2 w = vEW.xz, wx = dFdx(w), wy = dFdy(w);
  vec2 wa = (abs(wx) + abs(wy)) * 0.6 + 0.002;

  vec4 n1 = textureGrad(eNoise, w / 61.0, wx / 61.0, wy / 61.0);
  vec4 n2 = textureGrad(eNoise, w / 9.7, wx / 9.7, wy / 9.7);
  vec4 n3 = textureGrad(eNoise, vec2(d / 2.2, s / 23.0), gx / vec2(2.2, 23.0), gy / vec2(2.2, 23.0));

  vec2 ave = eAx(eAve, w), drv = eAx(eDrv, w);
  // Granite forecourt between the kerb of Raffles Avenue and the kerb of Esplanade Drive.
  float court = smoothstep(-0.03, 0.03, min(ave.y - 9.0, drv.y - 9.0)) * step(s, 660.0);
  float onAve = step(ave.y, 9.0) * step(s, 560.0);

  vec3 alb; float rgh; vec2 bmp = vec2(0.0); vec2 bw = vec2(0.0);
  float white = 0.0, yellow = 0.0, red = 0.0, black = 0.0, wheel = 0.0, grit = 0.0, mot = 0.0;

  if (court < 1.0) {
    const float T0 = 1.9;
    vec3 s0 = eS(0.0, p / T0, gx / T0, gy / T0);
    #ifdef E_RICH
    vec2 r1 = vec2(p.y, -p.x) / 2.7 + 0.37;
    vec3 s1 = eS(0.0, r1, vec2(gx.y, -gx.x) / 2.7, vec2(gy.y, -gy.x) / 2.7);
    s0 = mix(s0, s1, smoothstep(0.4, 0.6, n2.r));
    #endif
    grit = clamp(s0.x, -0.7, 1.0);
    mot = clamp(eS(1.0, p / 5.3 + 0.2, gx / 5.3, gy / 5.3).x, -0.8, 1.0);
    float big = pow(textureLod(eScan, vec3(p / vec2(16.0, 40.0), 2.0), 4.0).g, 2.2) * 4.0 - 1.0;
    alb = vec3(1.0, 0.995, 1.0) * eTune.x * max(0.35, 1.0 + (grit * 0.75 + mot * 0.35 + big * 0.7) * eTune.y);
    alb *= 0.9 + 0.2 * n1.r;
    rgh = 0.86 + (n2.g - 0.5) * 0.1;
    bmp = s0.yz * eTune.z;

    if (onAve > 0.5) {
      // Raffles Avenue crosses the route here: its own lanes, in its own frame.
      float u = ave.y + 10.0, lw = 3.4, k = floor(u / lw + 0.5);
      float inside = step(abs(ave.y), 8.6);
      float dl = (u - k * lw);
      white = eBand(dl, 0.06, wa.x) * eDash(ave.x, 4.0, 2.0, wa.x) * step(0.5, k) * step(k, 5.5) * inside;
      float lc = (fract(u / lw) - 0.5) * lw;
      wheel = exp(-eSq((abs(lc) - 0.85) / 0.35)) * inside;
      yellow = max(eBand(ave.y - 8.2, 0.05, wa.x), eBand(ave.y - 8.45, 0.05, wa.x));
    } else if (s < ${F(SPAN.lanes)}) {
      // White edge lines lead through the bend onto Esplanade Drive.
      white = eBand(edge - 1.3, 0.08, aa.x) * step(${F(SPAN.drive - 20)}, s);
      // Short guide dashes carry the lanes of Esplanade Drive through the bend.
      float lw = (2.0 * hw - 1.1) / 5.0, u = (hw - 0.7) - d, k = floor(u / lw + 0.5);
      float guide = eBand(u - k * lw, 0.06, aa.x) * eDash(s, 4.0, 1.5, aa.y) * step(1.5, k) * step(k, 4.5) * step(${F(SPAN.drive + 2)}, s);
      white = max(white, guide * 0.85);
      float lc = (fract(u / lw) - 0.5) * lw;
      wheel = exp(-eSq((abs(lc) - 0.9) / 0.38)) * step(${F(SPAN.drive)}, s);
    } else {
      // Esplanade Drive: five lanes, the bus lane on the left.
      float span = 2.0 * hw - 1.1, lw = span / 5.0;
      float u = (hw - 0.7) - d;            // metres from the left edge line
      float lane = floor(u / lw), lc = (fract(u / lw) - 0.5) * lw;
      float k = floor(u / lw + 0.5), dl = u - k * lw;
      float on = 1.0;
      float solid = step(${F(SPAN.solid)}, s), bridge = step(${F(SPAN.bridge)}, s);
      float inL = step(0.0, u) * step(u, span);
      wheel = exp(-eSq((abs(lc) - 0.9) / 0.38)) * inL * on;
      // Each lane was laid in its own pass.
      alb *= mix(1.0, 0.95 + 0.1 * eH(vec2(lane, floor((s + lane * 41.0) / 90.0))), inL * on);
      float oil = exp(-eSq(lc / 0.45)) * inL * on * (0.5 + n3.g);
      alb *= 1.0 - 0.06 * oil;
      if (k > 1.5 && k < 4.5) white = eBand(dl, 0.06, aa.x) * eDash(s, 9.0, 3.0, aa.y) * on;
      // Full-day bus lane: red beside yellow.
      float b = u - lw, dash = mix(eDash(s, 4.0, 2.0, aa.y), 1.0, solid) * on;
      yellow = eBand(b - 0.06, mix(0.08, 0.13, solid), aa.x) * dash;
      red = eBand(b + mix(0.2, 0.22, solid), 0.075, aa.x) * dash;
      // Double yellow along the left kerb, zig-zagging before the bridge.
      float zig = (1.0 - bridge) * (abs(fract(s / 3.0) - 0.5) - 0.25) * 0.6;
      float e1 = edge - 0.3 - zig * 0.6;
      if (d > 0.0) yellow = max(yellow, max(eBand(e1, 0.05, aa.x), eBand(e1 - 0.22, 0.05, aa.x)) * on);
      else white = max(white, eBand(edge - 0.4, 0.07, aa.x) * on * (1.0 - bridge));
      if (lane == 0.0) {
        // Transverse ticks and the painted word.
        float tk = mod(s - 7.0, 24.0) - 12.0;
        float tick = eBand(tk, 0.07, aa.y) * eBand(lc - lw * 0.22, lw * 0.2, aa.x) * solid;
        yellow = max(yellow, tick);
        vec2 tq = vec2(lc / 2.5 + 0.5, (s - ${F(SPAN.solid + 12)}) / 3.4);
        vec2 tq2 = vec2(lc / 2.5 + 0.5, (s - ${F(SPAN.lanes + 30)}) / 3.4);
        vec2 tgx = vec2(gx.x / -2.5, gx.y / 3.4), tgy = vec2(gy.x / -2.5, gy.y / 3.4);
        if (tq2.y > 0.0 && tq2.y < 1.0) tq = tq2;
        if (tq.x > 0.0 && tq.x < 1.0 && tq.y > 0.0 && tq.y < 1.0) yellow = max(yellow, smoothstep(0.25, 0.75, textureGrad(eWord, tq, tgx, tgy).r));
      }
      // Expansion joint where the deck begins.
      alb *= 1.0 - 0.45 * eBand(s - ${F(SPAN.bridge + 22)}, 0.04, aa.y);
    }
    wheel *= 0.65 + 0.7 * n3.r;
    alb *= 1.0 - 0.13 * wheel;
    rgh -= 0.08 * wheel;
    float wear = exp(-eSq((d - vEA.y) / 1.8));
    // Rubber laid down along the racing line through the bends.
    float bend = 1.0 - smoothstep(650.0, 700.0, s);
    float rub = exp(-eSq((abs(d - vEA.y) - 0.7) / 0.45)) * (0.4 + 1.2 * n3.r);
    alb *= 1.0 - (0.08 + 0.14 * bend) * wear * n3.b - (0.05 + 0.14 * bend) * rub;
    // Grit gathers against the kerb.
    alb = mix(alb, vec3(0.16, 0.15, 0.135) * (1.0 + grit * 0.5), (1.0 - smoothstep(0.05, 0.6, edge + (n2.b - 0.5) * 0.3)) * 0.3);
    bw = lft * bmp.x + fwd * bmp.y;
  } else { alb = vec3(0.0); rgh = 0.8; }

  if (court > 0.0) {
    // Large flamed granite slabs in running bond.
    vec2 q = drv; vec2 qx = vec2(dot(wx, eDrv.zw), dot(wx, vec2(eDrv.w, -eDrv.z))), qy = vec2(dot(wy, eDrv.zw), dot(wy, vec2(eDrv.w, -eDrv.z)));
    vec2 qa = (abs(qx) + abs(qy)) * 0.6 + 0.002;
    const vec2 C = vec2(1.2, 0.6);
    float row = floor(q.y / C.y);
    vec2 c = vec2(q.x / C.x + eH(vec2(row, 7.0)) * 0.9, q.y / C.y);
    vec2 id = floor(c), f = fract(c);
    float h = eH(id), h2 = eH(id + 17.3);
    vec2 off = vec2(h, h2) * 3.0;
    vec3 g0 = eS(3.0, q / 1.6 + off, qx / 1.6, qy / 1.6);
    float g1 = clamp(eS(0.0, q / 1.1 + off.yx, qx / 1.1, qy / 1.1).x, -0.7, 1.0);
    float fade = 1.0 - smoothstep(0.08, 0.4, max(qa.x, qa.y));
    vec3 stone = vec3(1.0, 0.975, 0.95) * eLook.w;
    stone *= mix(1.0, 0.9 + 0.2 * h, fade) * (1.0 + g0.x * 0.5 + g1 * 0.35) * (0.9 + 0.2 * n1.g) * (0.94 + 0.12 * n2.r);
    vec2 jd = (0.5 - abs(f - 0.5)) * C;
    float joint = max(eBand(jd.x, 0.005, qa.x), eBand(jd.y, 0.005, qa.y));
    stone *= 1.0 - 0.55 * joint;
    // Cast-iron drainage grates set into the paving.
    vec2 gq = vec2(mod(q.x, 14.4) - 7.2, mod(q.y + 3.0, 18.0) - 9.0);
    float grate = eBand(gq.x, 1.2, qa.x) * eBand(gq.y, 0.3, qa.y) * step(1.0, edge) * step(3.0, abs(s - ${F(SPAN.piano)}));
    if (grate > 0.0) stone = mix(stone, vec3(0.03 + 0.05 * eDash(gq.x, 0.06, 0.025, qa.x)), grate);
    // A darker border course along each side.
    float border = smoothstep(0.62, 0.58, edge);
    stone = mix(stone, stone * 0.55, border);
    float wear = exp(-eSq((d - vEA.y) / 2.0));
    stone *= 1.0 - 0.06 * wear;
    float sr = 0.72 + (h2 - 0.5) * 0.12;

    // The piano-key crossing.
    vec2 pk = vec2(d, s - ${F(SPAN.piano)});
    if (abs(pk.y) < 2.2 && abs(pk.x) < 6.3) {
      const float KW = 0.9;
      float kf = (fract(pk.x / KW) - 0.5) * KW;
      float key = eBand(kf, KW * 0.5 - 0.05, aa.x) * eBand(pk.y, 1.6, aa.y);
      float kb = floor(pk.x / KW + 0.5), kd = pk.x - kb * KW, o7 = mod(kb, 7.0);
      float hasB = (o7 == 0.0 || o7 == 3.0) ? 0.0 : 1.0;
      hasB *= step(abs(kb * KW), 6.0);
      float bk = hasB * eBand(kd, 0.27, aa.x) * eBand(pk.y - 0.55, 1.05, aa.y);
      float gap = hasB * eBand(kd, 0.32, aa.x) * eBand(pk.y - 0.55, 1.1, aa.y);
      white = key * (1.0 - gap); black = bk;
      float stud = 1.0 - smoothstep(0.05, 0.07, length(vec2(mod(pk.x, 1.8) - 0.9, abs(pk.y) - 1.8)));
      stone = mix(stone, vec3(0.05), stud);
      eEmit += vec3(1.0, 0.8, 0.55) * stud * 3.0 * eEnv.x;
    }
    grit = mix(grit, g1, court);
    alb = mix(alb, stone, court); rgh = mix(rgh, sr, court);
    bw = mix(bw, (eDrv.zw * g0.y + vec2(eDrv.w, -eDrv.z) * g0.z) * 0.15, court);
  }

  // Thermoplastic, lightly worn.
  float tot = white + yellow + red + black;
  if (tot > 0.001) {
    float chip = smoothstep(-0.1, 0.35, 0.62 - grit * 0.6 * nearK - mot * 0.8 - (n2.a - 0.5) * 0.6 - wheel * 0.2);
    float cover = (0.72 + 0.28 * chip) * (0.9 + 0.1 * n1.b);
    vec3 pc = (white * vec3(0.6, 0.595, 0.58) * (1.0 - 0.2 * eEnv.x) + yellow * vec3(0.62, 0.4, 0.06) + red * vec3(0.42, 0.075, 0.065) + black * vec3(0.018)) / tot;
    float pk = clamp(tot, 0.0, 1.0) * cover;
    alb = mix(alb, pc * (1.0 + grit * 0.15), pk);
    rgh = mix(rgh, 0.68, pk); bw *= 1.0 - 0.6 * pk;
  }

  // Boost pad: chevrons set into a dark inlay.
  vec2 bp = vec2(d - ePad.x, s - ePad.y);
  vec2 be = ePad.zw - abs(bp);
  if (min(be.x, be.y) > -0.1) {
    float inn = smoothstep(0.0, aa.x, min(be.x, be.y));
    float rim = eBand(min(be.x, be.y) - 0.12, 0.05, aam);
    float cv = mod(bp.y + abs(bp.x) * 0.8, 2.0) - 1.0;
    float ch = eBand(cv, 0.28, aam) * step(0.45, min(be.x, be.y));
    float pulse = 0.65 + 0.35 * sin(bp.y * 1.2 - eEnv.z * 7.0);
    vec3 tint = vec3(0.12, 0.62, 0.55);
    alb = mix(alb, mix(vec3(0.05) * (1.0 + grit * 0.4), tint * 0.6, max(ch, rim)), inn);
    rgh = mix(rgh, 0.6, inn);
    eEmit += tint * (ch * pulse + rim * 0.5) * inn * mix(0.25, 0.45, eEnv.x);
  }

  eOcc = mix(0.62, 1.0, smoothstep(0.0, 0.9, edge));
  eGloss = clamp(0.35 + wheel * 0.5 + (n1.a - 0.5) * 0.5, 0.0, 1.0);

  vec3 L = textureLod(eLight, vec2((s - ${F(SPAN.s0)}) / ${F(SPAN.s1 - SPAN.s0)}, d / ${F(HALF)} * 0.5 + 0.5), 0.0).rgb;
  // Pale granite takes less of the floodlight than asphalt.
  eIrr = L * L * 4.0 * eLook.z * eEnv.x * mix(1.0, 0.5, court);

  // Karts shade the ground around them.
  for (int i = 0; i < ${KARTS}; i++) {
    vec4 k = eKart[i]; if (k.z == 0.0 && k.w == 0.0) continue;
    vec2 rel = w - k.xy; float r2 = dot(rel, rel); if (r2 > 30.0) continue;
    if (eEnv.x > 0.01) {
      vec3 toL = eKartL[i].xyz - vEW;
      eIrr *= 1.0 - 0.6 * eKartL[i].w * eKartShadow(vEW, k, normalize(toL));
    }
    #ifdef SR_LIT
    eSun *= 1.0 - eEnv.w * eKartShadow(vEW, k, srLightDir);
    #endif
  }

  vec3 N = normalize(vDN_PLACEHOLDER);
  diffuseColor.rgb = alb; roughnessFactor = clamp(rgh, 0.4, 1.0); metalnessFactor = 0.0;
  normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
  totalEmissiveRadiance = eEmit;
  #ifdef SR_LIT
  srAO = eOcc; srSurfaceHeight = clamp(0.5 + grit, 0.0, 1.0); srWetMask = 0.8; srPuddleMask = 0.3;
  srLocalIrradiance = eIrr; srOwnFixtures = 1.0;
  #endif
}
`.replace('vDN_PLACEHOLDER', 'transpose(mat3(viewMatrix)) * normal + vec3(bw.x, 0.0, bw.y)');

const AFTER = /* glsl */ `
{
  float day = 1.0 - eEnv.x;
  reflectedLight.directDiffuse *= eSun * mix(1.0, eLook.y, day);
  reflectedLight.directSpecular *= eSun * 0.6;
  reflectedLight.indirectDiffuse *= mix(0.8, eLook.x, day);
  reflectedLight.indirectSpecular *= mix(0.7, 0.6, day);
  // A faint sheen of the lamps along the wheel paths.
  vec3 V = normalize(vViewPosition);
  float graze = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 4.0);
  reflectedLight.indirectSpecular += eIrr * graze * eGloss * eTune.w;
}
`;

export interface RoadLook { material: THREE.MeshStandardMaterial; u: Record<string, THREE.IUniform>; dispose(): void }

export function roadMaterial(t: Track, scans: THREE.Texture, noise: THREE.Texture, field: Field, hi: boolean): RoadLook {
  const light = bakeLight(t, field), word = wordTexture();
  const pad = t.data.pads.find((p) => p.path === 0 && p.s > SPAN.s0 && p.s < SPAN.s1);
  const u: Record<string, THREE.IUniform> = {
    eScan: { value: scans }, eLight: { value: light }, eWord: { value: word }, eNoise: { value: noise },
    eAve: { value: axis(293.2, -858.2, 260.4, -888.4) }, eDrv: { value: axis(194.9, -847.3, 176.8, -778.9) },
    ePad: { value: pad ? new THREE.Vector4(pad.offset, pad.s, pad.width / 2, pad.length / 2) : new THREE.Vector4(0, -100, 0, 0) },
    /** albedo, grain contrast, relief, night sheen */
    eTune: { value: new THREE.Vector4(0.09, 1.1, 0.14, 0.04) },
    /** day fill, day sun, night gain, granite albedo */
    eLook: { value: new THREE.Vector4(0.6, 1.1, 1.1, 0.15) },
    /** lamps on, 1/exposure, time, sun shadow under karts */
    eEnv: { value: new THREE.Vector4(0, 1, 0, 0) },
    eKart: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) },
    eKartL: { value: Array.from({ length: KARTS }, () => new THREE.Vector4()) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'esplanade-road'; m.userData.pbr = 'own';
  extendMaterial(m, {
    id: `esplanade-road-${hi ? 1 : 0}`, uniforms: u,
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 eA; varying vec2 vE; varying vec4 vEA; varying vec3 vEW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = uv; vEA = eA; vEW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      const f = s.fragmentShader.replace('#include <common>', () => `#include <common>\n${hi ? '#define E_RICH\n' : ''}${HEAD}`)
        .replace('#include <lights_physical_fragment>', () => `${BODY}\n#include <lights_physical_fragment>`)
        .replace('#include <aomap_fragment>', () => `${AFTER}\n#include <aomap_fragment>`);
      const loop = withLoop(movingLoop('0.35', false));
      s.fragmentShader = FIELD_ADOPT + beamGain(loop ? f.replace('#include <lights_fragment_begin>', () => loop) : '#define SR_NO_DIRECT\n' + f, '0.4');
    },
  });
  return { material: m, u, dispose() { m.dispose(); light.dispose(); word.dispose(); } };
}
