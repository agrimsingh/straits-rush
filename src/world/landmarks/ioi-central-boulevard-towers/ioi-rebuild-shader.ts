// Surfaces of the rebuilt IOI Central Boulevard Towers in one draw call. One atlas holds the skylines mirrored in
// the glass, the open sky composed for each clear bay, and office, lobby and shop interiors.
// Blades and fins are drawn as relief in the skin, so they stay clean at race distance.
// Colours are exposed scene-linear values: 0.2 is mid grey, 1.0 a bright white.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';
import { canvasTexture, extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { EAST, FRAME, WEST } from './layout';
import { LOOK } from './ioi-rebuild-look';
import { LV, STOREY } from './ioi-rebuild-plan';

const f = (n: number) => n.toFixed(4);
const C = Math.cos(FRAME.rotationY), S = Math.sin(FRAME.rotationY);

const blank = new THREE.DataTexture(new Uint8Array([150, 155, 160, 255]), 1, 1);
blank.needsUpdate = true;
const uniforms = { uRbMap: { value: blank as THREE.Texture } };
const table = LOOK.map((v) => `vec4(${v.map(f).join(', ')})`).join(',\n  ');

/** Load the reflection and interior atlas once. */
async function loadAtlas(): Promise<void> {
  // The shader is created on the main thread, whose texture wins over the blank one of a worker build.
  if (typeof window === 'undefined' || typeof createImageBitmap === 'undefined') return;
  try {
    const buf = await assetIO.tryRead('landmarks/ioi-central-boulevard-towers/ioi-rebuild-atlas3.webp');
    if (!buf) return;
    const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }));
    // A canvas lets the kit block-compress the atlas at low and medium.
    const t = canvasTexture(img.width, img.height, (g) => g.drawImage(img, 0, 0));
    img.close();
    if (!t) return;
    t.name = 'ioi-rebuild-atlas';
    t.flipY = false;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8; t.needsUpdate = true;
    uniforms.uRbMap.value = t;
  } catch (e) { console.warn('ioi-central-boulevard-towers: atlas unavailable', e); }
}
// Settles before the landmark builds, so the first frame and the texture packer see the atlas.
moduleLoad(loadAtlas());

