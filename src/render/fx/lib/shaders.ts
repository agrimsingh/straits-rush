/** Sprite shapes understood by the particle shader. */
export const Shape = {
  /** Soft round glow or shadow. param: falloff sharpness (default 4); negative keeps full saturation (gameplay cues). */
  Glow: 0,
  /** Velocity streak, bright head and fading tail, soft halo. */
  Spark: 1,
  /** Thin line tapered at both ends: air, water streaks. */
  Streak: 2,
  /** Ring. param: thickness 0..1 (default 0.12). */
  Ring: 3,
  /** Soft lit vapour, evolving over life. `stretch` lengthens it along its motion, centred. */
  Smoke: 4,
  /** Thin torn vapour. */
  Wisp: 5,
  /** Exhaust plume with shock diamonds; use with an axis. param: diamond count. */
  Jet: 6,
  /** Crackling filament across the sprite. param: jitter amount. */
  Arc: 7,
  /** Irregular chip or shard. */
  Flake: 8,
  /** Tight hot core with a wide halo. param 1 keeps full saturation (gameplay cues). */
  Flash: 9,
  /** Cluster of small droplets or grit. */
  Spray: 10,
  /** Noisy flame ball, eroding over life. */
  Fire: 11,
  /** Torn sheet of water that breaks into strands over life. Best stretched. */
  Sheet: 12,
  /** Narrow tapered blade for grass clippings. */
  Blade: 13,
  /** Broken ripple ring with a trailing inner ring; use flat. param: thickness (default 0.1). */
  Ripple: 14,
  /**
   * Volumetric exhaust plume from pos along `ax,ay,az`, consistent from every angle.
   * size: bounding diameter (visible plume is about a third of it). color: core, glow: sheath.
   * param: number of shock knots. core: whiteness of the core.
   */
  Plume: 15,
  /** Fine spark: narrow hot head, tapered coloured tail. param 1: saturated cue spark; 2: hairline metal spark that scatters when it bounces; 3: the same, a little bolder where fewer sparks are drawn. */
  Ember: 16,
  /** Crystalline frost on a surface, sampled in world space; use flat. param: radius 0..1 of a denser band. `core` erodes it over life. */
  Frost: 17,
  /** Tumbling slip of paper. param > 0.5 prints faint receipt lines. Use `aspect` for its proportions. */
  Paper: 18,
  /** Small specular glint with two soft diffraction spikes. param: spike strength (default 1). */
  Glint: 19,
  /** Thin torn curtain of water, streaked along its motion. Use with `stretch`. */
  Curtain: 20,
  /** Dense cluster of fine droplets that spreads over life. */
  Droplets: 21,
  /** Turbulent smoke or dust with wispy structure. `param` 0 smoke .. 1 dust, 2 tyre smoke. `core` erosion. */
  Billow: 22,
  /** Cluster of small irregular clods or chips. */
  Clods: 23,
  /** Cluster of short, thin grass clippings. */
  Clippings: 24,
  /** Fine streaky mist. */
  Haze: 25,
  /** Raymarched volume of smoke (rich tier only). param 0 smoke, 1 dust, 2 mist, 3 bright road mist, 4 billowing tyre smoke. aspect flattens it. */
  Volume: 26,
  /** Hollow shell of glittering ice grains (rich tier only). */
  Dome: 29,
  /** Feathery frost ring; use flat. param: position 0..1 of an inner ring (rich tier only). */
  Rime: 30,
} as const;
export type ShapeId = (typeof Shape)[keyof typeof Shape];

export const PARTICLE_VERT = /* glsl */ `
attribute vec4 iPos;
attribute vec4 iVec;
attribute vec4 iCol;
attribute vec4 iMisc;
attribute vec4 iLook;
attribute vec4 iGlow;
uniform vec4 uFxView;
uniform float uFxLit;
uniform vec4 uFxParams;
//FX_LOCAL
varying vec3 vLocal;
varying float vDens;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vMisc;
varying vec4 vLook;
varying vec3 vGlow;
varying vec3 vWorld;
varying vec3 vT;
varying vec3 vB;
varying float vShape;
varying float vFloor;

void main() {
  float code = iVec.w;
  float shape = floor(code / 4.0 + 0.01);
  float mode = code - shape * 4.0;
  vec3 c = iPos.xyz;
  float hw = iPos.w * 0.5;
  vec3 toCam = cameraPosition - c;
  float dist = max(length(toCam), 1e-3);
  vec3 V = toCam / dist;
  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 q = position.xy;
  float cs = cos(iMisc.x), sn = sin(iMisc.x);
  vec2 rq = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);
  // Keep sub-pixel sprites at least ~1.3 px wide and dim them to conserve energy.
  float minHw = uFxView.z * dist * 0.75;
  float energy = 1.0;
  // Hairline sparks keep most of their brightness at the one-pixel limit.
  if (shape == 16.0 && iLook.w > 2.5) { if (hw < minHw * 1.35) { energy = mix(1.0, hw / (minHw * 1.35), 0.3); hw = minHw * 1.35; } }
  else if (shape == 16.0 && iLook.w > 1.5 && hw < minHw * 1.2) { energy = mix(1.0, hw / (minHw * 1.2), 0.4); hw = minHw * 1.2; }
  if (uFxLit < 0.5 && hw < minHw) { energy = hw / minHw; hw = minHw; }
  vec3 P; vec3 T = camR; vec3 B = camU;
  vec2 uv = q;
  bool vapour = uFxLit > 0.5 && (shape == 4.0 || shape == 5.0 || shape > 19.5);
  // Bound the fill cost of vapour close to the lens.
  if (vapour) hw = min(hw, max(dist * 0.4, 0.6));
  vDens = 1.0;
  if (vapour && mode > 0.5 && mode < 1.5) {
    // Centre-stretched puff; the stretch collapses smoothly when seen end-on.
    vec3 ax = iVec.xyz - V * dot(iVec.xyz, V);
    float len = length(ax);
    vec3 A = len > 1e-4 ? ax / len : camU;
    // Turn each smoke puff by its own angle so neighbours do not line up.
    bool tyre = shape == 22.0 && iLook.w > 1.5;
    if (tyre) {
      // Tyre smoke lies low: an upright card, wider than tall, lengthened along the path seen side-on.
      len = length(ax - camU * dot(ax, camU)); A = camR;
    } else if (shape == 22.0) { float tw = (iMisc.y - 0.5) * 1.4 + (1.0 - smoothstep(0.0, hw, len)) * iMisc.x; A = A * cos(tw) + cross(V, A) * sin(tw); }
    vec3 sd = cross(A, V);
    float along = hw + len * 0.5;
    if (tyre) { sd = -camU; along = hw * 1.2 + len * 0.5; }
    P = c + A * q.y * along + sd * q.x * (tyre ? hw * 0.88 : hw);
    T = sd; B = A;
    vDens = shape > 19.5 ? 1.0 : mix(1.0, hw / along, 0.5);
  } else if (mode < 0.5) {
    T = camR * cs + camU * sn; B = camU * cs - camR * sn;
    P = c + (T * q.x * iMisc.w + B * q.y) * hw;
  } else if (shape == 15.0) {
    // Bounding card around the plume; the fragment stage integrates the volume.
    vec3 ax = iVec.xyz, mid = c + ax * 0.5;
    vec3 Vm = normalize(cameraPosition - mid);
    vec3 A = ax - Vm * dot(ax, Vm);
    float len = length(A);
    A = len > 1e-4 ? A / len : camU;
    vec3 sd = cross(A, Vm);
    // Shift toward the eye so the card clears the nozzle, widening to cover the same cone.
    float md = max(length(cameraPosition - mid), 0.1), fwd = min(length(ax) * 0.5 + hw, md * 0.5);
    P = mid + (A * q.y * (len * 0.5 + hw * 1.6) + sd * q.x * hw * 1.6);
    P = cameraPosition + (P - cameraPosition) * (1.0 - fwd / md);
    T = c; B = ax;
  } else if (mode < 2.5) {
    vec3 ax = iVec.xyz;
    float len = length(ax);
    vec3 A = len > 1e-5 ? ax / len : camU;
    vec3 sd = cross(A, V);
    float sl = length(sd);
    sd = sl > 1e-4 ? sd / sl : camR;
    float s = q.y * 0.5 + 0.5;
    if (mode < 1.5) {
      // Streak: head at c, trailing against the motion.
      float pad = hw;
      P = c + A * mix(-len - pad, pad, s) + sd * q.x * hw;
    } else {
      P = c + ax * s + sd * q.x * hw;
    }
    T = sd; B = A;
  } else {
    vec3 N = normalize(iVec.xyz);
    vec3 t0 = abs(N.y) < 0.99 ? normalize(cross(vec3(0.0, 1.0, 0.0), N)) : vec3(1.0, 0.0, 0.0);
    vec3 b0 = cross(N, t0);
    T = t0 * cs + b0 * sn; B = b0 * cs - t0 * sn;
    P = c + (T * q.x * iMisc.w + B * q.y) * hw;
  }
  vLocal = vec3(0.0);
  if (uFxLit > 0.5) {
    // Lamps matter at night and indoors; compress so a nearby effect light tints without burning out.
    vec3 L = fxLocal(mix(c, P, 0.6) + vec3(0.0, 0.3, 0.0)) * mix(0.15, 1.0, uFxParams.y);
    vLocal = L / (1.0 + max(L.r, max(L.g, L.b)) / ((shape > 19.5 ? 0.6 : 0.32) * uFxParams.x));
  }
  vUv = uv; vT = T; vB = B; vShape = shape; vWorld = P;
  vMisc = iMisc; vLook = iLook; vGlow = iGlow.rgb; vFloor = iLook.z;
  if (shape == 15.0) vMisc.x = hw;
  float fade = smoothstep(uFxView.x, uFxView.x + (uFxView.y - uFxView.x) * clamp(iPos.w, 0.25, 1.5), dist);
  if (iGlow.w < 0.0) fade *= smoothstep(3.0, 7.5, dist);
  vCol = vec4(iCol.rgb, iCol.a * fade * energy);
  // Pull billboards toward the camera along the view ray to reduce ground clipping.
  float push = mode > 2.5 || shape == 15.0 ? 0.0 : min(hw * max(iGlow.w, 0.0), dist * 0.5);
  // Smoke clears the road in depth; the fragment stage softens the contact.
  if (shape == 22.0 && mode < 1.5) push = min(hw * 1.3, dist * 0.45);
  vec3 Pv = P + (cameraPosition - P) / max(length(cameraPosition - P), 1e-3) * push;
  gl_Position = projectionMatrix * viewMatrix * vec4(Pv, 1.0);
}
`;