const PARS = /* glsl */`
uniform sampler2D uRbMap;
const vec4 RB[34] = vec4[34](
  ${table});
vec3 rbAlb = vec3(0.0), rbNight = vec3(0.0), rbSpec = vec3(0.0);
float rbOn = 0.0, rbOcc = 1.0, rbFill = 1.0;
vec3 rbSun = vec3(0.0, 1.0, 0.0), rbP = vec3(0.0), rbN = vec3(0.0, 1.0, 0.0);
float rbEx = 1.0, rbSunK = 1.0, rbDayK = 1.0, rbDark = 0.0;

float rbLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 rbLocal(vec3 d) { return vec3(d.x * ${C.toFixed(5)} - d.z * ${S.toFixed(5)}, d.y, d.x * ${S.toFixed(5)} + d.z * ${C.toFixed(5)}); }
float rbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = max(hi - lo, 0.0);
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float rbLine(float x, float h, float w) { return rbCov(x, -h, h, w); }
float rbIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
vec3 rbCap(vec3 c, float knee, float top) {
  float l = rbLum(c);
  if (l <= knee) return c;
  float r = top - knee;
  return c * ((knee + r * (1.0 - exp(-(l - knee) / r))) / l);
}
// The daytime grade lifts and steepens shaded streets; this undoes most of that.
vec3 rbDayOut(vec3 c) { float l = rbLum(c); return l <= 1e-5 ? vec3(0.0) : c * (0.058 * RB[10].z * pow(l / 0.2, 0.85) / l); }
vec3 rbWarm() { return mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.64, 0.33), RB[7].w); }
const vec3 RB_COOL = vec3(0.92, 0.97, 1.05);
// 0 at dusk, 1 at full night.
float rbLate() { return smoothstep(0.8, 1.0, uLmNight); }
float rbLateK(float k) { return mix(1.0, k, rbLate()); }

// Atlas strip: x tiles every 48 m, y runs 0 (bottom) to 1 (top) inside rows [y0, y0 + h] of 2048.
vec3 rbStrip(float y0, float h, vec2 t, vec2 foot) {
  float m = min(0.25, (2.0 + foot.y * h) / h);
  vec2 uv = vec2(fract(t.x), (y0 + (1.0 - clamp(t.y, m, 1.0 - m)) * h) / 2048.0);
  vec2 k = vec2(1.0, h / 2048.0);
  return textureGrad(uRbMap, uv, vec2(foot.x, 0.0), vec2(0.0, foot.y * k.y)).rgb * 2.5;
}
vec3 rbOfficeTex(float x, float y, float fl, float seed, vec2 foot) {
  float r = lmH(vec2(fl, seed + 1.7));
  float row = floor(r * 1.999);
  vec3 c = rbStrip(1024.0 + row * 128.0, 128.0, vec2(x / 48.0 + r * 7.0, y), foot / vec2(48.0, 3.4));
  float l = rbLum(c);
  // Lighting circuits along the floor and a falloff toward the sill.
  float circ = lmH(vec2(floor(x / 4.5 + r * 3.0), fl) + seed);
  float k = mix(1.0, (circ < 0.06 ? 0.45 : 0.85 + 0.3 * circ) * (0.7 + 0.45 * smoothstep(0.0, 0.8, y)), RB[13].z);
  c = c * k * (0.6 * pow(max(l, 1e-3) / 0.6, RB[9].w) / max(l, 1e-3));
  return c;
}
// Open office floor traced in depth. o: along, height above the sill. rd: ray (along, up, in).
float rbRoom(vec2 o, vec3 rd, float h, float fl, float px) {
  float dep = 9.0;
  float ty = rd.y > 0.0 ? (h - o.y) / max(rd.y, 1e-3) : -o.y / min(rd.y, -1e-3);
  float tz = dep / rd.z, t = min(max(ty, 0.0), tz);
  vec3 H = vec3(o, 0.0) + rd * t;
  float v;
  if (ty < tz && rd.y > 0.0) {
    float gz = px / max(rd.y, 0.08);
    float lamp = rbCov(H.x / 2.4, 0.25, 0.7, px / 2.4) * rbCov(H.z / 2.4, 0.35, 0.65, gz / 2.4);
    v = (0.5 - 0.28 * H.z / dep) + lamp * 2.4;
  } else if (ty < tz) v = 0.22 + 0.1 * H.z / dep;
  else {
    float bay = H.x / 6.0 + fl * 0.37, k = lmH(vec2(floor(bay), fl + 3.0));
    v = (0.3 + 0.45 * H.y / h) * (0.7 + 0.5 * k);
    v *= 1.0 - 0.6 * rbCov(bay, 0.15, 0.4, px / 6.0) * rbIn(H.y, -1.0, 2.3, px) * step(0.4, k);
    v += 0.5 * rbIn(H.y, h - 0.5, h - 0.2, px);
  }
  float t1 = 1.5 / rd.z;
  if (t1 < t) {
    vec2 m = o + rd.xy * t1;
    float k = lmH(vec2(floor(m.x / 1.4), fl)), k2 = lmH(vec2(floor(m.x / 5.0), fl + 8.0));
    v *= 1.0 - 0.7 * rbIn(m.y, -1.0, k2 > 0.82 ? 1.9 : 0.5 + 0.7 * k, px) * step(0.25, k);
  }
  float t2 = 4.0 / rd.z;
  if (t2 < t) v *= 1.0 - 0.7 * rbCov((o.x + rd.x * t2) / 12.0, 0.0, 0.09, px / 12.0);
  float circ = lmH(vec2(floor(o.x / 4.5 + fl * 0.31), fl + 9.0));
  v *= (0.6 + 0.55 * smoothstep(0.0, 0.9, o.y / h)) * mix(1.0, (circ < 0.1 ? 0.15 : 0.65 + 0.6 * circ), RB[13].z);
  return mix(v, 0.25 + 0.55 * smoothstep(0.2, 0.85, o.y / h), smoothstep(0.3, 1.0, px));
}
vec3 rbOffice(float x, float y, float h, vec3 rd, float fl, float seed, vec2 foot) {
  vec3 c = rbOfficeTex(x + clamp(rd.x / rd.z, -1.2, 1.2) * 1.5, y, fl, seed, foot);
  if (RB[15].x > 0.0) c = mix(c, vec3(rbRoom(vec2(x, y * h), rd, h, fl + seed, max(foot.x, foot.y)) * 1.25), RB[15].x);
  return c * RB[9].rgb;
}

// What the glass mirrors. Each side of the building looks at its own stretch of the skyline, set on a plane
// some way out so that reflections slide as the camera passes.
vec3 rbEnv(vec3 P, vec3 N, vec3 T, vec3 R, vec2 foot, float dist) {
  float rn = dot(R, N), rt = dot(R, T);
  float D, kp, fl, off, sc, vs, vo, gain = 1.0;
  vec2 A;
  if (N.x > 0.7) { D = 150.0; kp = 1.0; fl = 0.3; A = vec2(80.0, 0.0); off = RB[4].x; sc = RB[4].y; vs = RB[4].z; vo = RB[4].w; }
  else if (N.z < -0.7) { D = 40.0; kp = 1.5; fl = 0.5; A = vec2(40.0, -22.9); off = RB[5].x; sc = RB[5].y; vs = RB[5].z; vo = RB[5].w; gain = RB[8].z; }
  else if (N.x < -0.7) { D = 150.0; kp = 1.0; fl = 0.3; A = vec2(-74.4, 0.0); off = 0.95; sc = 1.0; vs = 1.0; vo = 0.0; }
  else { D = 60.0; kp = 1.2; fl = 0.4; A = vec2(0.0, 30.0); off = 0.3; sc = 1.0; vs = 1.0; vo = 0.0; }
  rn = max(rn, fl);
  float s = dot(P.xz - A, T.xz) * kp + rt / rn * D;
  // High on the towers the skyline sinks slowly instead of running off the top.
  float py = P.y < 30.0 ? P.y : 30.0 + (P.y - 30.0) * 0.35;
  float h = py + R.y / rn * D;
  float W = 330.0 / sc, H = 165.0 / vs;
  vec2 t = vec2(s / W + off, (h + 10.0) / H + vo);
  t.x = 1.0 - abs(1.0 - mod(t.x, 2.0));
  // Footprint on the skyline plane.
  float spread = (dist + D) / max(dist, 5.0);
  vec2 g = vec2(foot.x * max(kp, min(spread, 4.0)) / W, foot.y * min(spread, 4.0) / H);
  g = min(g, vec2(0.02));
  vec2 uv = vec2(clamp(t.x, 0.002, 0.998), (N.x > 0.7 ? 0.25 : 0.0) + (1.0 - clamp(t.y, 0.02, 0.98)) * 0.25);
  vec3 c = textureGrad(uRbMap, uv, vec2(g.x, 0.0), vec2(0.0, g.y * 0.25)).rgb;
  float l = rbLum(c);
  vec3 day = mix(vec3(l), c, RB[0].z);
  day *= 0.3 * pow(max(l, 1e-3) / 0.3, RB[0].y) / max(l, 1e-3);
  day *= gain * rbDayK * mix(1.0, RB[13].y, smoothstep(0.4, 0.7, l));
  if (rbDark <= 0.0) return day;
  // After dusk: open sky glows dimly, towers stand dark with a scatter of windows.
  float sky = smoothstep(0.5, 0.68, l) * smoothstep(0.1, 0.3, t.y);
  vec3 dusk = mix(vec3(0.12, 0.14, 0.18), vec3(0.06, 0.075, 0.12), smoothstep(0.1, 0.9, t.y)) * mix(1.0, 0.3, smoothstep(0.8, 1.0, uLmNight));
  vec2 cell = vec2(s / 9.0, h / 5.0);
  float on = step(0.8, lmH(floor(cell))) * rbCov(cell.y, 0.3, 0.8, 0.2) * rbCov(cell.x, 0.1, 0.8, 0.1);
  on = mix(on, 0.07, smoothstep(0.004, 0.012, g.x));
  vec3 night = mix(vec3(0.02, 0.023, 0.03) * (0.7 + 1.2 * l) + vec3(1.0, 0.92, 0.8) * 0.04 * on, dusk, sky);
  night = mix(night, vec3(rbLum(night)), RB[19].y * rbLate());
  return mix(day, night, rbDark);
}

// Authored light of a run: tier * 10 + level. Tier 0 is always lit.
float rbRun(float g) {
  float tier = floor(g / 10.0 + 0.01), lv = g - tier * 10.0;
  return lv * (tier < 0.5 ? 1.0 : tier < 1.5 ? RB[6].w : RB[10].w);
}
// Long runs on some floors, the rest dark. p is the share of glazing lit; a low-discrepancy sequence keeps
// that share exact over a few floors.
float rbFarRun(float x, float fl, float seed, float p) {
  float r0 = lmH(vec2(fl * 1.37, seed));
  float zx = x / 30.0 + r0 * 5.0;
  float on = step(fract(fl * 0.618 + seed * 0.137), p / 0.7);
  return on * step(lmH(vec2(floor(zx), fl) + seed), 0.7) * 0.85;
}
// The East Tower's nine floors, as authored for the near model.
float rbEastRun(float x, float fl, float seed) {
  float s = fl < 0.5 ? 0.4 : fl < 1.5 ? 0.0 : fl < 3.5 ? 0.75 : (fl > 4.5 && fl < 5.5) ? 0.5 : fl > 7.5 ? 0.65 : 0.0;
  return step(fract(x / 40.0 + lmH(vec2(fl, seed))), s) * 0.85;
}

// Relief of a projecting member centred on each bay joint. x in bays, w half width, sh flank shift in bays.
// Returns front coverage, flank coverage and position across the front (-1..1).
vec3 rbMember(float x, float w, float sh, float e) {
  float front = rbLine(x, w, e);
  float all_ = rbCov(x, -w - max(sh, 0.0), w + max(-sh, 0.0), e);
  float u = clamp((fract(x + 0.5) - 0.5) / max(w, 1e-3), -1.0, 1.0);
  return vec3(front, max(all_ - front, 0.0), u);
}

// Metres one pixel spans on a wall.
vec2 rbFoot(vec3 toCam, vec3 N) {
  float d = length(toCam);
  vec3 V = toCam / d;
  float c = abs(dot(V, N));
  return d * 0.0016 / vec2(max(c, 0.06), max(sqrt(max(1.0 - V.y * V.y, 0.0)), 0.3));
}
// Staggered ceiling panels with dark joints.
float rbPanels(vec2 q, vec2 w) {
  vec2 cs = vec2(3.0, 1.3);
  float row = floor(q.y / cs.y);
  vec2 g = vec2(q.x / cs.x + 0.5 * mod(row, 2.0) + 0.25 * mod(row, 4.0) * 0.5, q.y / cs.y);
  vec2 gw = w / cs;
  float seam = max(rbLine(g.x, 0.035, gw.x), rbLine(g.y, 0.07, gw.y));
  float aa = 1.0 - smoothstep(0.4, 1.2, max(gw.x, gw.y));
  float r = lmH(floor(g) + 4.0);
  float tilt = mix(1.0, (0.72 + 0.56 * r) * (0.82 + 0.36 * fract(g.x)), aa);
  return tilt * (1.0 - 0.85 * seam);
}
// Tall hall behind glass: staggered ceiling, back wall with fittings, columns.
float rbHall(vec2 o, vec3 rd, float h, float dep, float px, float seed) {
  float ty = rd.y > 0.0 ? (h - o.y) / max(rd.y, 1e-3) : -o.y / min(rd.y, -1e-3);
  float tz = dep / rd.z, t = min(max(ty, 0.0), tz);
  vec3 H = vec3(o, 0.0) + rd * t;
  float v;
  if (ty < tz && rd.y > 0.0) {
    vec2 c = fract(vec2(H.x / 12.0, H.z / 9.0)) - 0.5;
    v = rbPanels(H.xz, vec2(px, px / max(rd.y, 0.08))) * (0.45 + 1.0 * exp(-dot(c, c) * 6.0)) * (1.1 - 0.45 * H.z / dep);
  } else if (ty < tz) v = 0.2 + 0.2 * H.z / dep;
  else {
    float bay = H.x / 6.0 + seed, k = lmH(vec2(floor(bay), seed));
    float sc = 0.5 + 0.5 * cos(bay * 12.566);
    float tier = h > 8.0 ? fract(H.y / 4.9) : H.y / h;
    v = (0.15 + 0.7 * tier * tier) * (0.6 + 0.7 * sc * sc) * (0.6 + 0.8 * k);
    v *= 1.0 - 0.7 * rbCov(bay, 0.35, 0.65, px / 6.0) * rbIn(H.y, -1.0, 3.0, px);
    v *= 1.0 - 0.55 * rbCov(H.x / 0.6, 0.0, 0.35, px / 0.6) * step(0.6, k);
  }
  float tc = dep * 0.4 / rd.z;
  if (tc < t) v = mix(v, 0.18, rbCov((o.x + rd.x * tc) / 12.0, 0.0, 0.1, px / 12.0));
  return mix(v, 0.55, smoothstep(0.5, 1.6, px));
}

// ---------------------------------------------------------------- podium by day, authored in display values
vec3 rbRaw(float y0, float h, vec2 t, vec2 foot) {
  float sy = h / 2048.0;
  vec2 d = min(abs(foot) * vec2(1.0, sy), vec2(0.04, sy * 0.12));
  float m = min(2.0 / h + d.y / sy, 0.5);
  return textureGrad(uRbMap, vec2(fract(t.x), y0 / 2048.0 + clamp(1.0 - t.y, m, 1.0 - m) * sy), vec2(d.x, 0.0), vec2(0.0, d.y)).rgb;
}
vec3 rbDisp(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
vec3 rbSat(vec3 c, float s) { return max(mix(vec3(rbLum(c)), c, s), vec3(0.0)); }
// Display value to the exposed units of rbDayOut.
vec3 rbOut(vec3 c) { c = clamp(c, 0.0, 0.97); return c / (4.15 * (1.1 - c)); }
float rbAz(vec3 N, vec3 V) {
  vec2 nh = normalize(N.xz + 1e-5), th = vec2(nh.y, -nh.x);
  return atan(dot(-V.xz, th), max(dot(V.xz, nh), 0.02));
}
// Mirrored skyline that follows the view angle, anchored a little to the wall, so receding walls keep whole towers.
vec3 rbSky(vec3 P, vec3 N, vec3 V, float dist, vec2 fw, vec2 jit, float blur, vec2 shift) {
  vec2 nh = normalize(N.xz + 1e-5), th = vec2(nh.y, -nh.x);
  vec3 D = -V;
  float az = rbAz(N, V) + jit.x;
  float el = asin(clamp(D.y, -1.0, 1.0)) + jit.y;
  bool east = nh.x > 0.7, north = nh.y < -0.7;
  float off = north ? RB[22].x : east ? RB[22].y : (nh.x < -0.7 ? 0.31 : 0.57);
  float y = P.y - 5.0;
  float yy = y < 26.0 ? y : 10.0 + abs(mod(y - 10.0, 32.0) - 16.0);
  vec2 span = vec2(3.1416, 0.98) * RB[31].xy;
  vec2 uv = vec2(dot(P.xz, th) * 0.006 + az, yy * 0.006 + el) / span + vec2(off, RB[22].z) + shift;
  float ang = fw.y / max(dist, 4.0);
  vec2 foot = (fw * 0.006 + ang) / span * RB[22].w * blur;
  return rbDisp(rbRaw(east ? 512.0 : 0.0, 512.0, uv, foot));
}
vec3 rbGlass(vec3 c, float lo, float hi, vec3 tint) {
  float l = max(rbLum(c), 1e-3);
  float t = clamp((l - 0.2) / 0.76, 0.0, 1.0);
  t = mix(t, t * t * (3.0 - 2.0 * t), RB[31].z);
  vec3 hue = mix(vec3(1.0), c / l, 0.5);
  return mix(lo, hi, t) * hue * mix(tint, mix(tint, vec3(1.0), 0.5), t);
}
// Bays of clear glass between the blades of the main podium: start, end, index.
vec3 rbBayAt(float u, vec3 N) {
  if (N.z < -0.7) {
    // Metres west of the north-east corner.
    if (u < 16.0) return vec3(0.0, 7.5, 0.0);
    if (u < 42.0) return vec3(24.0, 31.5, 1.0);
    if (u < 70.0) return vec3(52.5, 60.0, 2.0);
    return vec3(79.5, 87.0, 3.0);
  }
  if (N.x > 0.7) {
    // The east wall runs north to the corner at u = 43.5.
    return u > 24.0 ? vec3(31.5, 39.0, 2.0) : vec3(10.5, 18.0, 1.0);
  }
  return vec3(-100.0, -90.0, 0.0);
}
float rbClear(float u, vec3 N, float e, float w) {
  vec3 b = rbBayAt(u, N);
  return rbIn(u, b.x < 0.5 && b.x > -0.5 ? -3.0 : b.x + e, b.y - e, w);
}
// Open sky with a neighbouring tower at one edge, composed for each clear bay.
vec3 rbBaySky(vec3 b, float u, float v, float az, vec2 jit, vec2 fw, float h) {
  float s = (u - b.x) / (b.y - b.x);
  float x = 0.5 + (s - 0.5) * 0.74 + clamp(az, -1.4, 1.4) * 0.08 + jit.x * 0.6;
  float y = 0.08 + v * 0.84 + jit.y * 0.6;
  vec2 t = vec2((b.z + clamp(x, 0.02, 0.98)) * 0.25, y);
  return rbDisp(rbRaw(1280.0, 256.0, t, fw / vec2((b.y - b.x) / 0.74 * 4.0, h / 0.84)));
}
// One row of fins traced in front of the glass: front coverage, flank coverage, position across each.
vec4 rbFin(float g, float wx, float hw, float sh) {
  float hw2 = max(hw, min(wx * 0.3, 0.2));
  float f = rbCov(g, -hw2, hw2, wx) * mix(1.0, hw / hw2, 0.6);
  float lo = sh > 0.0 ? -hw - sh : -hw, hi = sh > 0.0 ? hw : hw - sh;
  float k = max(rbCov(g, lo, hi, wx), f);
  float rel = fract(g + 0.5) - 0.5;
  float fa = 1.0 - smoothstep(0.08, 0.3, wx);
  float u = mix(0.5, clamp(rel / hw * 0.5 + 0.5, 0.0, 1.0), fa);
  float d = mix(0.5, clamp((abs(rel) - hw) / max(abs(sh), 1e-3), 0.0, 1.0), fa);
  return vec4(f, k - f, u, d);
}
// Fins that keep a readable rhythm where single bays fall below a few pixels.
vec4 rbFins(float g, float wx, float hw, float sh, float amt) {
  vec4 a = rbFin(g, wx, hw, sh);
  float l = min(log2(max(wx / 0.18, 1.0)), 2.5);
  if (amt <= 0.0 || l <= 0.0) return a;
  float l0 = floor(l), s0 = exp2(l0), s1 = s0 * 2.0;
  return mix(a, mix(rbFin(g / s0, wx / s0, hw, sh), rbFin(g / s1, wx / s1, hw, sh), l - l0), amt);
}
float rbReach(float sl, float dep, float hw, float cap) {
  float s = sl * dep / 1.5;
  float c = max((1.0 - 2.0 * hw) * cap, 1e-3);
  return s / sqrt(1.0 + s * s / (c * c));
}
vec3 rbFront(float x, float v, float h, vec2 fw) { float W = h * 12.8; return rbRaw(1664.0, 192.0, vec2(x / W, v), fw * 0.6 / vec2(W, h)); }
vec3 rbFoyer(float x, float v, float h, vec2 fw) { float W = h * 10.67; return rbRaw(1856.0, 192.0, vec2(x / W, v), fw * 0.6 / vec2(W, h)); }
// Office floor after dusk with one legible row of ceiling lamps.
float rbLit(float x, float v, float fl, float seed, float h, float par, vec2 fw) {
  float W = h * 17.6;
  float o = rbRaw(1536.0, 128.0, vec2((x + par * 1.2) / W + lmH(vec2(fl, seed + 52.0)), v), fw * 0.6 / vec2(W, h)).g;
  o = 0.45 * pow(max(o, 1e-3) / 0.45, 1.5);
  o *= mix(0.7, 1.1, smoothstep(0.1, 0.75, v));
  float lamp = rbCov((x + par * 2.0) / 3.0 + fl * 0.3, 0.25, 0.65, fw.x / 3.0) * rbIn(v, 0.74, 0.86, fw.y / h);
  float colm = rbCov((x + par * 3.0) / 12.0 + fl * 0.37, 0.0, 0.07, fw.x / 12.0);
  return (o + lamp * RB[30].y) * (1.0 - 0.4 * colm);
}
// Frontage under the overhang in 9 m bays. kind: 0 shop, 1 service doors in frosted glass, 2 entrance, 3 dim shop.
// Returns linear interior light; solid is the coverage of opaque parts and tone their display colour.
vec3 rbFrontage(vec2 uv, float h, float kind, float bay, vec2 pr, vec2 fw, out float solid, out vec3 tone, out float sign_) {
  float bx = uv.x - floor(uv.x / 9.0) * 9.0, y = uv.y;
  float head = h > 4.5 ? 3.5 : h - 0.6;
  float fasTop = h > 4.5 ? head + 0.6 : 20.0;
  float fas = max(rbIn(y, head, fasTop, fw.y), rbIn(y, h - 0.2, 20.0, fw.y));
  float mu = max(rbLine(bx / 1.5, 0.025, fw.x / 1.5), rbIn(y, -5.0, 0.12, fw.y));
  mu = max(mu, 1.0 - rbIn(bx, 0.2, 8.8, fw.x));
  float off = lmH(vec2(bay, 3.3)) * 60.0;
  vec3 lit;
  solid = 0.0; tone = vec3(0.09, 0.085, 0.08); sign_ = 0.0;
  vec3 fascia = vec3(0.15, 0.14, 0.13);
  if (kind > 1.5 && kind < 2.5) {
    lit = rbFoyer(uv.x + pr.x * 2.5 + off, clamp(y / h, 0.0, 1.0) * 0.9, 7.0, fw) * 1.5;
    // Pendant lamps over the entrance.
    float pen = rbCov(bx / 1.5 - 0.5, -0.05, 0.05, fw.x / 1.5) * rbIn(y, head - 1.1, head - 0.3, fw.y) * rbIn(bx, 1.0, 8.0, fw.x);
    lit += vec3(1.0, 0.75, 0.45) * pen * 1.2;
    mu = max(mu, rbIn(y, 2.6, 2.7, fw.y));
    mu = max(mu, rbIn(bx, 4.45, 4.55, fw.x));
  } else {
    float k = kind > 2.5 ? 0.45 : 0.9 + 0.5 * lmH(vec2(bay, 8.1));
    lit = rbFront(uv.x + pr.x * 1.2 + off, y > head ? 0.55 + 0.4 * clamp((y - head) / (h - head), 0.0, 1.0) : clamp(y / head, 0.0, 1.0), max(head, 3.4), fw) * k * (y > head ? 0.5 : 1.0);
  }
  if (kind > 0.5 && kind < 1.5) {
    // Service doors between frosted panes.
    float door = rbIn(bx, 3.0, 6.0, fw.x);
    float leaf = max(rbIn(bx, 4.47, 4.53, fw.x), 1.0 - rbIn(bx, 3.06, 5.94, fw.x));
    vec3 frost = vec3(0.56, 0.6, 0.55) * (0.85 + 0.2 * smoothstep(0.0, head, y)) * RB[29].y;
    vec3 dc = vec3(0.22, 0.22, 0.215) * (1.0 - 0.6 * leaf);
    float pane = rbIn(bx, 1.5, 7.5, fw.x);
    solid = pane;
    tone = mix(frost, dc, door);
    fascia = mix(fascia, frost * 0.9, pane);
  } else if (kind < 0.5) {
    // A short run of lit strokes on the fascia, without lettering.
    float cx = 3.0 + 3.0 * lmH(vec2(bay, 1.9)), len = 1.0 + 0.8 * lmH(vec2(bay, 5.2));
    float sy = head + 0.3;
    float run = rbIn(bx, cx - len, cx + len, fw.x) * rbIn(y, sy - 0.11, sy + 0.11, fw.y);
    float strokes = rbCov(bx / 0.3, 0.15, 0.8, fw.x / 0.3) * rbCov(bx / 1.3 + bay * 0.3, 0.1, 0.95, fw.x / 1.3);
    sign_ = run * strokes * RB[29].w;
  }
  lit *= 1.0 - mu;
  tone = mix(tone, vec3(0.08), mu);
  solid = max(solid, mu);
  tone = mix(tone, fascia, fas);
  solid = max(solid, fas);
  lit *= 1.0 - solid;
  return lit;
}
`;

const CODE = /* glsl */`
int rbK = int(lmU0.x + 0.5);
#ifdef SR_LIT
if (srBound) {
  rbEx = max(srExposure, 0.5);
  rbSun = rbLocal(srSunDir);
  rbSunK = clamp(srLightIntensity / 3.2, 0.0, 1.2) * (1.0 - 0.7 * srOvercast);
  rbDayK = clamp(rbLum(srHorizonColor) * rbEx / 0.455, 0.35, 1.3);
}
#else
rbSun = normalize(vec3(-0.35, 0.62, 0.71));
#endif
rbDark = smoothstep(0.15, 0.75, uLmNight);
rbP = rbLocal(vLmWorld - vec3(${FRAME.origin.map(f).join(', ')}));
rbN = rbLocal(lmWorldN);
vec2 rbPw = max(fwidth(rbP.xz), vec2(1e-3));

if (rbK > 0) {
  rbOn = 1.0;
  lmScanMask = 0.0;
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  vec3 toCam = rbLocal(cameraPosition - vLmWorld);
  float lamps = smoothstep(0.2, 0.7, uLmNight) * min(uLmGlow, 1.0);
  float body = RB[6].y;
  vec2 duskDir = normalize(rbSun.xz + vec2(1e-4, 0.0));
  vec3 dusk0 = vec3(0.2, 0.235, 0.3) * mix(RB[20].y, 0.45 * RB[19].x, rbLate()) * body;
  dusk0 = mix(dusk0, vec3(rbLum(dusk0)) * vec3(1.0, 1.0, 1.02), RB[19].y * rbLate());
  vec3 silver = vec3(0.8, 0.81, 0.82);
  float rbSeed = vLmInfo.z;
  float px = max(fw.x, fw.y);
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-3);
  float ndv = clamp(dot(V, rbN), 0.0, 1.0);
  vec3 T = normalize(vec3(rbN.z, 0.0, -rbN.x) + vec3(1e-5, 0.0, 0.0));
  // Slope of the view ray across the wall.
  float slope = dot(-V, T) / max(ndv, 0.12);
  float seed = lmU0.w + rbSeed;
  float duskSide = 1.0 + 0.3 * dot(rbN.xz, duskDir);
  vec3 duskSky = dusk0 * duskSide * (0.85 + 0.3 * rbN.y);

  if (rbK <= 5 || rbK == 11) {
    vec2 cell = vec2(1.5, lmU0.y);
    float y0 = 0.0;
    if (rbK == 2) { cell.y = 1.9; y0 = ${f(LV.office)}; fw = rbFoot(toCam, rbN); }
    if (rbK == 4) cell.y = ${f(STOREY)};
    vec2 g = vec2(uv.x, uv.y - y0) / cell, w = fw / cell;
    vec2 id = floor(g), fr = fract(g);
    float aa = 1.0 - smoothstep(0.2, 0.7, w.x);
    float aaY = 1.0 - smoothstep(0.3, 0.9, w.y);
    float r1 = lmH(id + seed * 3.1), r2 = lmH(id + seed + 9.7);

    // Each pane sits a little off true and bows slightly.
    vec2 bow = (fr - 0.5) * vec2(0.006, 0.012) * (r2 - 0.2);
    vec2 tilt = ((vec2(r1, r2) - 0.5) * vec2(0.008, 0.007) + bow) * aa * RB[0].w;
    vec3 R = reflect(-V, normalize(rbN + T * tilt.x + vec3(0.0, tilt.y, 0.0)));
    // By day the podium is drawn by the block below.
    bool skip = rbK >= 2 && rbK <= 5 && rbDark <= 0.0;
    vec3 env = skip ? vec3(0.0) : rbEnv(rbP, rbN, T, R, fw, dist);
    float m5 = 1.0 - ndv; m5 *= m5; m5 *= m5;
    float F = 0.62 + 0.2 * m5;
    float paneK = 1.0 + (r1 - 0.5) * 0.06 * aa;
    vec3 refl = env * RB[1].rgb * F * 1.6 * RB[0].x * paneK;
    // Calmer, deeper glass for the upper floors.
    // Broad masses of mirrored towers and open sky, readable from down the street.
    float along = dot(rbP, T);
    float mass = lmN(vec2(along / 16.0 + R.x * 3.0 + R.z * 3.0, rbP.y / 40.0 + 3.0));
    float massK = mix(1.0, mix(0.6, 1.5, smoothstep(0.35, 0.65, mass)), RB[18].x);
    refl *= massK;
    float rl = max(rbLum(refl), 1e-3);
    vec3 deep = refl / massK * (0.3 * pow(rl / massK / 0.3, RB[14].y) / (rl / massK)) * massK * mix(vec3(1.0), vec3(0.78, 1.0, 1.06), RB[14].z) * RB[12].x;
    vec3 nrefl = env * 0.8 * body * RB[17].x * mix(1.0, RB[17].y, 1.0 - smoothstep(0.25, 0.6, ndv));

    float par = clamp(slope, -1.2, 1.2);
    float lift = mix(1.0, RB[18].y, smoothstep(40.0, 110.0, dist));
    vec3 rd = vec3(dot(-V, T), -V.y, max(ndv, 0.15));
    vec3 day = vec3(0.0), night = vec3(0.0);
    vec3 frameAlb = vec3(0.55, 0.57, 0.58), frameNight = duskSky * 0.4 * RB[8].y;
    float frame = 0.0, mem = 0.0;
    vec3 memAlb = silver, memSpec = vec3(0.0), memNight = duskSky * 0.3;
    float sh = clamp(slope, -RB[2].z * 3.0, RB[2].z * 3.0);

    if (skip) {
    } else if (rbK == 1 || rbK == 3) {
      // Office floors of the towers and of the podium.
      bool pod = rbK == 3;
      float sp = lmU0.z;
      float spand = rbCov(g.y, 0.0, sp, w.y);
      float oy = clamp((fr.y - sp) / (1.0 - sp), 0.0, 1.0);
      float run = lmU1.z <= 0.0 ? rbRun(vLmInfo.y) : lmU0.w > 6.5 && !pod ? rbEastRun(uv.x, id.y, seed) : rbFarRun(uv.x, id.y, seed, lmU1.z);
      float trans = rbLine(g.y - sp, 0.007, w.y);
      if (pod) {
        refl = deep * (0.85 + 0.3 * fr.y);
        trans = max(trans, rbLine(g.y - 0.62, 0.006 * RB[13].x, w.y));
        vec3 mm = rbMember(g.x, RB[3].x * 0.5, sh * RB[3].y / 1.5, w.x);
        mem = mm.x + mm.y;
        float k = (mm.x * (1.2 - 0.15 * mm.z * aa) + mm.y * 0.65 * RB[12].z) / max(mem, 1e-3);
        refl *= 1.0 - 0.3 * max(rbLine(g.x, RB[3].x * 0.5 + 0.1, w.x + 0.06) - mem, 0.0);
        memAlb = silver * 1.05 * k * RB[3].z * lift;
        memSpec = vec3(0.03) * rbDayK * RB[3].z;
        memNight = duskSky * 0.3 * k;
        frame = trans * 0.85;
        frameAlb = vec3(0.42, 0.44, 0.46);
      } else {
        refl *= RB[11].y;
        float mull = rbLine(g.x, lmU1.y, w.x);
        frame = max(mull, trans * 0.8);
        frameAlb = vec3(0.7, 0.72, 0.73);
        if (lmU1.x > 0.5) {
          // Paired thin sunshades at the head and foot of the spandrel.
          float shade = max(rbLine(g.y - sp, 0.016, w.y), lmU1.x > 1.5 ? rbLine(g.y - 0.03, 0.016, w.y) : 0.0);
          mem = shade; memAlb = silver * 1.1; memSpec = vec3(0.03) * rbDayK;
          memNight = duskSky * 0.45 * RB[8].y;
          refl *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.18, 1.0 - fr.y)) * aaY;
        }
      }
      vec3 inside = vec3(0.0);
      if (lamps > 0.0) inside = rbOffice(uv.x, oy, cell.y * (1.0 - sp), rd, id.y, seed, fw);
      day = refl * (1.0 - (pod ? RB[16].x : 0.25) * spand) + vec3(0.03, 0.033, 0.035) * (0.7 + 0.6 * fr.y) * RB[1].w * rbDayK * (1.0 - F);
      // Faint spill in unlit rooms keeps the floors readable.
      float spill = 0.016 * RB[6].z * body * (0.6 + 0.8 * lmH(vec2(floor(uv.x / 9.0), id.y) + seed));
      float late = rbLate();
      night = nrefl * (1.0 - 0.35 * spand) + mix(vec3(0.01, 0.012, 0.015), vec3(0.012, 0.012, 0.013), late) * body * (1.0 - 0.4 * spand);
      night += (inside * (run * RB[6].x * rbLateK(RB[20].z) * lamps + spill * rbLateK(RB[21].z))) * (1.0 - spand);
      frameNight = duskSky * 0.3 * RB[8].y * (1.0 - 0.75 * run * lamps) + inside * run * 0.03 * lamps;
    } else if (rbK == 11) {
      // Notched corners: deep flat pale spandrels and a small white accent per floor.
      float pale = rbCov(g.y, 0.0, 0.4, w.y);
      frame = max(pale, rbLine(g.x, 0.02, w.x) * 0.7);
      frameAlb = vec3(0.62, 0.64, 0.66);
      day = refl * 0.7 + 0.01 * rbDayK;
      float acc = rbIn(fr.y, 0.5, 0.78, w.y) * rbLine(uv.x / 3.3 + 0.5, 0.07, fw.x / 3.3);
      night = nrefl * 0.6 + vec3(0.01) * body + RB_COOL * acc * 0.9 * lamps;
      frameNight = duskSky * 0.4 + RB_COOL * 0.06 * lamps * exp(-max(fr.y - 0.4, 0.0) * 5.0);
    } else if (rbK == 2) {
      // Main podium: arrival hall and car-park louvres in one plane behind folded blades.
      float y = uv.y, foot = lmU0.y, vent = lmU0.z;
      float lv = rbIn(y, vent, 100.0, fw.y);
      float trans = rbLine(g.y, 0.012 * RB[13].x, w.y);
      float mull = rbLine(g.x, 0.015, w.x);
      float hh = vent - foot, hy = clamp((y - foot) / hh, 0.0, 1.0);
      // Timber battens low in the hall.
      float bx = uv.x + par * 2.5, by = y - foot - V.y / max(ndv, 0.2) * 2.5;
      float batt = rbCov(bx / 0.4, 0.0, 0.55, fw.x / 0.4) * rbIn(by, -5.0, 2.6, fw.y) * lmU1.y;
      vec3 dayIn = vec3(0.0);
      float clear = lmU1.x == 0.0 ? 1.0 : 0.0;
      day = refl * mix(0.75, 1.0, smoothstep(0.0, 5.0, y - foot)) * mix(RB[14].x, RB[16].y, clear) + dayIn * (1.0 - F);
      float spandN = rbIn(y, vent - 1.9, vent, fw.y);
      vec3 warm = rbWarm();
      float hn = lamps > 0.0 ? rbHall(vec2(uv.x, max(y - foot, 0.0)), rd, hh, 16.0, px, seed) : 0.0;
      night = nrefl * 0.6 + ((hn * hn * 0.4 + hn * 0.08) * RB[19].z * warm + warm * batt * 0.06) * RB[7].y * lamps * (1.0 - spandN);
      // Fine louvres behind the same glass.
      float lq = y / 0.16, lw = fw.y / 0.16;
      float slat = rbCov(lq, 0.0, 0.5, lw);
      float coarse = rbCov(y / 0.475, 0.0, 0.5, fw.y / 0.475);
      float lmod = mix(0.8 + 0.4 * coarse, 0.65 + 0.7 * slat, 1.0 - smoothstep(0.3, 0.8, lw));
      float lo = lv * RB[2].w;
      vec3 lDay = vec3(0.24, 0.25, 0.26) * RB[18].z * lmod * (0.85 + 0.3 * fr.y);
      float vy = (y - vent) / (${f(LV.office)} - vent);
      // Only the lower two transom rows glow; the louvres above stay dim.
      float band = rbIn(y, vent, vent + 3.8, fw.y);
      float lN = (0.22 + 0.3 * (1.0 - slat)) * mix(1.0, 0.8 + 0.4 * coarse, 0.6) * (0.6 + 0.6 * exp(-vy * 2.5)) * mix(0.12, 1.0, band);
      day = mix(day, refl * 0.75 * lmod, lv) * (1.0 - lo);
      night = mix(night, RB_COOL * lN * RB[8].x * lamps + vec3(0.01), lv);
      frame = max(trans, mull * 0.6);
      frameAlb = vec3(0.3, 0.31, 0.32);
      frameNight = duskSky * 0.2;
      rbAlb = lDay * lo * (1.0 - frame);
      float bw = RB[2].y * 0.5;
      vec2 af = rbFoot(toCam, rbN);
      float hand = 1.0 - rbClear(uv.x, rbN, 0.7, af.x) * (1.0 - lv);
      if (lmU1.x != 0.0 && hand > 0.0) {
        // Broad folded blade: bright face and a shaded flank, segmented at each transom.
        float e0 = max(af.x / 1.5, 1e-3);
        float far_ = smoothstep(0.1, 0.4, e0);
        float hw = bw * mix(0.85, 0.8, far_);
        float fl = clamp(abs(slope) * 0.28 / 1.5, 0.06, RB[16].z) * sign(slope + 1e-4);
        vec3 mm = rbMember(g.x, hw, fl, e0);
        float cov = mm.x + mm.y;
        mem = cov * hand;
        float aa2 = 1.0 - smoothstep(0.15, 0.5, e0);
        float kf = 1.15 + 0.1 * mm.z * aa2;
        float k = (mm.x * kf + mm.y * 0.62 * RB[12].z) / max(cov, 1e-3);
        float joint = rbLine(g.y, 0.014, af.y / 1.9);
        float vary = 0.95 + 0.1 * lmH(vec2(floor(g.x + 0.5), 1.0));
        memAlb = silver * k * mix(1.0, vary, aa2) * (1.0 - 0.6 * joint) * RB[2].x * lift;
        float sheen = 0.5 + 0.8 * smoothstep(4.0, 20.0, y);
        memSpec = vec3(0.035, 0.037, 0.04) * sheen * (mm.x * 1.05 + mm.y * 0.1) / max(cov, 1e-3) * rbDayK * RB[2].x;
        float spill = exp(-max(y - foot, 0.0) / 5.0) * (1.0 - lv);
        memNight = duskSky * 0.3 * k + (warm * 0.05 * spill + RB_COOL * 0.05 * lv * band) * lamps;
      }
      if (lmU1.x != 0.0) {
        // Contact shade beside each blade.
        float near_ = max(rbLine(g.x, bw + 0.1, af.x / 1.5 + 0.06) - rbLine(g.x, bw, af.x / 1.5), 0.0);
        day *= 1.0 - 0.5 * near_;
        rbAlb *= 1.0 - 0.5 * near_;
      }
    } else if (rbK == 4) {
      // West wing: five storeys over the colonnade.
      float st = id.y, y = uv.y;
      float sp = RB[8].w;
      float lobbyH = lmU1.w > 0.0 && lmU1.z < 0.5 ? max(lmU1.w, RB[33].w) : lmU1.w;
      float lob = rbIn(y, -10.0, lobbyH, fw.y);
      float spand = rbCov(g.y, 0.0, sp, w.y) * (1.0 - lob);
      float oy = clamp((fr.y - sp) / (1.0 - sp), 0.0, 1.0);
      float run = lmU1.x < 0.0 ? rbFarRun(uv.x, st, seed, 0.22) : rbRun(vLmInfo.y);
      float trans = max(rbLine(g.y, 0.008 * RB[13].x, w.y), rbLine(g.y - 0.55, 0.006 * RB[13].x, w.y) * 0.8 * (1.0 - 0.8 * rbDark));
      trans = max(trans, rbLine(g.y - sp, 0.006, w.y) * (1.0 - lob));
      vec3 wr = mix(refl * RB[14].x, deep, smoothstep(${f(STOREY * 2)}, ${f(STOREY * 3)}, y)) * RB[16].w;
      day = wr * (1.0 - RB[16].x * spand) * (0.88 + 0.24 * fr.y) + vec3(0.03, 0.033, 0.035) * RB[1].w * rbDayK * (1.0 - F);
      vec3 inside = vec3(0.0);
      float late = rbLate();
      bool westF = rbN.x < -0.5;
      // Unlit glass: a dim, structured echo of the surroundings.
      float envN = rbDark > 0.0 ? rbLum(rbSky(rbP, rbN, V, dist, fw, vec2(0.0), 2.0, vec2(0.0))) : 0.0;
      float gzn = 1.0 - ndv;
      vec3 shell = vec3(0.85, 0.97, 1.2) * (0.018 + 0.07 * envN * envN) * (0.8 + 0.8 * gzn * gzn) * duskSide * mix(1.0, 0.45, late) * body;
      vec3 white = mix(vec3(1.0, 0.97, 0.92), vec3(0.9, 1.0, 0.84), 0.6);
      float soft = mix(0.5, 0.3 + 0.5 * fr.y, aaY);
      vec3 oldN = (nrefl * (1.0 - 0.4 * spand) + mix(vec3(0.01, 0.012, 0.015), vec3(0.012, 0.012, 0.013), late) * body * (1.0 - 0.5 * spand)) * rbLateK(RB[21].w);
      vec3 newN = (shell * 0.6 + vec3(0.008, 0.01, 0.013) * body) * RB[32].x * (westF ? 1.0 : 0.5) * (1.0 - 0.3 * spand);
      newN += white * 0.012 * body * soft * (0.5 + lmH(vec2(floor(uv.x / 9.0), st) + seed)) * (1.0 - lob) * (1.0 - spand);
      night = mix(oldN, newN, RB[32].y);
      if (lamps > 0.0) {
        if (lob < 1.0 && run > 0.0) {
          float ch = cell.y * (1.0 - sp);
          float o = rbLit(uv.x, oy, st + 20.0, seed, ch, par, fw);
          o = mix(o, rbRoom(vec2(uv.x, oy * ch), rd, ch, st + seed, px) * 0.8, 0.25);
          // Desks shade the lower part of each room.
          o *= mix(RB[30].x, 1.1, smoothstep(0.05, 0.7, oy)) * (0.85 + 0.3 * lmH(vec2(floor(uv.x / 4.5), st + 7.0)));
          night += white * run * o * RB[32].z * rbLateK(RB[20].w) * lamps * (1.0 - spand) * (1.0 - lob);
        }
        if (lob > 0.0) {
          float hl = rbHall(vec2(uv.x, max(y, 0.0)), rd, lobbyH, 16.0, px, seed);
          float hall = hl * hl * 0.36;
          if (RB[33].w > 0.0 && westF) {
            // Coffered ceiling lit in pools over a dimmer hall.
            float av = y / lobbyH;
            float cv = clamp((av - 0.55) / 0.45, 0.0, 1.0);
            float dep = (1.0 - cv) * 12.0;
            vec2 cq = vec2(uv.x + par * dep * 0.5, dep);
            float pan = rbPanels(cq, vec2(fw.x, fw.y * 12.0 / (lobbyH * 0.45)));
            float pc = fract(cq.x / 12.0) - 0.5;
            float ceil = pan * pan * 1.2 * (0.35 + 1.3 * exp(-pc * pc * 9.0)) * (0.7 + 0.6 * cv);
            float bay = (uv.x + par * 6.0) / 6.0;
            float sc = 0.5 - 0.5 * cos(bay * 12.566);
            float wallv = (0.08 + 0.6 * pow(clamp(av / 0.55, 0.0, 1.0), 2.2)) * (0.5 + 0.9 * sc) * (0.5 + 1.0 * lmH(vec2(floor(bay), 4.0)));
            hall = mix(wallv, ceil, rbIn(av, 0.55, 2.0, fw.y / lobbyH)) * (1.0 - 0.7 * rbCov((uv.x + par * 3.0) / 12.0 + 0.5, 0.0, 0.1, fw.x / 12.0)) * 0.11;
          }
          night += hall * RB[17].z * (lmU1.z > 0.5 ? RB[20].x : rbLateK(RB[21].y)) * mix(rbWarm(), vec3(1.0, 0.9, 0.78), 0.15) * RB[7].y * lamps * lob * (0.75 + 0.5 * lmN(vec2(uv.x / 14.0, 2.0)));
        }
      }
      frame = trans;
      frameAlb = vec3(0.32, 0.34, 0.36);
      frameNight = duskSky * 0.22 * RB[8].y * (1.0 - 0.8 * run * lamps);
      // Slim fins over the full height, broad blades over the lower storeys.
      float bw = abs(lmU1.x);
      float broad = bw > 0.0 ? rbIn(y, -10.0, lmU0.z, fw.y) : 0.0;
      float taper = lmU1.z > 0.5 ? mix(0.7, 1.8, clamp(y / ${f(STOREY * 5)}, 0.0, 1.0)) : 1.0;
      float mw = mix(RB[11].x * taper, bw * RB[32].w, broad) * 0.5;
      vec3 mm = rbMember(g.x, mw, sh * mix(0.2, 0.14, broad) / 1.5, w.x);
      mem = mm.x + mm.y;
      float k = (mm.x * (1.2 - 0.15 * mm.z * aa) + mm.y * 0.65 * RB[12].z) / max(mem, 1e-3);
      memAlb = silver * k * RB[2].x * lift * (1.0 - 0.4 * rbLine(g.y * 2.0, 0.02, w.y * 2.0));
      memSpec = vec3(0.03) * rbDayK;
      float ledOn = rbIn(y, RB[30].z, ${f(STOREY * 5 - 0.3)}, fw.y) * lmU1.y * (1.0 - 0.7 * rbLine(g.y, 0.025, w.y));
      float lw_ = 0.045 * RB[11].w;
      float graze = 1.0 - smoothstep(0.25, 0.6, ndv);
      float lw2 = max(lw_, min(w.x * 0.35, 0.08));
      float led = rbLine(g.x, lw2, w.x) * (lw_ / lw2);
      float lw3 = max(lw_ / 4.0, min(w.x / 4.0 * 0.35, 0.05));
      led = mix(led, rbLine(g.x / 4.0, lw3, w.x / 4.0) * (lw_ / 4.0 / lw3) * 0.5, smoothstep(0.18, 0.45, w.x));
      led *= ledOn * (1.0 - 0.5 * graze);
      memNight = duskSky * RB[33].x * k * RB[8].y * (1.0 - 0.7 * run * lamps * (1.0 - spand)) * mix(1.0, RB[17].y, graze) + rbWarm() * 0.04 * lob * lamps;
      night *= mix((1.0 - 0.6 * spand * graze) * (1.0 - 0.4 * graze), 1.0, RB[32].y);
      rbNight += RB_COOL * led * (1.0 - RB[30].w * min(run * 1.5, 1.0) * (1.0 - spand) * (1.0 - lob)) * 1.25 * RB[7].x * rbLateK(RB[21].x) * (lmU1.z > 0.5 ? 0.7 : 1.0) * lamps;
    } else {
      // Shopfronts and the garden restaurant.
      float h = cell.y, oy = clamp(uv.y / h, 0.0, 1.0);
      vec3 warm = rbWarm();
      if (lmU1.x > 0.5) {
        float solid, sign_; vec3 tone;
        vec3 lit = rbFrontage(uv, h, floor(rbSeed + 0.5), floor(uv.x / 9.0) + lmU0.w, vec2(par, 0.0), fw, solid, tone, sign_);
        night = nrefl * 0.3 * (1.0 - solid) + mix(warm * rbLum(lit), lit, 0.5) * 1.6 * RB[10].x * lamps;
        night += duskSky * tone * tone * 0.5 * solid + warm * tone * 0.04 * solid * lamps + vec3(1.0, 0.95, 0.88) * sign_ * 0.5 * lamps;
      } else {
        vec3 lit = rbFront(uv.x + par * 1.5 + seed * 3.0, oy, h, fw);
        float mu = max(rbLine(g.x, 0.03, w.x), rbIn(uv.y, h - 0.15, h + 9.0, fw.y));
        night = nrefl * 0.3 + mix(warm * rbLum(lit), lit, 0.5) * 1.4 * lmU0.z * vLmInfo.y * RB[10].x * lamps * (1.0 - mu);
      }
    }
    float glz = (1.0 - frame) * (1.0 - mem);
    rbSpec = day * glz + memSpec * mem;
    rbAlb = rbAlb * (1.0 - mem) + frameAlb * frame * (1.0 - mem) + memAlb * mem;
    rbNight += night * glz + frameNight * frame * (1.0 - mem) + memNight * mem;
    if (rbDark < 1.0 && rbK >= 2 && rbK <= 5) {
      // Podium glazing by day.
      vec2 dfw = rbK == 2 ? rbFoot(toCam, rbN) : max(fwidth(vLmUv), vec2(1e-4));
      vec2 dc = vec2(1.5, rbK == 2 ? 2.0 : cell.y);
      float dy0 = rbK == 2 ? ${f(LV.vent)} : 0.0;
      vec2 dg = vec2(uv.x, uv.y - dy0) / dc, dw = dfw / dc;
      vec2 did = floor(dg), dfr = fract(dg);
      float daa = 1.0 - smoothstep(0.2, 0.7, dw.x);
      float q1 = lmH(did + seed * 3.1), q2 = lmH(did + seed + 9.7);
      vec2 jit = (vec2(q1, q2) - 0.5) * vec2(0.014, 0.018) * daa;
      float y = rbP.y;
      float sl = clamp(dot(-V, T) / max(ndv, 0.05), -8.0, 8.0);
      vec2 pr = clamp(rd.xy / rd.z, vec2(-2.0), vec2(2.0));
      vec3 sky = rbSky(rbP, rbN, V, dist, dfw, jit, 1.0, vec2(0.0));
      float faceK = rbN.x > 0.7 ? RB[27].x : rbN.z < -0.7 ? RB[27].y : 1.0;
      float pk = 1.0 + (q1 - 0.5) * 0.08 * daa;
      float gz = 1.0 - ndv;
      float fres = 1.0 + 0.15 * (gz * gz - 0.4);
      vec3 tint = vec3(0.92, 0.99, 1.05);
      // Broad alternating masses of open sky and neighbouring towers.
      float az = rbAz(rbN, V);
      float mass = lmN(vec2(dot(rbP.xz, T.xz) / 14.0 + az * 2.5, y / 30.0 + 1.7));
      float massK = mix(1.0, mix(0.72, 1.3, smoothstep(0.3, 0.7, mass)), RB[31].w);
      vec3 col;
      float fwid = 0.0, fdep = 0.0, flev = 0.0, fmask = 1.0, fcoarse = 0.7, fcap = 0.25;
      bool blade = false;
      if (rbK == 2) {
        float foot = lmU0.y, vent = lmU0.z;
        float top = vent;
        float below = rbIn(y, -10.0, top, dfw.y);
        float clr = rbClear(uv.x, rbN, 0.0, dfw.x) * below;
        float hv = (y - foot) / (vent - foot);
        vec3 gl = rbGlass(sky, RB[23].x, RB[23].y, tint) * fres * massK;
        gl *= 1.0 - 0.15 * (1.0 - smoothstep(0.0, 0.6, hv));
        if (hv < 1.0) {
          // Hall interior and timber battens low in the glass.
          float low = 1.0 - smoothstep(0.15, 0.7, hv);
          gl += sqrt(rbFoyer(uv.x + pr.x * 3.0, hv, vent - foot, dfw)) * RB[27].z * low;
          float zone = step(0.35, lmH(vec2(floor(uv.x / 13.5), 4.4)));
          float bz = rbIn(y - foot, -1.0, 3.1, dfw.y) * zone;
          float bt = rbCov((uv.x + pr.x * 1.5) / 0.45, 0.0, 0.5, dfw.x / 0.45);
          float rail = rbIn(y - foot, 2.3, 2.55, dfw.y);
          vec3 wood = mix(vec3(0.1, 0.09, 0.08), vec3(0.42, 0.32, 0.22), max(bt, rail));
          gl = mix(gl, wood + gl * 0.25, RB[29].x * bz);
        }
        float slat = rbCov(y / 0.4, 0.0, 0.5, dfw.y / 0.4);
        vec3 lv = mix(vec3(0.98, 1.0, 1.02) * RB[28].x, gl * 1.15, RB[28].y) * (0.86 + 0.28 * slat) * (0.92 + 0.12 * dfr.y);
        gl = mix(lv, gl, below);
        col = gl;
        if (clr > 0.0) {
          vec3 bs = rbBaySky(rbBayAt(uv.x, rbN), uv.x, hv, az, jit, dfw, vent - foot);
          vec3 op = rbGlass(bs, RB[23].z, RB[23].w, tint);
          op *= mix(0.9, 1.03, smoothstep(0.0, 0.8, hv)) * (1.0 + (q2 - 0.5) * 0.06 * daa);
          float mu = rbLine(dg.x, max(0.018, min(dw.x * 0.3, 0.045)), dw.x);
          op = mix(op, vec3(0.55, 0.57, 0.59), mu * 0.7);
          op *= 1.0 - 0.25 * exp(-max(top - y, 0.0) / 0.4);
          col = mix(gl, op, clr);
        }
        col *= pk;
        col = mix(col, col * 0.62, rbLine(dg.y, 0.014, dw.y));
        fwid = RB[25].x; fdep = 0.2; flev = RB[26].x; blade = true; fcap = RB[25].z;
        fmask = 1.0 - rbClear(uv.x, rbN, 0.7, dfw.x) * below;
      } else if (rbK == 3) {
        col = rbGlass(sky, RB[24].x, RB[24].y, mix(tint, vec3(0.84, 0.98, 1.08), 0.5)) * pk * fres * massK;
        col = mix(col, col * 0.8, rbCov(dg.y, -0.07, 0.07, dw.y));
        float tr = max(max(rbLine(dg.y - 0.07, 0.008, dw.y), rbLine(dg.y + 0.07, 0.008, dw.y)), rbLine(dg.y - 0.55, 0.008, dw.y));
        col = mix(col, col * 0.6, tr);
        fwid = 0.16; fdep = 0.15; flev = RB[26].y; fcoarse = 0.5; fcap = 0.175;
      } else if (rbK == 4) {
        vec3 ws = rbSky(rbP, rbN, V, dist, dfw, jit * 0.5, 1.0, vec2(0.0, RB[28].z));
        col = rbGlass(ws, RB[24].z, RB[24].w, mix(tint, vec3(0.86, 1.0, 1.06), 0.5)) * pk * fres * massK;
        col = mix(col, col * 0.85, rbCov(dg.y, -0.05, 0.06, dw.y));
        col = mix(col, col * 0.65, max(rbLine(dg.y, 0.01, dw.y), rbLine(dg.y * 2.0, 0.01, dw.y * 2.0) * daa));
        fwid = 0.16; fdep = 0.2; flev = RB[26].y; fcoarse = RB[28].w; fcap = 0.175;
      } else if (lmU1.x > 0.5) {
        float solid, sign_; vec3 tone;
        vec3 lit = rbFrontage(uv, dc.y, floor(rbSeed + 0.5), floor(uv.x / 9.0) + lmU0.w, pr, dfw, solid, tone, sign_);
        vec3 shp = rbSat(sqrt(lit), 0.75) * vec3(1.02, 1.0, 0.96);
        shp = shp * mix(0.7, 1.25, smoothstep(0.1, 0.5, rbLum(shp)));
        col = shp * RB[26].z + rbGlass(sky, 0.06, 0.5, tint) * RB[27].w * (0.6 + 0.8 * gz);
        col *= 1.0 - 0.25 * smoothstep(dc.y - 1.8, dc.y - 0.3, uv.y);
        col = mix(col, tone, solid) + vec3(0.85, 0.83, 0.78) * sign_;
        faceK = 1.0;
      } else {
        float h = dc.y, oy = clamp(uv.y, 0.0, h);
        vec3 shp = rbSat(sqrt(rbFront(uv.x + pr.x * 1.2, oy / h, h, dfw)), 0.65);
        col = shp * 0.6 * mix(1.0, vLmInfo.y, 0.5) + rbGlass(sky, 0.08, 0.5, tint) * 0.35 * (0.6 + 0.8 * gz);
        float mu = max(rbLine(dg.x, 0.03, dw.x), rbIn(uv.y, h - 0.2, h + 5.0, dfw.y));
        col = mix(col, vec3(0.1, 0.1, 0.11), mu);
        faceK = 1.0;
      }
      col *= faceK;
      if (fwid > 0.0 && fmask > 0.0) {
        float hw = 0.5 * fwid / 1.5;
        float sh_ = rbReach(sl, fdep, hw, fcap);
        vec4 Fn = rbFins(dg.x, dw.x, hw, sh_, fcoarse);
        float fa = 1.0 - smoothstep(0.1, 0.4, dw.x);
        float bk = fract(dg.x + sh_);
        col *= 1.0 - 0.3 * exp(-max(min(bk, 1.0 - bk) - hw, 0.0) * 1.5 / 0.35) * fa * fmask;
        float al = dot(rbP.xz, T.xz);
        float sheen = (0.94 + 0.12 * lmN(vec2(al * 0.06, y * 0.12)) + 0.08 * smoothstep(5.0, 22.0, y)) * (1.0 + 0.25 * (rbLum(sky) - 0.55));
        float vary = 0.96 + 0.08 * lmH(vec2(floor(dg.x + 0.5), 1.0));
        float front = flev, flank = flev * RB[25].y * mix(1.15, 0.75, Fn.w);
        if (blade) {
          vary *= mix(1.0, 0.95 + 0.1 * lmH(vec2(floor(dg.x + 0.5), did.y) + 7.0), fa);
          float bw = dw.x / (fwid / 1.5);
          // Stepped blade: a bright arris, a broad face and a turned return.
          front *= 1.0 + RB[25].w * (0.16 * rbIn(Fn.z, -0.1, 0.16, bw) - 0.28 * rbIn(Fn.z, 0.7, 1.1, bw) + 0.1 * (0.5 - Fn.z));
        }
        float joint = blade ? rbLine(dg.y, 0.012, dw.y) : 0.0;
        vec3 fc = vec3(0.98, 1.0, 1.02) * sheen * vary * (1.0 - 0.35 * joint) * mix(1.0, faceK, 0.7);
        float kk = Fn.x + Fn.y;
        col = mix(col, fc * (front * Fn.x + flank * Fn.y) / max(kk, 1e-3), kk * fmask);
      }
      rbAlb = vec3(0.0);
      rbSpec = rbOut(col) * rbDayK;
    }
  } else if (rbK == 6) {
    // Staggered panel soffit under the towers.
    bool west = rbP.x < -28.0;
    vec2 q = west ? rbP.zx : rbP.xz, w = west ? rbPw.yx : rbPw;
    float pan = rbPanels(q, w);
    vec4 b = west ? vec4(${[WEST.x0, WEST.z0, WEST.x1, WEST.z1].map(f).join(',')}) : vec4(${[EAST.x0, EAST.z0, EAST.x1, EAST.z1].map(f).join(',')});
    float edge = min(min(rbP.x - b.x, b.z - rbP.x), min(rbP.z - b.y, b.w - rbP.z));
    vec2 bg = rbP.xz / 5.0, bw = rbPw / 5.0;
    float beam = max(rbLine(bg.x, 0.05, bw.x), rbLine(bg.y, 0.05, bw.y));
    rbAlb = vec3(0.52, 0.47, 0.41) * pan * (1.0 - 0.45 * beam) * RB[13].w;
    rbOcc = mix(1.0, 0.5, smoothstep(0.0, 12.0, edge));
    rbFill = 1.6;
    vec2 c = fract((rbP.xz - b.xy) / 10.0) - 0.5;
    float pool = mix(0.4 + 1.15 * exp(-dot(c, c) * 6.0), 0.25 + 1.5 * exp(-dot(c, c) * 8.0), RB[33].y) * mix(1.2, mix(0.5, 0.35, RB[33].y), smoothstep(2.0, 16.0, edge));
    rbNight = rbWarm() * mix(pan, pan * pan * 1.1, RB[33].y) * pool * 0.2 * lmU0.y * RB[7].z * lamps + duskSky * 0.05;
  } else if (rbK == 7) {
    // Columns and piers in pale stone.
    float h = clamp((rbP.y - lmU0.y) / (lmU0.z - lmU0.y), 0.0, 1.0);
    float seam = max(rbLine(uv.x / 0.8, 0.01, fw.x / 0.8), rbLine(uv.y / 1.5, 0.007, fw.y / 1.5));
    rbAlb = vLmColor.rgb * (1.0 - 0.3 * seam) * (0.95 + 0.1 * lmN(uv * 0.7));
    rbOcc = mix(1.0, 0.6, h * h) * (1.0 - 0.3 * abs(rbN.x) * RB[15].z);
    float up = exp(-h * (lmU0.z - lmU0.y) / 3.5), down = exp(-(1.0 - h) * (lmU0.z - lmU0.y) / 3.0);
    float sideK = mix(1.0, 0.45 + 0.75 * abs(rbN.x), RB[15].z);
    if (rbP.y < 20.0 && rbDark < 1.0) {
      // Stone piers under the overhang, each face with its own tone.
      float sm = max(rbLine(uv.x / 0.85, 0.012, fw.x / 0.85), rbLine(uv.y / 1.2, 0.012, fw.y / 1.2));
      float sd = 0.5 + 0.5 * dot(rbN.xz, normalize(vec2(0.8, -0.6)));
      float tone = RB[26].w * mix(0.65, 1.14, sd) * mix(1.05, 0.78, smoothstep(0.3, 1.0, h)) * (1.0 - 0.3 * sm) * (0.96 + 0.08 * lmN(uv * 0.9));
      vec3 stone = vec3(1.03, 1.0, 0.96) * tone * (0.93 + 0.12 * lmH(floor(uv / vec2(0.85, 1.2))));
      if (lmU0.w < 0.5) stone *= 0.8;
      rbAlb = vec3(0.0);
      rbSpec = rbOut(stone) * rbDayK;
    }
    rbNight = (duskSky * vLmColor.rgb * 0.5 * mix(1.0, 0.45, RB[15].z) + rbWarm() * (0.22 * up + 0.2 * down + 0.02) * RB[11].z * (rbP.y < 20.0 ? RB[33].z : 1.0) * lamps * (1.0 - 0.3 * seam)) * sideK;
  } else if (rbK == 8) {
    rbAlb = vLmColor.rgb;
    float under = step(rbN.y, -0.5);
    rbNight = duskSky * vLmColor.rgb * 0.45 * RB[8].y + rbWarm() * lmU0.y * (0.25 + 0.75 * under) * lamps;
    rbFill = 1.0 + 0.5 * under;
  } else if (rbK == 9) {
    // Crown: the mullion grid carries on with blades that widen upward over dark louvres.
    float h = clamp(uv.y / lmU0.y, 0.0, 1.0);
    vec2 g = uv / vec2(1.5, 2.2), w = fw / vec2(1.5, 2.2);
    float bl = rbLine(g.x, mix(0.06, 0.3, h), w.x);
    float tr = rbLine(g.y, 0.015, w.y);
    float slat = rbCov(uv.y / 0.5, 0.0, 0.5, fw.y / 0.5);
    rbAlb = mix(vec3(0.14, 0.15, 0.16) * (0.7 + 0.6 * slat), silver * 0.95, max(bl, tr * 0.7));
    rbSpec = vec3(0.04, 0.045, 0.05) * rbDayK * (1.0 - bl);
    // Cool wash from the foot of the crown, brightest on the East Tower, in horizontal lines.
    float wash = (0.012 + 0.2 * exp(-h * 3.2)) * RB[19].w * (rbP.x < -28.0 ? 0.3 : 1.0);
    float lines = mix(0.4, 1.5, rbCov(uv.y / 2.2, 0.0, 0.45, fw.y / 2.2));
    rbNight = duskSky * rbAlb * 0.4 + vec3(0.78, 0.98, 1.05) * wash * lines * (1.0 - bl * 0.6) * (1.0 - slat * 0.4) * lamps;
  } else if (rbK == 10) {
    float rib = rbCov(uv.x / 1.0, 0.0, 0.5, fw.x / 1.0);
    rbAlb = vec3(0.16, 0.165, 0.17) * (0.6 + 0.8 * rib);
    float h = max(rbP.y - ${f(LV.deck)}, 0.0);
    rbOcc = mix(0.7, 0.4, smoothstep(0.0, 13.0, h));
    float scal = 0.5 + 0.5 * cos(uv.x / 6.0 * 6.2832);
    float top_ = exp(-max(13.4 - h, 0.0) / 3.0);
    // Lift lobbies glow between the ribs at the foot of the core.
    float bayc = uv.x / 10.0;
    float door = rbCov(bayc, 0.3, 0.7, fw.x / 10.0) * rbIn(h, -1.0, 3.6, fw.y) * (1.0 - 0.7 * rbLine(uv.x / 2.0, 0.04, fw.x / 2.0));
    rbNight = (duskSky * rbAlb * 0.3 + rbWarm() * (0.01 + 0.14 * exp(-h / 3.0) * scal + 0.1 * top_) * (0.4 + 1.0 * rib) * lamps) * RB[15].w + rbWarm() * door * (0.25 + 0.3 * h / 3.6) * lamps;
  } else if (rbK == 13) {
    // Ceiling under the podium with downlights.
    vec2 c = (fract(rbP.xz / 3.0) - 0.5) * 3.0;
    float e = max(rbPw.x, rbPw.y);
    float lamp = clamp((0.16 - length(c)) / e + 0.5, 0.0, 1.0) * min(1.0, 0.4 / e);
    float joint = max(rbLine(rbP.x / 1.5, 0.012, rbPw.x / 1.5), rbLine(rbP.z / 3.0, 0.006, rbPw.y / 3.0));
    rbAlb = vLmColor.rgb * (1.0 - 0.35 * joint);
    rbFill = 1.4;
    rbSpec = rbWarm() * lamp * 0.5 * rbDayK;
    rbNight = rbWarm() * ((0.5 + 0.8 * exp(-dot(c, c) / 1.5)) * lmU0.y * (1.0 - 0.4 * joint) + lamp * 1.2) * lamps + duskSky * 0.05;
  } else {
    rbAlb = vec3(0.5);
    rbNight = vLmColor.rgb * lmU0.y * lamps + duskSky * 0.2;
  }
  rbOcc *= vLmColor.a;
  diffuseColor.rgb = vec3(0.5);
  roughnessFactor = 0.6;
  metalnessFactor = 0.0;
  normal = lmN0;
  totalEmissiveRadiance = vec3(0.0);
  lmOcc = 1.0; lmAO = 1.0;
#ifdef SR_LIT
  srWetMask = 0.0; srSkyVis = 1.0;
#endif
}
`;