export const PARTICLE_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform sampler2D uNoise;
uniform sampler2D uVapour;
uniform float uFxLit;
uniform vec4 uFxView;
varying vec3 vLocal;
varying float vDens;
varying vec2 vUv;
varying vec4 vCol;
varying vec4 vMisc;
varying vec4 vLook;
varying vec3 vGlow;
varying vec3 vWorld;
varying vec3 vT;
varying vec3 vB;
varying float vShape;
varying float vFloor;

vec4 atlas(float cell, vec2 uv) {
  vec2 o = vec2(mod(cell, 2.0), floor(cell / 2.0));
  return textureLod(uAtlas, (o + clamp(uv * 0.5 + 0.5, 0.02, 0.98)) * 0.5, 0.0);
}
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// Two layers of noise drifting apart over the puff's life. Returns density; grad is the density slope.
float vapour(vec2 p, float seed, float t, float thin, out vec2 grad) {
  vec2 o = vec2(seed * 7.13, seed * 3.71);
  float sc = mix(0.42, 0.6, thin);
  vec2 uv = p * sc * vec2(1.0, mix(1.0, 1.35, thin)) + o;
  vec4 a = texture2D(uVapour, uv + vec2(0.05, -0.08) * t);
  vec4 b = texture2D(uVapour, uv * 1.3 + a.bg * 0.18 + vec2(-0.07, 0.04) * t + 0.37);
  float n = a.r * 0.6 + b.g * 0.4;
  grad = (a.ba - 0.5) * 0.5;
  float r = length(p + (a.ba - 0.5) * 0.35);
  float body = clamp(1.0 - r * r, 0.0, 1.0);
  body *= body;
  return body * mix(1.25, 1.6, thin) * mix(mix(0.6, 0.3, thin), 1.3, n);
}
// Scattered specks on a jittered grid. Returns coverage; id is a per-speck random.
// px is the size of a pixel in grid cells: sub-pixel specks widen and fade instead of shimmering.
float specks(vec2 q, float keep, float rad, float stretch, float jag, float px, out float id) {
  vec2 c = floor(q), f = fract(q) - 0.5;
  float h = hash1(dot(mod(c, 251.0), vec2(1.0, 57.0)) + 0.5);
  id = h;
  float r0 = rad * (0.55 + 0.9 * fract(h * 5.1));
  float r = max(r0, min(px * 0.8, 0.3));
  float fade = clamp((r0 * r0) / (r * r) * 1.6, 0.0, 1.0);
  float on = step(fract(h * 3.3), keep) * fade;
  float room = max(0.5 - r * max(stretch, 1.0) * 1.1, 0.0);
  vec2 o = (vec2(fract(h * 13.7), fract(h * 71.3)) - 0.5) * 2.0 * room;
  vec2 d = (f - o) / r;
  if (jag > 0.0) {
    float an = h * 40.0; d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d;
    d.y /= stretch;
    float e = max(abs(d.x) * 0.95 + d.y * 0.35, abs(d.y + d.x * 0.3) * 0.9);
    e = max(e, -d.x * 0.6 - d.y * 0.85);
    return (1.0 - smoothstep(0.75, 1.05, e)) * on;
  }
  d.y /= stretch;
  return (1.0 - smoothstep(0.3, 1.0, length(d))) * on;
}
// Light reaching airborne matter. After dark a soft floor in the sky's hue keeps silhouettes readable.
vec3 fxAirLight(vec3 alb, vec3 N, vec3 V, float occl, float dens, float lift) {
  vec3 col = fxSmokeLight(alb, N, V, occl, dens);
  vec3 sky = uFxSky / max(dot(uFxSky, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  col += alb * mix(vec3(1.0, 0.97, 0.93), clamp(sky, 0.6, 1.4), 0.35) * lift * uFxParams.y * uFxParams.x;
  return col + alb * vLocal * 2.2;
}
float plumeCoreR(float sc, float knot) { return mix(0.1, 0.055, sc) * (0.7 + 0.55 * knot); }
float plumeCore(float rr, float s, float knot) {
  float sc = clamp(s, 0.0, 1.0), cr = plumeCoreR(sc, knot);
  return exp(-rr / (cr * cr)) * smoothstep(-0.03, 0.02, s) * (exp(-sc * 4.5) + knot * 0.5);
}
// Emission gathered along the view ray through a tapered plume.
vec3 plume(vec3 o, vec3 ax, float R, vec3 hot, vec3 cool, float knots, float seed, float white, out float cover) {
  cover = 0.0;
  float L = max(length(ax), 1e-3);
  vec3 A = ax / L, D = normalize(vWorld - cameraPosition), w0 = cameraPosition - o;
  float b = dot(D, A), e = dot(A, w0);
  // Clip the ray to a bounding cylinder capped at both ends.
  vec3 wp = w0 - A * e, dp = D - A * b;
  float qa = dot(dp, dp), qb = dot(wp, dp), qc = dot(wp, wp) - R * R;
  float t0 = -1e5, t1 = 1e5;
  if (qa > 1e-6) {
    float disc = qb * qb - qa * qc;
    if (disc <= 0.0) return vec3(0.0);
    disc = sqrt(disc);
    t0 = (-qb - disc) / qa; t1 = (-qb + disc) / qa;
  } else if (qc > 0.0) return vec3(0.0);
  if (abs(b) > 1e-5) {
    float ta = (-0.03 * L - e) / b, tb = (L - e) / b;
    t0 = max(t0, min(ta, tb)); t1 = min(t1, max(ta, tb));
  } else if (e < -0.03 * L || e > L) return vec3(0.0);
  if (t1 <= t0) return vec3(0.0);
  vec3 X = normalize(cross(A, abs(A.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), Y = cross(A, X);
  const int N = 16;
  float ds = (t1 - t0) / float(N);
  float tm = uFxParams.w;
  float sheathE = 0.0, coreE = 0.0, tailE = 0.0;
  for (int i = 0; i < N; i++) {
    vec3 q = w0 + D * (t0 + (float(i) + 0.5) * ds);
    float s = dot(q, A) / L, sc = clamp(s, 0.0, 1.0);
    vec2 r = vec2(dot(q, X), dot(q, Y)) / R;
    float turb = smoothstep(0.05, 0.5, sc);
    vec4 nz = textureLod(uVapour, vec2(sc * 0.55 - tm * 2.6 + seed * 7.0, seed * 3.0 + r.x * 0.3 + r.y * 0.2), 0.0);
    float fine = textureLod(uVapour, vec2(sc * 1.1 - tm * 4.7 + seed * 5.0, r.y * 0.7 - r.x * 0.45 + seed), 0.0).g;
    vec2 rw = r + (nz.ba - 0.5) * turb * 1.2;
    float rr = dot(rw, rw);
    float ends = smoothstep(-0.03, 0.04, s) * (1.0 - smoothstep(0.4, 1.0, sc));
    // Soft shock knots on the axis, dimming downstream.
    float ph = fract(sc * knots) - 0.5;
    float knot = exp(-ph * ph * 22.0) * (1.0 - smoothstep(0.1, 0.75, sc)) * smoothstep(0.0, 0.5 / knots, sc);
    // Swells just past the outlet, then tapers.
    float rad = mix(0.17, 0.37, smoothstep(0.0, 0.26, sc)) * mix(1.0, 0.42, smoothstep(0.32, 1.0, sc)) * mix(1.0, 0.8 + nz.g * 0.4, turb);
    float body = exp(-rr / (rad * rad)) * ends * mix(1.0, clamp(0.05 + 3.4 * (fine * 0.7 + nz.r * 0.5 - 0.25), 0.0, 2.6), turb);
    coreE += plumeCore(dot(r, r), s, knot) * (0.75 + 0.5 * fine);
    sheathE += body * (1.0 - sc * 0.5);
    tailE += body * sc;
  }
  // Normalise by radius; compress the long path seen end-on so it stays translucent.
  float k = ds / (R * 0.6);
  sheathE *= k; tailE *= k; coreE *= k * 2.6;
  // Side-on the thin core is finer than the march, so integrate it in closed form there.
  float sideOn = smoothstep(0.04, 0.2, qa);
  if (sideOn > 0.0) {
    vec3 q = w0 + D * (-qb / qa);
    float s = dot(q, A) / L, sc = clamp(s, 0.0, 1.0);
    vec3 r = (q - A * (s * L)) / R;
    float ph = fract(sc * knots) - 0.5;
    float knot = exp(-ph * ph * 22.0) * (1.0 - smoothstep(0.1, 0.75, sc)) * smoothstep(0.0, 0.5 / knots, sc);
    float cr = plumeCoreR(sc, knot);
    coreE = mix(coreE, plumeCore(dot(r, r), s, knot) * cr * 1.772 * 2.6 / 0.6 / sqrt(qa), sideOn);
  }
  float sh = 1.0 - exp(-sheathE * 1.1);
  hot = fxNatural(hot); cool = fxNatural(cool);
  float ce = coreE / (1.0 + coreE * 0.3);
  float m = max(cool.r, max(cool.g, cool.b));
  vec3 hue = cool / max(m, 1e-4);
  float norm = clamp(pow(0.42 / max(dot(hue, vec3(0.2126, 0.7152, 0.0722)), 0.05), 0.7), 0.6, 1.6);
  // Dense parts burn hotter than the thin fringe and the tail.
  vec3 bodyc = mix(mix(hot, cool, mix(0.95, 0.45, sh * sh)), cool, clamp(tailE / max(sheathE, 1e-3) * 1.6, 0.0, 1.0)) * norm;
  vec3 hotc = fxHot(hot, white) * mix(1.0, norm, 0.6);
  cover = sh * 0.85;
  return bodyc * sh * (0.5 + 0.25 * sh) + hotc * ce;
}
float noise1(float x) { float i = floor(x), f = fract(x); return mix(hash1(i), hash1(i + 1.0), f); }

void main() {
  int sh = int(vShape + 0.5);
  if (sh == 15 && uFxLit < 0.5) {
    float cv;
    vec3 e = plume(vT, vB, vMisc.x, vCol.rgb, vGlow, vLook.w > 0.0 ? vLook.w : 5.0, vMisc.y, vLook.y, cv);
    e *= vCol.a * uFxGain;
    if (!(e.r + e.g + e.b > 0.003)) discard;
    fxOut(e, cv * vLook.x * uFxParams.z * vCol.a, vWorld);
  } else {
  vec2 p = clamp(vUv, -1.0, 1.0);
  if (sh >= 20) {
    float sd = vMisc.y, t = vMisc.z, id;
    vec2 o = vec2(sd * 7.13, sd * 3.71);
    float a = 0.0, op = clamp(vCol.a, 0.0, 1.5);
    float px = max(length(fwidth(vUv)), 1e-4);
    float win = smoothstep(1.0, 0.7, max(abs(p.x), abs(p.y)));
    if (sh == 22 || sh == 25) win = 1.0 - smoothstep(0.35, 0.95, length(p));
    if (vFloor > -9e3) win *= smoothstep(0.0, sh == 22 ? (vLook.w > 1.5 ? 0.4 : 0.6) : sh == 25 ? 0.35 : 0.06, vWorld.y - vFloor);
    // Shading inputs, resolved only for covered pixels.
    vec2 nq = p; float occl = 1.0, thick = 0.25, lift = 0.2, gain = 1.0;
    if (sh == 20) {
      // A thin film of water, fanning out from its root and tearing into strands and drops.
      vec4 w = texture2D(uVapour, vec2(p.x * 0.3, p.y * 0.2 - t * 0.12) + o);
      vec2 q = p + (w.ba - 0.5) * 0.5;
      // Bow the sheet so its strands arc over.
      q.x += (fract(o.x * 13.0) - 0.5) * 0.9 * (p.y * p.y - 0.3);
      float up = p.y * 0.5 + 0.5;
      float wid = mix(0.5, 0.95, up);
      float body = clamp(1.0 - (q.x * q.x) / (wid * wid) - q.y * q.y * 1.1, 0.0, 1.0);
      vec4 nz = texture2D(uNoise, vec2(q.x * 0.8, q.y * 0.5 - t * 0.15) + o);
      float d = body * (0.4 + nz.r * 0.8 + nz.g * 0.5) - 0.28 - t * 0.6 - up * 0.2;
      float film = smoothstep(-0.15, 1.0, d);
      float sp = specks(vec2(p.x * 11.0, p.y * 8.0) + o * 10.0, 0.6, 0.13, 1.4, 0.0, px * 10.0, id) * smoothstep(-0.3, 0.0, d) * smoothstep(0.0, 0.3, body + 0.15);
      a = min(film * (0.3 + 0.4 * nz.b + 0.25 * nz.g) + sp * 0.6, 0.8) * min(op, 0.9);
      nq = vec2(q.x * 0.7 + (nz.r - 0.5), q.y * 0.5); lift = 0.24 + 0.1 * uFxParams.y; gain = 0.85 + 0.3 * nz.g + 0.6 * sp + 0.2 * nz.b;
    } else if (sh == 21) {
      float cl = texture2D(uNoise, p * 0.45 + o).r;
      float env = clamp(1.0 - dot(p, p) * 1.15, 0.0, 1.0);
      float keep = env * smoothstep(0.2, 0.8, cl + 0.15) * 0.75 * (1.0 - t * 0.6);
      float sc = 1.0 - t * 0.35;
      vec2 g = p * sc;
      float s1 = specks(g * 9.0 + o * 9.0, keep * 0.7, 0.13, 1.7, 0.0, px * 9.0 * sc, id);
      float gl = 0.4 + 1.4 * step(0.88, fract(id * 17.0));
      float s2 = specks(g * 15.0 + o * 5.0, keep, 0.16, 1.4, 0.0, px * 15.0 * sc, id);
      a = (max(s1 * 0.8, s2 * 0.55) + env * env * cl * 0.16) * op;
      thick = 0.2; lift = 0.26; gain = 0.95 + s1 * gl * 0.5;
    } else if (sh == 22 && vLook.w > 1.5) {
      // Tyre smoke: soft lobes shaded by the density between them and the sun, inside a thin veil.
      vec2 sc = vec2(0.26, 0.34);
      vec4 w = texture2D(uVapour, p * sc + o + vec2(-t * 0.1, 0.0));
      vec2 q = p + (w.ba - 0.5) * (0.3 + t * 0.2);
      vec2 ls = vec2(dot(uFxSunDir, vT), dot(uFxSunDir, vB));
      vec2 uv1 = q * sc * 1.1 + o * 1.3 + vec2(-t * 0.08, t * 0.05);
      vec4 n1 = texture2D(uVapour, uv1);
      float ahead = texture2D(uVapour, uv1 + ls * 0.07).r;
      float body = clamp(1.0 - dot(q, q) * 1.05, 0.0, 1.0);
      float lobe = smoothstep(0.25, 0.8, n1.r * 0.75 + n1.g * 0.25);
      float d = body * (0.45 + 0.55 * body) * (0.7 + lobe * 1.2) - vLook.y * t * 0.25 * (1.2 - n1.r);
      float dens = max(d, 0.0) * (0.8 + 0.4 * smoothstep(0.1, 0.8, d));
      a = 1.0 - exp(-dens * op * 2.3);
      occl = clamp(0.75 + (n1.r - ahead) * 1.0 + dot(p, ls) * 0.25, 0.45, 1.1);
      nq = q * 0.6; thick = min(dens, 1.0) * 0.8; lift = 0.1;
      gain = mix(0.84, 1.06, smoothstep(0.45, 1.1, occl)) * mix(1.0, 0.82, uFxParams.y);
      win = 1.0 - smoothstep(0.5, 0.98, length(p));
      if (vFloor > -9e3) win *= smoothstep(0.0, 0.4, vWorld.y - vFloor);
    } else if (sh == 22) {
      // Domain-warped turbulence: soft translucent body with curling wisps at the edges.
      float dust = vLook.w;
      vec4 w = texture2D(uVapour, p * 0.26 + o + vec2(0.0, -t * 0.1));
      vec2 warp = (w.ba - 0.5) * 0.55;
      vec2 q = p + warp;
      vec4 n1 = texture2D(uVapour, q * 0.4 + o * 1.3 + vec2(t * 0.08, -t * 0.04));
      vec4 n2 = texture2D(uNoise, q * 0.5 + o + warp * 0.4);
      float body = clamp(1.0 - dot(q, q) * 1.15, 0.0, 1.0);
      body *= body * (1.5 - 0.5 * body);
      float n = n1.r * 0.6 + n1.g * 0.25 + n2.r * 0.15;
      float d = body * (0.55 + n * 1.1) - vLook.y * t * 0.3 * (1.2 - n);
      float dens = clamp(d, 0.0, 1.5);
      dens = mix(dens * (0.85 + 0.3 * n2.b), smoothstep(0.0, 1.3, dens) * 1.1, dust * 0.5);
      a = 1.0 - exp(-dens * op * 2.3);
      // Self-shadow from the slope between the two noise layers.
      vec2 ls = vec2(dot(uFxSunDir, vT), dot(uFxSunDir, vB));
      occl = clamp(0.72 + (n1.r - w.r) * 0.45 + dot(p, ls) * 0.3, 0.4, 1.1);
      nq = q + vec2(0.0, 0.3); thick = min(dens, 1.0) * 0.8; lift = mix(0.1, 0.11, dust); gain = mix(0.86, 1.05, occl) * mix(1.0, 0.82, uFxParams.y * (1.0 - dust));
    } else if (sh == 23 || sh == 24) {
      float env = clamp(1.0 - dot(p, p) * 1.1, 0.0, 1.0);
      bool grass = sh == 24;
      float k = 5.0 * (1.0 - t * 0.35);
      vec2 g = p * k + o * 11.0 + t * 0.5;
      float rad = grass ? 0.05 : 0.1, st = grass ? 2.6 : 1.3;
      float c0 = specks(g, env * 0.8, rad, st, 1.0, px * k, id);
      // A short smear along the motion, and a darker underside on each chip.
      float id2, blur = specks(g + vec2(0.0, 0.09 * (1.0 - t)), env * 0.8, rad, st, 1.0, px * k, id2);
      float shade = specks(g + vec2(0.03, -0.05), env * 0.8, rad, st, 1.0, px * k, id2);
      a = max(c0, blur * 0.45) * op;
      nq = vec2(fract(id * 7.0), fract(id * 11.0)) - 0.5; thick = 0.9; lift = 0.02; gain = (0.45 + 0.5 * fract(id * 23.0)) * mix(1.15, 0.6, shade);
    } else {
      vec2 hs = vMisc.w > 1.2 ? vec2(0.3, 0.4) : vec2(0.5, 0.18);
      vec4 w = texture2D(uVapour, p * hs + vec2(t * 0.1, -t * 0.1) + o);
      vec2 q = p + (w.ba - 0.5) * 0.5;
      float body = clamp(1.0 - dot(q, q) * 1.1, 0.0, 1.0);
      a = 1.0 - exp(-body * body * (0.3 + w.r * 1.4) * (0.8 + 0.4 * w.g) * op * 1.8);
      nq = vec2(0.0, 0.5); thick = 0.2; lift = 0.1;
    }
    a = clamp(a * win, 0.0, 1.0);
    if (!(a > 0.003)) discard;
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vT * nq.x + vB * nq.y + cross(vT, vB) * 0.85 + vec3(0.0, 0.4, 0.0));
    vec3 col = fxAirLight(vCol.rgb, N, V, occl, thick, lift) * gain + vGlow * uFxGain;
    fxOut(col * a, a, vWorld);
  } else {
  float r2 = dot(p, p);
  float seed = vMisc.y, t = vMisc.z;
  float core = vLook.y, param = vLook.w;
  float a = 0.0, heat = 0.0;
  vec3 nrm = vec3(0.0, 0.0, 1.0);
  float cav = 1.0, sheath = 0.0;
  float edge = clamp(1.0 - r2, 0.0, 1.0);

  if (sh == 0) {
    float k = param != 0.0 ? abs(param) : 4.0;
    a = exp(-r2 * k) * edge;
    heat = a * a;
  } else if (sh == 1) {
    float x = abs(p.x), s = p.y * 0.5 + 0.5;
    float along = mix(0.3, 1.2, s * s) * (1.0 - smoothstep(0.85, 1.0, s)) * smoothstep(0.0, 0.25, s);
    float across = exp(-x * x * 5.0) ;
    float halo = max(1.0 - x, 0.0);
    a = (across + halo * halo * 0.25) * along;
    heat = exp(-x * x * 16.0) * smoothstep(0.2, 0.85, s);
  } else if (sh == 2) {
    float x = 1.0 - abs(p.x);
    float along = 1.0 - abs(p.y);
    a = x * (0.6 + x) * min(1.0, along * 1.6);
    heat = a * 0.5;
  } else if (sh == 3) {
    float th = param > 0.0 ? param : 0.12;
    float d = (sqrt(r2) - (0.92 - th)) / th;
    a = exp(-d * d * 3.0) * (1.0 - smoothstep(0.85, 1.0, r2));
    a += 0.1 * smoothstep(-3.0, 0.0, d) * step(d, 0.0);
    heat = exp(-d * d * 12.0);
  } else if (uFxLit > 0.5 && (sh == 4 || sh == 5)) {
    vec2 grad;
    float thin = sh == 5 ? 1.0 : 0.0;
    float d = vapour(p, seed, t, thin, grad);
    float er = 0.02 + thin * 0.1 + core * t * 0.45;
    d = max(d - er, 0.0) / (1.0 - er * 0.6);
    // Beer-Lambert style extinction keeps the falloff soft at any opacity.
    float op = clamp(vCol.a, 0.0, 1.0) * vDens;
    op = op / (1.0 + op * 0.75);
    a = (1.0 - exp(-d * op * 3.2)) * smoothstep(1.0, 0.7, max(abs(p.x), abs(p.y)));
    cav = clamp(d, 0.0, 1.0);
    nrm = normalize(vec3(p * 0.8 - grad * 1.5, 0.9));
  } else if (sh == 4 || sh == 5 || sh == 10 || sh == 11) {
    float cell = sh == 5 ? 2.0 : sh == 10 ? 3.0 : (fract(seed * 7.31) < 0.5 ? 0.0 : 1.0);
    vec4 tx = atlas(cell, p);
    nrm.xy = tx.rg * 2.0 - 1.0;
    nrm.z = sqrt(max(1.0 - dot(nrm.xy, nrm.xy), 0.05));
    cav = tx.b;
    float er = core * t;
    a = clamp((tx.a - er) / max(1.0 - er, 0.05), 0.0, 1.0);
    if (sh == 11) {
      vec2 fl = texture2D(uNoise, p * 0.35 + vec2(seed * 3.1, seed - t * 0.8)).rg;
      tx = atlas(cell, p + (fl - 0.5) * (0.3 + t * 0.5));
      float d = tx.a * (0.4 + fl.x * 1.1) * (1.0 - t * 0.6);
      a = smoothstep(0.15, 0.9, d);
      heat = smoothstep(0.75, 1.25, d) * (1.0 - t);
    }
  } else if (sh == 6) {
    // Plume: s = 0 at the nozzle.
    float s = p.y * 0.5 + 0.5;
    float tm = uFxParams.w;
    vec4 nz = texture2D(uNoise, vec2(p.x * 0.22 + seed * 5.0, s * 0.55 - tm * 2.6));
    float nz2 = texture2D(uNoise, vec2(p.x * 0.5 + seed, s * 1.1 - tm * 4.3)).g;
    float wob = (nz.r - 0.5) * (0.15 + s * 0.9);
    float x = abs(p.x + wob);
    float n = param > 0.0 ? param : 5.0;
    float ph = fract(s * n);
    float dia = 1.0 - abs(ph - 0.5) * 2.0;
    float near = 1.0 - smoothstep(0.25, 0.7, s);
    float prof = mix(0.38, 0.7, smoothstep(0.0, 0.35, s)) * (1.0 - smoothstep(0.4, 1.05, s) * 0.8) * (1.0 - 0.18 * (1.0 - dia) * near);
    float body = clamp(1.0 - x / max(prof, 0.02), 0.0, 1.0);
    body = body * body * (3.0 - 2.0 * body);
    float shock = smoothstep(0.0, 0.8, clamp(1.0 - x / (0.3 * dia + 0.02), 0.0, 1.0)) * near;
    float inner = exp(-x * x * 30.0) * (1.0 - smoothstep(0.0, 0.3, s));
    float fadeL = smoothstep(0.0, 0.04, s) * (1.0 - smoothstep(0.45, 1.0, s + (nz2 - 0.5) * 0.4));
    float breakup = mix(1.0, 0.45 + nz2 * 1.1, smoothstep(0.15, 0.8, s));
    a = (body * (0.75 - 0.3 * near) * breakup + inner * 0.25 + shock * 0.4) * fadeL * (1.0 - smoothstep(0.8, 1.0, abs(p.x)));
    heat = clamp(inner * 0.5 + shock * 0.9, 0.0, 1.0);
    if (vGlow.r + vGlow.g + vGlow.b > 0.0) sheath = clamp(smoothstep(0.1, 0.9, s) * 0.8 + (1.0 - body) * 0.5, 0.0, 1.0) * (1.0 - heat);
  } else if (sh == 7) {
    float s = p.y * 0.5 + 0.5;
    float k = param > 0.0 ? param : 1.0;
    float env = sin(s * 3.14159);
    float tick = floor(uFxParams.w * 24.0) + seed * 91.0;
    float o1 = (noise1(s * 7.0 + tick * 3.7) - 0.5) + (noise1(s * 19.0 + tick * 1.3) - 0.5) * 0.4;
    float o2 = (noise1(s * 6.0 + tick * 5.1 + 40.0) - 0.5) * 1.3;
    float d1 = abs(p.x - o1 * 1.1 * k * env), d2 = abs(p.x - o2 * k * env);
    float f1 = exp(-d1 * d1 * 300.0), f2 = exp(-d2 * d2 * 500.0) * 0.5;
    a = (f1 * 1.4 + f2 + exp(-d1 * 6.0) * 0.25) * (1.0 - smoothstep(0.75, 1.0, abs(p.x))) * smoothstep(0.0, 0.06, s) * smoothstep(1.0, 0.94, s);
    heat = f1;
  } else if (sh == 8) {
    float ang = atan(p.y, p.x) + 3.14159;
    float sides = 5.0 + floor(fract(seed * 3.7) * 3.0);
    float seg = ang / 6.28318 * sides;
    float i0 = floor(seg), i1 = mod(i0 + 1.0, sides);
    float rr = mix(0.45 + 0.45 * hash1(i0 + seed * 17.0), 0.45 + 0.45 * hash1(i1 + seed * 17.0), fract(seg));
    a = 1.0 - smoothstep(rr - 0.12, rr, sqrt(r2));
    nrm = normalize(vec3(hash1(seed * 5.0) - 0.5, hash1(seed * 9.0) - 0.5, 0.8));
    heat = a;
  } else if (sh == 12) {
    vec2 fl = p * vec2(0.55, 0.22) + vec2(seed * 5.3, seed * 2.1 - t * 0.3);
    vec4 nz = texture2D(uVapour, fl);
    float fine = texture2D(uVapour, fl * 2.1 + 0.4).g;
    vec2 w = p + (nz.ba - 0.5) * 0.5;
    float body = clamp(1.0 - dot(w, w), 0.0, 1.0);
    nrm = normalize(vec3(p * 0.7, 1.0));
    cav = 0.75 + 0.25 * fine;
    float speck = texture2D(uNoise, p * vec2(0.9, 0.5) + seed * 3.3).a;
    float d = body * body * (0.45 + nz.r) - (0.05 + core * t * 0.5) + (speck - 0.5) * 0.3 * body;
    a = smoothstep(-0.05, 0.75, d) * (0.55 + 0.65 * fine) * smoothstep(1.0, 0.75, max(abs(p.x), abs(p.y)));
    heat = clamp(d, 0.0, 1.0) * 0.4;
  } else if (sh == 13) {
    float x = p.x - 0.35 * p.y * p.y;
    a = 1.0 - smoothstep(0.6, 1.0, abs(x) / max(1.0 - p.y * p.y * 0.8, 0.05));
    a *= 1.0 - smoothstep(0.8, 1.0, abs(p.y));
    nrm = normalize(vec3(x, 0.3, 0.8));
    heat = a;
  } else if (sh == 14) {
    float th = param > 0.0 ? param : 0.1;
    float r = sqrt(r2);
    vec4 nz = texture2D(uNoise, p * 0.6 + seed * 3.7);
    float d = (r + (nz.r - 0.5) * 0.12 - 0.78) / th;
    float d2 = (r - 0.5 - (nz.g - 0.5) * 0.1) / (th * 0.8);
    a = (exp(-d * d * 2.5) + 0.5 * exp(-d2 * d2 * 2.5)) * smoothstep(0.25, 0.7, nz.g + 0.25 * (1.0 - t)) * (1.0 - smoothstep(0.85, 1.0, r));
    heat = a * 0.5;
  } else if (sh == 16) {
    float s = p.y * 0.5 + 0.5;
    // A streak exposed over the shutter: nearly even along its length, soft at both ends.
    float w = mix(0.6, 1.0, s);
    float x = abs(p.x) / w;
    float along = mix(0.35, 1.0, s) * (1.0 - smoothstep(0.85, 1.0, s)) * smoothstep(0.0, 0.3, s);
    a = exp(-x * x * 3.4) * along * 1.9 * (1.0 - smoothstep(0.8, 1.0, abs(p.x)));
    heat = exp(-x * x * 12.0) * smoothstep(0.2, 0.9, s);
    if (param > 1.5) {
      // Hairline: even exposure along the streak, with a slight kink from turbulence.
      float k = abs(p.x + sin(s * 5.0 + seed * 40.0) * 0.12 * fract(seed * 7.7));
      a = exp(-k * k * (param > 2.5 ? 5.0 : 6.5)) * mix(0.6, 1.0, s) * smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(0.88, 1.0, s)) * 1.6;
    } else if (param > 0.5) heat = exp(-x * x * 30.0) * smoothstep(0.45, 0.95, s);
  } else if (sh == 17) {
    vec2 w = vWorld.xz;
    vec4 n = texture2D(uNoise, w * 0.21);
    vec4 f = texture2D(uNoise, w * 0.93 + n.rg * 0.25);
    float grit = texture2D(uNoise, w * 3.7).a;
    float r = sqrt(r2) + (n.r - 0.5) * 0.28;
    float front = 1.0 - smoothstep(0.62, 1.0, r);
    float veins = smoothstep(0.55, 1.0, n.b) * 0.5 + smoothstep(0.45, 1.0, f.b) * 0.55;
    float body = smoothstep(0.25, 0.8, n.g * 0.6 + f.r * 0.4 + 0.25 * (1.0 - r)) * 0.55;
    float band = 0.0;
    if (param > 0.0) {
      float d = (r - param) / 0.07;
      band = exp(-d * d) * (0.55 + 0.7 * n.g);
      body *= mix(1.25, 0.55, smoothstep(param - 0.05, param + 0.1, r));
    }
    float rim = (r - 0.8) / 0.1;
    float d = (body + veins * 0.6 + band * 0.8 + 0.35 * exp(-rim * rim) * n.g) * front - core * smoothstep(0.3, 1.0, t) * 0.8;
    a = clamp(d * (0.6 + 0.8 * grit), 0.0, 1.0) * (1.0 - smoothstep(0.9, 1.0, sqrt(r2)));
    cav = 0.7 + 0.3 * grit;
    nrm = normalize(vec3((f.rg - 0.5) * 0.5, 1.0));
    heat = veins * grit;
  } else if (sh == 18) {
    float tm = uFxParams.w * (5.0 + fract(seed * 13.0) * 5.0) + seed * 50.0;
    float flip = cos(tm);
    vec2 q = p; q.y += sin(tm * 0.7) * 0.2 * q.x;
    q.x = (q.x - 0.15 * q.y * q.y * sin(seed * 20.0)) / (0.35 + 0.65 * abs(flip));
    float box = max(abs(q.x) / 0.9, abs(q.y) / 0.85);
    a = 1.0 - smoothstep(0.85, 1.0, box);
    float curl = sin(flip * 3.0 + q.y * 2.0);
    nrm = normalize(vec3(curl, 0.4 + 0.4 * sin(tm * 0.6), 0.8));
    cav = 0.85 + 0.15 * abs(flip);
    if (param > 0.5) cav -= 0.18 * step(0.55, fract(q.y * 4.0)) * step(abs(q.x), 0.5) * step(abs(q.y), 0.6);
    heat = a;
  } else if (sh == 19) {
    vec2 q = abs(p);
    float k = param > 0.0 ? param : 1.0;
    float c0 = exp(-r2 * 60.0);
    float sp = (exp(-q.y * 28.0 - q.x * 4.5) + exp(-q.x * 28.0 - q.y * 5.5)) * k;
    a = (c0 * 1.4 + sp * 0.35 + exp(-r2 * 12.0) * 0.15) * edge;
    heat = c0 + sp * 0.4;
  } else {
    float r = sqrt(r2);
    float c0 = exp(-r2 * 40.0);
    float h0 = 1.0 / (1.0 + r2 * 30.0) - 0.032;
    a = (c0 * 1.2 + max(h0, 0.0) * 0.5 * edge) * edge;
    heat = c0 * c0;
    a *= 1.0 - r * 0.3;
  }

  // Soft contact with the floor plane.
  if (vFloor > -9e3) a *= smoothstep(0.0, sh == 18 ? 0.01 : sh == 13 ? 0.03 : sh == 0 || uFxLit > 0.5 ? 0.25 : 0.03, vWorld.y - vFloor);
  bool vap = uFxLit > 0.5 && (sh == 4 || sh == 5);
  if (!vap) a *= clamp(vCol.a, 0.0, 4.0);
  if (!(a > 0.002)) discard;

  if (vap) {
    vec3 T = normalize(vT), B = normalize(vB), F = cross(T, B);
    vec3 V = normalize(cameraPosition - vWorld);
    a = clamp(a, 0.0, 1.0);
    vec3 N = normalize(T * nrm.x + B * nrm.y + F * nrm.z);
    vec2 ls = vec2(dot(uFxSunDir, T), dot(uFxSunDir, B));
    float occl = smoothstep(-1.1, 0.9, dot(p, ls)) * 0.6 + 0.4;
    vec3 col = fxSmokeLight(vCol.rgb, N, V, occl, cav);
    col += vCol.rgb * vLocal * 1.2;
    col += vCol.rgb * vLocal * (sh == 12 || sh == 14 ? 0.6 : 1.2);
    if (sh == 12 || sh == 14) col *= mix(1.0, 0.7, uFxParams.y);
    col += vGlow * uFxGain * (0.3 + 0.4 * cav);
    fxOut(col * a, a, vWorld);
  } else if (uFxLit > 0.5) {
    vec3 F = normalize(cross(vT, vB));
    vec3 N = normalize(vT * nrm.x + vB * nrm.y + F * nrm.z);
    vec3 V = normalize(cameraPosition - vWorld);
    bool hard = sh == 8;
    vec3 col = fxLight(vCol.rgb, N, V, hard ? 0.1 : 0.7, hard ? 0.0 : 1.2) * mix(0.55, 1.0, cav);
    if (sh == 17 || sh == 18) col += vCol.rgb * vLocal * 2.0;
    col += vGlow * uFxGain * (0.35 + 0.65 * (1.0 - abs(cav - 0.6)));
    a = clamp(a, 0.0, 1.0);
    fxOut(col * a, a, vWorld);
  } else {
    float h = (sh == 4 || sh == 5 || sh == 10) ? 0.0 : heat * core;
    vec4 e = fxEmit(sh == 6 ? mix(vCol.rgb, vGlow, sheath) : vCol.rgb + vGlow, a, h, vLook.x);
    //FX_SPARK
    if ((sh == 16 && param > 0.5 && param < 1.5) || (sh == 9 && param > 0.5) || (sh == 0 && param < 0.0)) e = fxSignal(vCol.rgb, a, h, vLook.x);
    else if (sh == 16 && param > 1.5) {
      // Incandescent fleck: bright enough to bleach toward white, dimming as it cools.
      float cool = 0.5 + 0.5 * (1.0 - t * t);
      e = vec4(vCol.rgb * a * cool * uFxGain, clamp(a, 0.0, 1.0) * vLook.x * uFxParams.z);
    }
    fxOut(e.rgb, e.a, vWorld);
  }
  }
  }
  //FX_END
}
`;

export const RIBBON_VERT = /* glsl */ `
attribute vec4 rTan;   // xyz tangent (camera) or half-width vector (flat), w half width (0 = flat)
attribute vec4 rCol;
attribute vec4 rDat;   // x across -1..1, y along 0..1, z distance m, w style
attribute vec4 rLook;  // x cover, y core, z seed, w param
uniform vec4 uFxView;
uniform float uFxLit;
uniform vec4 uFxParams;
//FX_LOCAL
varying vec3 vLocal;
varying vec4 vCol;
varying vec4 vDat;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  vec3 toCam = cameraPosition - position;
  float dist = max(length(toCam), 1e-3);
  vec3 P; float energy = 1.0;
  if (rTan.w > 0.0) {
    vec3 sd = cross(rTan.xyz, toCam / dist);
    float sl = length(sd);
    sd = sl > 1e-3 ? sd / sl : vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    float hw = rTan.w, mn = uFxView.z * dist * 0.75;
    if (hw < mn) { energy = hw / mn; hw = mn; }
    P = position + sd * rDat.x * hw;
  } else P = position + rTan.xyz * rDat.x;
  vCol = vec4(rCol.rgb, rCol.a * energy * smoothstep(uFxView.x * 0.6, uFxView.y * 0.7, dist));
  vLocal = vec3(0.0);
  if (uFxLit > 0.5 && rDat.w > 11.5) {
    vec3 L = fxLocal(P + vec3(0.0, 0.3, 0.0)) * mix(0.15, 1.0, uFxParams.y);
    vLocal = L / (1.0 + max(L.r, max(L.g, L.b)) / (0.6 * uFxParams.x));
  }
  vDat = rDat; vLook = rLook; vWorld = P;
  // Cue ribbons clear the road and nearby bodywork in depth only.
  if (rDat.w > 15.5) P += (cameraPosition - P) / max(length(cameraPosition - P), 1e-3) * min(rDat.w > 16.5 ? 0.7 : 0.35, dist * 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
}
`;

export const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uFxLit;
varying vec3 vLocal;
varying vec4 vCol;
varying vec4 vDat;
varying vec4 vLook;
varying vec3 vWorld;
void main() {
  int st = int(vDat.w + 0.5);
  float x = min(abs(vDat.x), 1.0), t = clamp(vDat.y, 0.0, 1.0), m = vDat.z;
  float seed = vLook.z, core = vLook.y;
  float a = 0.0, heat = 0.0;
  if (st == 0) {          // glow: hot filament in a soft sheath
    float n = texture2D(uNoise, vec2(m * 0.08 - uFxParams.w * 0.8, seed + vDat.x * 0.1)).r;
    float sheath = max(1.0 - x, 0.0); sheath *= sheath;
    float xx = vDat.x + (n - 0.5) * 0.5 * t;
    heat = exp(-xx * xx * 50.0);
    a = (min(1.0, sheath * 1.8) * (0.65 + 0.4 * n) + heat * 0.4) * (1.0 - smoothstep(0.8, 1.0, x));
    a *= 1.0 - smoothstep(0.4, 1.0, t + (0.5 - n) * 0.6);
  } else if (st == 1) {   // soft band
    a = 1.0 - x; a = a * a * (3.0 - 2.0 * a); heat = a * a;
  } else if (st == 2) {   // air / vapour filaments
    vec4 n = texture2D(uNoise, vec2(m * 0.05 - uFxParams.w * vLook.w, seed * 3.0 + vDat.x * 0.25));
    float band = 1.0 - x;
    a = band * band * smoothstep(0.3, 0.75, n.r) * 1.3;
    heat = a * 0.3;
  } else if (st == 3) {   // tyre mark
    vec4 n = texture2D(uNoise, vec2(vDat.x * 0.8 + seed, m * 0.04));
    float g = texture2D(uNoise, vec2(vDat.x * 0.3 + seed, m * 0.6)).a;
    float e = 1.0 - smoothstep(0.65, 1.0, x + (n.g - 0.5) * 0.3);
    float grooves = 0.8 + 0.2 * sin(vDat.x * 14.0);
    a = e * grooves * (0.55 + 0.6 * n.r) * (0.7 + 0.5 * g);
  } else if (st == 4) {   // filament: constant thin core
    heat = exp(-x * x * 90.0);
    float sh2 = max(1.0 - x, 0.0);
    a = heat * 0.6 + smoothstep(0.4, 1.0, sh2) * 0.7 + sh2 * sh2 * 0.15;
  } else if (st == 6) {   // water sheet
    float sc = m * 0.35 - uFxParams.w * vLook.w;
    vec4 n = texture2D(uNoise, vec2(sc, vDat.x * 0.45 + seed));
    float fine = texture2D(uNoise, vec2(sc * 2.5, vDat.x * 0.9 + seed * 2.0)).a;
    float band = 1.0 - x;
    float d = band * 1.3 - 0.45 - t * 0.5 + (n.r - 0.5) * 1.1 + (n.b - 0.3) * 0.4;
    a = smoothstep(0.0, 0.6, d) * clamp(band * 3.0, 0.0, 1.0) * (0.45 + 0.9 * fine);
    heat = a * 0.3;
  } else if (st == 7) {   // vapour trail
    vec4 n = texture2D(uNoise, vec2(m * 0.12, vDat.x * 0.18 + seed));
    float d = (1.0 - x * x) * (0.7 + 0.6 * n.r) - t * 0.7 - (n.a - 0.5) * 0.3;
    a = smoothstep(0.0, 0.9, d) * (1.0 - x) * smoothstep(0.0, 0.08, t + 0.02);
  } else if (st == 8) {   // lacy wake foam
    vec2 w = vWorld.xz;
    vec4 n = texture2D(uNoise, w * 0.22);
    vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * w + (n.rg - 0.5) * 0.8;
    float lace = texture2D(uNoise, q * 0.7).b;
    float lace2 = texture2D(uNoise, q.yx * 1.9 + 0.3).b;
    float band = 1.0 - x * x; band *= band;
    // A thin aerated film under broken lace that thins out with age.
    float cover = band * (0.35 + 0.9 * n.r) * (1.0 - t);
    float veins = smoothstep(0.75 - cover * 0.6, 1.05 - cover * 0.5, lace * 0.6 + lace2 * 0.5);
    a = clamp(cover * 1.6, 0.0, 1.0) * (0.25 + 0.75 * veins) * smoothstep(0.0, 0.3, band);
  } else if (st == 9) {   // bundle of fine, broken spark streaks
    float tm = uFxParams.w * vLook.w;
    float fray = smoothstep(0.0, 0.8, t);
    vec4 n = texture2D(uNoise, vec2(m * 0.35 - tm * 3.0, vDat.x * 0.9 + seed * 3.0));
    float u = vDat.x + (n.r - 0.5) * 0.4 * fray;
    float strands = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float o = (fi - 2.0) * (0.1 + 0.22 * fray) + sin(fi * 7.0 + seed * 20.0) * 0.08;
      float dd = (u - o) / 0.1;
      // Each strand is a run of dashes of its own length and pace.
      float run = fract(t * (1.3 + fi * 0.37) - tm * (5.0 + fi * 1.3) + fi * 0.61 + seed);
      strands = max(strands, exp(-dd * dd) * smoothstep(0.0, 0.35, run) * (1.0 - smoothstep(0.55, 0.7, run)) * (0.5 + 0.5 * fract(fi * 0.73 + 0.3)));
    }
    float sheath = max(1.0 - x, 0.0); sheath *= sheath * sheath;
    float fade = (1.0 - t) * (1.0 - t * 0.5);
    a = (strands * 1.1 * (0.6 + 0.8 * n.g) + sheath * 0.25 * (1.0 - fray)) * fade * (1.0 - smoothstep(0.8, 1.0, x));
    heat = strands * strands * (1.0 - t);
  } else if (st == 10) {  // vapour smear
    vec4 n = texture2D(uNoise, vec2(m * 0.6 - uFxParams.w * vLook.w, vDat.x * 0.5 + seed * 3.0));
    float band = exp(-x * x * 4.0);
    float fil = texture2D(uNoise, vec2(m * 0.3, vDat.x * 1.2 + seed)).g;
    float gap = smoothstep(0.2 + t * 0.45, 0.6 + t * 0.3, n.r + 0.35 * (1.0 - t));
    a = band * gap * (0.45 + 1.1 * fil) * (1.0 - t) * (1.0 - smoothstep(0.7, 1.0, x));
  } else if (st == 11) {  // air streak
    float along = sin(t * 3.14159);
    float xw = x / max(along, 0.15);
    a = exp(-xw * xw * 2.5) * along * (1.0 - smoothstep(0.7, 1.0, x));
  } else if (st == 12) {  // arcing water sheet; across runs from root (-1) to lip (+1)
    float h = clamp(vDat.x * 0.5 + 0.5, 0.0, 1.0);
    float sc = m * 0.3 - uFxParams.w * vLook.w;
    vec4 n = texture2D(uNoise, vec2(sc * 0.6, h * 0.2 + seed));
    float strand = texture2D(uNoise, vec2(sc * 1.4 + h * 0.25, h * 0.4 - uFxParams.w * 0.3 + seed * 3.0)).g;
    float lace = texture2D(uNoise, vec2(sc * 2.5, h * 0.8 + seed)).b;
    float lip = 0.72 + (n.r - 0.5) * 0.35;
    float d = (lip - h) * 2.0 + (strand - 0.5) * 0.9 - t * 0.8 + (n.g - 0.5) * 0.3;
    float film = smoothstep(-0.25, 1.0, d);
    a = film * (0.3 + 0.5 * strand + 0.25 * lace) * smoothstep(0.0, 0.2, h) * (1.0 - smoothstep(0.75, 1.0, h)) * smoothstep(0.0, 0.12, t);
    heat = strand * 0.5;
  } else if (st == 13) {  // wingtip vortex
    float n = texture2D(uNoise, vec2(m * 0.07, seed * 3.0)).r * 0.5 + (0.5 + 0.5 * sin(m * 2.2 + seed * 9.0 + sin(m * 0.7) * 2.5)) * 0.5;
    float n2 = texture2D(uNoise, vec2(m * 0.3, vDat.x * 0.3 + seed)).g;
    float xw = clamp(abs(vDat.x + (n2 - 0.5) * t * 0.8), 0.0, 1.0);
    float band = exp(-xw * xw * 3.0) * (1.0 - smoothstep(0.7, 1.0, x));
    float cut = t * 1.3 - 0.1;
    a = band * smoothstep(cut - 0.1, cut + 0.15, n) * (0.65 + 0.5 * n2) * (1.0 - t * t);
  } else if (st == 15) {  // cone of road spray
    float sc = m * 0.25 - uFxParams.w * vLook.w;
    float s1 = texture2D(uNoise, vec2(sc, vDat.x * 0.8 + seed)).r;
    float s2 = texture2D(uNoise, vec2(sc * 2.0, vDat.x * 1.8 + seed * 2.0)).a;
    float band = 1.0 - x * x;
    a = band * band * (0.5 + 0.7 * s1 + 0.3 * s2) * smoothstep(0.0, 0.1, t) * (1.0 - t) * (1.0 - t * 0.5);
  } else if (st == 16) {  // continuous cue ribbon: solid body, narrow hot core, fraying only at the tail
    float tm = uFxParams.w * vLook.w;
    float fray = smoothstep(0.35, 1.0, t);
    vec4 n = texture2D(uNoise, vec2(m * 0.3 - tm * 2.5, vDat.x * 0.5 + seed * 3.0));
    float fil = texture2D(uNoise, vec2(m * 0.2 - tm * 3.5, vDat.x * 1.6 + seed)).g;
    float u = abs(vDat.x + (n.r - 0.5) * 0.35 * (0.3 + fray));
    float w = mix(1.0, 0.55, t);
    float body = 1.0 - smoothstep(0.25 * w, 0.75 * w, u);
    body *= mix(1.0, smoothstep(0.25, 0.7, fil), fray * 0.8);
    float halo = max(1.0 - x, 0.0); halo *= halo;
    float pulse = 0.85 + 0.3 * smoothstep(0.3, 0.8, n.g);
    a = (body * 0.95 * pulse + halo * 0.18) * (1.0 - smoothstep(0.45, 1.0, t)) * (1.0 - smoothstep(0.8, 1.0, x));
    heat = exp(-u * u * 110.0) * (1.0 - smoothstep(0.1, 0.6, t));
  } else if (st == 17) {  // steady arc joining two points, with a pulse running along it
    float mid = 1.0 - abs(t * 2.0 - 1.0);
    float n = texture2D(uNoise, vec2(t * 0.8 - uFxParams.w * 1.5, seed)).r;
    float u = abs(vDat.x + (n - 0.5) * 0.3 * mid);
    float body = 1.0 - smoothstep(0.12, 0.5, u);
    float halo = max(1.0 - x, 0.0); halo *= halo;
    float pr = (mid - vLook.w) * 3.0, run = exp(-pr * pr);
    a = (body + halo * 0.22) * (0.9 + 0.3 * run) * (1.0 - smoothstep(0.8, 1.0, x));
    heat = exp(-u * u * 90.0) * (0.6 + 0.4 * run);
  } else {                // foam
    vec4 n = texture2D(uNoise, vec2(vDat.x * 0.35 + seed, m * 0.12));
    float band = 1.0 - x * x;
    a = smoothstep(0.25 + t * 0.5, 0.75 + t * 0.4, n.b * 0.6 + n.r * 0.5 + band * 0.3) * clamp(band * 2.0, 0.0, 1.0);
  }
  a *= clamp(vCol.a, 0.0, 4.0);
  if (!(a > 0.002)) discard;
  if (uFxLit > 0.5) {
    a = clamp(a, 0.0, 1.0);
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 col;
    if (st >= 12) {
      col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 1.0, 0.3) * (1.0 + heat * 0.5);
      vec3 sky = uFxSky / max(dot(uFxSky, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      col += vCol.rgb * mix(vec3(1.0, 0.97, 0.93), clamp(sky, 0.6, 1.4), 0.35) * (st == 13 ? 0.12 : st == 12 ? 0.22 : 0.12) * uFxParams.y * uFxParams.x;
      col += vCol.rgb * vLocal * 2.2;
    }
    else if (st == 7) col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 0.8, 0.4);
    else if (st == 10) {
      // Scene-lit vapour, held above a floor in the scene's own hue so it still reads at dusk.
      col = fxSmokeLight(vCol.rgb, vec3(0.0, 0.8, 0.0), V, 0.9, 0.4);
      float l = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      col *= clamp(l, 0.26 * uFxParams.x, 0.75 * uFxParams.x) / l;
    }
    else if (st == 8) col = vCol.rgb * (uFxSky * 0.85 + uFxSun * max(uFxSunDir.y, 0.0) * 0.8) * mix(1.0, 0.6, uFxParams.y);
    else col = fxLight(vCol.rgb, vec3(0.0, 1.0, 0.0), V, 0.3, 0.0);
    fxOut(col * a, a, vWorld);
  } else if (st == 11) {
    a = min(a, 1.0);
    fxOut(vCol.rgb * a * uFxParams.x, a * vLook.x, vWorld);
  } else {
    vec4 e = st >= 16 ? fxSignal(vCol.rgb, a, heat * core, vLook.x) : fxEmit(vCol.rgb, a, heat * core, vLook.x);
    fxOut(e.rgb, e.a, vWorld);
  }
  //FX_END
}
`;