const LIT = /* glsl */`
if (rbOn > 0.0) {
  vec3 dc = max(material.diffuseContribution, vec3(0.05));
  vec3 sunI = reflectedLight.directDiffuse / dc * rbEx;
  vec3 ambI = reflectedLight.indirectDiffuse / dc * rbEx;
  // Open shade: sky from above and light returned by pale paving and sunlit neighbours.
  float up = rbN.y * 0.5 + 0.5;
  float toward = 0.5 + 0.5 * dot(rbN.xz, normalize(rbSun.xz + vec2(1e-4, 0.0)));
  vec3 amb = mix(vec3(0.2, 0.195, 0.19), vec3(0.42, 0.44, 0.48), up) * (1.0 + 0.3 * (toward - 0.5) * RB[12].w) * rbDayK;
  amb = mix(amb, min(ambI, vec3(0.8)), 0.25) * RB[3].w * rbFill * mix(1.0, RB[18].w, abs(rbN.x));
  vec3 diff = rbAlb * (amb * rbOcc + min(sunI, vec3(1.5)) * 0.8);
  vec3 night = rbCap(rbNight, 0.6, 1.3);
  float day = 1.0 - rbDark;
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  reflectedLight.indirectDiffuse = rbDayOut(diff) * day / rbEx;
  reflectedLight.indirectSpecular = rbDayOut(rbSpec) * day / rbEx;
  totalEmissiveRadiance = night * rbDark / rbEx;
#ifdef SR_LIT
  if (rbDark > 0.0) srIndoorMix = 1.0;
#endif
} else if (rbDark > 0.0) {
  float near_ = rbP.y > 20.0 ? 0.05 : 0.04 * (1.0 - smoothstep(0.0, 8.0, rbP.y));
  totalEmissiveRadiance += diffuseColor.rgb * rbWarm() * near_ * 2.0 * rbDark * lmAO / rbEx;
}
`;

// The id keeps this building outside the shared shore wash, as before.
const uber = extendUber({ id: 'one-raffles-quay-facade-ioi-rebuild', pars: PARS, code: CODE, lit: LIT, uniforms });

const make = (kind: number, p: number[] = [], s: SurfaceSpec = {}): Surface =>
  surface({ color: 0x808080, variation: 0, grime: 0, roughness: 0.6, ...s, params: [kind, ...p], uber, bake: false });

/** Plain kit surface in the same draw call. */
export const plain = (s: SurfaceSpec): Surface => surface({ ...s, params: [0], uber });

export const towerGlass = (fh: number, seed: number, shades: 0 | 1 | 2, far = 0) => make(1, [fh, 0.26, seed, shades, 0.03, far]);
/** `blades`: 1 drawn in the skin, 0 none. */
export const podiumSkin = (foot: number, vent: number, blades = 1, battens = 1) => make(2, [foot, vent, 3, blades, battens]);
export const podiumOffice = (fh: number, far = 0) => make(3, [fh, 0.18, 83, 0, 0, far]);
export const wingSkin = (o: { top?: number; blade?: number; led?: number; taper?: number; lobby?: number }) =>
  make(4, [STOREY, o.top ?? 0, 5, o.blade ?? 0, o.led ?? 1, o.taper ?? 0, o.lobby ?? STOREY]);
export const shop = (h: number, gain = 1, seed = 9) => make(5, [h, gain, seed]);
/** Frontage in 9 m bays; the per-vertex phase picks the kind of bay. */
export const frontage = (h: number) => make(5, [h, 1, 9, 1]);
export const coffer = (gain = 1) => make(6, [gain]);
export const column = (color: number, y0: number, y1: number, free = 0) => make(7, [y0, y1, free], { color });
export const trim = (color: number, glow = 0) => make(8, [glow], { color });
export const crown = (h: number) => make(9, [h]);
export const core = () => make(10);
export const notch = (fh: number) => make(11, [fh, 0, 71]);
export const lamp = (color: number, k: number) => make(12, [k], { color });
export const under = (color: number, k: number) => make(13, [k], { color });
